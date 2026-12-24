"""Génère les fichiers de ``app/generated/`` à partir du code Python (D-020).

``python -m chesscoach.app.build`` : à relancer après tout changement de leçon, d'adversaire ou de règle.

Le contenu n'existe donc qu'une fois, dans ``learn/curriculum.py``. Les vecteurs de ``tests/app/vectors.json``
donnent les réponses de la version Python sur des cas tirés au sort : les tests JavaScript exigent les mêmes.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import shutil
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import chess

from chesscoach.engine.analysis import PositionEval, critical_moments, move_losses
from chesscoach.learn.curriculum import LESSONS, SPARRINGS, STAGES
from chesscoach.learn.path import MASTERY
from chesscoach.memory.fsrs import Card, review
from chesscoach.play.bots import BOTS, SOFT_CLAMP, SOFT_DEPTH
from chesscoach.play.rating import estimate
from chesscoach.report.board import BOARD_JS, piece_symbols
from chesscoach.report.learn import START_LEVELS, exercise_payload, game_payload
from chesscoach.report.play_board import INPUT_JS
from chesscoach.report.render import TAG_LABEL
from chesscoach.taxonomy.classify import MomentContext, classify

ROOT = Path(__file__).resolve().parents[2]
SEED = 20261224


def content() -> dict:
    """Leçons (positions et coups légaux précalculés par python-chess), adversaires, positions à jouer."""
    return {
        "mastery": MASTERY,
        "startLevels": [{"elo": elo, "text": text} for elo, text in START_LEVELS],
        "tagLabels": TAG_LABEL,
        "soft": {"depth": SOFT_DEPTH, "clamp": SOFT_CLAMP},
        "bots": [{"elo": b.elo, "name": b.name, "temperature": b.temperature} for b in BOTS],
        "stages": [{"number": s.number, "title": s.title, "low": s.low, "goal": s.goal} for s in STAGES],
        "sparrings": {
            s.id: {"id": s.id, "title": s.title, "fen": s.fen, "goal": s.goal, "brief": s.brief, "hold": s.hold}
            for s in SPARRINGS.values()
        },
        "lessons": [
            {
                "id": x.id,
                "stage": x.stage,
                "title": x.title,
                "idea": list(x.idea),
                "habit": x.habit,
                "sources": [{"author": s.author, "title": s.title, "url": s.url} for s in x.sources],
                "game": x.game is not None,
                "items": [game_payload(x)] if x.game else [exercise_payload(e) for e in x.exercises],
                "sparrings": list(x.sparrings),
                "tags": [t.value for t in x.tags],
            }
            for x in LESSONS
        ],
    }


def board_module() -> str:
    """L'échiquier de la version Termux, tel quel, en module JavaScript."""
    input_js = "\n".join(line for line in INPUT_JS.splitlines() if not line.startswith("const post="))
    return (
        "// Fichier généré par `python -m chesscoach.app.build` : ne pas modifier à la main.\n"
        f"export const PIECES = {json.dumps(piece_symbols())};\n"
        f"{BOARD_JS.strip()}\n{input_js.strip()}\n"
        "export const setFlip = v => { flip = v; };\nexport const getFlip = () => flip;\n"
        "export { $, uciSq, parseFen, applyMove, sanOf, renderBoard, boardInput, lastHl, fr, esc };\n"
    )


# --- vecteurs de parité -----------------------------------------------------------------------------------------


def _rating_cases(rng: random.Random) -> list[dict]:
    out = []
    for n in (0, 1, 2, 4, 5, 9, 20, 45):
        for start in (450, 800, 1600):
            games = [[rng.choice(BOTS).elo, rng.choice(("win", "draw", "loss"))] for _ in range(n)]
            e = estimate([(o, r) for o, r in games], start)
            out.append({"start": start, "games": games, "elo": e.elo, "low": e.low, "high": e.high})
    return out


def _fsrs_cases(rng: random.Random) -> list[dict]:
    out = []
    for _ in range(40):
        now = datetime(2026, 1, 1, 8, tzinfo=UTC)
        card: Card | None = None
        steps = []
        for _ in range(rng.randint(1, 8)):
            now += timedelta(seconds=rng.randint(60, 40 * 86400))
            grade = rng.randint(1, 4)
            card = review(card, grade, now)
            assert card.due is not None
            steps.append(
                {
                    "ts": int(now.timestamp() * 1000),
                    "grade": grade,
                    "stability": card.stability,
                    "difficulty": card.difficulty,
                    "due": int(card.due.timestamp() * 1000),
                    "state": card.state,
                }
            )
        out.append({"steps": steps})
    return out


