"""Vérifie les ouvertures et calcule ce que l'appli affiche à leur sujet (D-021).

``python -m chesscoach.learn.openings_facts --games 100 --workers 4`` écrit ``openings_facts.json`` :

- l'éval de Stockfish en sortie d'ouverture, et à la fin de chaque ligne de gambit ;
- le résultat de parties simulées depuis cette position entre deux adversaires calibrés à 1000 (D-019) ;
- des exercices tirés de ces parties : les occasions typiques de l'ouverture, avec une seule bonne réponse.

``--check`` contrôle seulement les coups : ceux que l'élève doit jouer ne doivent rien gâcher.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import chess
import chess.engine

from chesscoach.engine.stockfish import default_binary
from chesscoach.learn.openings import ALL, Line, Opening
from chesscoach.play.bots import by_elo, choose
from chesscoach.play.styles import STYLES

FACTS = Path(__file__).with_name("openings_facts.json")
LEVEL = 1000  # Elo des deux adversaires simulés
CHECK_DEPTH, EVAL_DEPTH = 17, 20
SLIP = 60  # perte tolérée pour un coup conseillé, en centipions
MISTAKE = 40  # un coup annoncé comme une erreur doit coûter au moins cela, sinon ce n'en est pas une
GAMBIT_PRICE = 140  # un gambit coûte forcément quelque chose : au plus cela, coup par coup
WINDOW = 24  # demi-coups après l'ouverture où l'on cherche des exercices
PER_OPENING = 4
MATE = 100_000


def position(moves: str, board: chess.Board | None = None) -> chess.Board:
    board = board.copy() if board else chess.Board()
    for san in moves.split():
        board.push_san(san)
    return board


def _score(info: chess.engine.InfoDict, color: chess.Color) -> int:
    score = info["score"].pov(color).score(mate_score=MATE)
    assert score is not None
    return score


def _value(engine: chess.engine.SimpleEngine, board: chess.Board, depth: int) -> int:
    """Éval du point de vue du joueur au trait."""
    if board.is_checkmate():
        return -MATE
    if board.is_game_over():
        return 0
    return _score(engine.analyse(board, chess.engine.Limit(depth=depth)), board.turn)


def losses(engine: chess.engine.SimpleEngine, start: chess.Board, moves: str) -> list[int]:
    board, out = start.copy(), []
    before = _value(engine, board, CHECK_DEPTH)
    for san in moves.split():
        board.push_san(san)
        after = _value(engine, board, CHECK_DEPTH)
        out.append(before + after)  # « after » est vu par l'autre camp
        before = after
    return out


def check(opening: Opening) -> list[str]:
    """Coups suspects : conseillés mais perdants, ou annoncés fautifs alors qu'ils ne le sont pas."""
    problems = []
    with _engine() as engine:

        def walk(name: str, start: chess.Board, moves: str, side: str, mistakes: tuple[int, ...] = ()) -> None:
            pupil = side == "white"
            for i, loss in enumerate(losses(engine, start, moves), start=1):
                mine = (start.turn == (i % 2 == 1)) == pupil
                limit = GAMBIT_PRICE if opening.gambit else SLIP
                if i in mistakes and mine:
                    problems.append(f"{opening.id} / {name} : le coup {i} est à l'élève, il ne peut pas être fautif")
                if mine and loss > limit:
                    problems.append(f"{opening.id} / {name} : {moves.split()[i - 1]} (demi-coup {i}) perd {loss}")

        walk("ligne", chess.Board(), opening.main.moves, opening.side)
        after = position(opening.main.moves)
        for plan in opening.plans:
            walk(plan.title, after, plan.moves, opening.side)
        for line in opening.extra:
            walk(line.title, chess.Board(), line.moves, line.side or opening.side, line.mistakes)
            if line.mistakes:
                costs = losses(engine, chess.Board(), line.moves)
                if max(costs[i - 1] for i in line.mistakes) < MISTAKE and "piège" in line.title:
                    problems.append(f"{opening.id} / {line.title} : aucune erreur nette de l'adversaire")
    return problems


