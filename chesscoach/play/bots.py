"""Adversaires de force calibrée (D-019).

Deux mécanismes, un seul moteur :

- à partir de 1400, le bridage officiel de Stockfish (``UCI_LimitStrength`` / ``UCI_Elo``, minimum 1320) ;
- en dessous, Stockfish note tous les coups légaux à très faible profondeur, puis le coup est tiré au sort :
  plus la « température » est haute, plus les coups médiocres sortent souvent.

Les températures viennent d'un tournoi entre adversaires (``python -m chesscoach.play.calibrate``) ancré sur
``UCI_Elo`` = 1320. L'échelle est donc celle de Stockfish, pas celle de Chess.com : voir D-019.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass

import chess
import chess.engine

SOFT_DEPTH = 3  # profondeur des adversaires sous 1320
SOFT_CLAMP = 1000  # un mat ou une dame d'avance ne comptent pas plus que 10 pions
MOVE_TIME_CAP = 3.0  # secondes : garde-fou sur un téléphone lent


@dataclass(frozen=True)
class Bot:
    elo: int
    name: str
    temperature: float | None = None  # None : bridage officiel UCI_Elo


# Mesurés : 600 (T 900), 1000 (T 100), 1250 (T 60). Les autres températures sont interpolées entre deux mesures.
BOTS: tuple[Bot, ...] = (
    Bot(600, "Tout débutant", 900.0),
    Bot(700, "Débutant distrait", 340.0),
    Bot(800, "Débutant", 215.0),
    Bot(900, "Débutant appliqué", 145.0),
    Bot(1000, "Joueur occasionnel", 100.0),
    Bot(1100, "Joueur régulier", 82.0),
    Bot(1250, "Bon amateur", 60.0),
    Bot(1400, "Amateur solide"),
    Bot(1550, "Joueur de club"),
    Bot(1700, "Bon joueur de club"),
    Bot(1850, "Fort joueur de club"),
    Bot(2000, "Expert"),
    Bot(2200, "Candidat maître"),
    Bot(2400, "Maître"),
)


def closest(rating: float) -> Bot:
    return min(BOTS, key=lambda b: abs(b.elo - rating))


def by_elo(elo: int) -> Bot:
    for b in BOTS:
        if b.elo == elo:
            return b
    raise ValueError(f"adversaire inconnu : {elo}")


def soft_choice(scored: list[tuple[chess.Move, int]], temperature: float, rng: random.Random) -> chess.Move:
    """Tirage pondéré : poids = exp((score - meilleur) / température), scores en centipions bornés."""
    clamped = [(m, max(-SOFT_CLAMP, min(SOFT_CLAMP, s))) for m, s in scored]
    best = max(s for _, s in clamped)
    weights = [math.exp((s - best) / temperature) for _, s in clamped]
    return rng.choices([m for m, _ in clamped], weights=weights)[0]


def choose(
    engine: chess.engine.SimpleEngine, board: chess.Board, bot: Bot, rng: random.Random | None = None
) -> chess.Move:
    """Coup de l'adversaire. ``engine`` est un processus Stockfish déjà ouvert, réutilisable entre adversaires."""
    rng = rng or random.Random()
    if bot.temperature is None:
        engine.configure({"UCI_LimitStrength": True, "UCI_Elo": bot.elo})
        # Stockfish bridé choisit son coup à la profondeur 1 + niveau interne : chercher au-delà ne change rien.
        depth = 8 if bot.elo < 2000 else 12
        move = engine.play(board, chess.engine.Limit(depth=depth, time=MOVE_TIME_CAP)).move
        assert move is not None
        return move
    engine.configure({"UCI_LimitStrength": False})
    infos = engine.analyse(
        board, chess.engine.Limit(depth=SOFT_DEPTH, time=MOVE_TIME_CAP), multipv=board.legal_moves.count()
    )
    scored = [(i["pv"][0], i["score"].pov(board.turn).score(mate_score=100_000)) for i in infos if i.get("pv")]
    return soft_choice(scored, bot.temperature, rng)
