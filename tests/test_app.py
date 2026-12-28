"""Appli autonome (D-020) : fichiers générés à jour, site complet, exercices de tactique cohérents."""

import json
import re

import chess
import pytest

from chesscoach.app import build
from chesscoach.app.puzzles import QUOTAS, select, theme_of
from chesscoach.learn import notation, strategy, tartakover
from chesscoach.learn.curriculum import SPARRINGS
from chesscoach.learn.endgames import ENDGAMES, FAMILIES, UNTIL
from chesscoach.learn.openings import ALL, GAMBITS, OPENINGS
from chesscoach.learn.openings_facts import FACTS, position
from chesscoach.play.styles import STYLES, book

APP = build.ROOT / "app"
PUZZLES = json.loads((APP / "data" / "puzzles.json").read_text(encoding="utf-8"))


def test_generated_files_are_up_to_date():
    stale = [f.name for f, text in build.outputs().items() if f.read_text(encoding="utf-8") != text]
    assert not stale, "relancer python -m chesscoach.app.build"


def test_site_lists_every_file_for_offline_use(tmp_path):
    out = tmp_path / "site"
    build.site(out)
    worker = (out / "sw.js").read_text(encoding="utf-8")
    listed = set(json.loads(re.search(r"const FILES = (\[.*\]);", worker).group(1)))
    present = {f.relative_to(out).as_posix() for f in out.rglob("*") if f.is_file()}
    assert listed == present - {"sw.js"} | {"./"}
    assert 'VERSION = "dev"' not in worker
    # Adresses relatives partout : le site est publié dans un sous-dossier.
    manifest = json.loads((out / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert all((out / icon["src"]).is_file() for icon in manifest["icons"])
    for ref in re.findall(r'(?:href|src)="([^"#]+)"', (out / "index.html").read_text(encoding="utf-8")):
        assert (out / ref).is_file(), ref


def test_puzzles_are_legal_and_varied():
    assert len({p["id"] for p in PUZZLES}) == len(PUZZLES)
    assert {p["theme"] for p in PUZZLES} == set(QUOTAS)
    for p in PUZZLES:
        board = chess.Board(p["fen"])
        assert board.is_valid()
        move = chess.Move.from_uci(p["best"])
        assert move in board.legal_moves
        assert p["level"] == QUOTAS[p["theme"]][1]
        if p["theme"] == "mate1":
            board.push(move)
            assert board.is_checkmate()


@pytest.mark.parametrize(
    ("fen", "san", "best", "second", "theme"),
    [
        ("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "Ra8", 99_999, 500, "mate1"),
        ("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "Ra8", 99_995, 500, "endgame"),  # mat en 5 : trop long pour un thème
        ("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", "Nc7", 500, 0, "fork"),
        ("4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1", "Nxd5", 500, -300, "free"),
    ],
)
def test_theme(fen, san, best, second, theme):
    board = chess.Board(fen)
    assert theme_of(board, board.parse_san(san), best, second) == theme


def test_selection_respects_quotas_and_removes_duplicates():
    quota = QUOTAS["mate1"][0]
    found = [{"id": f"{i:04}", "theme": "mate1"} for i in range(quota + 5)]
    kept = select(found + found)
    assert len(kept) == quota == len({p["id"] for p in kept})


def test_openings_are_complete():
    facts = json.loads(FACTS.read_text(encoding="utf-8"))
    assert list(facts) == [o.id for o in ALL], "relancer python -m chesscoach.learn.openings_facts"
    assert len({o.id for o in ALL}) == len(ALL)
    assert {o.side for o in OPENINGS} == {o.side for o in GAMBITS} == {"white", "black"}
    for o in ALL:
        board = position(o.main.moves)
        assert board.turn == (o.side == "white"), f"{o.id} : l'élève doit avoir le trait en milieu de partie"
        assert o.pros and o.cons and o.plans
        assert len(facts[o.id]["ends"]) == len(o.extra)
        assert facts[o.id]["wins"] + facts[o.id]["draws"] <= facts[o.id]["games"]
        for line in (o.main, *o.extra):
            assert set(line.notes) <= set(range(1, len(line.moves.split()) + 1))
        for x in facts[o.id]["exercises"]:
            exercise = chess.Board(x["fen"])
            assert exercise.turn == board.turn
            exercise.parse_san(x["san"])


def test_gambits_teach_a_trap_and_a_defence():
    for o in GAMBITS:
        assert o.gambit and len(o.extra) >= 2, o.id
        assert any(line.side and line.side != o.side for line in o.extra), f"{o.id} : pas de défense à jouer"


def test_compare_counts_both_sides():
    board = chess.Board()
    for san in "e4 e5 Nf3 Nc6 Bc4 Bc5 O-O".split():
        board.push_san(san)
    rows = {label: values for label, *values in build.compare(board, chess.WHITE)}
    assert rows["Pions"] == [8, 8]
    assert rows["Cavaliers et fous sortis"] == [2, 2]
    assert rows["Roi roqué"] == ["oui", "pas encore"]
    assert rows["Pions au centre (d4, e4, d5, e5)"] == [1, 1]
    assert list(rows.values()) == [v[::-1] for v in (r[1:] for r in build.compare(board, chess.BLACK))]


def test_styles_cover_800_to_1500_and_start_differently():
    elos = [s.elo for s in STYLES]
    assert elos == sorted(elos) and min(elos) >= 750 and max(elos) <= 1550
    first = {move for s in STYLES for move in book(s).get("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq", [])}
    assert first - {"e2e4", "d2d4", "c2c4", "g1f3"}


def test_notation_course_writes_moves_exactly():
    """« Cbd6 » n'a de sens que si l'autre cavalier peut y aller, « + » que s'il y a échec : le SAN doit être exact."""
    assert len({x.id for x in notation.LESSONS}) == len(notation.LESSONS)
    for lesson in notation.LESSONS:
        for item in lesson.items:
            if isinstance(item, notation.Square):
                chess.parse_square(item.square)
                continue
            board = notation.position(item.start)
            assert board.is_valid(), lesson.id
            line = getattr(item, "line", "") or getattr(item, "san", "")
            for san in line.split():
                move = board.parse_san(san)
                assert board.san(move) == san, f"{lesson.id} : {san}"
                board.push(move)


def test_reading_without_moving_offers_the_right_answer():
    items = [i for x in build.notation_course() for i in x["items"] if i["kind"] == "quiz"]
    seen = {i["text"]: i["choices"][i["answer"]] for i in items if i["text"]}
    assert seen["3. Fb5 a6 4. Fxc6"] == "un fou blanc"
    assert seen["5. Cxe5 Fxd1 6. Fxf7+ Re7"] == "un fou noir"
    assert all(len(set(i["choices"])) == 4 for i in items)


@pytest.mark.parametrize("module", [strategy, tartakover])
def test_strategy_games_are_exact_and_measured(module):
    course = module.COURSE
    facts = json.loads(course.facts.read_text(encoding="utf-8"))
    for game in course.games.values():
        board = chess.Board()
        for san in game.moves.split():
            move = board.parse_san(san)
            assert board.san(move) == san, f"{game.name} : {san}"
            board.push(move)
    used = set()
    for lesson in course.lessons:
        for item in lesson.items:
            if isinstance(item, strategy.Guided):
                assert set(item.guess) | set(item.notes) <= set(range(item.first, item.last + 1))
                assert len({ply % 2 for ply in item.guess}) == 1, "l'élève joue un seul camp"
                assert not set(item.guess) & set(item.notes)
                assert set(item.guess) <= set(strategy.compared(item))
            used |= {(getattr(item, "game", ""), str(ply)) for ply in strategy.compared(item)}
    assert used == {(game, ply) for game, plies in facts.items() for ply in plies}, (
        f"relancer python -m {module.__name__}"
    )


def test_strategy_shows_both_moves():
    lessons = {x["id"]: x["items"] for x in build.strategy_course()}
    better = lessons["toutes-les-pieces"][1]["compare"][0]
    assert (better["played"]["san"], better["best"]["san"]) == ("19. exf5", "19. Tad1")
    assert better["best"]["cp"] > better["played"]["cp"] + 200
    book = [x["items"] for x in build.strategy_course(tartakover.COURSE)]
    for items in (*lessons.values(), *book):
        for item in items:
            for c in [s["compare"] for s in item["steps"] if "compare" in s] + item.get("compare", []):
                assert c["best"]["cp"] >= c["played"]["cp"]
                assert (c["best"]["cp"] == c["played"]["cp"]) or c["best"]["move"] != c["played"]["move"]
            if item.get("guess"):
                assert all("compare" in s for s in item["steps"] if s["user"]), "chaque coup trouvé est comparé"


def test_tartakover_lessons_name_their_player_and_their_source():
    lessons = {x["id"]: x for x in build.strategy_course(tartakover.COURSE)}
    assert all(x["book"] for x in lessons.values()), "dire ce qui vient du livre, ou que rien n'a été vérifié"
    assert lessons["gambit"]["items"][0]["prompt"] == "Quel coup joue Kesten ?"
    assert lessons["plan"]["items"][0]["who"] == "Tartakover" and lessons["plan"]["items"][0]["flip"]


def test_endgames_are_playable_and_match_the_lessons():
    assert len({e.id for e in ENDGAMES}) == len(ENDGAMES)
    assert {e.family for e in ENDGAMES} == set(FAMILIES)
    for e in ENDGAMES:
        assert e.goal in ("win", "draw") and e.until in UNTIL and e.method
        assert len(set(e.fens)) == len(e.fens) >= 2, e.id
        boards = e.boards()
        for board in boards:
            assert board.is_valid() and not board.is_game_over(), f"{e.id} {board.fen()}"
            assert len(board.piece_map()) <= 16
        if e.id in SPARRINGS:  # même position dans la leçon : les résultats comptent pour les deux
            assert SPARRINGS[e.id].goal == e.goal
            assert SPARRINGS[e.id].fen in [b.fen() for b in boards]
