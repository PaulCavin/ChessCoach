"""Finales à jouer contre Stockfish (D-029).

Une finale = une méthode et plusieurs positions de départ, pour apprendre l'idée et non les coups. Le joueur a le trait.
``python -m chesscoach.learn.endgames`` vérifie avec Stockfish que chaque position vaut ce qu'elle annonce.
"""

from __future__ import annotations

import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import chess
import chess.engine

from chesscoach.engine.stockfish import default_binary

FAMILIES = {
    "mats": "Mats de base",
    "pions": "Finales de pions",
    "tours": "Finales de tours",
    "dames": "Dame contre pion",
    "mineures": "Fous et cavaliers",
}

# Quand une finale gagnante s'arrête : au mat, une fois une grosse pièce d'avance, ou une fois le pion adverse pris.
UNTIL = ("mate", "promotion", "pawn")

DEPTH = 26
WON = 200  # fou et cavalier : Stockfish reste prudent tant que le mat est loin
DRAWN = 90  # une forteresse tenue garde parfois une petite éval contre soi


@dataclass(frozen=True)
class Endgame:
    id: str
    family: str
    title: str
    low: int  # Elo estimé à partir duquel la finale est conseillée
    goal: str  # 'win' | 'draw'
    brief: str
    method: tuple[str, ...]
    fens: tuple[str, ...]  # placement et trait
    until: str = "mate"
    hold: int = 20  # nombre de coups à tenir quand l'objectif est la nulle

    def boards(self) -> list[chess.Board]:
        return [chess.Board(f"{fen} - - 0 1") for fen in self.fens]


