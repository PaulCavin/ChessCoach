"""Contenu du parcours (D-018) : étapes, leçons, parties modèles, positions à jouer.

Les idées viennent de méthodes de coachs connus, citées dans ``sources`` ; les textes et les positions sont
propres au projet. La plupart des positions tactiques sortent des parties du tournoi de calibration (D-019).
Chaque solution est vérifiée par Stockfish : ``python -m chesscoach.learn.check``.
"""

from __future__ import annotations

from chesscoach.learn.model import Exercise, Lesson, ModelGame, Source, Sparring, Stage
from chesscoach.taxonomy.tags import Tag

STAGES: tuple[Stage, ...] = (
    Stage(1, "Ne plus donner ses pièces", 0, "Prendre ce qui est gratuit, protéger le reste, savoir mater."),
    Stage(2, "Voir les menaces", 800, "Regarder les échecs et les captures des deux camps avant chaque coup."),
    Stage(3, "Calculer", 1100, "Voir deux ou trois coups plus loin, puis simplifier quand on est devant."),
    Stage(4, "Jouer avec un plan", 1400, "Activer ses tours, calculer jusqu'au bout, tenir les finales de tours."),
    Stage(5, "Convertir et défendre", 1800, "Mener une attaque à terme et trouver le seul coup qui sauve."),
)

HABITS = Source(
    "chessbrah (Aman Hambleton)", "Building Habits, partie 1", "https://www.youtube.com/watch?v=p8pZbhjL-fQ"
)
HABITS_ALL = Source(
    "chessbrah (Aman Hambleton)",
    "Building Habits, la série",
    "https://www.youtube.com/playlist?list=PL8N8j2e7RpPnpqbISqi1SJ9_wrnNU3rEm",
)
HABITS_1500 = Source(
    "chessbrah (Aman Hambleton)",
    "Building Habits, partie 26 (1500-1550)",
    "https://www.youtube.com/watch?v=G6niGwNcxX4",
)
UNDEFENDED = Source(
    "John Bartholomew", "Chess Fundamentals 1 : Undefended Pieces", "https://www.youtube.com/watch?v=Ao9iOeK_jvU"
)
COORDINATION = Source(
    "John Bartholomew", "Chess Fundamentals 2 : Coordination", "https://www.youtube.com/watch?v=TWJ6751RRis"
)
MISTAKES = Source(
    "John Bartholomew", "Chess Fundamentals 3 : Typical Mistakes", "https://www.youtube.com/watch?v=I5o2d9slUCM"
)
TRADES = Source("John Bartholomew", "Chess Fundamentals 5 : Trades", "https://www.youtube.com/watch?v=8kdjSqNcViw")
NARODITSKY = Source(
    "Daniel Naroditsky", "Beginner to Master, partie commentée", "https://www.youtube.com/watch?v=OE2pJpVVzYw"
)
FR_GAMES = Source(
    "En français", "Parties d'échecs pédagogiques, 800-1200", "https://www.youtube.com/watch?v=IBwHBS5ynrE"
)
FR_1000 = Source("Blitzstream (extraits)", "Bloqué à 1000 Elo", "https://www.youtube.com/watch?v=IC3BMNKU494")
FR_EASY = Source("Blitzstream Facile", "la chaîne pour débuter", "https://www.youtube.com/@blitzstreamfacile")
FR_TACTICS = Source(
    "En français", "Entraînement tactique avec Blitzstream", "https://www.youtube.com/watch?v=0ftE_VH64P8"
)
ROOKS = Source("En anglais", "Les positions de Lucena et Philidor", "https://www.youtube.com/watch?v=rDist9x7szE")


SPARRINGS: dict[str, Sparring] = {
    s.id: s
    for s in (
        Sparring(
            "mat-deux-tours",
            "Mater avec deux tours",
            "8/8/8/4k3/8/8/8/RR4K1 w - - 0 1",
            "win",
            "Une tour coupe une rangée, l'autre donne échec sur la suivante. Répète jusqu'au bord.",
        ),
        Sparring(
            "mat-dame",
            "Mater avec la dame",
            "8/8/8/4k3/8/8/8/3QK3 w - - 0 1",
            "win",
            "Enferme le roi avec la dame, approche le tien, et attention au pat.",
        ),
        Sparring(
            "mat-tour",
            "Mater avec une tour",
            "8/8/8/4k3/8/8/8/R3K3 w - - 0 1",
            "win",
            "La tour coupe, ton roi gagne l'opposition, puis échec : l'adversaire recule d'une rangée.",
        ),
        Sparring(
            "pion-gagner",
            "Roi et pion : gagner",
            "4k3/8/8/4K3/4P3/8/8/8 w - - 0 1",
            "win",
            "Ton roi passe devant le pion et prend les cases clés.",
        ),
        Sparring(
            "pion-annuler",
            "Roi contre roi et pion : tenir",
            "8/4k3/8/3KP3/8/8/8/8 b - - 0 1",
            "draw",
            "Garde l'opposition et recule tout droit quand il le faut.",
        ),
        Sparring(
            "piece-de-plus",
            "Gagner avec un cavalier de plus",
            "r2q1rk1/pp3ppp/2p2n2/8/3P4/2N2N2/PP3PPP/R2Q1RK1 w - - 0 1",
            "win",
            "Échange les pièces, garde les pions, évite les complications.",
        ),
        Sparring(
            "pions-de-plus",
            "Finale de pions : un pion de plus",
            "8/6k1/8/pp6/8/PP6/1KP5/8 w - - 0 1",
            "win",
            "Crée un pion passé et accompagne-le avec ton roi.",
        ),
        Sparring(
            "lucena",
            "Lucena : construire le pont",
            "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
            "win",
            "Éloigne le roi noir, puis abrite le tien des échecs avec ta tour.",
        ),
        Sparring(
            "philidor",
            "Philidor : tenir la nulle",
            "4k3/R7/7r/3KP3/8/8/8/8 b - - 0 1",
            "draw",
            "Tour sur la 6e rangée. Quand le pion avance, passe derrière et donne des échecs.",
        ),
    )
}


