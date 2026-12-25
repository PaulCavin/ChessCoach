"""Stockfish absent, qui ne se lance pas ou qui meurt en route : un message court, jamais de boucle ni de blocage."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

from chesscoach import db
from chesscoach.engine import EngineUnavailable
from chesscoach.engine.analyse import analyse_games
from chesscoach.engine.stockfish import ENV_VAR
from chesscoach.ingest.chesscom import store_game
from chesscoach.ingest.pgn import split_games

ROOT = Path(__file__).parent.parent

# Faux moteur UCI : répond à la poignée de main puis meurt dès qu'on lui demande une analyse.
DIES_ON_GO = f"""#!{sys.executable}
import sys
for line in sys.stdin:
    cmd = line.split()[0] if line.split() else ""
    if cmd == "uci":
        print("id name Faux\\noption name Threads type spin default 1 min 1 max 8")
        print("option name Hash type spin default 16 min 1 max 1024\\nuciok", flush=True)
    elif cmd == "isready":
        print("readyok", flush=True)
    elif cmd in ("go", "quit"):
        sys.exit(1)
"""


def _binary(tmp_path, content: str, mode: int = 0o755) -> str:
    path = tmp_path / "stockfish"
    path.write_text(content, encoding="utf-8")
    path.chmod(mode)
    return str(path)


def _db_with_games(path, sample_pgn_text):
    conn = db.connect(path)
    for i, pgn in enumerate(split_games(sample_pgn_text)):
        store_game(
            conn,
            "coachtest",
            {
                "url": f"https://x/{i}",
                "pgn": pgn,
                "rules": "chess",
                "time_class": "rapid",
                "time_control": "600",
                "end_time": 1742030000 + i,
                "white": {"username": "opponent_two", "result": "win"},
                "black": {"username": "coachtest", "result": "checkmated", "rating": 905},
            },
        )
    conn.commit()
    return conn


@pytest.mark.parametrize("workers", [1, 2])
@pytest.mark.parametrize(
    ("content", "mode"),
    [("Not Found", 0o755), ("#!/bin/sh\nexit 1\n", 0o755), ("#!/bin/sh\nexit 0\n", 0o644)],
    ids=["pas-un-binaire", "s-arrete", "non-executable"],
)
def test_engine_that_does_not_start_is_reported(tmp_path, workers, content, mode):
    binary = _binary(tmp_path, content, mode)
    with pytest.raises(EngineUnavailable, match="ne se lance pas.*install_stockfish.sh"):
        analyse_games(db.connect(":memory:"), [(1, "1. e4 e5 *")], workers=workers, binary=binary)


@pytest.mark.parametrize("workers", ["1", "2"])
@pytest.mark.parametrize(
    ("content", "expected"), [("Not Found", "ne se lance pas"), (DIES_ON_GO, "arrêté pendant l'analyse")]
)
def test_command_stops_with_a_short_message(tmp_path, sample_pgn_text, workers, content, expected):
    """La vraie commande, dans un vrai processus : elle rend la main avec un code d'erreur et peu de texte."""
    path = tmp_path / "u.sqlite"
    _db_with_games(path, sample_pgn_text).close()
    done = subprocess.run(
        [sys.executable, "-m", "chesscoach.engine.analyse", "--username", "coachtest", "--db", str(path)]
        + ["--workers", workers, "--stockfish", _binary(tmp_path, content)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert done.returncode == 1
    assert expected in done.stderr and "Remède" in done.stderr
    assert "Traceback" not in done.stderr and len(done.stderr) < 1000


def test_update_stops_with_the_remedy(tmp_path, sample_pgn_text, monkeypatch, capsys):
    from chesscoach.cli import update

    path = tmp_path / "u.sqlite"
    _db_with_games(path, sample_pgn_text).close()
    monkeypatch.setenv(ENV_VAR, _binary(tmp_path, "Not Found"))
    monkeypatch.setattr(update, "ingest", lambda conn, u, log: 0)
    assert update.main(["--username", "coachtest", "--db", str(path), "--out", str(tmp_path / "html")]) == 1
    captured = capsys.readouterr()
    assert "ne se lance pas" in captured.err and "install_stockfish.sh" in captured.err
    assert "terminé" not in captured.out
