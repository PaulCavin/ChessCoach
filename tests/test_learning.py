"""Parcours et parties contre le coach (D-018, D-019)."""

from __future__ import annotations

import json
import random
import sqlite3
import threading
import urllib.error
import urllib.request
from contextlib import closing
from datetime import UTC, datetime, timedelta

import chess
import pytest

from chesscoach.cli.serve import App, serve
from chesscoach.engine.analysis import PositionEval
from chesscoach.engine.stockfish import default_binary
from chesscoach.learn import store
from chesscoach.learn.curriculum import LESSONS, SPARRINGS, STAGES
from chesscoach.learn.path import current_estimate, lesson_states, lessons_for_tag, next_lesson, stage_for
from chesscoach.play.bots import BOTS, closest, soft_choice
from chesscoach.play.rating import estimate
from chesscoach.play.session import EngineMissing, PlayService, analyse
from chesscoach.report.learn import exercise_payload, game_payload, lesson_page
from chesscoach.taxonomy.tags import Tag

needs_engine = pytest.mark.skipif(default_binary() is None, reason="Stockfish absent")


# --- contenu --------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("lesson", LESSONS, ids=lambda x: x.id)
def test_every_lesson_is_playable(lesson):
    assert lesson.exercises or lesson.game
    assert lesson.sources and all(s.url.startswith("https://www.youtube.com/") for s in lesson.sources)
    assert all(s in SPARRINGS for s in lesson.sparrings)
    for ex in lesson.exercises:
        assert chess.Board(ex.fen).is_valid()
        steps = exercise_payload(ex)["steps"]  # lève une erreur si un coup est illégal
        assert steps[0]["user"]
        for step in (s for s in steps if s["user"]):
            assert step["move"] in step["legal"] and set(step["accept"]) <= set(step["legal"])
        if ex.line.endswith("#"):
            board = chess.Board(steps[-1]["fen"])
            board.push_uci(steps[-1]["move"][:-1])
            assert board.is_checkmate()
    if lesson.game:
        steps = game_payload(lesson)["steps"]
        assert sum(s["user"] for s in steps) == len(lesson.game.guess)
        assert len({p % 2 for p in lesson.game.guess}) == 1, "on devine les coups d'un seul camp"
        assert max((*lesson.game.guess, *lesson.game.notes)) <= len(steps)
    assert "<script>" in lesson_page(lesson, 0.8)


def test_curriculum_covers_every_stage_and_tag():
    ids = [x.id for x in LESSONS]
    assert len(ids) == len(set(ids))
    assert {x.stage for x in LESSONS} == {s.number for s in STAGES}
    missing = {t for t in Tag} - {t for x in LESSONS for t in x.tags}
    assert missing <= {Tag.TIME_PRESSURE}  # pas de pendule contre le coach


@pytest.mark.parametrize("sparring", SPARRINGS.values(), ids=lambda s: s.id)
def test_sparring_positions_belong_to_a_lesson(sparring):
    assert chess.Board(sparring.fen).is_valid()
    assert any(sparring.id in x.sparrings for x in LESSONS)


def test_any_mate_is_accepted():
    ex = next(x for x in LESSONS if x.id == "attaque").exercises[2]
    last = exercise_payload(ex)["steps"][-1]
    board = chess.Board(last["fen"])
    assert last["move"] == "d8d6n"
    assert [board.san(chess.Move.from_uci(c[:-1])) for c in last["accept"]] == ["Be7#"]


# --- Elo ------------------------------------------------------------------------------------------------------


def test_estimate_moves_with_results_and_narrows():
    start = estimate([], 800)
    assert start.elo == 800 and start.games == 0 and start.provisional
    won, lost = estimate([(800, "win")], 800), estimate([(800, "loss")], 800)
    assert lost.elo < 800 < won.elo
    many = estimate([(800, "win"), (800, "loss")] * 10, 800)
    assert not many.provisional
    assert many.high - many.low < won.high - won.low < start.high - start.low
    assert abs(many.elo - 800) <= 30


