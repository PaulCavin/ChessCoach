"""Adversaires au répertoire inhabituel, de 800 à 1500 environ (D-021).

Même moteur et même façon de se tromper que les adversaires classiques (``bots.py``) ; seule l'ouverture change :

1. ``book`` : coups de répertoire, tant que la position y figure ;
2. ``setup`` : mise en place favorite. Le premier coup de la liste qui ne perd pas plus de ``SETUP_MARGIN`` est joué ;
3. ensuite, l'adversaire joue comme un adversaire classique de sa force.

``elo`` est mesuré par ``python -m chesscoach.play.styles`` : l'ouverture change un peu la force (tableau de D-021).
"""

from __future__ import annotations

import argparse
import math
import random
import sys
from collections.abc import Iterable
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field

import chess
import chess.engine

from chesscoach.engine.stockfish import default_binary
from chesscoach.play.bots import Bot, choose

SETUP_DEPTH = 6
SETUP_MARGIN = 40  # centipions
SETUP_MAX_PLY = 24  # au-delà du 12e coup, plus de mise en place
MAX_PLIES = 240


@dataclass(frozen=True)
class Style:
    id: str
    name: str
    elo: int  # force mesurée
    engine: Bot  # force de jeu une fois sorti de l'ouverture
    brief: str
    white: tuple[str, ...]  # lignes SAN ; seuls les coups de l'adversaire concerné sont retenus
    black: tuple[str, ...]
    setup: dict[str, tuple[str, ...]] = field(default_factory=dict)  # 'white' / 'black' -> coups UCI, par priorité


def position_key(board: chess.Board) -> str:
    """Placement, trait et roques : de quoi reconnaître une position même par un autre ordre de coups."""
    return " ".join(board.fen().split()[:3])


def book(style: Style) -> dict[str, list[str]]:
    """Position -> coups de répertoire (UCI). Un coup présent dans plusieurs lignes n'est compté qu'une fois."""
    out: dict[str, list[str]] = {}
    for color, lines in ((chess.WHITE, style.white), (chess.BLACK, style.black)):
        for line in lines:
            board = chess.Board()
            for san in line.split():
                move = board.parse_san(san)
                if board.turn == color:
                    moves = out.setdefault(position_key(board), [])
                    if move.uci() not in moves:
                        moves.append(move.uci())
                board.push(move)
    return out


