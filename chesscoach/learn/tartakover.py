"""Cours d'après le « Bréviaire des échecs » de Tartakover, Stock, 1934 (D-030).

Le livre reste protégé aux États-Unis, où le dépôt est public : rien n'en est recopié, sauf de courtes citations avec leur
page. Il n'a pas été lu en entier : ``book`` dit pour chaque leçon ce qui en vient, d'après les relevés d'Edward Winter
(Chess Notes), ou qu'aucun passage n'a été vérifié. Les coups sont des faits ; les textes sont écrits pour ChessCoach.
``python -m chesscoach.learn.tartakover`` contrôle les coups avec Stockfish et écrit ``tartakover_facts.json``.
"""

from __future__ import annotations

import sys
from pathlib import Path

from chesscoach.learn.model import Exercise
from chesscoach.learn.strategy import Course, Find, Game, Guided, StrategyLesson

SOURCE = (
    "D'après Xavier Tartakover, « Bréviaire des échecs » (Stock, 1934). Les citations et leurs pages viennent des relevés "
    "d'Edward Winter (chesshistory.com), pas d'une lecture du livre entier. Le reste est écrit pour ChessCoach."
)
UNSEEN = "Aucun passage vérifié sur ce thème. La leçon s'appuie sur une partie de Tartakover, pas sur le livre."

GAMES: dict[str, Game] = {
    "maroczy": Game(
        "Maróczy",
        "Tartakover",
        "Teplitz-Schönau, 1922",
        "d4 e6 c4 f5 Nc3 Nf6 a3 Be7 e3 O-O Bd3 d5 Nf3 c6 O-O Ne4 Qc2 Bd6 b3 Nd7 Bb2 Rf6 Rfe1 Rh6 g3 Qf6 Bf1 g5 Rad1 g4 "
        "Nxe4 fxe4 Nd2 Rxh2 Kxh2 Qxf2+ Kh1 Nf6 Re2 Qxg3 Nb1 Nh5 Qd2 Bd7 Rf2 Qh4+ Kg1 Bg3 Bc3 Bxf2+ Qxf2 g3 Qg2 Rf8 Be1 "
        "Rxf1+ Kxf1 e5 Kg1 Bg4 Bxg3 Nxg3 Re1 Nf5 Qf2 Qg5 dxe5 Bf3+ Kf1 Ng3+",
    ),
    "przepiorka": Game(
        "Tartakover",
        "Przepiórka",
        "Budapest, 1929",
        "e4 c6 d4 d5 f3 dxe4 fxe4 e5 Nf3 exd4 Bc4 Be6 Bxe6 fxe6 O-O Be7 Nxd4 Qd7 Qh5+ Kd8 Be3 c5 Rd1 cxd4 Rxd4 Bd6 e5 "
        "Nf6 exf6 gxf6 Nc3",
    ),
    "schlechter": Game(
        "Tartakover",
        "Schlechter",
        "Saint-Pétersbourg, 1909",
        "e4 e5 f4 Bc5 Nf3 d6 fxe5 dxe5 c3 Nf6 Nxe5 O-O d4 Bd6 Nf3 Nxe4 Bd3 Re8 O-O h6 Nbd2 Nf6 Nc4 c5 Nfe5 cxd4 Nxf7 Kxf7 "
        "Qh5+ Kg8 Rxf6 Re1+ Rf1 Rxf1+ Bxf1 Bf8 Bxh6 Qf6 Bg5 Qf5 Nd6 Bxd6 Bc4+ Be6 Rf1 Qxf1+ Bxf1 Nd7 Bd3 Nf8 cxd4 Bf7 Qf3 "
        "Ne6 Be3 Rb8 g4 g5 Qf6 Bf8 Bh7+ Kxh7 Qxf7+ Ng7 Bxg5",
    ),
    "holzhausen": Game(
        "von Holzhausen",
        "Tarrasch",
        "Francfort, 1912",
        "e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O d6 Nxd4 Be7 Nc3 O-O h3 Re8 Re1 Nd7 Bxf7+ Kxf7 Ne6 Nde5 Qh5+ Kg8 Nxd8 Rxd8 Nd5",
    ),
    "mieses": Game(
        "Tartakover",
        "Mieses",
        "Baden-Baden, 1925",
        "d4 f5 e4 fxe4 Nc3 Nf6 g4 d5 g5 Ng8 f3 exf3 Qxf3 e6 Bd3 g6 Nge2 Qe7 Bf4 c6 Be5 Bg7 Qg3 Na6 O-O Bd7 Bd6 Qd8 Qf4",
    ),
    "kesten": Game(
        "Kesten",
        "Tritch",
        "Paris, 1933",
        "e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 Bb4+ Nd2 Qg5 Nf3 Bxd2+ Nxd2 Qxg2 Qb3 Qxh1+ Ke2 Qg2 Bxf7+ Kf8 Nf3 Nh6 Bh5 Rg8 "
        "Qe6 dxe6 Ba3+ c5 Bxc5#",
    ),
    "bernstein-1937": Game(
        "O. Bernstein",
        "Tartakover",
        "Paris, 1937",
        "e4 e5 Nf3 d6 d4 Nf6 dxe5 Nxe4 Bc4 Be6 Bxe6 fxe6 Qe2 d5 Qb5+ Nc6 Nd4 Qd7 Qxb7 Bb4+ c3 Nxd4 Qxa8+ Ke7 Qxh8 Qb5 "
        "Qxg7+ Ke8 Qg4 Qd3 Bd2 Nc2+ Kd1 Nxf2+",
    ),
    "colle": Game(
        "Tartakover",
        "Colle",
        "Bartfeld, 1926",
        "b4 e5 Bb2 f6 e4 Bxb4 Bc4 Ne7 f4 d5 exd5 exf4 Qf3 Bd6 Ne2 Ng6 d4 Qe7 Bc1 Bf5 Bd3 Bxd3 Qxd3 O-O O-O Re8 Nxf4 Nxf4 "
        "Bxf4 Bxf4 Rxf4 Na6 Nd2 Qe3+ Qxe3 Rxe3 Rb1 Rc3 Rb2 b6 Rf3 Rxf3 gxf3 Rd8 c4 Nb8 Kf2 Kf7 a4 c6 dxc6 Nxc6 d5 Na5 Ke3 "
        "Nb7 Kd4 Rc8 Ne4 h6 a5 f5 axb6 fxe4 bxa7",
    ),
}