def check_book() -> list[str]:
    """Répertoire des adversaires inhabituels : leurs coups doivent rester jouables."""
    problems, seen = [], set()
    with _engine() as engine:
        for style in STYLES:
            for color, lines in ((True, style.white), (False, style.black)):
                for line in lines:
                    for i, loss in enumerate(losses(engine, chess.Board(), line), start=1):
                        prefix = " ".join(line.split()[:i])
                        if (i % 2 == 1) == color and loss > GAMBIT_PRICE and prefix not in seen:
                            problems.append(f"{style.id} : {prefix} perd {loss}")
                        seen.add(prefix)
    return problems


def _engine() -> chess.engine.SimpleEngine:
    binary = default_binary()
    assert binary, "Stockfish introuvable"
    engine = chess.engine.SimpleEngine.popen_uci(binary)
    engine.configure({"Threads": 1, "Hash": 32})
    return engine


def simulate(engine: chess.engine.SimpleEngine, start: chess.Board, rng: random.Random) -> chess.Board:
    bot, board = by_elo(LEVEL), start.copy()
    while not board.is_game_over(claim_draw=True) and board.ply() < 240:
        board.push(choose(engine, board, bot, rng))
    return board


def exercises(engine: chess.engine.SimpleEngine, start: chess.Board, games: list[chess.Board]) -> list[dict]:
    """Positions où l'élève a le trait et une seule bonne réponse, une par thème d'abord."""
    from chesscoach.app.puzzles import DEPTH, QUICK_DEPTH, _lines, _single_solution, theme_of
    from chesscoach.report.learn import french

    found: dict[str, dict] = {}
    for game in games:
        board = start.copy()
        for move in game.move_stack[start.ply() : start.ply() + WINDOW]:
            if board.turn == start.turn and board.legal_moves.count() >= 4 and board.epd() not in found:
                if _single_solution(_lines(engine, board, QUICK_DEPTH)):
                    lines = _lines(engine, board, DEPTH)
                    if _single_solution(lines):
                        (best, pv), (second, _) = lines
                        found[board.epd()] = {
                            "fen": board.fen(),
                            "line": french(board.variation_san(pv[:5])),
                            "san": board.san(pv[0]),
                            "theme": theme_of(board, pv[0], best, second),
                            "after": board.ply() - start.ply(),
                        }
            board.push(move)
        if len(found) >= 6 * PER_OPENING:
            break
    kept: list[dict] = []
    for fresh_theme in (True, False):
        for p in sorted(found.values(), key=lambda p: p["after"]):
            if (
                len(kept) < PER_OPENING
                and p not in kept
                and (not fresh_theme or p["theme"] not in {k["theme"] for k in kept})
            ):
                kept.append(p)
    return sorted(kept, key=lambda p: p["after"])


def facts(args: tuple[str, int]) -> tuple[str, dict]:
    opening_id, n = args
    opening = next(o for o in ALL if o.id == opening_id)
    pupil = opening.side == "white"
    start = position(opening.main.moves)
    with _engine() as engine:

        def final(line: Line) -> int:
            board = position(line.moves)
            sign = 1 if board.turn == ((line.side or opening.side) == "white") else -1
            return max(-1000, min(1000, sign * _value(engine, board, EVAL_DEPTH)))

        rng = random.Random(opening_id)
        games = [simulate(engine, start, rng) for _ in range(n)]
        winners = [o.winner if (o := g.outcome(claim_draw=True)) else None for g in games]
        return opening_id, {
            "eval": final(opening.main),
            "ends": [final(line) for line in opening.extra],
            "games": n,
            "wins": sum(w == pupil for w in winners),
            "draws": sum(w is None for w in winners),
            "exercises": exercises(engine, start, games),
        }


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Vérifie les ouvertures et calcule leurs chiffres.")
    p.add_argument("--check", action="store_true")
    p.add_argument("--games", type=int, default=100)
    p.add_argument("--workers", type=int, default=4)
    a = p.parse_args(argv)
    with ProcessPoolExecutor(a.workers) as pool:
        if a.check:
            book = pool.submit(check_book)
            problems = [x for batch in pool.map(check, ALL) for x in batch] + book.result()
            print("\n".join(problems) or "tout est jouable")
            return 1 if problems else 0
        out = {}
        for opening_id, data in pool.map(facts, [(o.id, a.games) for o in ALL]):
            out[opening_id] = data
            print(opening_id, data["eval"], f"{data['wins']} V {data['draws']} N", len(data["exercises"]), flush=True)
    FACTS.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
