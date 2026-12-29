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
from chesscoach.learn import notation, strategy, tartakover
from chesscoach.learn.curriculum import LESSONS, SPARRINGS, STAGES
from chesscoach.learn.endgames import ENDGAMES, FAMILIES
from chesscoach.learn.model import Exercise
from chesscoach.learn.openings import ALL, Line, Opening
from chesscoach.learn.openings_facts import FACTS, LEVEL, position
from chesscoach.learn.path import MASTERY
from chesscoach.memory.fsrs import Card, review
from chesscoach.play.bots import BOTS, SOFT_CLAMP, SOFT_DEPTH
from chesscoach.play.rating import estimate
from chesscoach.play.styles import SETUP_DEPTH, SETUP_MARGIN, SETUP_MAX_PLY, STYLES, book, position_key
from chesscoach.report.board import BOARD_JS, legal_moves, piece_symbols
from chesscoach.report.learn import START_LEVELS, _code, exercise_payload, french, game_payload, line_steps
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
        "setup": {"depth": SETUP_DEPTH, "margin": SETUP_MARGIN, "maxPly": SETUP_MAX_PLY},
        "styles": [
            {
                "id": s.id,
                "name": s.name,
                "elo": s.elo,
                "brief": s.brief,
                "engine": {"elo": s.engine.elo, "temperature": s.engine.temperature},
                "book": book(s),
                "setup": {color: list(moves) for color, moves in s.setup.items()},
            }
            for s in STYLES
        ],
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


THEME_HINTS = {
    "free": "Une pièce est mal défendue.",
    "fork": "Un coup attaque deux cibles à la fois.",
    "defend": "Ton adversaire menace quelque chose. Trouve la parade.",
    "quiet": "Pas d'échec ni de prise : cherche un coup calme et fort.",
    "forcing": "Regarde les échecs et les prises.",
    "endgame": "Peu de pièces : sois précis.",
}


def compare(board: chess.Board, us: chess.Color) -> list[list]:
    """Ce qui se compte dans une position : [critère, élève, adversaire]. Aucun jugement, que des calculs."""

    def developed(c: chess.Color) -> int:
        home = chess.BB_RANK_1 if c else chess.BB_RANK_8
        minor = board.pieces_mask(chess.KNIGHT, c) | board.pieces_mask(chess.BISHOP, c)
        return chess.popcount(minor & ~home)

    def center(c: chess.Color) -> int:
        return chess.popcount(board.pieces_mask(chess.PAWN, c) & chess.BB_CENTER)

    def space(c: chess.Color) -> int:
        half = range(32, 64) if c else range(0, 32)
        return sum(board.is_attacked_by(c, sq) for sq in half)

    def files(c: chess.Color) -> int:
        pawns = board.pieces_mask(chess.PAWN, c)
        return sum(not pawns & f for f in chess.BB_FILES)

    def castled(c: chess.Color) -> str:
        king = board.king(c)
        assert king is not None
        away = chess.square_file(king) in (1, 2, 6) and chess.square_rank(king) == (0 if c else 7)
        return "oui" if away else "pas encore"

    rows = (
        ("Pions", lambda c: len(board.pieces(chess.PAWN, c))),
        ("Cavaliers et fous sortis", developed),
        ("Roi roqué", castled),
        ("Pions au centre (d4, e4, d5, e5)", center),
        ("Cases contrôlées chez l'autre", space),
        ("Colonnes sans pion à soi, pour les tours", files),
    )
    return [[label, count(us), count(not us)] for label, count in rows]


def _line(line: Line, side: str) -> dict:
    side = line.side or side
    steps, final = line_steps(line.moves, side == "white", line.notes)
    return {
        "title": line.title,
        "guess": True,
        "prompt": "Quel est le coup de la ligne ?",
        "explain": line.end,
        "line": "",
        "steps": steps,
        "final": final,
        "flip": side == "black",
    }


def _plan(start: chess.Board, title: str, text: str, moves: str) -> dict:
    board, codes = start.copy(), []
    for san in moves.split():
        move = board.parse_san(san)
        codes.append(next(c for c in legal_moves(board) if c[:-1] == move.uci()))
        board.push(move)
    line = french(start.variation_san(board.move_stack[start.ply() :]))
    return {"title": title, "text": text, "moves": codes, "line": line}


def _opening(o: Opening, facts: dict) -> dict:
    start = position(o.main.moves)
    items = [
        exercise_payload(
            Exercise(
                x["fen"],
                THEME_HINTS.get(x["theme"], "Un mat est possible."),
                x["san"],
                f"La solution : {french(x['san'])}. Une occasion typique de cette ouverture.",
            )
        )
        | {"line": x["line"]}
        for x in facts["exercises"]
    ]
    return {
        "id": o.id,
        "name": o.name,
        "side": o.side,
        "gambit": o.gambit,
        "summary": o.summary,
        "idea": list(o.idea),
        "suits": o.suits,
        "pros": list(o.pros),
        "cons": list(o.cons),
        "fen": start.fen(),
        "eval": facts["eval"],
        "compare": compare(start, o.side == "white"),
        "simulated": {k: facts[k] for k in ("games", "wins", "draws")},
        "lines": [_line(o.main, o.side), *(_line(x, o.side) for x in o.extra)],
        "ends": [facts["eval"], *facts["ends"]],
        "plans": [_plan(start, p.title, p.text, p.moves) for p in o.plans],
        "exercises": items,
    }