LESSONS: tuple[StrategyLesson, ...] = (
    StrategyLesson(
        "roquer",
        "Roquer d'abord, philosopher ensuite",
        (
            "Le roi au centre se trouve sur le chemin des tours et de la dame. Mets-le à l'abri avant de chercher une "
            "idée brillante : le roque sort aussi une tour.",
            "Contre Przepiórka, Tartakover roque au lieu de reprendre un pion. Son adversaire n'en aura jamais le temps.",
        ),
        "Mon roi est-il à l'abri ? Et le sien ?",
        (
            Guided(
                "przepiorka",
                "Le roi noir reste au centre",
                9,
                31,
                {
                    11: "le fou sort et vise f7. Le pion d4 peut attendre.",
                    13: "l'échange abîme les pions noirs : e6 est isolé et la colonne f s'ouvre.",
                    15: "le roi est à l'abri et la tour occupe la colonne f. Le pion d4 ne s'échappera pas.",
                    17: "le pion est repris, et le cavalier attaque e6.",
                    19: "échec : le roi noir doit bouger ou affaiblir encore ses pions.",
                    21: "une pièce de plus en jeu, et d4 est soutenu.",
                    23: "la tour se place face au roi et à la dame, sur la même colonne.",
                    25: "la tour reprend. La dame d7 est devant son roi : elle ne peut pas quitter la colonne.",
                    27: "le fou d6 est attaqué, et il protège la dame de la tour : il ne peut pas partir.",
                },
                "Les noirs abandonnent. Ils n'ont jamais roqué, et leurs deux tours n'ont pas bougé.",
            ),
            Find(
                "schlechter",
                19,
                "O-O",
                "La tour e8 regarde ton roi à travers le cavalier e4. Que fais-tu ?",
                "Le roi quitte la colonne e avant que le cavalier ne bouge avec échec. Prendre en e4 tout de suite laisse "
                "la tour reprendre avec échec.",
            ),
        ),
        "« Primum roquari, deinde philosophari » : roquer d'abord, philosopher ensuite (p. 83 de l'édition anglaise de "
        "1937 ; Winter renvoie à la p. 108 de l'édition française).",
    ),
    StrategyLesson(
        "f7",
        "Frapper en f7",
        (
            "Près du roi noir, f7 est souvent la case la moins bien gardée : avant le roque, seul le roi la protège. Un "
            "fou en c4, un cavalier en e5 ou en g5 la visent.",
            "Avant de donner une pièce en f7, cherche le coup qui suit. Ici, c'est lui qui fait tout.",
        ),
        "Qui protège f7 ? Et si le roi prend, quel est mon coup suivant ?",
        (
            Guided(
                "holzhausen",
                "Tarrasch enferme sa dame",
                17,
                27,
                {
                    19: "9... Cd7 a coupé la route du fou c8. La case e6 n'est plus gardée que par le pion f7.",
                    21: "le cavalier attaque la dame, qui n'a aucune case. Si le roi le prend, il est mat.",
                    23: "un échec avant de prendre : la dame noire ne s'échappera pas.",
                    25: "la dame tombe.",
                    27: "le cavalier attaque e7 et c7. Tarrasch abandonne.",
                },
                "Une dame pour deux pièces. L'erreur était 9... Cd7, un coup d'apparence naturelle.",
            ),
            Exercise(
                "r1bqr3/pppnb1pp/2npk3/8/4P3/2N4P/PPP2PP1/R1BQR1K1 w - - 0 12",
                "Et si Tarrasch avait pris le cavalier e6 avec son roi ? Trouve le mat le plus court.",
                "Qd5+ Kf6 Qf5",
                "Mat. Selon Winter, le Bréviaire donne cette fin comme la vraie, avec Hambourg et 1910. Les revues de "
                "1912 montrent que Tarrasch a joué 11... Cde5.",
            ),
            Find(
                "schlechter",
                27,
                "Nxf7 Kxf7 Qh5+",
                "Trois de tes pièces regardent vers le roi noir. Commence.",
                "Le cavalier attaque la dame, donc le roi doit prendre, et la dame arrive avec échec.",
            ),
            Find(
                "schlechter",
                31,
                "Rxf6",
                "Le roi est revenu en g8. Que garde encore la position noire ?",
                "Le cavalier f6 gardait e8 et chassait ta dame. Si la dame prend la tour, Dxe8+ gagne l'autre.",
            ),
        ),
        "La partie von Holzhausen – Tarrasch est aux pages 108-109, avec la fin inexacte de l'exercice 2 (Winter, "
        "C.N. 6382).",
    ),
    StrategyLesson(
        "gambit",
        "Un gambit : des pions contre du temps",
        (
            "Un gambit donne un ou deux pions pour sortir ses pièces plus vite. Il ne vaut que si tu te sers de cette "
            "avance tout de suite.",
            "Dans le gambit danois, les blancs en donnent deux. Leurs fous visent alors tout le côté roi. Les noirs, "
            "eux, partent à la chasse avec la dame seule.",
        ),
        "Combien de pièces ai-je sorties ? Combien en a-t-il sorties ?",
        (
            Guided(
                "kesten",
                "La dame noire se promène",
                5,
                26,
                {
                    9: "les deux fous sont dehors et visent f7 et g7. Les noirs n'ont encore rien sorti.",
                    13: "le cavalier attaque la dame : un coup de développement qui gagne un temps.",
                    15: "le cavalier reprend. Les noirs n'ont plus que leur dame en jeu.",
                    19: "le roi sort de l'échec, et la tour a1 attaque maintenant la dame h1.",
                    21: "un pion et un échec : le roi noir ne pourra plus roquer.",
                    23: "le cavalier ferme la diagonale de la dame. Il menace aussi Tg1, qui l'attaquerait.",
                    25: "le fou garde e8, la case de fuite du roi. Une surprise se prépare.",
                },
                "Selon Stockfish, la partie est égale avant 13... Tg8. Cette tour bouche la dernière case du roi.",
                {
                    7: "le second pion est offert. Stockfish préfère le reprendre par 4. Cxc3.",
                    17: "Kesten laisse sa tour h1. Stockfish n'est pas d'accord : 9. Dh5 était bien plus fort.",
                },
            ),
            Find(
                "kesten",
                27,
                "Qe6",
                "Le roi noir n'a plus de case. Où menaces-tu mat ?",
                "La dame menace mat en e8. Si le pion d la prend, il ouvre la porte à l'autre fou.",
            ),
            Find(
                "kesten",
                29,
                "Ba3+ c5 Bxc5",
                "Les noirs ont pris ta dame. Termine.",
                "Mat avec les deux fous. La dame noire est restée en g2 : elle n'a rien pu défendre.",
            ),
        ),
        "Cette partie est aux pages 95-96 de l'édition anglaise de 1937. Winter ne l'a trouvée dans aucune édition "
        "française (C.N. 9196).",
    ),
    StrategyLesson(
        "menacer",
        "Menacer à chaque coup",
        (
            "Un coup qui menace quelque chose choisit à la place de l'adversaire. S'il doit répondre à chaque fois, il ne "
            "sort plus ses pièces.",
            "Contre Mieses, Tartakover a un pion de moins au début, puis chaque coup blanc amène une pièce vers le "
            "roi. Quinze coups suffisent.",
        ),
        "Que menace mon coup ? Que doit-il faire pour y répondre ?",
        (
            Guided(
                "mieses",
                "Une pièce de plus à chaque coup",
                17,
                27,
                {
                    17: "la dernière pièce légère du côté roi sort, et le roque est prêt.",
                    19: "le fou prend la diagonale de c7 et de b8.",
                    21: "la tour h8 est attaquée : le fou f8 doit venir en g7, et la case d6 perd son gardien.",
                    23: "la dame se place derrière le fou e5. Quand il ira en d6, elle le soutiendra.",
                    25: "le roi à l'abri, et la tour arrive sur la colonne f ouverte.",
                    27: "la dame est attaquée, et le roi noir perd la case f8.",
                },
                "Le roi noir n'a plus une seule case. Il ne manque qu'un attaquant.",
            ),
            Find(
                "mieses",
                29,
                "Qf4",
                "Le roi noir ne peut plus bouger. Prépare le mat.",
                "La dame menace mat en f7, soutenue par la tour. Mieses abandonne : la moindre défense coûte trop cher.",
            ),
        ),
        "Parmi ses maximes et conseils, le livre cite, en l'attribuant à Tarrasch, l'idée que la menace est plus forte que "
        "son exécution (p. 229 de l'édition anglaise ; Winter, C.N. 4328).",
    ),
    StrategyLesson(
        "gourmandise",
        "Ne pas tout prendre",
        (
            "Une dame qui part manger des tours dans un coin ne défend plus son roi. Avant de prendre, regarde ce que "
            "l'autre fera pendant ce temps.",
            "Tu as les noirs contre Bernstein. Tu vas donner deux tours : compte plutôt les pièces blanches qui "
            "défendent leur roi.",
        ),
        "Si je prends, combien de coups ma pièce sera-t-elle absente ?",
        (
            Guided(
                "bernstein-1937",
                "Deux tours contre un roi",
                19,
                29,
                {
                    20: "échec d'abord. La tour a8 est attaquée, mais les blancs n'ont pas le temps de souffler.",
                    22: "le cavalier prend au centre. La tour a8 est abandonnée.",
                    26: "la dame blanche est dans le coin. La noire menace mat en e2, soutenue par le cavalier d4.",
                    28: "le roi sort de l'échec, et la menace en e2 demeure.",
                },
                "Les blancs ont pris deux tours contre un cavalier, mais leurs pièces de l'aile dame n'ont pas bougé.",
                {24: "Stockfish préfère 12... Rf7. La suite reste très difficile pour les blancs."},
            ),
            Find(
                "bernstein-1937",
                30,
                "Nc2+",
                "La dame blanche est revenue en g4. Trouve mieux que Tartakover, qui a joué Dd3.",
                "L'échec force le roi en d1. La dame vient alors en d3 avec un nouvel échec, sans laisser aux blancs le "
                "temps de se défendre.",
            ),
            Find(
                "bernstein-1937",
                32,
                "Nc2+ Kd1 Nxf2+",
                "Après 15... Dd3 16. Fd2, le même échec marche encore. Trouve aussi la suite.",
                "Le second cavalier attaque ensemble le roi, la dame et la tour h1 : Bernstein abandonne. La meilleure défense était 16. Dh5+, un échec.",
            ),
        ),
        UNSEEN,
    ),
    StrategyLesson(
        "plan",
        "Un plan, même douteux",
        (
            "Sans plan, on joue des coups qui ne s'aident pas. Avec un plan simple, chaque coup prépare le suivant, et tu "
            "peux toujours en changer.",
            "Tu as les noirs contre Maróczy. Le plan tient en une phrase : toutes les pièces vers h2. Un cavalier au "
            "centre, un fou, une tour, la dame, puis les pions.",
        ),
        "Quel est mon plan, en une phrase ? Ce coup y participe-t-il ?",
        (
            Guided(
                "maroczy",
                "Toutes les pièces vers h2",
                15,
                32,
                {
                    16: "le cavalier s'installe au centre et ouvre la route de la dame et de la tour.",
                    18: "le fou vise h2.",
                    22: "la tour passe devant ses pions pour rejoindre l'aile roi.",
                    24: "deux attaquants sur h2. Maróczy vient d'ôter sa tour de f1 : f2 est plus faible.",
                    28: "les pions suivent. Le roi noir n'est pas en danger, car le centre est fermé.",
                    30: "le cavalier f3 est chassé, et avec lui un défenseur de h2.",
                    32: "la bonne reprise : la colonne f s'ouvre, et la dame voit f2.",
                },
                "Tout est en place : le fou et la tour sur h2, la dame sur f2.",
                {26: "la dame rejoint l'attaque. Stockfish choisit un autre ordre, avec le même plan."},
            ),
            Guided(
                "maroczy",
                "Le sacrifice",
                33,
                40,
                {
                    36: "la dame entre avec échec. C'était le but de la tour donnée en h2.",
                    38: "pas de hâte : une pièce de plus rejoint l'attaque, et le fou c8 est libéré.",
                    40: "un troisième pion. Le roi blanc n'a plus personne devant lui.",
                },
                "Les noirs ont une tour de moins contre trois pions, mais le roi blanc est seul. Maróczy abandonne au 35e "
                "coup.",
                {34: "la tour se donne. Le coup est bon, même si Stockfish trouve plus fort sans rien donner."},
            ),
        ),
        "« Mieux vaut un plan douteux que pas de plan du tout » (p. 65 de l'édition de 1934 ; Winter, C.N. 9179).",
    ),
    StrategyLesson(
        "finale-active",
        "En finale, le roi avance",
        (
            "Sans les dames, le roi n'a plus grand-chose à craindre. Il devient une pièce comme les autres : amène-le au "
            "centre, à côté de tes pions passés.",
            "Contre Colle, la finale est presque égale. Tartakover soutient son pion d, fait venir son roi, et attend "
            "une faute.",
        ),
        "Où mon roi serait-il le plus utile ?",
        (
            Guided(
                "colle",
                "Le roi et le pion d",
                38,
                61,
                {
                    39: "la tour défend c2 et garde un œil sur b7.",
                    41: "la tour active des noirs doit s'échanger ou reculer.",
                    45: "le pion d5 est soutenu par un second pion.",
                    47: "les dames sont parties, le roi se met en marche.",
                    49: "le pion a va attaquer b6.",
                    53: "le pion passé avance et chasse le cavalier.",
                    55: "encore un pas vers le centre.",
                    57: "le roi soutient ses deux pions. C'est la meilleure pièce de l'échiquier.",
                    59: "le cavalier vient au centre, protégé par le pion f3.",
                    61: "si le pion b6 prend, la tour b2 prend le cavalier b7.",
                },
                "Colle a manqué 30... f5. Son cavalier et sa tour sont liés à la défense.",
                {43: "la reprise garde la case e4 pour le cavalier."},
            ),
            Find(
                "colle",
                65,
                "bxa7",
                "Les noirs ont pris ton cavalier. Reprends-tu en e4 ?",
                "Non : le pion a7 va se promouvoir, et il ouvre aussi la tour sur b7. Colle abandonne.",
            ),
        ),
        UNSEEN,
    ),
)

COURSE = Course(GAMES, LESSONS, Path(__file__).with_name("tartakover_facts.json"), SOURCE)

if __name__ == "__main__":
    sys.exit(COURSE.main())