def _random_eval(board: chess.Board, rng: random.Random) -> PositionEval:
    """Éval plausible sans moteur : la classification ne dépend que de ces champs, pas de leur justesse."""
    if board.is_game_over():
        outcome = board.outcome()
        winner = outcome.winner if outcome else None
        score = None if winner is not None else 0
        return PositionEval(board.fen(), score, None, 12, None, "", terminal_winner=winner)
    moves = list(board.legal_moves)
    captures = [m for m in moves if board.is_capture(m) or board.gives_check(m)]
    best = rng.choice(captures if captures and rng.random() < 0.6 else moves)
    mate = rng.choice((-3, -1, 1, 2, 4)) if rng.random() < 0.08 else None
    return PositionEval(board.fen(), None if mate else rng.randint(-900, 900), mate, 12, best.uci(), "")


def _eval_json(e: PositionEval) -> dict:
    return {"cp": e.score_cp, "mate": e.mate_in, "best": e.best_move, "winner": e.terminal_winner}


def _game_cases(rng: random.Random) -> list[dict]:
    """Parties au hasard, avec évals au hasard : pertes, moments critiques et type d'erreur de chaque coup."""
    out = []
    for k in range(24):
        board = chess.Board()
        boards, moves, sans = [board.copy()], [], []
        while not board.is_game_over() and board.ply() < 110:
            legal = list(board.legal_moves)
            captures = [m for m in legal if board.is_capture(m)]
            move = rng.choice(captures if captures and rng.random() < 0.35 else legal)
            sans.append(board.san(move))
            moves.append(move)
            board.push(move)
            boards.append(board.copy())
        evals = [_random_eval(b, rng) for b in boards]
        color = "white" if k % 2 == 0 else "black"
        losses = move_losses(evals, sans)
        tags = [
            classify(MomentContext(boards[i], m, evals[i], evals[i + 1], None)).primary.value
            for i, m in enumerate(moves)
        ]
        out.append(
            {
                "color": color,
                "moves": [m.uci() for m in moves],
                "sans": sans,
                "evals": [_eval_json(e) for e in evals],
                "losses": [m.loss for m in losses],
                "critical": [c.move.ply for c in critical_moments(losses, color)],
                "tags": tags,
            }
        )
    return out


def vectors() -> dict:
    rng = random.Random(SEED)
    return {"rating": _rating_cases(rng), "fsrs": _fsrs_cases(rng), "games": _game_cases(rng)}


def outputs() -> dict[Path, str]:
    dump = lambda data: json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"  # noqa: E731
    return {
        ROOT / "app" / "generated" / "content.json": dump(content()),
        ROOT / "app" / "generated" / "board.js": board_module(),
        ROOT / "tests" / "app" / "vectors.json": dump(vectors()),
    }


def site(out: Path) -> None:
    """Copie ``app/`` prête à mettre en ligne : le service worker reçoit la liste des fichiers et une version."""
    app = ROOT / "app"
    shutil.copytree(app, out)
    files = sorted(f.relative_to(app).as_posix() for f in app.rglob("*") if f.is_file() and f.name != "sw.js")
    digest = hashlib.sha256()
    for name in (*files, "sw.js"):
        digest.update(name.encode() + b"\0" + (app / name).read_bytes())
    worker = (app / "sw.js").read_text(encoding="utf-8")
    for old, new in (
        ('const VERSION = "dev";', f'const VERSION = "{digest.hexdigest()[:12]}";'),
        ("const FILES = [];", f"const FILES = {json.dumps(['./', *files])};"),
    ):
        assert old in worker, f"sw.js a changé : {old}"
        worker = worker.replace(old, new)
    (out / "sw.js").write_text(worker, encoding="utf-8")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Exporte leçons, échiquier et vecteurs de test pour l'appli autonome.")
    p.add_argument("--check", action="store_true", help="ne rien écrire : échoue si un fichier n'est pas à jour")
    p.add_argument("--site", type=Path, metavar="DOSSIER", help="créer le site à publier dans ce nouveau dossier")
    a = p.parse_args(argv)
    if a.site:
        site(a.site)
        return 0
    stale = [f for f, text in outputs().items() if not f.exists() or f.read_text(encoding="utf-8") != text]
    if a.check:
        for f in stale:
            print(f"pas à jour : {f.relative_to(ROOT)} (python -m chesscoach.app.build)")
        return 1 if stale else 0
    for f, text in outputs().items():
        if f not in stale:
            continue
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(text, encoding="utf-8")
        print(f"écrit : {f.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
