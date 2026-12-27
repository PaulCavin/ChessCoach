"""Exercices de tactique hors connexion, tirés des parties du tournoi de calibration (D-020).

``python -m chesscoach.app.puzzles parties.pgn [autres.pgn] --workers 4`` écrit ``app/data/puzzles.json``.

Une position est gardée si un seul coup convient : Stockfish le met au moins 200 centipions devant le deuxième, et
le joueur n'est pas perdu après l'avoir joué. Les thèmes sont calculés avec python-chess, jamais devinés.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import chess
import chess.engine
import chess.pgn

from chesscoach.app.build import ROOT
from chesscoach.engine.stockfish import default_binary
from chesscoach.report.learn import french
from chesscoach.taxonomy.classify import PIECE_VALUE, is_endgame

QUICK_DEPTH, DEPTH = 8, 18
MARGIN = 200  # avance du meilleur coup sur le deuxième, en centipions
LOST = -60  # le meilleur coup doit laisser une position jouable
MATE = 100_000
MATE_MAX = 3  # au-delà, un mat forcé est traité comme un avantage décisif ordinaire
WON = 500  # si le deuxième coup gagne déjà largement, l'exercice n'apprend rien (sauf mat)

# Nombre d'exercices gardés par thème principal, et difficulté annoncée (1 à 3). Le premier thème reconnu l'emporte.
QUOTAS = {
    "mate1": (70, 1),
    "mate2": (70, 2),
    "mate3": (60, 3),
    "defend": (110, 3),
    "fork": (120, 2),
    "free": (120, 1),
    "endgame": (80, 2),
    "forcing": (120, 2),
    "quiet": (100, 3),
}


def _lines(engine: chess.engine.SimpleEngine, board: chess.Board, depth: int) -> list[tuple[int, list[chess.Move]]]:
    infos = engine.analyse(board, chess.engine.Limit(depth=depth), multipv=2)
    return [(i["score"].pov(board.turn).score(mate_score=MATE), i["pv"]) for i in infos]


def _single_solution(lines: list[tuple[int, list[chess.Move]]]) -> bool:
    (best, _), (second, _) = lines
    return best - second >= MARGIN and best >= LOST and (second <= WON or best > MATE - 100)


def theme_of(board: chess.Board, move: chess.Move, best: int, second: int) -> str:
    """Thème principal du coup solution. ``best`` et ``second`` : scores des deux premiers coups."""
    if MATE - best <= MATE_MAX:
        return f"mate{MATE - best}"
    after = board.copy(stack=False)
    after.push(move)
    us, target = board.turn, move.to_square
    victim, piece = board.piece_at(target), after.piece_at(target)
    assert piece is not None
    if victim is None and best < 150 and second < -150:
        return "defend"
    hits = 0
    for square in after.attacks(target):
        prey = after.piece_at(square)
        if prey is None or prey.color == us:
            continue
        loose = PIECE_VALUE[prey.piece_type] >= 3 and not after.is_attacked_by(not us, square)
        if prey.piece_type == chess.KING or PIECE_VALUE[prey.piece_type] > PIECE_VALUE[piece.piece_type] or loose:
            hits += 1
    if hits >= 2 and best > 100:
        return "fork"
    if victim is not None and PIECE_VALUE[victim.piece_type] >= 3 and not board.is_attacked_by(not us, target):
        return "free"
    if is_endgame(board):
        return "endgame"
    return "forcing" if victim is not None or after.is_check() else "quiet"


def mine(args: tuple[str, int, int]) -> list[dict]:
    path, part, parts = args
    binary = default_binary()
    assert binary, "Stockfish introuvable"
    out = []
    with chess.engine.SimpleEngine.popen_uci(binary) as engine, open(path, encoding="utf-8") as f:
        engine.configure({"Threads": 1, "Hash": 32})
        for number, game in enumerate(iter(lambda: chess.pgn.read_game(f), None)):
            if number % parts != part:
                continue
            for board in _positions(game):
                if not _single_solution(_lines(engine, board, QUICK_DEPTH)):
                    continue
                lines = _lines(engine, board, DEPTH)
                if not _single_solution(lines):
                    continue
                (best, pv), (second, _) = lines
                pv = pv[: 2 * (MATE - best) - 1] if MATE - best <= MATE_MAX else pv[:5]
                out.append(
                    {
                        "id": hashlib.sha256(board.epd().encode()).hexdigest()[:10],
                        "fen": board.fen(),
                        "best": pv[0].uci(),
                        "line": french(board.variation_san(pv)),
                        "theme": theme_of(board, pv[0], best, second),
                    }
                )
    return out


def _positions(game: chess.pgn.Game) -> Iterator[chess.Board]:
    board = game.board()
    for move in game.mainline_moves():
        board.push(move)
        if board.ply() >= 8 and not board.is_game_over() and board.legal_moves.count() >= 4:
            yield board


def select(found: list[dict]) -> list[dict]:
    """Quotas par thème ; l'ordre de l'empreinte sert de tirage au sort reproductible."""
    kept, seen = [], set()
    count = dict.fromkeys(QUOTAS, 0)
    for p in sorted(found, key=lambda p: p["id"]):
        quota, level = QUOTAS[p["theme"]]
        if p["id"] in seen or count[p["theme"]] >= quota:
            continue
        seen.add(p["id"])
        count[p["theme"]] += 1
        kept.append({**p, "level": level})
    return kept


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Tire des exercices de tactique vérifiés de parties PGN.")
    p.add_argument("pgn", nargs="+")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--out", type=Path, default=ROOT / "app" / "data" / "puzzles.json")
    a = p.parse_args(argv)
    parts = a.workers * 4
    with ProcessPoolExecutor(a.workers) as pool:
        batches = pool.map(mine, [(path, k, parts) for path in a.pgn for k in range(parts)])
        kept = select([x for batch in batches for x in batch])
    a.out.parent.mkdir(parents=True, exist_ok=True)
    rows = ",\n".join(json.dumps(x, ensure_ascii=False) for x in kept)
    a.out.write_text(f"[\n{rows}\n]\n", encoding="utf-8")
    for theme in QUOTAS:
        print(f"{theme:>8} : {sum(1 for x in kept if x['theme'] == theme)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
