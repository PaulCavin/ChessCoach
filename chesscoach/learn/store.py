"""Base du parcours : ``learning.sqlite``, à côté de la base principale (D-018).

Fichier séparé : le schéma validé de ``chesscoach.sqlite`` (D-002) n'est pas modifié, et le parcours marche
sans compte Chess.com ni partie importée.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS players (
    username    TEXT PRIMARY KEY,
    start_elo   INTEGER NOT NULL                -- niveau déclaré : point de départ de l'estimation
);
CREATE TABLE IF NOT EXISTS lesson_runs (
    id          INTEGER PRIMARY KEY,
    ts          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    username    TEXT NOT NULL,
    lesson      TEXT NOT NULL,
    correct     INTEGER NOT NULL,               -- exercices réussis du premier coup
    total       INTEGER NOT NULL CHECK (total > 0)
);
CREATE INDEX IF NOT EXISTS idx_runs_user ON lesson_runs (username, lesson, id);
CREATE TABLE IF NOT EXISTS games (
    id          INTEGER PRIMARY KEY,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    finished_at TEXT,
    username    TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('assess', 'sparring')),
    opponent    INTEGER,                        -- Elo de l'adversaire (assess)
    sparring    TEXT,                           -- identifiant de la position (sparring)
    color       TEXT NOT NULL CHECK (color IN ('white', 'black')),
    start_fen   TEXT NOT NULL,
    moves       TEXT NOT NULL DEFAULT '',       -- UCI séparés par des espaces
    result      TEXT CHECK (result IN ('win', 'draw', 'loss')),  -- point de vue du joueur, NULL = en cours
    reason      TEXT,
    report      TEXT                            -- bilan JSON, dérivé et recalculable
);
CREATE INDEX IF NOT EXISTS idx_games_user ON games (username, kind, id);
"""


def path_for(main_db: str | Path) -> Path:
    return Path(main_db).with_name("learning.sqlite")


def connect(path: str | Path) -> sqlite3.Connection:
    if str(path) != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    return conn


def start_elo(conn: sqlite3.Connection, username: str) -> int | None:
    row = conn.execute("SELECT start_elo FROM players WHERE username = ?", (username,)).fetchone()
    return row["start_elo"] if row else None


def set_start_elo(conn: sqlite3.Connection, username: str, elo: int) -> None:
    conn.execute("INSERT OR REPLACE INTO players (username, start_elo) VALUES (?, ?)", (username, elo))
    conn.commit()


def add_run(conn: sqlite3.Connection, username: str, lesson: str, correct: int, total: int) -> None:
    conn.execute(
        "INSERT INTO lesson_runs (username, lesson, correct, total) VALUES (?, ?, ?, ?)",
        (username, lesson, correct, total),
    )
    conn.commit()


def runs(conn: sqlite3.Connection, username: str) -> list[sqlite3.Row]:
    return conn.execute("SELECT * FROM lesson_runs WHERE username = ? ORDER BY id", (username,)).fetchall()


def rated_games(conn: sqlite3.Connection, username: str) -> list[sqlite3.Row]:
    """Parties d'évaluation terminées, de la plus ancienne à la plus récente."""
    return conn.execute(
        "SELECT * FROM games WHERE username = ? AND kind = 'assess' AND result IS NOT NULL ORDER BY finished_at, id",
        (username,),
    ).fetchall()


def open_game(conn: sqlite3.Connection, username: str) -> sqlite3.Row | None:
    """Partie d'évaluation en cours : on la reprend au lieu d'en perdre la trace."""
    return conn.execute(
        "SELECT * FROM games WHERE username = ? AND kind = 'assess' AND result IS NULL ORDER BY id DESC LIMIT 1",
        (username,),
    ).fetchone()


def sparring_done(conn: sqlite3.Connection, username: str) -> set[str]:
    """Positions d'entraînement dont l'objectif a été atteint au moins une fois."""
    rows = conn.execute(
        "SELECT DISTINCT sparring FROM games WHERE username = ? AND kind = 'sparring' AND reason LIKE 'objectif atteint%'",
        (username,),
    )
    return {r["sparring"] for r in rows}