ENDGAMES = (
    Endgame(
        "mat-deux-tours",
        "mats",
        "Mater avec deux tours",
        0,
        "win",
        "Pousse le roi au bord, une rangée après l'autre.",
        (
            "Une tour coupe une rangée : le roi ne peut plus la traverser.",
            "L'autre tour donne échec sur la rangée suivante. Le roi recule, et on recommence.",
            "Si le roi attaque une tour, emmène-la loin de lui, de l'autre côté de l'échiquier.",
        ),
        ("8/8/8/4k3/8/8/8/RR4K1 w", "8/8/3k4/8/8/8/1R4K1/R7 w", "8/2k5/8/8/5K2/8/8/3R3R w"),
    ),
    Endgame(
        "mat-dame",
        "mats",
        "Mater avec la dame",
        0,
        "win",
        "Enferme le roi, approche le tien, et attention au pat.",
        (
            "Place la dame à un saut de cavalier du roi adverse : sa boîte rétrécit sans un seul échec.",
            "Quand il est au bord, laisse-lui deux cases et approche ton roi.",
            "Avant chaque coup calme, vérifie qu'il lui reste une case : sinon, c'est pat.",
        ),
        ("8/8/8/4k3/8/8/8/3QK3 w", "8/8/2k5/8/8/8/6K1/Q7 w", "3k4/8/8/8/8/8/3K4/7Q w"),
    ),
    Endgame(
        "mat-tour",
        "mats",
        "Mater avec une tour",
        800,
        "win",
        "La tour coupe, ton roi pousse.",
        (
            "La tour coupe le roi adverse sur une rangée ou une colonne.",
            "Amène ton roi face au sien, à une case d'écart : un échec de la tour le fait alors reculer.",
            "Si ce n'est pas le bon moment, joue un coup d'attente avec la tour.",
        ),
        ("8/8/8/4k3/8/8/8/R3K3 w", "8/8/3k4/8/8/8/6K1/7R w", "8/3k4/8/8/3K4/8/8/R7 w"),
    ),
    Endgame(
        "mat-deux-fous",
        "mats",
        "Mater avec deux fous",
        1500,
        "win",
        "Deux fous côte à côte dressent un mur. Le mat se donne dans un coin.",
        (
            "Place les fous sur des diagonales voisines : le roi ne passe plus.",
            "Ton roi doit participer : les fous seuls ne gagnent pas de terrain.",
            "Pousse vers un coin, et vérifie le pat avant chaque coup calme.",
        ),
        ("8/8/8/4k3/8/8/8/2B1KB2 w", "8/8/3k4/8/3K4/8/8/2B2B2 w"),
    ),
    Endgame(
        "mat-fou-cavalier",
        "mats",
        "Mater avec fou et cavalier",
        1800,
        "win",
        "Le mat ne se force que dans un coin de la couleur de ton fou.",
        (
            "Le roi adverse se réfugie dans le mauvais coin : il faut l'en sortir le long du bord.",
            "Le fou garde les cases de sa couleur, le cavalier et le roi prennent les autres.",
            "Tu as 50 coups. Un plan lent mais sûr suffit.",
        ),
        ("4k3/8/4K3/4N3/8/3B4/8/8 w", "7k/8/5K2/8/4N3/8/8/5B2 w"),
    ),
    Endgame(
        "carre-du-pion",
        "pions",
        "Le carré du pion : rattraper",
        0,
        "draw",
        "Ton roi peut-il encore rattraper le pion ?",
        (
            "Dessine un carré dont un côté va du pion à sa case de promotion.",
            "Si ton roi entre dans ce carré à son tour de jouer, il rattrape le pion.",
            "Va en diagonale : c'est le chemin le plus court.",
        ),
        ("8/8/8/5P2/1k6/8/K7/8 b", "8/8/3P4/k7/8/8/6K1/8 b", "1k6/8/8/8/2K3P1/8/8/8 b"),
    ),
    Endgame(
        "pion-gagner",
        "pions",
        "Roi et pion : gagner",
        800,
        "win",
        "Ton roi passe devant le pion.",
        (
            "Le roi d'abord, le pion ensuite.",
            "Prends l'opposition : les deux rois face à face, une case entre eux, et c'est à l'autre de jouer.",
            "Garde un coup de pion en réserve pour lui rendre le trait.",
        ),
        (
            "4k3/8/8/4K3/4P3/8/8/8 w",
            "8/8/5k2/8/6K1/4P3/8/8 w",
            "8/8/8/3k4/8/8/4P1K1/8 w",
            "3k4/8/2K5/3P4/8/8/8/8 w",
        ),
        until="promotion",
    ),
    Endgame(
        "pion-annuler",
        "pions",
        "Roi contre roi et pion : tenir",
        800,
        "draw",
        "Garde l'opposition jusqu'au pat.",
        (
            "Reste devant le pion aussi longtemps que possible.",
            "Quand tu dois reculer, recule tout droit, sur la colonne du pion.",
            "Quand le roi adverse avance, place le tien juste en face.",
        ),
        (
            "8/4k3/8/3KP3/8/8/8/8 b",
            "5k2/8/8/7K/5P2/8/8/8 b",
            "8/3k4/8/8/2K5/1P6/8/8 b",
            "4k3/8/4P3/3K4/8/8/8/8 b",
        ),
    ),
    Endgame(
        "pion-tour",
        "pions",
        "Pion au bord : tenir",
        900,
        "draw",
        "Un pion de la colonne du bord ne gagne pas si ton roi atteint le coin.",
        (
            "Cours vers le coin où le pion veut se promouvoir.",
            "Sinon, enferme le roi adverse devant son propre pion.",
            "Dans le coin, il ne peut plus te déloger : ce sera pat.",
        ),
        ("8/3k4/8/5K2/8/7P/8/8 b", "8/3k4/1K6/8/P7/8/8/8 b", "8/K7/8/P2k4/8/8/8/8 b"),
    ),
    Endgame(
        "pion-bloque",
        "pions",
        "Pions bloqués : gagner le pion",
        1100,
        "win",
        "Le premier roi qui attaque le pion adverse n'est pas toujours le bon.",
        (
            "Repère les cases d'où ton roi attaque le pion adverse.",
            "Si les deux rois attaquent en même temps, celui qui doit jouer perd son pion.",
            "Approche donc par la case qui laisse le trait à l'autre.",
        ),
        ("8/8/8/2k5/5p2/3K1P2/8/8 w", "3K4/8/8/6p1/6P1/8/8/4k3 w", "1K6/8/8/8/4p3/4P3/k7/8 w"),
        until="promotion",
    ),
    Endgame(
        "pions-de-plus",
        "pions",
        "Un pion de plus",
        1100,
        "win",
        "Crée un pion passé et accompagne-le.",
        (
            "Active ton roi avant de pousser.",
            "Avance d'abord le pion qui n'a pas d'adversaire en face.",
            "Le pion passé attire le roi adverse : le tien va prendre les autres pions.",
        ),
        ("8/6k1/8/pp6/8/PP6/1KP5/8 w", "8/2k5/1p4p1/8/8/1P3PP1/4K3/8 w", "8/5k2/5ppp/8/8/5PPP/P4K2/8 w"),
        until="promotion",
    ),
    Endgame(
        "passe-eloigne",
        "pions",
        "Le pion passé éloigné",
        1200,
        "win",
        "Ton pion loin des autres sert d'appât.",
        (
            "Pousse le pion éloigné : le roi adverse doit aller le chercher.",
            "Pendant ce temps, ton roi prend les pions de l'autre côté.",
            "Compte les coups avant de lâcher ton pion.",
        ),
        ("8/8/4k3/4p1p1/4P1P1/4K3/P7/8 w", "8/8/3k4/3p1p2/P2P1P2/3K4/8/8 w", "8/8/1p1k3p/8/PP1K3P/8/8/8 w"),
        until="promotion",
    ),
    Endgame(
        "percee",
        "pions",
        "La percée",
        1300,
        "win",
        "Donne un ou deux pions pour qu'un seul passe.",
        (
            "Les rois sont trop loin : un pion qui passe gagne.",
            "Pousse un pion au contact, de façon que chaque prise ouvre une colonne.",
            "Calcule toutes les prises possibles avant de jouer.",
        ),
        ("8/ppp5/8/PPP5/6k1/8/8/6K1 w", "8/pp6/8/1PP3k1/8/8/7K/8 w", "8/5pp1/7p/5PPP/1k6/8/8/K7 w"),
        until="promotion",
    ),
    Endgame(
        "reti",
        "pions",
        "L'idée de Réti : deux buts à la fois",
        1500,
        "draw",
        "Ton roi semble trop loin de tout. Pourtant, la nulle est là.",
        (
            "Cherche un chemin qui rapproche à la fois du pion adverse et de ton propre pion.",
            "Sur un échiquier, la diagonale est aussi courte que la ligne droite.",
            "L'adversaire ne peut pas arrêter les deux menaces.",
        ),
        ("7K/8/k1P5/7p/8/8/8/8 w", "8/7K/k1P5/7p/8/8/8/8 w"),
    ),
    Endgame(
        "philidor",
        "tours",
        "Philidor : tenir la nulle",
        1200,
        "draw",
        "Un pion de moins, mais une défense qui tient toujours.",
        (
            "Ton roi reste devant le pion.",
            "Ta tour garde la troisième rangée devant ton camp : le roi adverse ne peut pas avancer.",
            "Dès que le pion y arrive, ta tour part à l'autre bout et donne des échecs par derrière.",
        ),
        ("4k3/R7/7r/3KP3/8/8/8/8 b", "3k4/7R/r7/2KP4/8/8/8/8 b", "4k3/7R/r7/4KP2/8/8/8/8 b"),
    ),
    Endgame(
        "lucena",
        "tours",
        "Lucena : construire le pont",
        1300,
        "win",
        "Ton roi est devant le pion : il faut l'en sortir.",
        (
            "Éloigne le roi adverse d'une colonne avec un échec.",
            "Monte ta tour à deux rangées de ton pion, du côté de ton camp.",
            "Sors ton roi. Aux échecs, réponds en interposant la tour : c'est le pont.",
        ),
        ("1K1k4/1P6/8/8/8/8/r7/2R5 w", "3K4/3P1k2/8/8/8/8/2r5/4R3 w", "2K5/2P1k3/8/8/8/8/1r6/3R4 w"),
        until="promotion",
    ),
    Endgame(
        "tour-contre-pion",
        "tours",
        "Tour contre pion",
        1300,
        "win",
        "Ton roi est loin. Chaque coup compte.",
        (
            "La tour seule n'arrête pas un pion soutenu par son roi : le tien doit revenir.",
            "Approche ton roi du côté où il gêne le roi adverse.",
            "Quand c'est possible, coupe le roi adverse de son pion avec la tour.",
        ),
        ("3K4/8/4k3/4p3/8/8/8/R7 w", "8/8/8/7K/kp6/8/8/5R2 w", "8/8/1K6/8/6pk/8/8/3R4 w"),
        until="pawn",
    ),
    Endgame(
        "couper-le-roi",
        "tours",
        "Tour et pion : couper le roi",
        1600,
        "win",
        "Le roi adverse est coupé de ton pion par une colonne. Garde-le dehors.",
        (
            "Ta tour tient la colonne qui sépare le roi adverse du pion.",
            "Avance avec ton roi et ton pion ensemble.",
            "Contre les échecs de loin, ton roi se cache ou se rapproche de la tour adverse. L'arrivée est la position de Lucena.",
        ),
        ("1r6/8/5k2/8/1PK5/8/8/4R3 w", "3r4/6k1/8/3P4/3K4/8/8/5R2 w", "2r5/8/6k1/8/2PK4/8/8/5R2 w"),
        until="promotion",
    ),
    Endgame(
        "dame-contre-pion",
        "dames",
        "Dame contre pion presque promu",
        1300,
        "win",
        "Le pion est à une case de la promotion. La dame gagne quand même.",
        (
            "Donne des échecs jusqu'à ce que le roi doive se mettre devant son pion.",
            "À ce moment-là, tu as un coup libre : approche ton roi.",
            "Recommence jusqu'à ce que ton roi aide à prendre le pion.",
        ),
        ("K7/8/8/8/8/8/3pk3/7Q w", "7K/8/8/8/8/8/1pk5/5Q2 w", "7K/8/8/8/8/8/3kp3/Q7 w"),
        until="pawn",
    ),
    Endgame(
        "pion-contre-dame",
        "dames",
        "Pion contre dame : tenir",
        1500,
        "draw",
        "Certains pions tiennent contre une dame, grâce au pat.",
        (
            "Avec un pion au bord, va dans le coin : le roi adverse n'a jamais le temps d'approcher.",
            "Avec un pion de la colonne du fou, laisse prendre le pion si ton roi est pat dans le coin.",
            "Reste collé à ton pion.",
        ),
        ("7K/8/8/8/1Q6/8/p7/1k6 b", "7K/8/8/8/1Q6/8/2p5/1k6 b", "8/8/7K/8/5Q2/2k5/2p5/8 b"),
        hold=15,
    ),
    Endgame(
        "mauvais-fou",
        "mineures",
        "Le mauvais fou : tenir le coin",
        1200,
        "draw",
        "Un fou et un pion de plus ne suffisent pas toujours.",
        (
            "Le pion est au bord, et le fou ne contrôle pas la case de promotion.",
            "Cours vers ce coin et n'en sors plus.",
            "L'adversaire ne peut que te mettre pat.",
        ),
        ("8/8/8/7P/4k3/1B6/8/4K3 b", "8/8/4k3/8/6KP/8/2B5/8 b", "2k5/8/8/1K6/7P/8/8/7B b"),
    ),
    Endgame(
        "cavalier-contre-pion",
        "mineures",
        "Cavalier contre pion : tenir",
        1400,
        "draw",
        "Ton roi est loin. Ton cavalier doit arrêter le pion seul.",
        (
            "Vise la case devant le pion, ou une case d'où tu la contrôles.",
            "Un échec fait souvent gagner le temps qui manque.",
            "Compte à rebours : de quelle case ton cavalier doit-il partir ?",
        ),
        (
            "8/8/8/8/k7/p4K2/8/6N1 w",
            "8/1K6/8/1N6/8/8/kp6/8 w",
            "8/8/5N2/8/8/8/4p3/K3k3 w",
            "8/8/1K6/1N6/6k1/6p1/8/8 w",
        ),
        hold=15,
    ),
    Endgame(
        "fous-opposes",
        "mineures",
        "Fous de couleurs opposées : tenir",
        1500,
        "draw",
        "Un ou deux pions de moins, mais les fous ne se rencontrent jamais.",
        (
            "Bloque les pions sur les cases de ton fou : le sien ne peut pas les en chasser.",
            "Ton fou attaque un pion pour l'obliger à avancer sur la mauvaise couleur.",
            "Une fois le barrage en place, attends avec ton fou.",
        ),
        ("8/3k4/8/3b4/3P1P2/3KB3/8/8 b", "6k1/5p1p/6p1/3b4/3P1P2/4B1P1/5K1P/8 b", "8/2b1k3/8/3PP3/3KB3/8/8/8 b"),
    ),
)


def check(endgame: Endgame, binary: str) -> list[tuple[str, int, bool]]:
    """Pour chaque position : (position, éval du joueur, conforme à l'objectif)."""
    out = []
    with chess.engine.SimpleEngine.popen_uci(binary) as engine:
        for board in endgame.boards():
            info = engine.analyse(board, chess.engine.Limit(depth=DEPTH, time=20))
            cp = info["score"].pov(board.turn).score(mate_score=100_000)
            out.append((board.fen(), cp, cp >= WON if endgame.goal == "win" else abs(cp) <= DRAWN))
    return out


def main() -> int:
    binary = default_binary()
    if not binary:
        print("Stockfish introuvable : sh scripts/install_stockfish.sh")
        return 2
    failed = False
    with ThreadPoolExecutor(4) as pool:
        for endgame, rows in zip(ENDGAMES, pool.map(lambda e: check(e, binary), ENDGAMES), strict=True):
            for fen, cp, good in rows:
                failed |= not good
                print(f"{'ok' if good else 'ERREUR':6} {endgame.id} {endgame.goal} {cp} {fen}")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
