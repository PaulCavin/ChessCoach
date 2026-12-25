"""Cours de notation : lire un coup, le jouer, suivre une ligne, ouvrir un livre (D-022).

Rien à juger ici : la bonne réponse découle des règles. Les coups sont en SAN anglaise, comme dans tout le projet, et
affichés en français. Une position s'écrit par les coups qui y mènent ; une FEN sert pour les finales.
"""

from __future__ import annotations

from dataclasses import dataclass

import chess


@dataclass(frozen=True)
class Square:
    """Toucher une case, coordonnées cachées."""

    square: str
    black: bool = False  # échiquier vu par les noirs


@dataclass(frozen=True)
class Play:
    """Jouer le coup annoncé. ``written`` : le coup tel que l'écrit un livre ancien."""

    start: str
    san: str
    written: str = ""
    note: str = ""


@dataclass(frozen=True)
class Name:
    """Un coup est montré par une flèche : choisir son nom."""

    start: str
    san: str


@dataclass(frozen=True)
class Read:
    """Jouer une suite des deux couleurs."""

    title: str
    start: str
    line: str
    end: str
    notes: tuple[tuple[int, str], ...] = ()  # rang du coup dans la suite -> commentaire


@dataclass(frozen=True)
class See:
    """Lire une suite sans bouger les pièces, puis dire ce qu'il y a sur une case."""

    start: str
    line: str
    square: str


@dataclass(frozen=True)
class Quiz:
    start: str
    prompt: str
    answer: str
    others: tuple[str, ...]
    explain: str


Item = Square | Play | Name | Read | See | Quiz


@dataclass(frozen=True)
class NotationLesson:
    id: str
    title: str
    idea: tuple[str, ...]
    items: tuple[Item, ...]
    source: str = ""


def position(start: str) -> chess.Board:
    if "/" in start:
        return chess.Board(start)
    board = chess.Board()
    for san in start.split():
        board.push_san(san)
    return board


ITALIAN = "e4 e5 Nf3 Nc6 Bc4 Bc5"
RUBINSTEIN = "e4 e6 d4 d5 Nc3 dxe4 Nxe4 c5 Nf3 cxd4 Nxd4 Nc6 Nb5 Qb6"
QGD = "d4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bf4 O-O e3 c6 Qc2 Nbd7 Be2 a6 O-O h6"
FOUR_KNIGHTS = "e4 e5 Nf3 Nc6 Nc3 Nf6"
TWO_ROOKS = "6k1/5ppp/8/8/3R4/8/5PPP/3R2K1 w - - 0 1"
# W. Winter – Capablanca, Hastings 1919 : exemple 54 de « Chess Fundamentals » (1921).
WINTER_1 = "e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O Bxc6 dxc6 d3 Bd6 Bg5 h6 Bh4 c5 Nd5 g5 Nxf6+ Qxf6 Bg3 Bg4 h3 Bxf3"
WINTER_2 = (
    "Qxf3 Qxf3 gxf3 f6 Kg2 a5 a4 Kf7 Rh1 Ke6 h4 Rfb8 hxg5 hxg5 b3 c6 Ra2 b5 Rha1 c4 axb5 cxb3 cxb3 Rxb5 Ra4 Rxb3 "
    "d4 Rb5 Rc4 Rb4 Rxc6 Rxd4"
)
CAPABLANCA = "José Raúl Capablanca, « Chess Fundamentals » (1921), exemple 54. Commentaires écrits pour ChessCoach."

