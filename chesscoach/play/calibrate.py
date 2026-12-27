"""Tournoi de calibration des adversaires sous 1320 (D-019).

``python -m chesscoach.play.calibrate --games 200 --workers 4 --pgn /tmp/calibration.pgn``

Chaque température joue contre ses voisines, et contre Stockfish bridé à 1320 et 1500. Les Elo sont ajustés
par maximum de vraisemblance (modèle logistique), ``UCI_Elo`` 1320 et 1500 étant fixés.
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import chess
import chess.engine
import chess.pgn

from chesscoach.engine.stockfish import default_binary
from chesscoach.play.bots import Bot, choose

TEMPERATURES = (30.0, 60.0, 100.0, 150.0, 220.0, 320.0, 500.0, 900.0)
ANCHORS = (1320, 1500)
MAX_PLIES = 240  # au-delà : nulle


def player(key: float) -> Bot:
    """Clé au-delà de 1000 (borne des scores, donc des températures utiles) : ancre UCI_Elo ; sinon température."""
    return Bot(int(key), str(key)) if key > 1000 else Bot(0, f"T{key:g}", key)


def play_batch(args: tuple[float, float, int, int]) -> tuple[float, float, list[float], list[str]]:
    a, b, n, seed = args
    rng = random.Random(seed)
    scores, pgns = [], []
    binary = default_binary()
    assert binary, "Stockfish introuvable"
    with chess.engine.SimpleEngine.popen_uci(binary) as engine:
        engine.configure({"Threads": 1, "Hash": 16})
        for k in range(n):
            white, black = (a, b) if k % 2 == 0 else (b, a)
            board = chess.Board()
            while not board.is_game_over(claim_draw=True) and board.ply() < MAX_PLIES:
                board.push(choose(engine, board, player(white if board.turn else black), rng))
            outcome = board.outcome(claim_draw=True)
            white_score = 0.5 if outcome is None or outcome.winner is None else float(outcome.winner)
            scores.append(white_score if white == a else 1 - white_score)
            game = chess.pgn.Game.from_board(board)
            game.headers["White"], game.headers["Black"] = player(white).name, player(black).name
            pgns.append(str(game))
    return a, b, scores, pgns


def fit(results: dict[tuple[float, float], list[float]], fixed: dict[float, float]) -> dict[float, float]:
    """Elo par montée de gradient sur la vraisemblance logistique ; les joueurs ``fixed`` ne bougent pas."""
    elo = dict(fixed)
    for a, b in results:
        elo.setdefault(a, 1000.0)
        elo.setdefault(b, 1000.0)
    for _ in range(4000):
        grad: dict[float, float] = defaultdict(float)
        info: dict[float, float] = defaultdict(float)
        for (a, b), scores in results.items():
            e = 1 / (1 + 10 ** ((elo[b] - elo[a]) / 400))
            diff = sum(scores) - len(scores) * e
            grad[a] += diff
            grad[b] -= diff
            for p in (a, b):
                info[p] += len(scores) * max(e * (1 - e), 0.01)
        for p in elo:
            if p not in fixed:
                elo[p] += 0.5 * grad[p] / info[p] * 400 / math.log(10)
    return elo


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Calibre les adversaires faibles contre Stockfish bridé.")
    p.add_argument("--games", type=int, default=200, help="parties par appariement")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--pgn", help="fichier où écrire les parties")
    a = p.parse_args(argv)
    keys = [*sorted(TEMPERATURES, reverse=True), *map(float, ANCHORS)]
    pairs = [(x, y) for i, x in enumerate(keys) for y in keys[i + 1 : i + 3]]
    chunk = 20
    jobs = [(x, y, chunk, 1000 * i + j) for i, (x, y) in enumerate(pairs) for j in range(a.games // chunk)]
    results: dict[tuple[float, float], list[float]] = defaultdict(list)
    pgns: list[str] = []
    with ProcessPoolExecutor(a.workers) as pool:
        for x, y, scores, games in pool.map(play_batch, jobs):
            results[(x, y)] += scores
            pgns += games
    for (x, y), s in results.items():
        print(f"{player(x).name:>6} - {player(y).name:<6} {sum(s):6.1f} / {len(s)}")
    for key, value in sorted(fit(results, {float(x): float(x) for x in ANCHORS}).items(), key=lambda kv: kv[1]):
        print(f"{player(key).name:>6} : {value:.0f}")
    if a.pgn:
        with open(a.pgn, "w", encoding="utf-8") as f:
            f.write("\n\n".join(pgns) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