def openings() -> dict:
    facts = json.loads(FACTS.read_text(encoding="utf-8"))
    return {"level": LEVEL, "openings": [_opening(o, facts[o.id]) for o in ALL]}


PIECE_NAMES = {
    chess.PAWN: "un pion",
    chess.KNIGHT: "un cavalier",
    chess.BISHOP: "un fou",
    chess.ROOK: "une tour",
    chess.QUEEN: "une dame",
    chess.KING: "un roi",
}


def _contents(board: chess.Board, square: str) -> str:
    """« un pion noir », « une tour blanche » ou « rien »."""
    piece = board.piece_at(chess.parse_square(square))
    if piece is None:
        return "rien"
    feminine = piece.piece_type in (chess.ROOK, chess.QUEEN)
    color = ("blanche" if feminine else "blanc") if piece.color else ("noire" if feminine else "noir")
    return f"{PIECE_NAMES[piece.piece_type]} {color}"


def _choices(answer: str, others: list[str]) -> dict:
    """La bonne réponse n'est pas toujours à la même place, mais le fichier généré ne change pas d'une fois à l'autre."""
    choices = sorted([answer, *others], key=lambda text: hashlib.sha256(f"{answer}/{text}".encode()).digest())
    return {"choices": choices, "answer": choices.index(answer)}


def _see(item: notation.See) -> dict:
    """Ce qui se trouve sur la case à la fin ; les mauvaises réponses sont d'abord ce qui y est passé avant."""
    start = notation.position(item.start)
    board, passed = start.copy(), [_contents(start, item.square)]
    for san in item.line.split():
        board.push_san(san)
        passed.append(_contents(board, item.square))
    answer = passed[-1]
    likely = [*reversed(passed), "rien", "un cavalier blanc", "un fou noir", "un pion noir", "un pion blanc"]
    others = [text for text in dict.fromkeys(likely) if text != answer][:3]
    line = french(start.variation_san(board.move_stack[start.ply() :]))
    return {
        "kind": "quiz",
        "fen": start.fen(),
        "prompt": f"Après cette suite, qu'y a-t-il en {item.square} ?",
        "text": line,
        **_choices(answer, others),
        "explain": f"En {item.square} : {answer}. Voici la position à la fin de la suite.",
        "final": board.fen(),
        "flip": start.turn == chess.BLACK,
    }


def _notation_item(item: notation.Item) -> dict:
    if isinstance(item, notation.Square):
        return {"kind": "square", "fen": chess.STARTING_FEN, "square": item.square, "flip": item.black}
    if isinstance(item, notation.See):
        return _see(item)
    start = notation.position(item.start)
    if isinstance(item, notation.Quiz):
        fen = start.fen()
        texts = {"prompt": item.prompt, "explain": item.explain, "text": ""}
        return {
            "kind": "quiz",
            "fen": fen,
            "final": fen,
            "flip": False,
            **texts,
            **_choices(item.answer, [*item.others]),
        }
    if isinstance(item, notation.Read):
        moves, notes = item.line.split(), dict(item.notes)
        steps, board = [], start.copy()
        for i, san in enumerate(moves, start=1):
            move = board.parse_san(san)
            number = f"{board.fullmove_number}{'.' if board.turn else '...'}"
            step = {"fen": board.fen(), "move": _code(board, move), "san": board.san(move), "user": True}
            step |= {"legal": legal_moves(board), "accept": [], "label": f"{number} {french(board.san(move))}"}
            steps.append(step | ({"note": notes[i]} if i in notes else {}))
            board.push(move)
        text = french(start.variation_san(board.move_stack[start.ply() :]))
        return {
            "kind": "read",
            "title": item.title,
            "text": text,
            "steps": steps,
            "explain": item.end,
            "final": board.fen(),
        }
    move = start.parse_san(item.san)
    out = {"kind": "play" if isinstance(item, notation.Play) else "name", "fen": start.fen(), "move": move.uci()}
    if isinstance(item, notation.Play) and item.written:
        out |= {"written": item.written, "note": item.note}
    return out


def notation_course() -> list[dict]:
    return [
        {
            "id": x.id,
            "title": x.title,
            "idea": list(x.idea),
            "source": x.source,
            "items": [_notation_item(item) for item in x.items],
        }
        for x in notation.LESSONS
    ]


