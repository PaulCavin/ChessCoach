"""Vérifie le contenu du parcours avec Stockfish : ``python -m chesscoach.learn.check`` (D-018).

Un exercice « à solution » n'a qu'un bon coup à chaque étape ; un exercice « à consigne » demande un coup précis
(roquer, prendre une colonne) qui doit seulement être bon. Les positions à jouer doivent valoir ce qu'elles annoncent.
"""

from __future__ import annotations

import sys

import chess
import chess.engine

from chesscoach.engine.stockfish import default_binary
from chesscoach.learn.curriculum import LESSONS, SPARRINGS
from chesscoach.learn.model import Exercise

DEPTH = 18
ENDGAME_DEPTH = 26  # finales : le gain est loin, mais il y a peu de coups
GOOD = 60  # un coup accepté perd au plus ce nombre de centipions
WON = 400  # position gagnée : le chiffre exact ne veut plus rien dire
CLEAR = 100  # au-dessus de cet écart, le second coup est nettement moins bon
CAP = 1000  # au-delà, gagner plus ou moins vite ne change pas la réponse


def _score(info: chess.engine.InfoDict, turn: chess.Color) -> int:
    return max(-CAP, min(CAP, info["score"].pov(turn).score(mate_score=100_000)))


def check(engine: chess.engine.SimpleEngine, ex: Exercise) -> tuple[list[str], bool]:
    """(problèmes, solution unique à chaque étape)."""
    board, problems, unique = chess.Board(ex.fen), [], True
    limit = chess.engine.Limit(depth=ENDGAME_DEPTH if len(board.piece_map()) <= 8 else DEPTH)
    for i, sans in enumerate(ex.steps()):
        accepted = [board.parse_san(s) for s in sans]
        move = accepted[0]
        if i % 2 == 0:
            infos = engine.analyse(board, limit, multipv=min(len(accepted) + 1, board.legal_moves.count()))
            best = _score(infos[0], board.turn)
            for m in accepted:
                value = _score(engine.analyse(board, limit, root_moves=[m]), board.turn)
                if best - value > GOOD and value < WON:
                    problems.append(f"{board.san(m)} perd {best - value}")
            others = [_score(x, board.turn) for x in infos if x["pv"][0] not in accepted]
            if others and best - max(others) < CLEAR:
                board.push(move)
                mate = board.is_checkmate()
                board.pop()
                unique = unique and mate
        board.push(move)
    return problems, unique


def main() -> int:
    failed = False
    binary = default_binary()
    if not binary:
        print("Stockfish introuvable : sh scripts/install_stockfish.sh")
        return 2
    with chess.engine.SimpleEngine.popen_uci(binary) as engine:
        for lesson in LESSONS:
            for n, ex in enumerate(lesson.exercises, start=1):
                problems, unique = check(engine, ex)
                failed |= bool(problems)
                note = "" if unique else "  (à consigne : d'autres coups se valent)"
                print(f"{'ERREUR' if problems else 'ok':6} {lesson.id} {n} {ex.line} {'; '.join(problems)}{note}")
        for sp in SPARRINGS.values():
            board = chess.Board(sp.fen)
            value = _score(engine.analyse(board, chess.engine.Limit(depth=24)), board.turn)
            good = value > 300 if sp.goal == "win" else abs(value) < 60
            failed |= not good
            print(f"{'ok' if good else 'ERREUR':6} {sp.id} {sp.goal} {value}")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