STYLES: tuple[Style, ...] = (
    Style(
        "hippopotame",
        "L'Hippopotame",
        840,
        Bot(800, "", 215.0),
        "Ne dépasse pas la troisième rangée, puis frappe au centre quand tu t'avances trop.",
        ("g3",),
        ("e4 g6", "d4 g6", "c4 g6", "Nf3 g6"),
        {
            "white": ("f1g2", "d2d3", "e2e3", "g1e2", "b2b3", "c1b2", "b1d2", "h2h3", "a2a3", "e1g1"),
            "black": ("f8g7", "d7d6", "e7e6", "g8e7", "b7b6", "c8b7", "b8d7", "h7h6", "a7a6", "e8g8"),
        },
    ),
    Style(
        "orang-outan",
        "L'Orang-outan",
        900,
        Bot(900, "", 145.0),
        "Commence par 1. b4 avec les blancs et met ses fous sur les grandes diagonales.",
        (
            "b4 e5 Bb2 Bxb4 Bxe5 Nf6 Nf3",
            "b4 d5 Bb2 Nf6 e3 e6 b5",
            "b4 Nf6 Bb2 e6 b5",
            "b4 e6 Bb2 Nf6 b5",
            "b4 c6 Bb2",
            "b4 a5 b5",
        ),
        ("e4 b6 d4 Bb7", "d4 b6 e4 Bb7", "d4 b6 c4 e6", "c4 b6", "Nf3 b6"),
        {
            "white": ("c1b2", "e2e3", "g1f3", "f1e2", "e1g1", "c2c4", "d2d4", "b1d2"),
            "black": ("c8b7", "e7e6", "g8f6", "f8e7", "e8g8", "d7d6", "b8d7", "c7c5"),
        },
    ),
    Style(
        "renard",
        "Le Renard",
        1000,
        Bot(1000, "", 100.0),
        "Joue 1. b3 avec les blancs et répond 1... Cc6 à tout, pour te faire réfléchir dès le début.",
        (
            "b3 e5 Bb2 Nc6 e3 Nf6 Bb5 d6 Ne2",
            "b3 d5 Bb2 Nf6 e3 e6 f4",
            "b3 Nf6 Bb2 g6 e3",
            "b3 c5 Bb2 Nc6 e3",
        ),
        (
            "e4 Nc6 d4 d5 e5 Bf5",
            "e4 Nc6 d4 d5 exd5 Qxd5",
            "e4 Nc6 Nf3 d6 d4 Nf6 Nc3 Bg4",
            "d4 Nc6 d5 Ne5",
            "d4 Nc6 c4 e5",
            "d4 Nc6 Nf3 d6",
            "c4 Nc6",
            "Nf3 Nc6",
        ),
        {
            "white": ("c1b2", "e2e3", "g1f3", "f1e2", "e1g1", "d2d3", "b1d2"),
            "black": ("d7d6", "g8f6", "c8g4", "e7e6", "f8e7", "e8g8"),
        },
    ),
    Style(
        "faucon",
        "Le Faucon",
        1150,
        Bot(1100, "", 82.0),
        "Sort ses cavaliers et son fou très vite pour viser c7, et ouvre le centre dès le premier coup avec les noirs.",
        (
            "d4 d5 Nc3 Nf6 Bf4 c5 e3",
            "d4 d5 Nc3 Nf6 Bf4 e6 Nb5",
            "d4 d5 Nc3 Nf6 Bf4 Bf5 f3",
            "d4 Nf6 Nc3 d5 Bf4",
            "d4 Nf6 Nc3 g6 e4",
            "d4 e6 Nc3 d5 Bf4",
            "d4 e5 dxe5 Nc6 Nf3",
        ),
        (
            "e4 d5 exd5 Nf6 d4 Bg4 f3 Bf5",
            "e4 d5 exd5 Nf6 d4 Bg4 Be2 Bxe2",
            "e4 d5 exd5 Nf6 Nf3 Bg4",
            "e4 d5 exd5 Nf6 Nc3 Nxd5",
            "e4 d5 exd5 Nf6 c4 e6",
            "e4 d5 e5 Bf5",
            "e4 d5 Nc3 dxe4 Nxe4 Bf5",
            "d4 f5 c4 Nf6 Nc3 g6",
            "d4 f5 Nf3 Nf6",
            "d4 f5 Bf4 Nf6",
        ),
        {
            "white": ("c1f4", "e2e3", "g1f3", "f1d3", "e1g1", "f3e5"),
            "black": ("g8f6", "g7g6", "f8g7", "e8g8", "d7d6", "b8c6"),
        },
    ),
    Style(
        "flibustier",
        "Le Flibustier",
        1150,
        Bot(1150, "", 75.0),
        "Donne des pions pour attaquer : gambit danois ou viennois, Budapest et Stafford.",
        (
            "e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2",
            "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3",
            "e4 e5 Nc3 Nf6 f4 exf4 e5 Ng8 Nf3",
            "e4 e5 Nc3 Nc6 f4 exf4 Nf3",
            "e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4",
            "e4 e6 d4 d5 Nc3 dxe4 Nxe4",
            "e4 c6 d4 d5 f3",
            "e4 d5 exd5 Qxd5 Nc3",
        ),
        (
            "e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5",
            "e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 e5 Ne4",
            "e4 e5 Nf3 Nf6 Nc3 Nc6",
            "e4 e5 Bc4 Nf6 d3 c6",
            "d4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+",
            "d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Bc5 e3 Nc6",
            "d4 Nf6 c4 e5 d5 Bc5",
            "d4 Nf6 Nf3 d5 Bf4 c5",
        ),
    ),
    Style(
        "albatros",
        "L'Albatros",
        1250,
        Bot(1250, "", 60.0),
        "Pousse son pion f au premier coup, et provoque ton centre avec la défense Alekhine.",
        (
            "f4 d5 Nf3 Nf6 e3 g6 Be2 Bg7 O-O O-O d3",
            "f4 d5 Nf3 c5 e3 Nc6 Bb5",
            "f4 e5 fxe5 d6 exd6 Bxd6 Nf3",
            "f4 Nf6 Nf3 d5 e3",
            "f4 c5 Nf3 Nc6 e3",
        ),
        (
            "e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4",
            "e4 Nf6 e5 Nd5 c4 Nb6 d4 d6 exd6 cxd6",
            "e4 Nf6 Nc3 d5 exd5 Nxd5",
            "e4 Nf6 d3 e5",
            "d4 f5 c4 Nf6 Nc3 e6 Nf3 Bb4",
            "d4 f5 g3 Nf6 Bg2 e6",
            "d4 f5 Nf3 Nf6 Bf4 e6",
        ),
        {
            "white": ("g1f3", "e2e3", "f1e2", "e1g1", "d2d3", "d1e1", "b1c3"),
            "black": ("e7e6", "f8e7", "e8g8", "d7d6", "b8c6"),
        },
    ),
    Style(
        "mousquetaire",
        "Le Mousquetaire",
        1400,
        Bot(1400, ""),
        "Gambit du roi et gambit Evans avec les blancs ; Benko et contre-gambit Albin avec les noirs.",
        (
            "e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 Bc4",
            "e4 e5 f4 exf4 Nf3 d5 exd5 Nf6 Bc4",
            "e4 e5 f4 exf4 Nf3 d6 d4 g5 h4",
            "e4 e5 f4 d5 exd5 exf4 Nf3",
            "e4 e5 f4 Bc5 Nf3 d6 Nc3",
            "e4 c5 d4 cxd4 c3 dxc3 Nxc3",
            "e4 e6 d4 d5 e5 c5 Nf3",
            "e4 c6 d4 d5 exd5 cxd5 c4",
        ),
        (
            "d4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 d6",
            "d4 d5 c4 e5 dxe5 d4 Nf3 Nc6 g3 Nge7",
            "d4 d5 Nf3 Nf6 c4 dxc4",
            "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4",
            "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 b5",
            "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6",
        ),
    ),
    Style(
        "chat-noir",
        "Le Chat noir",
        1500,
        Bot(1500, ""),
        "Sort son fou en g5 dès le deuxième coup, et laisse ton centre avancer pour mieux le casser.",
        (
            "d4 Nf6 Bg5 e6 e4 h6 Bxf6 Qxf6 Nf3",
            "d4 Nf6 Bg5 Ne4 Bf4 d5 e3",
            "d4 Nf6 Bg5 d5 Bxf6 exf6 e3",
            "d4 Nf6 Bg5 g6 Bxf6 exf6 e3",
            "d4 d5 Bg5 h6 Bh4 c6 e3",
            "d4 d5 Bg5 Nf6 Bxf6 exf6 e3",
        ),
        (
            "e4 g6 d4 Bg7 Nc3 c6 Nf3 d5",
            "e4 g6 d4 Bg7 Nf3 d6 Nc3 a6",
            "e4 g6 d4 Bg7 c4 d6 Nc3 Nc6",
            "d4 g6 c4 Bg7 Nc3 c5 d5 Bxc3+ bxc3 f5",
            "d4 g6 e4 Bg7",
            "d4 g6 Nf3 Bg7",
            "c4 g6",
            "Nf3 g6",
        ),
    ),
)