LESSONS: tuple[NotationLesson, ...] = (
    NotationLesson(
        "cases",
        "Trouver une case sans compter",
        (
            "Une case porte une lettre puis un chiffre. La lettre est la colonne, de a à h ; le chiffre est la rangée, "
            "de 1 à 8. Les blancs commencent sur les rangées 1 et 2.",
            "Prends des repères : les rois partent sur la colonne e, les dames sur la colonne d. Ici, les lettres et "
            "les chiffres du bord sont cachés.",
        ),
        (
            Square("e4"),
            Square("c6"),
            Square("f7"),
            Square("b5"),
            Square("h3"),
            Square("d6", black=True),
            Square("g4", black=True),
            Square("a7", black=True),
        ),
    ),
    NotationLesson(
        "pieces",
        "La lettre, puis la case : Fa7",
        (
            "R est le roi, D la dame, T la tour, F le fou, C le cavalier. Le pion n'a pas de lettre : « e4 » est un "
            "coup de pion.",
            "On écrit la pièce, puis la case où elle arrive. « Fa7 » : le fou va en a7. On n'écrit pas d'où il vient.",
        ),
        (
            Play("", "Nf3"),
            Play("e4", "e5"),
            Play("e4 e5 Nf3 Nc6", "Bc4"),
            Play("e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 a6 O-O d6 Re1", "Ba7"),
            Name("e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6", "Qe2"),
            Name("d4 d5 Nf3 Nf6", "Bf4"),
            Name("e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6", "Re1"),
            Name("e4 c5 Nf3 d6 d4 cxd4 Nxd4", "Nf6"),
        ),
    ),
    NotationLesson(
        "prises",
        "Prendre : Cxe5 et exd5",
        (
            "Le « x » veut dire « prend ». « Cxe5 » : le cavalier prend ce qui est en e5.",
            "Quand un pion prend, on écrit sa colonne de départ : « exd5 », le pion e prend en d5. La prise en "
            "passant s'écrit pareil, avec la case où le pion arrive.",
        ),
        (
            Play("e4 d5", "exd5"),
            Play("e4 d5 exd5", "Qxd5"),
            Play("e4 e5 Nf3 Nf6", "Nxe5"),
            Play("e4 e5 Nf3 Nc6 Bb5 a6 Bxc6", "dxc6"),
            Play("e4 e6 e5 d5", "exd6"),
            Name("e4 e5 Nf3 Nc6 Bb5 a6", "Bxc6"),
            Name("e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O", "cxd4"),
            Name("d4 Nf6 c4 e6 Nc3 Bb4 e3 Bxc3+", "bxc3"),
        ),
    ),
    NotationLesson(
        "echecs",
        "Échec, mat et roque : +, #, O-O",
        (
            "« + » après le coup annonce un échec, « # » un mat. Le signe ne change rien au coup : il te prévient.",
            "« O-O » est le petit roque, vers la colonne h. « O-O-O » est le grand roque, vers la colonne a. Pour "
            "roquer ici, déplace le roi de deux cases.",
        ),
        (
            Play("e4 d5 exd5 Nf6", "Bb5+"),
            Play(ITALIAN, "O-O"),
            Play("d4 d5 Nc3 Nc6 Bf4 Bf5 Qd2 e6", "O-O-O"),
            Play("e4 e5 Bc4 Nc6 Qh5 Nf6", "Qxf7#"),
            Play(FOUR_KNIGHTS + " Bb5 Bb4 O-O", "O-O"),
            Name("f3 e5 g4", "Qh4#"),
            Name("e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5", "Bxf7+"),
            Name("d4 Nf6 c4 e6 Nf3", "Bb4+"),
        ),
    ),
    NotationLesson(
        "precision",
        "Deux pièces pour une case : Cbd6",
        (
            "Parfois deux cavaliers, ou deux tours, peuvent aller sur la même case. On ajoute alors la colonne de "
            "départ : « Cbd6 », c'est le cavalier de la colonne b qui va en d6.",
            "Si les deux pièces sont sur la même colonne, on écrit la rangée : « T1d2 », la tour de la rangée 1. "
            "Lis donc toujours la fin d'abord : les deux derniers signes donnent la case d'arrivée.",
        ),
        (
            Play(RUBINSTEIN, "Nbd6+"),
            Play("d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6", "Nbd2"),
            Play(QGD, "Rfd1"),
            Play("d4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Bxd2+", "Nbxd2"),
            Play(TWO_ROOKS, "R1d2"),
            Name(RUBINSTEIN, "Ned6+"),
            Name("e4 c5 Nc3 Nc6", "Nge2"),
            Name(QGD, "Rad1"),
            Name(TWO_ROOKS, "R4d2"),
        ),
    ),
    NotationLesson(
        "promotion",
        "Le pion arrive : e8=D",
        (
            "Un pion qui atteint la dernière rangée devient une autre pièce. On l'écrit après « = » : « e8=D » fait "
            "une dame, « e8=C » un cavalier.",
            "Les signes s'ajoutent : « exd8=D+ », le pion e prend en d8, devient une dame et donne échec.",
        ),
        (
            Play("8/4P1k1/8/8/8/8/6K1/8 w - - 0 1", "e8=Q"),
            Play("3r2k1/4P1pp/8/8/8/8/6PP/6K1 w - - 0 1", "exd8=Q+"),
            Play("8/5P1k/4q3/8/8/8/6K1/8 w - - 0 1", "f8=N+"),
            Play("8/8/8/8/5k2/8/1p4K1/8 b - - 0 1", "b1=Q"),
            Name("6k1/1P3ppp/8/8/8/8/5PPP/6K1 w - - 0 1", "b8=Q#"),
            Name("2r3k1/1P3p1p/8/8/8/8/5PPP/6K1 w - - 0 1", "bxc8=Q+"),
        ),
    ),
    NotationLesson(
        "suite",
        "Suivre une ligne : 1. e4 e5 2. Cf3",
        (
            "Le numéro compte un coup de chaque camp : « 2. Cf3 Cc6 », les blancs puis les noirs. « 2... Cc6 » avec "
            "trois points ne montre que le coup des noirs.",
            "Les signes après un coup sont un avis : « ! » bon coup, « ? » erreur, « ?? » gaffe, « !? » intéressant.",
        ),
        (
            Read("L'italienne", "", ITALIAN, "Tu viens de lire trois coups complets : trois blancs, trois noirs."),
            Read(
                "Une ligne qui commence par les noirs",
                "e4 e5 Nf3 Nc6 Bb5",
                "a6 Ba4 Nf6 O-O Be7",
                "Le premier coup, écrit « 3... a6 », était aux noirs.",
            ),
            Quiz(
                ITALIAN,
                "Que veut dire « 12... Fg4 » ?",
                "Au 12e coup, les noirs jouent Fg4",
                ("Au 12e coup, les blancs jouent Fg4", "Il reste 12 coups avant Fg4", "Le fou va en g4 trois fois"),
                "Les trois points remplacent le coup des blancs, déjà joué.",
            ),
            Quiz(
                ITALIAN,
                "Dans un livre, « 14. Cxe5?? » veut dire :",
                "Prendre en e5 est une gaffe",
                ("Prendre en e5 est brillant", "Le coup est à vérifier", "Le cavalier donne échec"),
                "Les points d'interrogation critiquent le coup : un pour une erreur, deux pour une gaffe.",
            ),
            Read(
                "Un piège à lire jusqu'au mat",
                "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6",
                "Nxe5 Bxd1 Bxf7+ Ke7 Nd5#",
                "C'est le mat de Légal, un maître parisien du XVIIIe siècle : les blancs donnent la dame et matent "
                "avec trois pièces légères.",
            ),
        ),
    ),
    NotationLesson(
        "sans-bouger",
        "Lire sans bouger les pièces",
        (
            "Un livre donne souvent une ligne sous un diagramme. Le but est de la suivre dans ta tête, un coup après "
            "l'autre.",
            "Après chaque coup, dis-toi ce qui a bougé, puis ce qui a disparu. C'est aussi l'exercice qui apprend à "
            "calculer.",
        ),
        (
            See("e4 e5 Nf3 Nc6", "Bb5 a6 Bxc6", "c6"),
            See("e4 e5 Nf3 Nc6", "Bb5 a6 Bxc6 dxc6", "c6"),
            See("e4 d5", "exd5 Qxd5 Nc3 Qa5", "d5"),
            See("e4 c5", "Nf3 d6 d4 cxd4 Nxd4", "d4"),
            See("e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6", "Nxe5 Bxd1 Bxf7+ Ke7", "d1"),
            See(FOUR_KNIGHTS, "Bb5 Bb4 O-O O-O Bxc6 dxc6", "g8"),
        ),
    ),
    NotationLesson(
        "vieux-livres",
        "Ouvrir un vieux livre anglais",
        (
            "En anglais, les lettres changent : K roi, Q dame, R tour, B fou, N cavalier. Attention, R est la tour "
            "en anglais et le roi en français.",
            "Les livres d'avant 1980 écrivent souvent « Kt-KB3 » : cavalier (Kt ou N) vers la 3e rangée de la colonne "
            "du fou du roi (KB), donc f3. P est le pion. Colonnes de a à h : QR, QKt, QB, Q, K, KB, KKt, KR.",
            "Chaque camp compte les rangées depuis son côté : « P-K4 » est e4 pour les blancs, mais e5 pour les noirs.",
        ),
        (
            Play("", "e4", "1. P-K4", "La 4e rangée de la colonne du roi."),
            Play("e4", "e5", "1... P-K4", "Même écriture, mais les noirs comptent depuis leur côté."),
            Play("e4 e5", "Nf3", "2. Kt-KB3", "KB est la colonne f, celle du fou du roi."),
            Play("e4 e5 Nf3", "Nc6", "2... Kt-QB3", "QB est la colonne c, et la 3e rangée des noirs est la 6e."),
            Play(
                FOUR_KNIGHTS,
                "Bb5",
                "4. B-Kt5",
                "Sans précision, un seul fou peut atteindre la 5e rangée d'une colonne de cavalier : c'est Fb5.",
            ),
            Play(
                FOUR_KNIGHTS + " Bb5 Bb4 O-O O-O",
                "Bxc6",
                "6. BxKt",
                "On écrit la pièce prise, pas la case. Un seul cavalier est à portée d'un fou.",
            ),
            Play("d4 d5", "c4", "2. P-QB4", "QB est la colonne c : c'est le gambit dame."),
            Play("e4 e5 Nf3 Nc6 Bc4", "Nf6", "3... Nf6", "Notation anglaise moderne : N est le cavalier."),
            Play("e4 e5 Nf3 Nc6 Bc4 Nf6 O-O Be7", "Re1", "5. Re1", "R est la tour, « rook ». Le roi serait K."),
        ),
    ),
    NotationLesson(
        "capablanca-1",
        "Lire une partie de Capablanca (1/2)",
        (
            "Capablanca, champion du monde de 1921 à 1927, a mis cette partie dans son livre de 1921. Il a les noirs "
            "contre W. Winter, à Hastings en 1919.",
            "Joue les coups des deux camps, comme si tu suivais le livre sur un échiquier. Regarde le fou blanc.",
        ),
        (
            Read(
                "Les treize premiers coups",
                "",
                WINTER_1,
                "Le fou f3 vient de prendre un cavalier. À suivre dans la seconde partie.",
                (
                    (8, "Les quatre cavaliers et les deux fous sont sortis. La position est symétrique."),
                    (16, "« h6 » est un coup de pion : le fou g5 est attaqué."),
                    (20, "« g5 » attaque encore le fou. Il n'a plus que g3 pour s'échapper sans être pris."),
                    (21, "Le « + » compte : les noirs doivent répondre à l'échec."),
                    (23, "Le fou blanc est en g3. Retiens cette case."),
                ),
            ),
        ),
        CAPABLANCA,
    ),
    NotationLesson(
        "capablanca-2",
        "Lire une partie de Capablanca (2/2)",
        (
            "Suite de la partie. Cherche les coups où deux tours pouvaient aller sur la même case : le livre précise "
            "alors laquelle.",
            "L'idée de Capablanca : le fou de g3 reste enfermé derrière ses pions, et les noirs jouent à l'autre bout "
            "de l'échiquier comme s'ils avaient une pièce de plus.",
        ),
        (
            Read(
                "Du 14e coup à l'abandon",
                WINTER_1,
                WINTER_2,
                "Les blancs abandonnent au 29e coup. Le fou n'a jamais rejoué depuis g3.",
                (
                    (
                        4,
                        "Avec « f6 », le mur e5, f6, g5 est fini. Le fou g3 ne peut plus aller qu'en h2 sans être pris.",
                    ),
                    (12, "« Tfb8 » : la tour de la colonne f. Celle de a8 pouvait aussi aller en b8."),
                    (19, "« Tha1 » : la tour de la colonne h. L'autre, en a2, pouvait aussi aller en a1."),
                    (24, "Les noirs ouvrent la colonne b, loin du fou blanc."),
                ),
            ),
        ),
        CAPABLANCA,
    ),
)
