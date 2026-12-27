"""Où en est le joueur, et quoi faire maintenant (D-018). Calcul pur à partir de ``learning.sqlite``."""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime

from chesscoach.learn import store
from chesscoach.learn.curriculum import LESSONS, STAGES
from chesscoach.learn.model import Lesson, Stage
from chesscoach.memory.fsrs import AGAIN, GOOD, HARD, Card, review
from chesscoach.play.rating import DEFAULT_START, Estimate, estimate

MASTERY = 0.8  # même exigence que la sortie d'un type d'erreur (D-013)


@dataclass(frozen=True)
class LessonState:
    lesson: Lesson
    score: float | None  # dernier passage, None = jamais faite
    due: datetime | None

    @property
    def mastered(self) -> bool:
        return self.score is not None and self.score >= MASTERY


def current_estimate(conn: sqlite3.Connection, username: str) -> Estimate:
    start = store.start_elo(conn, username) or DEFAULT_START
    return estimate([(g["opponent"], g["result"]) for g in store.rated_games(conn, username)], start)


def stage_for(elo: float) -> Stage:
    return [s for s in STAGES if elo >= s.low or s.number == 1][-1]


def lesson_states(conn: sqlite3.Connection, username: str) -> dict[str, LessonState]:
    """Rejoue les passages dans FSRS, une carte par leçon : même planificateur que les types d'erreur."""
    history: dict[str, list[sqlite3.Row]] = defaultdict(list)
    for run in store.runs(conn, username):
        history[run["lesson"]].append(run)
    out = {}
    for lesson in LESSONS:
        card: Card | None = None
        score = None
        for run in history[lesson.id]:
            score = run["correct"] / run["total"]
            grade = GOOD if score >= MASTERY else HARD if score >= 0.5 else AGAIN
            card = review(card, grade, datetime.strptime(run["ts"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC))
        out[lesson.id] = LessonState(lesson, score, card.due if card else None)
    return out


def next_lesson(states: dict[str, LessonState], elo: float, now: datetime | None = None) -> tuple[Lesson, str] | None:
    """Leçon conseillée et raison : révision due, puis étape du joueur, puis suite, puis étapes précédentes."""
    now = now or datetime.now(tz=UTC)
    due = sorted((s for s in states.values() if s.due and s.due <= now), key=lambda s: s.due)
    if due:
        return due[0].lesson, "à revoir aujourd'hui"
    here = stage_for(elo).number
    todo = [s.lesson for s in states.values() if s.score is None]
    todo.sort(key=lambda lesson: (lesson.stage < here, lesson.stage))
    if todo:
        return todo[0], "conseillée pour ton niveau" if todo[0].stage == here else "pour continuer"
    return None


def lessons_for_tag(tag: str, elo: float) -> list[Lesson]:
    """Leçons qui travaillent ce type d'erreur, la plus proche du niveau du joueur d'abord."""
    here = stage_for(elo).number
    return sorted((x for x in LESSONS if tag in x.tags), key=lambda x: abs(x.stage - here))