def play_style(
    engine: chess.engine.SimpleEngine,
    board: chess.Board,
    style: Style,
    repertoire: dict[str, list[str]],
    rng: random.Random,
) -> chess.Move:
    known = repertoire.get(position_key(board))
    if known:
        return chess.Move.from_uci(rng.choice(known))
    wanted = style.setup.get("white" if board.turn else "black", ())
    legal = {m.uci() for m in board.legal_moves}
    if board.ply() < SETUP_MAX_PLY and any(u in legal for u in wanted):
        engine.configure({"UCI_LimitStrength": False})
        infos = engine.analyse(board, chess.engine.Limit(depth=SETUP_DEPTH), multipv=len(legal))
        score = {i["pv"][0].uci(): i["score"].pov(board.turn).score(mate_score=100_000) for i in infos if i.get("pv")}
        best = max(score.values())
        for uci in wanted:
            if uci in score and best - score[uci] <= SETUP_MARGIN:
                return chess.Move.from_uci(uci)
    return choose(engine, board, style.engine, rng)


# --- mesure de la force -------------------------------------------------------------------------------------------


def play_batch(args: tuple[str, int, int]) -> tuple[str, list[float]]:
    """Parties contre l'adversaire classique de même réglage, dont l'Elo est connu (D-019)."""
    style_id, n, seed = args
    style = next(s for s in STYLES if s.id == style_id)
    repertoire, rng, scores = book(style), random.Random(seed), []
    binary = default_binary()
    assert binary, "Stockfish introuvable"
    with chess.engine.SimpleEngine.popen_uci(binary) as engine:
        engine.configure({"Threads": 1, "Hash": 16})
        for k in range(n):
            board, mine = chess.Board(), k % 2 == 0
            while not board.is_game_over(claim_draw=True) and board.ply() < MAX_PLIES:
                if board.turn == mine:
                    board.push(play_style(engine, board, style, repertoire, rng))
                else:
                    board.push(choose(engine, board, style.engine, rng))
            outcome = board.outcome(claim_draw=True)
            scores.append(0.5 if outcome is None or outcome.winner is None else float(outcome.winner == mine))
    return style_id, scores


def gap(scores: Iterable[float]) -> tuple[int, int]:
    """Écart d'Elo avec l'adversaire de référence, et marge à 95 %."""
    s = list(scores)
    mean = sum(s) / len(s)
    deviation = math.sqrt(sum((x - mean) ** 2 for x in s)) / len(s)
    slope = 400 / math.log(10) / (mean * (1 - mean))
    return round(-400 * math.log10(1 / mean - 1)), round(1.96 * deviation * slope)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Mesure la force des adversaires au répertoire inhabituel.")
    p.add_argument("--games", type=int, default=200)
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--only", nargs="*", default=[s.id for s in STYLES])
    a = p.parse_args(argv)
    chunk = 10
    jobs = [(sid, chunk, 1000 * i + 7) for i in range(a.games // chunk) for sid in a.only]
    results: dict[str, list[float]] = {}
    with ProcessPoolExecutor(a.workers) as pool:
        for sid, scores in pool.map(play_batch, jobs):
            results.setdefault(sid, []).extend(scores)
    for style in (s for s in STYLES if s.id in results):
        diff, margin = gap(results[style.id])
        print(f"{style.id:>14} : {style.engine.elo} {diff:+} ± {margin} ({len(results[style.id])} parties)", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