@pytest.mark.parametrize("true_elo", [700, 1200, 2000])
def test_estimate_recovers_simulated_players(true_elo):
    """Joueur simulé, point de départ faux de plusieurs centaines de points, adversaire conseillé à chaque fois."""
    errors, covered = [], 0
    for seed in range(40):
        rng, games = random.Random(seed), []
        for _ in range(20):
            opponent = closest(estimate(games, 1000).elo).elo
            p = 1 / (1 + 10 ** ((opponent - true_elo) / 400))
            games.append((opponent, "win" if rng.random() < p else "loss"))
        est = estimate(games, 1000)
        errors.append(est.elo - true_elo)
        covered += est.low <= true_elo <= est.high
    assert abs(sum(errors) / len(errors)) < 80
    assert covered >= 30


def test_recent_games_weigh_more():
    old_losses = [(1000, "loss")] * 8 + [(1000, "win")] * 8
    old_wins = [(1000, "win")] * 8 + [(1000, "loss")] * 8
    assert estimate(old_losses, 1000).elo > estimate(old_wins, 1000).elo


def test_bots_are_ordered_and_soft_choice_depends_on_temperature():
    assert [b.elo for b in BOTS] == sorted({b.elo for b in BOTS})
    temps = [b.temperature for b in BOTS if b.temperature]
    assert temps == sorted(temps, reverse=True)
    good, bad = chess.Move.from_uci("e2e4"), chess.Move.from_uci("g2g4")
    scored = [(good, 0), (bad, -300)]

    def blunders(t):
        rng = random.Random(0)
        return sum(soft_choice(scored, t, rng) == bad for _ in range(1000))

    assert blunders(60) < 30 < 300 < blunders(900)


# --- progression ----------------------------------------------------------------------------------------------


def test_path_suggests_level_then_due_reviews():
    conn = store.connect(":memory:")
    states = lesson_states(conn, "u")
    lesson, _ = next_lesson(states, 1150)
    assert lesson.stage == stage_for(1150).number == 3
    store.add_run(conn, "u", lesson.id, 1, 4)
    state = lesson_states(conn, "u")[lesson.id]
    assert not state.mastered and state.due > datetime.now(tz=UTC)
    later = state.due + timedelta(minutes=1)
    assert next_lesson(lesson_states(conn, "u"), 1150, later)[0].id == lesson.id
    store.add_run(conn, "u", lesson.id, 4, 4)
    assert lesson_states(conn, "u")[lesson.id].mastered


def test_lessons_for_tag_prefers_the_players_stage():
    found = lessons_for_tag("missed_mate", 1900)
    assert found[0].stage == 5 and found[-1].stage == 1


# --- parties --------------------------------------------------------------------------------------------------


@pytest.fixture
def learning_db(tmp_path):
    return tmp_path / "learning.sqlite"


@needs_engine
def test_full_game_flow(learning_db):
    service = PlayService(lambda: store.connect(learning_db), random.Random(1))
    try:
        gid = service.new("u", opponent=600, color="black")
        st = service.resume("u", gid)
        assert st["my_turn"] and st["ply"] == 1  # le coach a ouvert avec les blancs
        with pytest.raises(ValueError):
            service.move("u", gid, 1, "a1a8")
        after = service.move("u", gid, 1, "e7e5")
        assert after["ply"] == 3
        assert service.move("u", gid, 1, "e7e5")["ply"] == 3  # double envoi ignoré
        with pytest.raises(ValueError):
            service.move("autre", gid, 3, "d7d5")
        assert service.resign("u", gid)["result"] == "loss"
        assert service.move("u", gid, 3, "d7d5")["ply"] == 3  # partie finie
    finally:
        service.close()
    with closing(store.connect(learning_db)) as conn:
        assert current_estimate(conn, "u").games == 1 and store.open_game(conn, "u") is None


@needs_engine
def test_engine_crash_does_not_lose_the_game(learning_db):
    service = PlayService(lambda: store.connect(learning_db))
    try:
        gid = service.new("u", opponent=1400, color="white")
        service._engine.close()  # Android a tué le processus
        assert service.move("u", gid, 0, "e2e4")["ply"] == 2
    finally:
        service.close()


