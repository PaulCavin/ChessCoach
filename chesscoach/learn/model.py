"""Formes du contenu du parcours (D-018). Les coups sont écrits en notation SAN anglaise et vérifiés par les tests."""

from __future__ import annotations

from dataclasses import dataclass, field

from chesscoach.taxonomy.tags import Tag


@dataclass(frozen=True)
class Stage:
    number: int
    title: str
    low: int  # Elo estimé à partir duquel l'étape est conseillée
    goal: str


@dataclass(frozen=True)
class Source:
    """Vidéo ou série dont la méthode a inspiré la leçon. On renvoie vers elle, on n'en recopie rien."""

    author: str
    title: str
    url: str


@dataclass(frozen=True)
class Exercise:
    fen: str
    prompt: str
    line: str  # suite SAN : coup du joueur, réponse, coup du joueur… ; « Rd4/Rd5 » : le second est aussi accepté
    explain: str

    def steps(self) -> list[list[str]]:
        """Coups acceptés à chaque étape, le principal d'abord. Un mat est accepté partout, sans être écrit."""
        return [token.split("/") for token in self.line.split()]


@dataclass(frozen=True)
class ModelGame:
    white: str
    black: str
    event: str
    result: str
    moves: str  # SAN sans numéros
    guess: dict[int, str]  # demi-coup à deviner -> explication montrée ensuite
    notes: dict[int, str] = field(default_factory=dict)  # demi-coup -> commentaire


@dataclass(frozen=True)
class Sparring:
    """Position à jouer jusqu'au bout contre Stockfish. Le joueur a le trait."""

    id: str
    title: str
    fen: str
    goal: str  # 'win' | 'draw'
    brief: str
    hold: int = 25  # nombre de coups à tenir quand l'objectif est la nulle


@dataclass(frozen=True)
class Lesson:
    id: str
    stage: int
    title: str
    idea: tuple[str, ...]
    habit: str  # question à se poser en partie
    sources: tuple[Source, ...]
    exercises: tuple[Exercise, ...] = ()
    game: ModelGame | None = None
    sparrings: tuple[str, ...] = ()
    tags: tuple[Tag, ...] = ()  # erreurs de la taxonomie que la leçon fait travailler