LESSONS: tuple[Lesson, ...] = (
    # --- étape 1 --------------------------------------------------------------------------------------------
    Lesson(
        "gratuit",
        1,
        "Prendre ce qui est gratuit",
        (
            "Avant de chercher un beau coup, regarde si l'adversaire a laissé une pièce sans défense. "
            "À ce niveau, c'est ce qui décide la plupart des parties.",
            "Compte ce que tu prends et ce que tu rends : pion 1, cavalier et fou 3, tour 5, dame 9.",
        ),
        "Est-ce que je peux prendre quelque chose sans rien perdre ?",
        (HABITS, UNDEFENDED, FR_EASY),
        (
            Exercise(
                "r1bqkb1r/pppppp1p/5np1/3P4/1n6/2P2N2/PP2PPPP/RNBQKB1R w KQkq - 1 5",
                "Une pièce noire est mal placée. Prends-la.",
                "cxb4",
                "Le cavalier b4 était attaqué par ton pion c3, et rien ne le défendait.",
            ),
            Exercise(
                "rn1qk2r/ppN2pbp/5n2/3ppb2/P7/4P2N/1PPP3P/R1BQKB1R b KQkq - 0 10",
                "Un cavalier blanc te donne échec. Que fais-tu ?",
                "Qxc7",
                "Rien ne protège le cavalier c7. Devant un échec, regarde toujours si tu peux prendre la pièce.",
            ),
            Exercise(
                "r1bqk2r/pppp2pp/2n2p2/4b1B1/5Pn1/2P2Q1N/PP2P1PP/RN2KB1R w KQkq - 0 9",
                "Plusieurs pièces se touchent. Laquelle est gratuite ?",
                "Qxg4",
                "Le cavalier g4 n'a aucun défenseur. Prendre en f6 ou en e5 rapportait moins.",
            ),
            Exercise(
                "rnb2knr/3p1p1p/1p2pbp1/2p3B1/p2P2Pq/2N4N/PPPQPP1P/R2K1BR1 w - - 2 13",
                "Cherche la plus grosse prise.",
                "Bxh4 Bxh4",
                "La dame est défendue, mais elle vaut 9 et ton fou 3. Un bon échange, c'est d'abord un calcul.",
            ),
        ),
        tags=(Tag.HANGING_PIECE,),
    ),
    Lesson(
        "abri",
        1,
        "Mettre ses pièces à l'abri",
        (
            "Quand l'adversaire joue, demande-toi ce que son coup attaque. Une pièce attaquée peut partir, "
            "être défendue, ou être cachée derrière une autre.",
            "Compare les valeurs : une pièce attaquée par un pion doit presque toujours bouger, même si elle est défendue.",
        ),
        "Qu'est-ce que son dernier coup attaque ?",
        (UNDEFENDED, HABITS, FR_GAMES),
        (
            Exercise(
                "r1bqk2r/ppp2ppp/2np1n2/2b1p3/1PB1P3/P1PP1N2/5PPP/RNBQK2R b KQkq - 0 7",
                "Le pion b4 vient d'attaquer ton fou.",
                "Bb6",
                "En b6, le fou est à l'abri et vise toujours le centre et f2.",
            ),
            Exercise(
                "rn1qkb1r/1p1bp2p/2p2ppn/p2p2N1/P2P4/1PP1P2P/2Q2PP1/RNB1KB1R w KQkq - 0 11",
                "Le pion f6 attaque ton cavalier.",
                "Nf3",
                "Une pièce attaquée par un pion doit bouger. En f3, le cavalier retrouve une bonne case.",
            ),
            Exercise(
                "rn1q1rk1/1pp2pbp/3p1ppP/8/p1PP2b1/5N2/PP2PPP1/RN1QKB1R b KQ - 0 10",
                "Le pion h6 attaque ton fou g7. Garde-le.",
                "Bh8",
                "h8 est la seule case sûre. Le fou y garde la grande diagonale.",
            ),
            Exercise(
                "rnb1kbnr/ppp2ppp/3pq3/4p3/8/2N1P1PB/PPPP1P1P/R1BQK1NR b KQkq - 2 5",
                "Ta dame est attaquée par le fou h3. Regarde aussi ce qu'il y a derrière elle.",
                "f5",
                "Si la dame quitte la diagonale, le fou c8 tombe. Le pion f5 ferme la ligne et protège les deux.",
            ),
        ),
        tags=(Tag.HANGING_PIECE, Tag.IGNORED_THREAT),
    ),
    Lesson(
        "mat-en-un",
        1,
        "Mater en un coup",
        (
            "Un mat, c'est un échec sans aucune sortie : le roi ne peut pas fuir, rien ne peut s'interposer, "
            "et la pièce qui donne échec ne peut pas être prise.",
            "Quand le roi adverse a peu de cases, regarde tous tes échecs, un par un.",
        ),
        "Est-ce que j'ai un échec, et le roi a-t-il une sortie ?",
        (HABITS, FR_EASY),
        (
            Exercise(
                "1rbqkbnr/p2pp1pp/n1p5/5p2/2BPP3/1Q4P1/PP3P1P/RNB1K1NR w KQk - 1 9",
                "Mat en un.",
                "Bf7#",
                "Ta dame protège le fou depuis b3, et le roi est coincé par ses propres pièces.",
            ),
            Exercise(
                "r1b2r1k/ppp3b1/1n1q2Q1/5pNp/PP4nP/3N4/4BPP1/1RB2K1R w - - 1 22",
                "Mat en un.",
                "Qh7#",
                "Le cavalier g5 protège la dame : le roi ne peut pas la prendre.",
            ),
            Exercise(
                "4r3/R6p/3k4/4p1P1/P1n5/5r2/2P4P/2K5 b - - 4 42",
                "Mat en un.",
                "Rf1#",
                "Le roi blanc est coincé sur sa première rangée : c'est le mat du couloir.",
            ),
            Exercise(
                "1r4rk/5p2/3Np2B/pP1nP1pR/8/6P1/5P1P/6K1 w - - 0 30",
                "Mat en un. Regarde ce que cache ton fou.",
                "Bf8#",
                "Le fou s'écarte et c'est la tour h5 qui donne échec. Le fou, lui, contrôle g7.",
            ),
        ),
        tags=(Tag.MISSED_MATE,),
    ),
    Lesson(
        "ouverture",
        1,
        "Bien commencer la partie",
        (
            "Trois choses à faire dans les dix premiers coups : un pion au centre, les cavaliers et les fous "
            "sortis, le roi roqué. Pas besoin d'apprendre des lignes par cœur.",
            "Évite de bouger deux fois la même pièce et de sortir la dame trop tôt.",
        ),
        "Quelle pièce n'a pas encore bougé ?",
        (HABITS, FR_GAMES, FR_EASY),
        (
            Exercise(
                "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
                "Sors un cavalier en attaquant le pion e5.",
                "Nf3",
                "Tu développes une pièce et tu poses une question à l'adversaire en même temps.",
            ),
            Exercise(
                "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2",
                "Défends le pion e5 en sortant un cavalier.",
                "Nc6",
                "Le cavalier défend e5 et va vers le centre. Défendre avec la dame ou le roi gênerait la suite.",
            ),
            Exercise(
                "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
                "Les blancs menacent mat en f7. Pare la menace.",
                "g6/Qe7/Qf6/Nh6",
                "g6 ferme la route de la dame et l'attaque. La dame blanche est sortie trop tôt : elle va perdre du temps.",
            ),
            Exercise(
                "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
                "Mets ton roi en sécurité.",
                "O-O",
                "Le roi quitte le centre et la tour entre en jeu : deux progrès en un coup.",
            ),
        ),
        tags=(Tag.OPENING_PRINCIPLE,),
    ),
    Lesson(
        "mats-elementaires",
        1,
        "Conclure avec une dame ou une tour",
        (
            "Avoir une dame de plus ne suffit pas : il faut savoir mater. La méthode est toujours la même : "
            "enfermer le roi, le pousser au bord, puis donner le coup final.",
            "Le piège, c'est le pat. Avant chaque coup, vérifie que le roi adverse garde une case.",
        ),
        "Après mon coup, le roi adverse peut-il encore bouger ?",
        (HABITS, FR_EASY),
        (
            Exercise(
                "7k/R7/1R6/8/8/8/8/6K1 w - - 0 1",
                "Termine avec les deux tours.",
                "Rb8#",
                "Une tour garde la 7e rangée, l'autre donne échec sur la 8e : c'est l'échelle.",
            ),
            Exercise(
                "7k/8/6K1/8/8/8/8/1Q6 w - - 0 1",
                "Termine avec la dame.",
                "Qb8#",
                "Ton roi garde g7 et h7, la dame tient la 8e rangée.",
            ),
            Exercise(
                "7k/8/6K1/8/8/8/8/R7 w - - 0 1",
                "Termine avec la tour.",
                "Ra8#",
                "Même idée : les rois se font face, et la tour frappe au bord.",
            ),
        ),
        sparrings=("mat-deux-tours", "mat-dame", "mat-tour"),
        tags=(Tag.MISSED_MATE, Tag.ENDGAME_TECHNIQUE),
    ),
    # --- étape 2 --------------------------------------------------------------------------------------------
    Lesson(
        "menaces",
        2,
        "Échecs, captures, menaces",
        (
            "Avant de jouer ton idée, passe en revue les échecs, les captures et les menaces de l'adversaire. "
            "Dix secondes suffisent, et la moitié des gaffes disparaissent.",
            "Le meilleur coup pare souvent la menace en faisant autre chose d'utile.",
        ),
        "S'il pouvait rejouer tout de suite, que ferait-il ?",
        (MISTAKES, NARODITSKY, FR_1000),
        (
            Exercise(
                "r1b1k2r/pp1pppb1/n5pn/qBp4p/3PP3/P3B2P/1PP2PP1/RN1QK1NR w KQkq - 1 8",
                "Tu es en échec, et une autre pièce est attaquée. Règle les deux problèmes.",
                "Nc3",
                "Le cavalier coupe l'échec et défend le fou b5, tout en se développant.",
            ),
            Exercise(
                "r4rk1/1bqn1pbp/2p1pnp1/pp6/2NP1P2/P1N1P3/1PQBB1PP/R3K2R w KQ - 0 15",
                "Le pion b5 attaque ton cavalier. Trouve-lui une case active.",
                "Ne5",
                "Le cavalier se sauve sur une case centrale, soutenue par deux pions.",
            ),
            Exercise(
                "1r1k1q1r/2p1n1p1/1pn4p/p3pbQ1/P2p1P1P/3P2P1/1PP1N1B1/R1B1K2R w KQ - 0 20",
                "Le pion h6 attaque ta dame.",
                "Qh5",
                "h5 est la case qui garde la dame et la pression. Les autres coups perdent du matériel.",
            ),
            Exercise(
                "2b1kb1r/rp3p2/p1np1q1p/2pPp1p1/4Pn1P/4QBP1/PPPB1P2/RN2K1NR b KQk - 2 14",
                "Le pion d5 attaque ton cavalier c6.",
                "Nd4",
                "Le cavalier avance au lieu de reculer. En d4, il est soutenu et attaque f3 et c2.",
            ),
        ),
        tags=(Tag.IGNORED_THREAT, Tag.HANGING_PIECE),
    ),
    Lesson(
        "fourchette",
        2,
        "La fourchette",
        (
            "Une fourchette, c'est une pièce qui en attaque deux à la fois. L'adversaire n'en sauve qu'une.",
            "Cherche-la quand deux pièces adverses sont sans défense, ou quand le roi est à portée d'un échec. "
            "Le cavalier est le spécialiste, mais la dame et la tour savent aussi le faire.",
        ),
        "Quelles pièces adverses ne sont pas défendues ?",
        (UNDEFENDED, FR_TACTICS),
        (
            Exercise(
                "rnb1k1nr/pp1pqppp/2p5/1N2p3/1b2P3/5N2/PPPP1PPP/R1BQKB1R w KQkq - 0 5",
                "Ton cavalier peut attaquer deux pièces d'un coup.",
                "Nc7+ Kd8 Nxa8",
                "Échec au roi et attaque de la tour a8 : le roi bouge, la tour tombe.",
            ),
            Exercise(
                "rnbqkbnr/pp2p1pp/2pp1p2/7N/3P4/P7/1PP1PPPP/RNBQKB1R b KQkq - 1 6",
                "Le cavalier h5 n'est pas défendu. Comment en profiter ?",
                "Qa5+ Qd2 Qxh5",
                "La dame donne échec et regarde h5 sur la même rangée.",
            ),
            Exercise(
                "r1bqkbnr/pp5p/2pp2p1/4Pp2/1nP1P3/1PN3P1/PQ1PN2P/R1B1KB1R b KQkq - 2 10",
                "Trouve la fourchette du cavalier.",
                "Nd3+ Kd1 Nxb2+",
                "Roi et dame en même temps : on appelle ça une fourchette royale.",
            ),
            Exercise(
                "4r1k1/6p1/2p5/2Rp4/1p5N/2b4P/1P6/3B1K2 b - - 0 56",
                "Une tour aussi peut attaquer deux pièces.",
                "Re1+ Kf2 Rxd1",
                "La tour, protégée par le fou, donne échec et attaque le fou d1.",
            ),
        ),
        tags=(Tag.CALCULATION_ERROR,),
    ),
    Lesson(
        "clouage",
        2,
        "Le clouage",
        (
            "Une pièce est clouée quand elle ne peut pas bouger sans exposer une pièce plus importante derrière elle. "
            "Si c'est le roi, elle n'a même pas le droit de quitter la ligne.",
            "Quand le roi et la dame adverses sont alignés, cherche un fou ou une tour pour occuper la ligne.",
        ),
        "Deux pièces adverses sont-elles sur la même ligne ?",
        (COORDINATION, FR_TACTICS),
        (
            Exercise(
                "4k3/pp3ppp/8/4q3/8/8/PP3PPP/R4K2 w - - 0 1",
                "La dame et le roi noirs sont sur la même colonne.",
                "Re1 Qxe1+ Kxe1",
                "La dame est clouée : elle peut prendre la tour, mais ton roi la reprend.",
            ),
            Exercise(
                "r1bk1bnr/pppp1ppp/n4q2/4p3/P6P/2PP4/1P2PPP1/RNBQKBNR w KQ - 1 5",
                "Le roi noir est en d8. Qu'est-ce que cela permet ?",
                "Bg5",
                "Le fou cloue la dame sur le roi. Elle ne peut pas quitter la diagonale.",
            ),
            Exercise(
                "1rb1k2r/4qp2/p2p2p1/1ppP3n/2P4P/P1NQ1P2/1P5R/R4KN1 w - - 0 29",
                "Même idée, dans une position plus chargée.",
                "Re1",
                "La colonne e est ouverte et la dame est devant son roi.",
            ),
            Exercise(
                "8/5pk1/5n1p/4r3/P2Q2Pp/1P3p2/8/3K4 b - - 1 59",
                "À toi de clouer la dame blanche.",
                "Rd5 Qxd5 Nxd5",
                "La tour est soutenue par le cavalier f6 : tu gagnes la dame contre une tour.",
            ),
        ),
        tags=(Tag.CALCULATION_ERROR,),
    ),
    Lesson(
        "couloir",
        2,
        "Le mat du couloir",
        (
            "Un roi roqué derrière trois pions qui n'ont pas bougé est à l'abri, mais il est aussi enfermé. "
            "Une tour ou une dame sur la dernière rangée peut le mater.",
            "Donne une sortie à ton roi avec h3 ou h6 quand tu as un coup tranquille.",
        ),
        "Qui garde ma première rangée ?",
        (MISTAKES, HABITS_ALL),
        (
            Exercise(
                "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
                "Le roi noir n'a pas de sortie.",
                "Rd8#",
                "Ses propres pions l'enferment.",
            ),
            Exercise(
                "4k1nr/2Q1p2p/pr1p1n1b/4Ppp1/1pB2PP1/1b6/1P1K3P/R5BR w k - 3 30",
                "Conclus sur la dernière rangée.",
                "Qc8#",
                "La dame garde aussi d7 : le roi n'a plus de case.",
            ),
            Exercise(
                "3rr1k1/5ppp/8/8/8/3Q4/1q3PPP/3R2K1 w - - 0 1",
                "La 8e rangée semble bien gardée. Compte les attaquants et les défenseurs.",
                "Qxd8 Rxd8 Rxd8#",
                "Tu rends la dame, mais le dernier défenseur a quitté la rangée du roi.",
            ),
        ),
        tags=(Tag.MISSED_MATE, Tag.KING_SAFETY),
    ),
    Lesson(
        "pion-et-roi",
        2,
        "Roi et pion : les règles à connaître",
        (
            "Règle du carré : trace un carré entre le pion et sa case de promotion. Si le roi adverse peut y entrer, "
            "il rattrape le pion.",
            "Opposition : quand les rois se font face avec une case entre eux, celui qui n'a pas le trait est mieux placé.",
        ),
        "Mon roi est-il devant mon pion ?",
        (HABITS_ALL, FR_EASY),
        (
            Exercise(
                "8/8/4k3/P7/8/8/8/7K w - - 0 1",
                "Le roi noir rattrape-t-il ton pion ?",
                "a6",
                "Le roi noir reste en dehors du carré : le pion va seul à dame.",
            ),
            Exercise(
                "8/8/8/P3k3/8/8/8/K7 b - - 0 1",
                "Rattrape le pion.",
                "Kd6/Kd5",
                "Le roi entre dans le carré du pion juste à temps.",
            ),
            Exercise(
                "4k3/8/8/4K3/4P3/8/8/8 w - - 0 1",
                "Fais gagner ton pion.",
                "Ke6/Kd6/Kf6",
                "Le roi passe devant le pion et prend les cases clés. Avancer le pion trop tôt ferait nulle.",
            ),
            Exercise(
                "8/4k3/8/3KP3/8/8/8/8 b - - 0 1",
                "Un seul coup annule.",
                "Kd7",
                "Tu prends l'opposition. Tout autre coup laisse le roi blanc passer.",
            ),
        ),
        sparrings=("pion-gagner", "pion-annuler"),
        tags=(Tag.ENDGAME_TECHNIQUE,),
    ),
    Lesson(
        "partie-opera",
        2,
        "Partie modèle : Morphy à l'Opéra",
        (
            "La partie la plus utile à connaître quand on débute. Morphy sort toutes ses pièces, l'adversaire non, "
            "et la différence suffit.",
            "Regarde combien de pièces noires n'ont jamais bougé à la fin.",
        ),
        "Toutes mes pièces jouent-elles ?",
        (HABITS_ALL, FR_GAMES),
        game=ModelGame(
            "Paul Morphy",
            "Duc de Brunswick et comte Isouard",
            "Paris, 1858",
            "1-0",
            "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 "
            "Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#",
            guess={
                13: "la dame attaque f7 et b7 en même temps. C'est la fourchette de la leçon précédente.",
                19: "Morphy donne un cavalier pour ouvrir le chemin du roi resté au centre.",
                23: "en un coup, le roi est à l'abri et la tour attaque le cavalier cloué en d7.",
                31: "le dernier sacrifice. Le cavalier est obligé de prendre, et la colonne d s'ouvre pour la tour.",
            },
            notes={
                6: "les noirs clouent le cavalier, mais ce fou devra bientôt s'échanger.",
                18: "les noirs perdent encore un temps avec un pion au lieu de se développer.",
                33: "mat. La tour h8 et le fou f8 n'ont jamais bougé.",
            },
        ),
        tags=(Tag.OPENING_PRINCIPLE, Tag.KING_SAFETY),
    ),
    # --- étape 3 --------------------------------------------------------------------------------------------
    Lesson(
        "mat-en-deux",
        3,
        "Mater en deux coups",
        (
            "Commence par les échecs : ils limitent les réponses et rendent le calcul facile. "
            "Pour chacun, demande-toi où le roi peut aller, puis si tu as un mat ensuite.",
            "Si aucun échec ne marche, cherche le coup tranquille qui enlève la dernière sortie.",
        ),
        "Où le roi peut-il aller après mon échec ?",
        (NARODITSKY, FR_TACTICS),
        (
            Exercise(
                "rnb2br1/ppp1nppp/2kqp3/7P/3pP1P1/N1P2P2/PP1PB3/R1BQK1NR w KQ - 3 9",
                "Le roi noir s'est promené. Mat en deux.",
                "Qa4+ Kc5 Qb5#",
                "Le premier échec le pousse en avant, le second ferme la porte.",
            ),
            Exercise(
                "3rkb1r/1pp3pp/p6n/1b1p1p2/3P3P/P1q1P3/4NPP1/RQBK3R b k - 3 17",
                "Mat en deux.",
                "Ba4+ Qc2 Bxc2#",
                "La dame peut s'interposer, mais elle ne fait que retarder le mat.",
            ),
            Exercise(
                "8/k1p5/1p3r2/p3P2p/P2P3N/bP2P1PQ/5q1P/4R2K b - - 2 39",
                "Mat en deux.",
                "Qxe1+ Kg2 Qf1#",
                "Prendre la tour donne échec et ouvre la première rangée.",
            ),
            Exercise(
                "8/8/p2R1pkp/4p1pN/PBp1P1Pb/N4P2/8/2K2b2 w - - 0 41",
                "Aucun échec ne mate tout de suite. Cherche un coup tranquille.",
                "Rd7 Bg3 Rg7#",
                "La tour prépare Tg7 mat, et les noirs n'ont rien contre.",
            ),
        ),
        tags=(Tag.MISSED_MATE,),
    ),
    Lesson(
        "decouverte",
        3,
        "L'attaque à la découverte",
        (
            "Une pièce s'écarte et libère l'action d'une autre placée derrière elle. Tu joues deux coups en un.",
            "Le plus fort est l'échec à la découverte : pendant que le roi répond, ta pièce prend ce qu'elle veut.",
        ),
        "Qu'est-ce qui se passe si cette pièce s'en va ?",
        (COORDINATION, NARODITSKY),
        (
            Exercise(
                "4k3/ppp2ppp/2q5/4N3/8/8/PPP2PPP/4R1K1 w - - 0 1",
                "Ton cavalier cache ta tour. Où doit-il aller ?",
                "Nxc6+",
                "La tour donne échec, et le cavalier prend la dame.",
            ),
            Exercise(
                "3q2k1/5pp1/8/8/8/3B4/5PPP/3R2K1 w - - 0 1",
                "Dégage la colonne d avec gain de temps.",
                "Bh7+ Kxh7 Rxd8",
                "Le fou se sacrifie avec échec, et la tour prend la dame.",
            ),
            Exercise(
                "r5k1/1p4p1/p1np3r/2p5/2P1P2q/3PN1Nb/PP4PK/R3QR2 b - - 1 20",
                "Ton fou h3 bouche la colonne h. Fais-le partir utilement.",
                "Bxg2+",
                "Le fou prend un pion et la dame h4 donne échec.",
            ),
            Exercise(
                "r1bk3r/1p2b3/pqn1p3/3pPp2/1P1p1p1p/PN3Q2/1BP1BKPP/1R2R3 b - - 1 24",
                "Un pion peut aussi découvrir une attaque.",
                "d3+",
                "Le pion ouvre la diagonale de la dame b6 et attaque les deux fous.",
            ),
        ),
        tags=(Tag.CALCULATION_ERROR,),
    ),
    Lesson(
        "defenseur",
        3,
        "Éliminer le défenseur",
        (
            "Quand une pièce tient grâce à un seul défenseur, attaque-toi au défenseur : prends-le, échange-le ou chasse-le.",
            "C'est la façon la plus simple de transformer un échange banal en gain de pièce.",
        ),
        "Qu'est-ce qui défend cette pièce, et puis-je l'enlever ?",
        (UNDEFENDED, TRADES),
        (
            Exercise(
                "1r2kbnr/ppp1p1pp/n1bq4/3N1p1P/3PP3/P4Q2/1PP2PP1/R1B1KBNR b KQk - 0 9",
                "Le cavalier d5 tient grâce à un pion.",
                "fxe4",
                "Le pion e4 disparaît : si la dame reprend, tu prends le cavalier d5.",
            ),
            Exercise(
                "r1b1k2r/ppq3p1/2n1pn1p/8/3pNQ1b/5P1P/PPP1P2R/R1BK1BN1 b kq - 1 15",
                "La dame blanche défend le cavalier e4. Que peux-tu faire ?",
                "Qxf4 Bxf4 Nxe4",
                "Après l'échange des dames, le cavalier e4 a perdu un défenseur et tombe.",
            ),
            Exercise(
                "rn3rk1/2qbb1pp/pp1Np3/2P2p2/2P4P/1N6/PP2QPP1/R1B1K2R b KQ - 3 16",
                "Le cavalier d6 gêne. Qui le soutient ?",
                "bxc5 Bg5 Bxd6",
                "Sans le pion c5, le cavalier d6 n'a plus d'appui.",
            ),
        ),
        tags=(Tag.CALCULATION_ERROR,),
    ),
    Lesson(
        "simplifier",
        3,
        "Échanger quand on est devant",
        (
            "Avec une pièce de plus, chaque échange de pièces rend ton avantage plus grand et enlève des chances à l'adversaire.",
            "Échange les pièces, pas les pions : il t'en faut pour faire une dame. Et si tu es derrière, fais l'inverse.",
        ),
        "Suis-je devant ? Alors, que puis-je échanger ?",
        (TRADES, HABITS_ALL),
        (
            Exercise(
                "2r3k1/3q1ppp/8/8/3Q4/3RB3/5PPP/6K1 w - - 0 1",
                "Tu as déjà un fou de plus. Va au plus simple.",
                "Qxd7",
                "La dame noire est prise, et la tour d3 surveille la colonne d. Il ne reste plus de contre-jeu.",
            ),
            Exercise(
                "r4rk1/pp3ppp/2p2q2/8/3P4/2P2QN1/PP3PPP/R4RK1 w - - 0 1",
                "Tu as un cavalier de plus. Quel échange proposer ?",
                "Qxf6 gxf6",
                "Sans les dames, les noirs n'ont plus d'attaque, et leurs pions sont abîmés.",
            ),
        ),
        sparrings=("piece-de-plus",),
        tags=(Tag.UNNECESSARY_EXCHANGE,),
    ),
    Lesson(
        "roi-actif",
        3,
        "Le roi attaque en finale",
        (
            "Quand les dames sont parties, le roi devient une pièce forte. Amène-le au centre, puis vers les pions.",
            "Devant un pion passé, le roi ouvre la route. Devant des pions bloqués, il les contourne.",
        ),
        "Mon roi peut-il devenir plus actif ?",
        (HABITS_ALL, NARODITSKY),
        (
            Exercise(
                "8/8/4k3/8/4K3/8/4P3/8 w - - 0 1",
                "Gagne cette finale : trouve un coup qui garde le roi devant le pion.",
                "e3/Kd4/Kf4",
                "Tu passes le trait aux noirs : leur roi doit céder. Monter le roi en d4 ou f4 gagne aussi.",
            ),
            Exercise(
                "8/2k5/1p6/1P6/3K4/8/8/8 w - - 0 1",
                "Les pions sont bloqués. Quel chemin prend ton roi ?",
                "Ke5",
                "Rd5 laisse Rd7, et les noirs tiennent. En passant par e5, c'est toi qui auras l'opposition.",
            ),
        ),
        sparrings=("pions-de-plus",),
        tags=(Tag.ENDGAME_TECHNIQUE, Tag.PASSIVE_PIECE),
    ),
    Lesson(
        "partie-reti",
        3,
        "Partie modèle : le double échec de Réti",
        (
            "Onze coups, un sacrifice de dame et un double échec. La partie montre pourquoi un roi au centre est en danger.",
            "Contre un double échec, le roi doit bouger : ni prise ni interposition ne suffisent.",
        ),
        "Son roi est-il resté au centre ?",
        (NARODITSKY,),
        game=ModelGame(
            "Richard Réti",
            "Savielly Tartakower",
            "Vienne, 1910",
            "1-0",
            "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Qd3 e5 dxe5 Qa5+ Bd2 Qxe5 O-O-O Nxe4 Qd8+ Kxd8 Bg5+ Kc7 Bd8#",
            guess={
                15: "les blancs roquent sans s'occuper du cavalier e4. La tour arrive sur la colonne d.",
                17: "la dame attire le roi sur la colonne de la tour.",
                19: "double échec du fou et de la tour. Le roi est obligé de bouger.",
                21: "mat. Si le roi était allé en e8, c'est Td8 qui aurait maté.",
            },
            notes={10: "les noirs ouvrent le centre alors que leur roi y est encore."},
        ),
        tags=(Tag.KING_SAFETY,),
    ),
    # --- étape 4 --------------------------------------------------------------------------------------------
    Lesson(
        "tours",
        4,
        "Donner du travail aux tours",
        (
            "Une tour a besoin de lignes ouvertes. Prends la colonne ouverte, puis entre sur la 7e rangée, "
            "là où sont les pions et où le roi étouffe.",
            "Si tu ne sais pas quoi faire, cherche ta pièce la moins active et améliore-la.",
        ),
        "Quelle est ma pièce la moins active ?",
        (HABITS_1500, COORDINATION),
        (
            Exercise(
                "r4rk1/ppp2ppp/8/3p4/3P4/8/PPP2PPP/R4RK1 w - - 0 1",
                "Une colonne est ouverte. Prends-la.",
                "Rfe1/Rae1",
                "La colonne e est la seule ouverte : le premier arrivé la garde.",
            ),
            Exercise(
                "r5k1/pp3ppp/2p5/8/8/2P5/PP3PPP/3R2K1 w - - 0 1",
                "Tu tiens la colonne d. Que faire de plus ?",
                "Rd7",
                "Sur la 7e rangée, la tour attaque b7 et oblige la tour noire à défendre.",
            ),
            Exercise(
                "2r2rk1/pp2bppp/4p3/3pP3/3P4/5N2/PP3PPP/R4RK1 b - - 0 1",
                "Profite de la colonne ouverte.",
                "Rc2/Rc7/Rc6/Rc4",
                "La tour entre sur la 2e rangée et attaque b2. Doubler les tours sur la colonne est bon aussi.",
            ),
        ),
        tags=(Tag.PASSIVE_PIECE,),
    ),
    Lesson(
        "calcul",
        4,
        "Calculer jusqu'au bout",
        (
            "Un sacrifice n'est pas un pari. Va jusqu'à la position où il n'y a plus d'échec ni de prise, et compte.",
            "Avant d'écarter un coup parce qu'il perd une pièce, demande-toi : et si je le jouais quand même ?",
        ),
        "Et si je le jouais quand même ?",
        (NARODITSKY, HABITS_1500),
        (
            Exercise(
                "rnb1k1nr/p1pp1ppp/1p6/2b1P3/3Pq3/8/PPP2KPP/RNBQ1BNR b kq - 0 6",
                "Le fou c5 est attaqué. Il peut faire mieux que fuir.",
                "Bxd4+ Qxd4 Qxd4+",
                "Le fou attire la dame en d4, où la tienne la prend avec échec.",
            ),
            Exercise(
                "2rqr1k1/n4p2/4pn1p/p5N1/1bpP3B/2N1P1PP/1PQ2Pb1/R2R2K1 w - - 0 18",
                "Ton cavalier est attaqué. Trouve une case surprenante.",
                "Nh7 Nxh7 Bxd8",
                "Le cavalier part en découvrant le fou h4. Si f6 prend, la dame d8 n'est plus couverte.",
            ),
            Exercise(
                "r3kb1r/1ppb2pp/p1n4n/q2p1p2/1P1P3P/P1NBP3/2Q2PP1/R1B1K1NR b KQkq - 0 12",
                "Ta dame est attaquée par un pion. Es-tu obligé de reculer ?",
                "Nxb4 axb4 Qxa1",
                "Si le pion a3 reprend, la colonne a s'ouvre et la tour a1 tombe.",
            ),
            Exercise(
                "r1b3k1/1p3ppp/6r1/1B6/2PN4/1K2P2P/PP4P1/3R4 w - - 1 28",
                "Joue sur la faiblesse de la 8e rangée.",
                "Nc6 Bf5 Ne7+",
                "Le pion b7 ne peut pas prendre à cause de Td8 mat, et le cavalier menace une fourchette en e7.",
            ),
        ),
        tags=(Tag.CALCULATION_ERROR,),
    ),
    Lesson(
        "finales-de-tours",
        4,
        "Les finales de tours",
        (
            "Ce sont les finales les plus fréquentes. Deux positions suffisent pour s'orienter : Lucena pour gagner, "
            "Philidor pour annuler.",
            "Place ta tour derrière les pions passés, les tiens comme ceux de l'adversaire.",
        ),
        "Ma tour est-elle derrière le pion passé ?",
        (ROOKS, HABITS_1500),
        (
            Exercise(
                "4k3/R7/4P2r/3K4/8/8/8/8 b - - 0 1",
                "Philidor : le pion vient d'avancer en 6e. Où va ta tour ?",
                "Rh1/Rh2/Rh3/Rh4",
                "Le roi blanc n'a plus d'abri devant son pion. Ta tour donne des échecs par derrière.",
            ),
            Exercise(
                "1K6/1P2k3/8/8/8/8/r7/3R4 w - - 0 1",
                "Lucena : prépare un abri pour ton roi. Sur quelle rangée va la tour ?",
                "Rd4/Rd5",
                "Depuis la 4e rangée (la 5e marche aussi), la tour coupera les échecs quand ton roi sortira. C'est le pont.",
            ),
            Exercise(
                "6k1/5ppp/8/1P6/8/8/r4PPP/1R4K1 w - - 0 1",
                "Utilise ta tour, bien placée derrière le pion.",
                "b6",
                "Chaque pas du pion donne de la place à ta tour, alors que la tour noire doit courir après.",
            ),
        ),
        sparrings=("lucena", "philidor"),
        tags=(Tag.ENDGAME_TECHNIQUE,),
    ),
    Lesson(
        "partie-capablanca",
        4,
        "Partie modèle : le roi de Capablanca",
        (
            "Une finale de tours où Capablanca donne deux pions pour amener son roi en f6. L'activité compte plus que le matériel.",
            "Repère le moment où le roi blanc se met à l'abri derrière un pion noir qu'il refuse de prendre.",
        ),
        "Est-ce que je préfère un pion, ou une pièce active ?",
        (NARODITSKY, ROOKS),
        game=ModelGame(
            "José Raúl Capablanca",
            "Savielly Tartakower",
            "New York, 1924",
            "1-0",
            "d4 e6 Nf3 f5 c4 Nf6 Bg5 Be7 Nc3 O-O e3 b6 Bd3 Bb7 O-O Qe8 Qe2 Ne4 Bxe7 Nxc3 bxc3 Qxe7 a4 Bxf3 Qxf3 Nc6 "
            "Rfb1 Rae8 Qh3 Rf6 f4 Na5 Qf3 d6 Re1 Qd7 e4 fxe4 Qxe4 g6 g3 Kf8 Kg2 Rf7 h4 d5 cxd5 exd5 Qxe8+ Qxe8 Rxe8+ "
            "Kxe8 h5 Rf6 hxg6 hxg6 Rh1 Kf8 Rh7 Rc6 g4 Nc4 g5 Ne3+ Kf3 Nf5 Bxf5 gxf5 Kg3 Rxc3+ Kh4 Rf3 g6 Rxf4+ Kg5 Re4 "
            "Kf6 Kg8 Rg7+ Kh8 Rxc7 Re8 Kxf5 Re4 Kf6 Rf4+ Ke5 Rg4 g7+ Kg8 Rxa7 Rg1 Kxd5 Rc1 Kd6 Rc2 d5 Rc1 Rc7 Ra1 Kc6 "
            "Rxa4 d6",
            guess={
                57: "la tour prend la colonne ouverte, avec la 7e rangée en vue.",
                59: "la 7e rangée : le roi noir est enfermé et les pions sont attaqués.",
                69: "le grand coup. Capablanca laisse prendre c3 avec échec pour faire monter son roi.",
                73: "un deuxième pion est offert. Le pion g et le roi avancent ensemble.",
                77: "le roi s'abrite derrière le pion f5 et menace mat avec la tour. Prendre f5 donnerait des échecs aux noirs.",
            },
            notes={
                49: "Capablanca échange les dames : dans la finale, sa tour et son fou seront plus actifs.",
                67: "le fou contre le cavalier, pour entrer dans une finale de tours favorable.",
                103: "les noirs abandonnent : le pion d va passer.",
            },
        ),
        tags=(Tag.ENDGAME_TECHNIQUE, Tag.PASSIVE_PIECE),
    ),
    # --- étape 5 --------------------------------------------------------------------------------------------
    Lesson(
        "attaque",
        5,
        "Mener l'attaque à terme",
        (
            "Avant de donner des échecs, note les cases de fuite du roi. Le bon premier échec est celui qui l'éloigne "
            "de ces cases.",
            "Une attaque réussit quand tu as plus d'attaquants sur place que l'adversaire n'a de défenseurs.",
        ),
        "Par où le roi peut-il s'enfuir ?",
        (NARODITSKY,),
        (
            Exercise(
                "5r2/5k2/8/2p2BQp/p1P3pP/P1PPNqP1/7K/8 w - - 12 63",
                "Mat en trois.",
                "Qg6+ Ke7 Qe6+ Kd8 Qd7#",
                "La dame et le fou f5 travaillent sur les mêmes cases claires.",
            ),
            Exercise(
                "b2q3k/8/5P2/2p5/1pP1P3/4B1p1/4QpBN/5K2 w - - 0 52",
                "Mat en trois.",
                "Qh5+ Kg8 Qg6+ Kf8 Bh6#",
                "Le pion f6 enferme le roi, et le fou arrive pour le dernier coup.",
            ),
            Exercise(
                "3rk3/2pr4/p7/4NPPK/p1q4P/b5N1/2n2B2/8 b - - 8 54",
                "Mat en trois.",
                "Rh7+ Kg6 Qg8+ Kf6 Rd6#",
                "Le roi blanc est poussé vers tes pièces au lieu d'être chassé chez lui.",
            ),
        ),
        tags=(Tag.MISSED_MATE, Tag.KING_SAFETY),
    ),
    Lesson(
        "seul-coup",
        5,
        "Trouver le seul coup qui tient",
        (
            "En défense, cherche d'abord les coups qui créent un problème à l'adversaire, pas ceux qui reculent.",
            "Rendre du matériel au bon moment est souvent la meilleure défense.",
        ),
        "Quel coup lui pose un problème tout de suite ?",
        (NARODITSKY, HABITS_1500),
        (
            Exercise(
                "6k1/6p1/2p2bN1/2Rp1p2/1p2P1Bp/8/1P3K1P/r7 w - - 1 48",
                "Ton fou g4 est attaqué.",
                "e5 Bd8 Bxf5/Rxc6",
                "Le pion attaque le fou f6 et gagne un temps : ton fou prend ensuite f5.",
            ),
            Exercise(
                "r1b1kb1r/p2p2pp/2p5/q1n2P2/1p1P1N1P/P3P3/1P1B4/RN1QKR2 b Qq - 1 16",
                "Le pion d4 attaque ton cavalier.",
                "Ne4",
                "Le cavalier s'installe au centre et vise d2 et g3.",
            ),
            Exercise(
                "8/8/4PP1r/6k1/3p4/5RK1/5P2/8 b - - 1 71",
                "Deux pions blancs vont à dame. Rends ce qu'il faut.",
                "Rxf6 Rxf6 Kxf6",
                "Tu donnes la tour, tu reprends la sienne, et ton roi arrive sur e6.",
            ),
        ),
        tags=(Tag.IGNORED_THREAT, Tag.CALCULATION_ERROR),
    ),
    Lesson(
        "finales-precises",
        5,
        "Finales de précision",
        (
            "Quelques finales célèbres où un seul coup marche. Elles apprennent à calculer sans se fier aux apparences.",
            "Prends ton temps : l'idée compte plus que la vitesse.",
        ),
        "Ai-je essayé le coup qui a l'air absurde ?",
        (NARODITSKY,),
        (
            Exercise(
                "8/ppp5/8/PPP5/5k2/8/8/7K w - - 0 1",
                "Trois pions contre trois. Force le passage.",
                "b6",
                "Quelle que soit la prise, tu sacrifies un second pion et le troisième passe.",
            ),
            Exercise(
                "7K/8/k1P5/7p/8/8/8/8 w - - 0 1",
                "Étude de Réti, 1921. Le pion noir semble imprenable. Fais nulle.",
                "Kg7",
                "En diagonale, le roi s'approche des deux pions à la fois. L'un des deux objectifs aboutit.",
            ),
            Exercise(
                "8/8/1KP5/3r4/8/8/8/k7 w - - 0 1",
                "Position de Saavedra, 1895. Les blancs gagnent.",
                "c7 Rd6+ Kb5 Rd5+ Kb4 Rd4+ Kb3/Kc3 Rd3+ Kc2 Rd4 c8=R Ra4 Kb3",
                "Une dame en c8 permettrait Tc4+ et le pat. La tour gagne : elle menace mat et la tour noire à la fois.",
            ),
        ),
        tags=(Tag.ENDGAME_TECHNIQUE,),
    ),
    Lesson(
        "partie-toujours-jeune",
        5,
        "Partie modèle : la Toujours Jeune",
        (
            "Anderssen laisse son adversaire à un coup du mat et gagne quand même, parce que chacun de ses coups est un échec.",
            "Le moteur moderne critique certains coups, et propose mieux au 17e et au 19e. L'idée du final reste un modèle.",
        ),
        "Mes échecs s'enchaînent-ils sans lui laisser un temps ?",
        (NARODITSKY,),
        game=ModelGame(
            "Adolf Anderssen",
            "Jean Dufresne",
            "Berlin, 1852",
            "1-0",
            "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 "
            "Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#",
            guess={
                31: "le fou prend le pion et découvre une menace sur la dame f5.",
                39: "les blancs sont menacés de mat en g2 : ils ne jouent plus que des échecs.",
                41: "la dame attire le roi sur la colonne d.",
                43: "double échec : le roi doit bouger.",
                45: "le fou garde les cases, et le mat suit.",
            },
            notes={
                7: "le gambit Evans : un pion contre du temps.",
                38: "les noirs prennent le cavalier et menacent mat en g2.",
                47: "mat.",
            },
        ),
        tags=(Tag.KING_SAFETY, Tag.CALCULATION_ERROR),
    ),
)