def _compare(course: strategy.Course, game: str, ply: int, facts: dict[str, dict]) -> dict:
    """Le coup de la partie et celui de Stockfish dans la même position, évals du point de vue de qui joue."""
    board, fact = course.before(game, ply), facts[str(ply)]
    number = f"{board.fullmove_number}{'.' if board.turn else '...'}"

    def side(move: chess.Move, cp: int) -> dict:
        return {"move": move.uci(), "san": f"{number} {french(board.san(move))}", "cp": cp}

    actual = side(course.played(game, ply), fact["cp"])
    return {
        "fen": board.fen(),
        "played": actual,
        "best": side(chess.Move.from_uci(fact["best"]), fact["bestCp"]),
    }


def _guided(course: strategy.Course, item: strategy.Guided, facts: dict[str, dict]) -> dict:
    """Morceau de partie : l'élève trouve les coups annoncés, le reste défile."""
    board, steps = course.before(item.game, item.first), []
    white = next(iter(item.guess)) % 2 == 1
    mine = strategy.compared(item)
    sans = course.games[item.game].moves.split()
    for ply in range(item.first, item.last + 1):
        move = board.parse_san(sans[ply - 1])
        step = {"fen": board.fen(), "move": _code(board, move), "san": board.san(move), "user": ply in item.guess}
        note = item.guess.get(ply) or item.notes.get(ply)
        if step["user"]:
            legal = legal_moves(board)
            step |= {"legal": legal, "accept": [], "near": [c for c in legal if c[:-1] in facts[str(ply)]["near"]]}
        if ply in mine:
            fact = facts[str(ply)]
            if not note and fact["bestCp"] - fact["cp"] > strategy.MAX_LOSS:
                note = "Stockfish préfère ici un autre coup."  # le défilement s'arrête pour montrer la différence
            if note:
                step["compare"] = _compare(course, item.game, ply, facts)
        if note:
            step["note"] = f"{board.fullmove_number}{'.' if board.turn else '…'} {french(step['san'])} : {note}"
        steps.append(step)
        board.push(move)
    return {
        "guess": True,
        "title": item.title,
        "who": course.who(item),
        "prompt": f"Quel coup joue {course.who(item)} ?",
        "explain": item.end,
        "line": course.games[item.game].name,
        "steps": steps,
        "final": board.fen(),
        "flip": not white,
    }


def _strategy_item(course: strategy.Course, item, facts: dict[str, dict]) -> dict:
    if isinstance(item, strategy.Guided):
        return _guided(course, item, facts[item.game])
    payload = exercise_payload(course.exercise(item))
    if isinstance(item, strategy.Find):
        payload["who"] = course.who(item)
        payload["compare"] = [_compare(course, item.game, ply, facts[item.game]) for ply in strategy.compared(item)]
    return payload


def strategy_course(course: strategy.Course = strategy.COURSE) -> list[dict]:
    facts = json.loads(course.facts.read_text(encoding="utf-8"))
    return [
        {
            "id": x.id,
            "title": x.title,
            "idea": list(x.idea),
            "habit": x.habit,
            "book": x.book,
            "source": course.source,
            "items": [_strategy_item(course, item, facts) for item in x.items],
        }
        for x in course.lessons
    ]


def endgames() -> dict:
    return {
        "families": [{"id": id_, "title": title} for id_, title in FAMILIES.items()],
        "endgames": [
            {
                "id": e.id,
                "family": e.family,
                "title": e.title,
                "low": e.low,
                "goal": e.goal,
                "until": e.until,
                "hold": e.hold,
                "brief": e.brief,
                "method": list(e.method),
                "fens": list(e.fens),
            }
            for e in ENDGAMES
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
        "export { $, uciSq, parseFen, applyMove, sanOf, renderBoard, boardInput, squareAt, lastHl, fr, esc };\n"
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


def _style_cases(rng: random.Random) -> list[dict]:
    """Débuts de partie contre chaque adversaire original : la position, et les coups que son répertoire autorise."""
    cases = []
    for style in STYLES:
        known = book(style)
        for lines in (style.white, style.black):
            for line in lines:
                board = position(line)
                if rng.random() < 0.5:  # une position hors répertoire de temps en temps
                    board.push(rng.choice(sorted(board.legal_moves, key=str)))
                history, board = board.move_stack, chess.Board()
                for move in history:
                    cases.append({"style": style.id, "fen": board.fen(), "moves": known.get(position_key(board), [])})
                    board.push(move)
    return cases


def vectors() -> dict:
    rng = random.Random(SEED)
    return {
        "rating": _rating_cases(rng),
        "fsrs": _fsrs_cases(rng),
        "games": _game_cases(rng),
        "styles": _style_cases(rng),
    }


def outputs() -> dict[Path, str]:
    dump = lambda data: json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"  # noqa: E731
    return {
        ROOT / "app" / "generated" / "content.json": dump(content()),
        ROOT / "app" / "generated" / "openings.json": dump(openings()),
        ROOT / "app" / "generated" / "strategy.json": dump(strategy_course()),
        ROOT / "app" / "generated" / "tartakover.json": dump(strategy_course(tartakover.COURSE)),
        ROOT / "app" / "generated" / "endgames.json": dump(endgames()),
        ROOT / "app" / "generated" / "notation.json": dump(notation_course()),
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