@needs_engine
def test_sparring_goal_and_no_effect_on_elo(learning_db):
    service = PlayService(lambda: store.connect(learning_db))
    try:
        gid = service.new("u", sparring="mat-deux-tours")
        with closing(store.connect(learning_db)) as conn:
            conn.execute("UPDATE games SET start_fen = '7k/R7/1R6/8/8/8/8/6K1 w - - 0 1' WHERE id = ?", (gid,))
            conn.commit()
        st = service.move("u", gid, 0, "b6b8")
        assert st["result"] == "win" and st["reason"].startswith("objectif atteint")
        with pytest.raises(ValueError):
            service.report("u", gid)
    finally:
        service.close()
    with closing(store.connect(learning_db)) as conn:
        assert store.sparring_done(conn, "u") == {"mat-deux-tours"}
        assert current_estimate(conn, "u").games == 0


def test_missing_engine_is_explained_and_creates_nothing(learning_db, monkeypatch):
    monkeypatch.setattr("chesscoach.play.session.default_binary", lambda: None)
    service = PlayService(lambda: store.connect(learning_db))
    with pytest.raises(EngineMissing, match="install_stockfish"):
        service.new("u", opponent=800, color="white")
    with closing(store.connect(learning_db)) as conn:
        assert store.open_game(conn, "u") is None


def test_report_classifies_the_blunder():
    """1. e4 e5 2. Dh5 Cf6 3. Dxe5+ ... puis une dame laissée en prise : évals simulées, sans moteur."""
    conn = store.connect(":memory:")
    moves = "e2e4 e7e5 d1h5 b8c6 h5f7 e8f7"
    conn.execute(
        "INSERT INTO games (username, kind, opponent, color, start_fen, moves, result) VALUES ('u','assess',800,'white',?,?,'loss')",
        (chess.STARTING_FEN, moves),
    )
    scores = iter([30, 30, 30, 0, 0, -900, -900])
    best = iter(["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "e8f7", None])

    def evaluate(board):
        return PositionEval(board.fen(), next(scores), None, 1, next(best), "")

    report = analyse(conn.execute("SELECT * FROM games").fetchone(), evaluate)
    assert report["moves"] == 3 and report["blunders"] == 1
    (moment,) = report["moments"]
    assert moment["san"] == "Qxf7+" and moment["best_san"] == "Bc4"
    assert moment["tag"] in {t.value for t in Tag}


# --- serveur --------------------------------------------------------------------------------------------------


@pytest.fixture
def server(tmp_path):
    app = App(str(tmp_path / "main.sqlite"), "u", tmp_path / "memory")
    httpd = serve(app, port=0)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_port}"
    httpd.shutdown()
    httpd.server_close()
    app.play.close()


def get(url: str) -> str:
    with urllib.request.urlopen(url) as r:
        return r.read().decode()


def post(url: str, payload: dict) -> dict:
    with urllib.request.urlopen(urllib.request.Request(url, json.dumps(payload).encode(), method="POST")) as r:
        return json.loads(r.read())


def test_pages_work_without_any_chesscom_game(server, tmp_path):
    assert "Où en es-tu" in get(server + "/learn")
    assert post(server + "/api/level", {"elo": 800}) == {"ok": True}
    assert "Elo estimé" in get(server + "/learn")
    for path in ("/play", "/play/about", "/lesson/gratuit", "/lesson/partie-opera"):
        assert "ChessCoach" in get(server + path)
    assert post(server + "/api/lesson", {"lesson": "gratuit", "correct": 4, "total": 4})["due"]
    assert "acquise" in get(server + "/learn")
    with sqlite3.connect(tmp_path / "main.sqlite") as conn:  # le schéma validé n'est pas touché
        assert not conn.execute("SELECT 1 FROM sqlite_master WHERE name = 'lesson_runs'").fetchone()


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        ("/api/level", {"elo": 99999}),
        ("/api/lesson", {"lesson": "inconnue", "correct": 1, "total": 1}),
        ("/api/lesson", {"lesson": "gratuit", "correct": 5, "total": 4}),
        ("/api/play/new", {"opponent": 801}),
        ("/api/play/new", {"sparring": "inconnue"}),
        ("/api/play/move", {"id": 1, "ply": 0, "move": "e2e4"}),
    ],
)
def test_bad_requests_are_refused(server, path, payload):
    with pytest.raises(urllib.error.HTTPError) as err:
        post(server + path, payload)
    assert err.value.code == 400
    for missing in ("/lesson/inconnue", "/play/999"):
        with pytest.raises(urllib.error.HTTPError) as err:
            get(server + missing)
        assert err.value.code == 404
