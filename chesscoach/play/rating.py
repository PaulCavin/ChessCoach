"""Elo estimé par le jeu (D-019) : uniquement les résultats contre des adversaires de force connue.

Calcul bayésien sur une grille : on part d'une idée large du niveau (déclaré, ou cote Chess.com), et chaque
partie la resserre selon le modèle Elo. La qualité des coups est montrée au joueur mais n'entre pas dans le
chiffre : aucune donnée du projet ne permet de la convertir en Elo humain sans inventer.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass

GRID = range(-600, 3601, 10)  # plus large que les niveaux réels, pour ne pas fausser la moyenne aux extrémités
PRIOR_SD = 350.0  # très large : trois ou quatre parties suffisent à la corriger
DEFAULT_START = 800
DECAY = 0.95  # une partie pèse 5 % de moins à chaque partie jouée ensuite : le joueur progresse
MIN_GAMES = 5  # en dessous, l'estimation est annoncée comme provisoire
Z90 = 1.645
FLOOR = 100  # plus bas niveau affiché

POINTS = {"win": 1.0, "draw": 0.5, "loss": 0.0}


@dataclass(frozen=True)
class Estimate:
    elo: int
    low: int  # intervalle à 90 %
    high: int
    games: int

    @property
    def provisional(self) -> bool:
        return self.games < MIN_GAMES


def expected(elo: float, opponent: float) -> float:
    return 1 / (1 + 10 ** ((opponent - elo) / 400))


def estimate(games: Iterable[tuple[int, str]], start: int = DEFAULT_START) -> Estimate:
    """``games`` : (Elo de l'adversaire, 'win' | 'draw' | 'loss'), de la plus ancienne à la plus récente."""
    played = list(games)
    prior_weight = DECAY ** len(played)  # le niveau déclaré vieillit comme une partie
    logs = [-prior_weight * ((r - start) ** 2) / (2 * PRIOR_SD**2) for r in GRID]
    for age, (opponent, result) in enumerate(reversed(played)):
        weight, points = DECAY**age, POINTS[result]
        for i, r in enumerate(GRID):
            e = expected(r, opponent)
            logs[i] += weight * (points * math.log(e) + (1 - points) * math.log(1 - e))
    top = max(logs)
    mass = [math.exp(v - top) for v in logs]
    total = sum(mass)
    mean = sum(r * m for r, m in zip(GRID, mass)) / total
    sd = math.sqrt(sum((r - mean) ** 2 * m for r, m in zip(GRID, mass)) / total)
    return Estimate(
        elo=max(FLOOR, int(round(mean, -1))),
        low=max(FLOOR, int(round(mean - Z90 * sd, -1))),
        high=int(round(mean + Z90 * sd, -1)),
        games=len(played),
    )
