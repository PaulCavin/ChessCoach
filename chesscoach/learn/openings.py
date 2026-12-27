"""Ouvertures et gambits (D-021) : la ligne, puis ce qu'elle donne une fois en milieu de partie.

Les coups sont en notation SAN anglaise. ``python -m chesscoach.learn.openings_facts --check`` vérifie avec Stockfish que chaque
coup conseillé est jouable et que chaque piège gagne vraiment. Les chiffres affichés (éval, développement,
résultats simulés) sont calculés, jamais écrits à la main : voir ``openings_facts.json``.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Plan:
    """Idée de milieu de partie, montrée coup par coup à partir de la position de sortie d'ouverture."""

    title: str
    text: str
    moves: str


@dataclass(frozen=True)
class Line:
    title: str
    moves: str
    notes: dict[int, str]  # demi-coup -> commentaire montré après le coup
    end: str  # ce qu'il faut retenir de la position finale
    side: str = ""  # camp joué par l'élève ; vide = celui de l'ouverture
    mistakes: tuple[int, ...] = ()  # demi-coups fautifs exprès (l'adversaire tombe dans le piège)


@dataclass(frozen=True)
class Opening:
    id: str
    name: str
    side: str  # 'white' | 'black'
    summary: str  # une ligne, pour choisir dans la liste
    idea: tuple[str, ...]
    main: Line
    pros: tuple[str, ...]  # tes avantages en milieu de partie
    cons: tuple[str, ...]  # ce que tu acceptes en échange
    plans: tuple[Plan, ...]
    suits: str  # à qui elle convient
    gambit: bool = False
    extra: tuple[Line, ...] = field(default=())  # gambits : le piège, puis la bonne défense


OPENINGS: tuple[Opening, ...] = (
    Opening(
        "italienne",
        "Partie italienne",
        "white",
        "Développement naturel, pression tranquille sur f7.",
        (
            "Le fou va en c4, face au pion f7, que seul le roi protège. Tu roques vite, puis tu prépares la poussée d4.",
            "Dans la version calme (c3 et d3), rien ne presse : tu améliores tes pièces avant d'ouvrir le centre.",
        ),
        Line(
            "La ligne calme",
            "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6",
            {
                1: "Tu prends le centre et tu ouvres la diagonale du fou.",
                3: "Tu développes une pièce en attaquant le pion e5.",
                5: "Le fou regarde f7, le point le plus faible des noirs au début.",
                7: "Ce petit coup prépare d4 et offre une retraite au fou en c2.",
                9: "Tu protèges e4 : le centre tient, tu pourras pousser d4 plus tard.",
                11: "Roi à l'abri avant d'ouvrir le jeu.",
                13: "La tour soutient e4 et la future poussée d4.",
                14: "Les noirs préparent une retraite en a7 pour leur fou.",
            },
            "Position équilibrée et riche. Tout se joue sur la poussée d4, au bon moment.",
        ),
        (
            "Ton centre e4-d3-c3 est solide et peut avancer en d4 quand tu le décides.",
            "Ton fou de c4 vise le roi noir pendant toute la partie.",
            "Tes cavaliers ont un trajet clair vers l'aile roi : d2, f1, puis g3.",
        ),
        (
            "Les noirs ne sont pas en danger tout de suite : il faut de la patience.",
            "Si tu pousses d4 trop tôt, ton centre devient une cible.",
        ),
        (
            Plan(
                "Amener le cavalier sur l'aile roi",
                "Le cavalier part de b1 et vise g3, d'où il surveille f5. C'est la manœuvre la plus typique.",
                "h3 Ba7 Nbd2 Re8 Nf1",
            ),
            Plan(
                "Gagner de la place à l'aile dame",
                "a4 freine l'avance b5 et garde ton fou tranquille en c4. Ensuite seulement, tu penses à d4.",
                "a4 Ba7 h3 h6 Nbd2",
            ),
        ),
        "Parfaite pour débuter : les coups se comprennent, et les plans servent dans toutes les ouvertures.",
    ),
    Opening(
        "ecossaise",
        "Partie écossaise",
        "white",
        "Ouvrir le centre tout de suite, des pièces actives.",
        (
            "Dès le troisième coup, tu pousses d4 et tu ouvres le centre. Les pièces sortent vite des deux côtés.",
            "Tu évites beaucoup de théorie : la position se joue avec du développement et des lignes ouvertes.",
        ),
        Line(
            "Les quatre cavaliers",
            "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4 Nxc6 bxc6 Bd3 d5 exd5 cxd5 O-O O-O Bg5 c6",
            {
                5: "Tu ouvres le centre sans attendre.",
                7: "Ton cavalier s'installe au centre.",
                9: "Tu défends e4 en développant.",
                10: "Le fou cloue ton cavalier : e4 est de nouveau attaqué.",
                11: "Tu échanges pour ne pas perdre e4, et tu abîmes un peu les pions noirs.",
                13: "Le fou défend e4 et vise h7.",
                15: "Tu échanges au centre : la colonne e s'ouvre.",
                17: "Roi à l'abri, la tour ira en e1.",
                19: "Le clouage gêne le cavalier f6, principal défenseur du roi noir.",
                20: "Les noirs consolident leur centre.",
            },
            "Colonnes ouvertes, pièces actives : les deux camps ont des chances.",
        ),
        (
            "Tes deux fous visent l'aile roi, et le cavalier f6 est cloué.",
            "La colonne e est ouverte pour tes tours.",
            "Les pions noirs c6 et d5 peuvent être attaqués par c4.",
        ),
        (
            "Les noirs ont un beau centre de pions et la colonne b pour leur tour.",
            "Si tu échanges tout sans rien obtenir, il ne reste aucun avantage.",
        ),
        (
            Plan(
                "Pression sur f6",
                "La dame vient en f3 et attaque le cavalier cloué. La tour prend ensuite la colonne ouverte.",
                "Qf3 Be7 Rfe1 Rb8",
            ),
            Plan(
                "Attaquer le centre",
                "Le cavalier va en a4 pour surveiller c5, puis c4 met la question au pion d5.",
                "Na4 h6 Bh4 Re8 c4",
            ),
        ),
        "Pour qui aime les positions ouvertes et veut peu de lignes à apprendre.",
    ),
    Opening(
        "espagnole",
        "Partie espagnole",
        "white",
        "La grande classique : pression longue sur e5.",
        (
            "Le fou de b5 met la pression sur le cavalier qui défend e5. La menace est lente, mais elle dure.",
            "Tu construis un centre avec c3 et d4, sans jamais te presser.",
        ),
        Line(
            "La défense fermée",
            "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7",
            {
                5: "Tu attaques le défenseur de e5.",
                7: "Tu gardes le fou et la pression.",
                9: "Le roque d'abord : prendre en e4 ne gagnerait pas vraiment un pion aux noirs.",
                11: "Maintenant e4 est protégé, et e5 est de nouveau menacé.",
                13: "Le fou trouve une belle diagonale vers f7.",
                15: "Tu prépares d4 et une retraite pour le fou.",
                17: "Tu empêches le clouage du cavalier f3 par le fou en g4.",
                19: "Tu gardes ce fou : il servira à l'attaque.",
                21: "Le centre est prêt : tu pousses.",
                22: "La dame défend e5 et surveille la colonne c.",
            },
            "Tu as plus d'espace. Les noirs sont solides et jouent à l'aile dame.",
        ),
        (
            "Tu as plus d'espace au centre avec e4 et d4.",
            "Ton fou de c2, discret, vise h7 dès que la diagonale s'ouvre.",
            "Tu peux choisir entre garder la tension et fermer le centre.",
        ),
        (
            "Le jeu est lent : il faut savoir manœuvrer.",
            "Les noirs ont un contre-jeu clair à l'aile dame avec leurs pions a, b et c.",
        ),
        (
            Plan(
                "Terminer le développement",
                "Le cavalier de b1 rejoint d2, puis souvent f1 et g3 pour viser l'aile roi.",
                "Nbd2 Rd8 Nf1",
            ),
            Plan(
                "Fermer le centre",
                "d5 enferme le jeu. Avec un centre fermé, tu peux attaquer à l'aile roi sans craindre un contre au centre.",
                "d5 Nc4 a4",
            ),
        ),
        "Pour qui est prêt à jouer des positions longues, à partir de 1300 environ.",
    ),
    Opening(
        "londres",
        "Système de Londres",
        "white",
        "Les mêmes coups contre presque tout.",
        (
            "Tu places toujours tes pièces de la même façon : d4, Ff4, e3, Cf3, c3, Cbd2, Fd3. Peu de théorie, une structure solide.",
            "Le fou sort avant de jouer e3 : il n'est pas enfermé derrière ses pions.",
        ),
        Line(
            "La pyramide",
            "d4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3 b6",
            {
                1: "Tu prends le centre avec le pion dame.",
                3: "Le fou sort tout de suite, avant e3.",
                5: "Le pion d4 est soutenu.",
                9: "La pyramide c3-d4-e3 est en place : le centre ne bougera pas facilement.",
                11: "Le cavalier soutient la poussée e4 et la case e5.",
                13: "Tu gardes ton bon fou. S'il est pris, la tour h1 gagne une colonne.",
                15: "Le fou vise h7 : ton attaque commence à se dessiner.",
                16: "Les noirs vont mettre leur fou en b7 pour surveiller e4 et e5.",
            },
            "Ta structure est solide et la case e5 t'attend.",
        ),
        (
            "La case e5 est idéale pour ton cavalier.",
            "Ton fou de d3 vise h7, près du roi noir.",
            "Ta structure de pions n'a aucune faiblesse.",
        ),
        (
            "Les noirs égalisent sans trop de mal s'ils connaissent les plans.",
            "Tes coups étant prévisibles, il faut rester attentif à ce que fait l'adversaire.",
        ),
        (
            Plan(
                "Le cavalier en e5",
                "Le cavalier s'installe au centre et le pion f4 le soutient. L'attaque sur le roi peut suivre.",
                "Ne5 Bb7 f4",
            ),
            Plan(
                "La poussée e4",
                "Quand tes pièces sont prêtes, e4 ouvre le jeu pour ton fou d3 et ta dame.",
                "e4 dxe4 Nxe4",
            ),
        ),
        "Pour qui manque de temps : une seule mise en place, utilisable dès 800.",
    ),
    Opening(
        "gambit-dame",
        "Gambit dame",
        "white",
        "Échanger un pion de l'aile contre le centre.",
        (
            "Tu proposes le pion c4 pour écarter le pion d5. Ce n'est pas un vrai gambit : si les noirs le prennent, tu le récupères.",
            "Dans la variante d'échange, la structure te donne deux plans clairs pour toute la partie.",
        ),
        Line(
            "La variante d'échange",
            "d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 O-O Qc2 Nbd7",
            {
                3: "Tu attaques d5 avec un pion de l'aile.",
                5: "Tu ajoutes une pièce contre d5.",
                7: "Tu échanges : la colonne c s'ouvre à moitié pour toi.",
                9: "Le clouage affaiblit la défense de d5.",
                11: "Tu ouvres la voie au fou f1.",
                13: "Le fou prend sa meilleure diagonale, vers h7.",
                15: "Dame et fou visent ensemble h7.",
                16: "Les noirs protègent leur cavalier et préparent la tour en e8.",
            },
            "Structure fixe : tu sais déjà où jouer.",
        ),
        (
            "Ta majorité de pions au centre peut avancer par f3 et e4.",
            "La colonne c à moitié ouverte met la pression sur c6.",
            "Ta dame et ton fou visent h7 ensemble.",
        ),
        (
            "Les noirs ont la colonne e et de bonnes cases pour leurs cavaliers.",
            "Il faut choisir un plan et s'y tenir : mélanger les deux ne marche pas.",
        ),
        (
            Plan(
                "L'attaque de minorité",
                "Tu avances le pion b jusqu'en b5 pour laisser un pion faible en c6. La tour en b1 le soutient.",
                "Nf3 Re8 O-O Nf8 Rab1",
            ),
            Plan(
                "Pousser au centre",
                "Le cavalier va en e2 pour laisser passer le pion f. Avec f3 puis e4, tu prends tout le centre.",
                "Nge2 Re8 O-O Nf8 f3",
            ),
        ),
        "Pour qui aime les plans clairs et les positions solides.",
    ),
    Opening(
        "anglaise",
        "Partie anglaise",
        "white",
        "Contrôler le centre de loin.",
        (
            "Tu commences par c4 et tu places le fou en g2. Tu laisses les noirs occuper le centre, puis tu l'attaques de côté.",
            "C'est une sicilienne avec un coup de plus.",
        ),
        Line(
            "Le dragon inversé",
            "c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O",
            {
                1: "Tu surveilles d5 sans exposer de pion au centre.",
                3: "Le cavalier ajoute sa pression sur d5.",
                7: "Le fou ira en g2, sur la grande diagonale.",
                9: "Tu échanges un pion de l'aile contre un pion du centre.",
                11: "Le fou attaque le cavalier d5 et regarde jusqu'en b7.",
                12: "Le cavalier recule, faute de soutien.",
                13: "Roi en sécurité.",
                15: "Tu prépares la sortie du fou c1.",
            },
            "Ton fou de g2 travaille toute la partie.",
        ),
        (
            "Ton fou de g2 domine la grande diagonale.",
            "La colonne c est à moitié ouverte pour ta tour.",
            "Tu as deux pions au centre contre un, pour plus tard.",
        ),
        (
            "Les noirs ont plus d'espace au début.",
            "Les plans sont plus discrets que dans une ouverture en e4.",
        ),
        (
            Plan(
                "Avancer à l'aile dame",
                "a3 puis b4 gagnent de la place et chassent le cavalier c6 de la défense de e5.",
                "a3 Be6 b4",
            ),
            Plan(
                "Occuper c5",
                "Le fou va en e3 et le cavalier en a4 : ils visent la case c5.",
                "Be3 Be6 Na4",
            ),
        ),
        "Pour qui veut sortir des sentiers battus sans prendre de risque.",
    ),
    Opening(
        "caro-kann",
        "Défense Caro-Kann",
        "black",
        "Solide, avec un fou qui sort.",
        (
            "Tu prépares d5 avec le pion c. Comme dans la française, tu attaques le centre, mais ton fou de c8 peut sortir.",
            "Ta structure est très solide : les blancs ont plus d'espace, toi moins de faiblesses.",
        ),
        Line(
            "La variante d'avance",
            "e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 Nd7 O-O Ne7 Nbd2",
            {
                2: "Tu prépares d5, soutenu par un pion.",
                4: "Tu contestes le centre.",
                5: "Les blancs gagnent de l'espace et ferment le centre.",
                6: "Le fou sort avant e6 : c'est tout l'intérêt de cette défense.",
                8: "Ta chaîne de pions est solide.",
                10: "Le cavalier soutient la poussée c5.",
                12: "L'autre cavalier passe par e7, car f6 est contrôlée.",
            },
            "Centre fermé : tu vas l'attaquer par c5.",
        ),
        (
            "Ton fou de f5 est actif, dehors avant la fermeture du centre.",
            "Tu n'as aucune faiblesse de pions.",
            "La poussée c5 attaque la base du centre blanc.",
        ),
        (
            "Tu as moins d'espace pendant un moment.",
            "Il faut trouver la bonne occasion pour c5, sinon tu restes passif.",
        ),
        (
            Plan(
                "La poussée c5",
                "Elle attaque le pion d4, base de la chaîne. Tes cavaliers trouvent alors de bonnes cases.",
                "c5 dxc5 Nc6",
            ),
            Plan(
                "D'abord le roi",
                "Tu donnes une case de retraite au fou, tu libères le fou de f8, puis tu roques.",
                "h6 Nb3 g5",
            ),
        ),
        "Pour qui veut une défense sûre contre e4, à tous les niveaux.",
    ),
    Opening(
        "francaise",
        "Défense française",
        "black",
        "Laisser le centre, puis l'attaquer.",
        (
            "Tu réponds e6 puis d5. Quand les blancs avancent en e5, leur centre devient une chaîne que tu attaques à la base, en d4.",
            "Ton seul souci est le fou de c8, enfermé derrière ses pions.",
        ),
        Line(
            "La variante d'avance",
            "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6 b4 cxd4 cxd4 Nf5 Bb2",
            {
                2: "Tu prépares d5.",
                4: "Tu attaques e4 tout de suite.",
                6: "Tu frappes la base de la chaîne : le pion d4.",
                8: "Une pièce de plus contre d4.",
                10: "La dame attaque d4 et b2 en même temps.",
                12: "Le cavalier passe par h6 pour aller en f5.",
                14: "Tu échanges au bon moment : d4 reste à défendre.",
                16: "Trois pièces visent d4.",
                17: "Les blancs défendent comme ils peuvent.",
            },
            "Les blancs ont de l'espace, mais leurs pièces sont liées à d4.",
        ),
        (
            "Le pion d4 est une cible permanente.",
            "Ta dame et tes cavaliers sont très actifs.",
            "La poussée f6 peut faire sauter le reste du centre.",
        ),
        (
            "Ton fou de c8 est mauvais : il faut l'échanger ou le sortir par d7.",
            "Les blancs ont de l'espace pour attaquer à l'aile roi.",
        ),
        (
            Plan(
                "Activer le mauvais fou",
                "Le fou va en d7, puis la tour en c8 profite de la colonne ouverte.",
                "Bd7 g4 Nfe7 Nc3 Na5",
            ),
            Plan(
                "Finir le développement",
                "Le fou va en e7 et tu gardes la pression sur d4, avec f6 en réserve.",
                "Be7 Bd3 Bd7",
            ),
        ),
        "Pour qui aime contre-attaquer dans des positions fermées.",
    ),
    Opening(
        "sicilienne",
        "Défense sicilienne",
        "black",
        "Déséquilibrer la partie dès le premier coup.",
        (
            "Avec c5, tu échanges un pion de l'aile contre le pion d4. Tu gardes deux pions au centre contre un.",
            "Les blancs sont en avance de développement, toi tu as la colonne c et une meilleure structure à long terme.",
        ),
        Line(
            "La Najdorf",
            "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O Be3",
            {
                2: "Tu surveilles d4 avec un pion de l'aile.",
                4: "Tu empêches e5 et tu ouvres le fou c8.",
                6: "L'échange clé : pion c contre pion d.",
                8: "Tu attaques e4 : les blancs doivent se développer pour le défendre.",
                10: "Le coup de Najdorf : il interdit la case b5 et prépare b5.",
                12: "Tu chasses le cavalier et tu prends ta part du centre.",
                14: "Développement simple.",
                16: "Roi à l'abri. La lutte pour d5 commence.",
            },
            "Tout tourne autour de la case d5.",
        ),
        (
            "Tu as deux pions au centre contre un.",
            "La colonne c à moitié ouverte est faite pour ta tour.",
            "La poussée d5, si elle passe, libère toute ta position.",
        ),
        (
            "La case d5 et le pion d6 sont des points faibles.",
            "Les blancs attaquent souvent plus vite : il faut être précis.",
        ),
        (
            Plan(
                "Lutter pour d5",
                "Le fou va en e6 pour surveiller d5. Quand la poussée d5 devient possible, tu es souvent mieux.",
                "Be6 Nd5 Nbd7",
            ),
            Plan(
                "Occuper la colonne c",
                "Le fou surveille d5, le cavalier va en d7 et la tour en c8 : toutes tes pièces ont une bonne case.",
                "Be6 Qd2 Nbd7 a4 Rc8",
            ),
        ),
        "Pour qui veut jouer pour gagner avec les noirs et accepte d'apprendre un peu plus.",
    ),
    Opening(
        "scandinave",
        "Défense scandinave",
        "black",
        "Attaquer e4 au premier coup.",
        (
            "Tu attaques e4 tout de suite : les blancs ne choisissent plus grand-chose, et toi tu joues toujours la même position.",
            "Ta dame sort tôt, c'est le prix. En échange, ta structure ressemble à la Caro-Kann et ton fou de c8 sort.",
        ),
        Line(
            "La dame en a5",
            "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 O-O e6 Bd2",
            {
                2: "Tu poses la question au pion e4 dès le début.",
                4: "Tu reprends. La dame va être attaquée, c'est prévu.",
                5: "Les blancs gagnent un temps.",
                6: "En a5, la dame reste active et cloue un peu le cavalier c3.",
                8: "Développement normal.",
                10: "Ce coup donne une retraite à la dame et contrôle d5.",
                12: "Le fou sort avant e6.",
                14: "Ta structure est la même que dans la Caro-Kann.",
                15: "Attention : le cavalier c3 peut partir en attaquant ta dame.",
            },
            "Position solide. Les blancs ont un peu d'avance, sans point d'attaque évident.",
        ),
        (
            "Structure très solide, sans pion faible.",
            "Tes deux fous ont de bonnes diagonales.",
            "Tu connais la position mieux que ton adversaire : elle arrive presque à chaque partie.",
        ),
        (
            "Les blancs ont gagné du temps en attaquant ta dame.",
            "Tu as un peu moins d'espace.",
        ),
        (
            Plan(
                "Mettre la dame à l'abri",
                "Elle recule en c7 avant que le cavalier ne la découvre. Ensuite tu termines ton développement.",
                "Qc7 Qe2 Be7",
            ),
            Plan(
                "Clouer le cavalier",
                "Le fou va en b4 et surveille c3, puis tu roques.",
                "Bb4 a3 Bxc3 Bxc3 Qc7",
            ),
        ),
        "Pour qui veut une seule réponse à e4, vite apprise.",
    ),
    Opening(
        "slave",
        "Défense slave",
        "black",
        "Défendre d5 sans enfermer le fou.",
        (
            "Contre le gambit dame, tu soutiens d5 avec le pion c6. Ton fou de c8 reste libre de sortir.",
            "Tu prends en c4 au bon moment : les blancs dépensent un coup pour reprendre le pion.",
        ),
        Line(
            "La ligne principale",
            "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O Qe2",
            {
                4: "Tu soutiens d5 sans enfermer ton fou.",
                6: "Développement simple.",
                8: "Tu prends, avec l'idée de garder le pion par b5.",
                9: "Les blancs empêchent b5, mais affaiblissent la case b4.",
                10: "Le fou sort et surveille e4.",
                12: "Tu fermes la chaîne une fois le fou dehors.",
                14: "Tu occupes la case b4, affaiblie par a4.",
                16: "Développement presque fini.",
                17: "Les blancs préparent e4.",
            },
            "Les blancs veulent jouer e4, tu veux l'empêcher ou en profiter.",
        ),
        (
            "Ton fou de f5 est actif.",
            "La case b4 t'appartient jusqu'à la fin.",
            "Ta structure est saine : les finales te conviennent.",
        ),
        (
            "Les blancs ont plus de centre, surtout après e4.",
            "Sans contre-jeu au centre, tu peux être repoussé.",
        ),
        (
            Plan(
                "Terminer le développement",
                "Le cavalier va en d7 et soutient plus tard e5 ou c5, qui attaquent le centre.",
                "Nbd7 e4 Bg6 Bd3 Bh5",
            ),
            Plan(
                "Garder le fou",
                "Le fou recule en g6 avant e4 et continue de viser le centre.",
                "Bg6 Ne5 Nbd7 Nxg6 hxg6",
            ),
        ),
        "Pour qui veut une réponse solide au gambit dame.",
    ),
    Opening(
        "est-indienne",
        "Défense est-indienne",
        "black",
        "Laisser le centre, attaquer le roi.",
        (
            "Tu laisses les blancs prendre tout le centre, puis tu le bloques avec e5. Le centre fermé, chacun attaque de son côté.",
            "Les blancs avancent à l'aile dame, toi tu lances tes pions sur leur roi.",
        ),
        Line(
            "La variante classique",
            "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1",
            {
                4: "Le fou ira en g7, sur la grande diagonale.",
                6: "Le fou vise d4.",
                8: "Tu empêches e5 et tu prépares ta propre poussée.",
                10: "Roi à l'abri avant la bataille.",
                12: "Tu contestes enfin le centre.",
                14: "Tu forces les blancs à choisir.",
                15: "Ils ferment le centre.",
                16: "Le cavalier rejoint l'aile roi : c'est là que tu vas jouer.",
                17: "Les blancs préparent f3 et c5.",
            },
            "Course d'attaques : aile dame pour eux, aile roi pour toi.",
        ),
        (
            "Tu attaques le roi, eux seulement l'aile dame.",
            "Ton plan est toujours le même : f5, f4, g5, g4.",
            "Tes pièces trouvent naturellement leur place à l'aile roi.",
        ),
        (
            "Tu as moins d'espace : si ton attaque échoue, l'aile dame peut tomber.",
            "Stockfish préfère les blancs : cette défense se joue pour attaquer.",
        ),
        (
            Plan(
                "L'avalanche de pions",
                "Le cavalier libère le pion f. Puis f5 et f4 gagnent de l'espace devant le roi blanc.",
                "Nd7 Nd3 f5 f3 f4",
            ),
            Plan(
                "Freiner l'aile dame d'abord",
                "a5 ralentit l'avance b4 des blancs et te donne du temps pour attaquer.",
                "a5 Nd3 Nd7",
            ),
        ),
        "Pour qui aime attaquer, à partir de 1300 environ.",
    ),
)


GAMBITS: tuple[Opening, ...] = (
    Opening(
        "gambit-roi",
        "Gambit du roi",
        "white",
        "Un pion contre le centre et la colonne f.",
        (
            "Tu donnes le pion f4 pour écarter le pion e5. Tu gagnes le centre, et la colonne f s'ouvre vers f7.",
            "Ton propre roi est un peu découvert : il faut jouer vite.",
        ),
        Line(
            "Les noirs acceptent et rendent le pion",
            "e4 e5 f4 exf4 Nf3 d5 exd5 Nf6 Bc4 Nxd5 O-O Be7 d4 O-O",
            {
                3: "Tu proposes le pion pour écarter e5.",
                5: "Indispensable : tu empêches l'échec de la dame en h4.",
                6: "La réponse moderne : les noirs rendent le pion pour se développer.",
                9: "Tu développes en défendant d5.",
                11: "Le roi est à l'abri et la tour regarde f4.",
                13: "Le centre est à toi, et le fou c1 vise f4.",
                14: "Les deux rois sont à l'abri : la lutte pour f4 commence.",
            },
            "Matériel presque égal : f4 est faible, et tu as le centre.",
        ),
        ("La colonne f est à toi dès que f4 tombe.", "Ton pion d4 domine le centre.", "Ton fou de c4 vise d5 et f7."),
        ("Tu as un pion de moins tant que f4 tient.", "Ton roi manque du pion f pour toujours."),
        (
            Plan(
                "Reprendre le pion",
                "Tu échanges le cavalier d5, qui défendait f4, puis ton fou reprend le pion.",
                "Bxd5 Qxd5 Bxf4",
            ),
        ),
        "Pour qui aime attaquer et n'a pas peur pour son roi.",
        True,
        (
            Line(
                "Le piège : défendre g5 avec f6",
                "e4 e5 f4 exf4 Nf3 g5 Bc4 f6 Nxg5 fxg5 Qh5+ Ke7 Qf7+ Kd6 Qd5+ Ke7 Qe5#",
                {
                    6: "Les noirs s'accrochent au pion.",
                    8: "L'erreur : ce coup ouvre la diagonale vers le roi.",
                    9: "Tu sacrifies le cavalier !",
                    11: "Voilà pourquoi : l'échec est terrible.",
                    13: "Le fou c4 protège la dame.",
                    15: "Le roi est ramené en arrière.",
                    17: "Mat : le fou contrôle f7.",
                },
                "Après g5, f6 perd toujours : retiens le sacrifice en g5.",
                mistakes=(8, 10),
            ),
            Line(
                "La bonne défense, côté noir",
                "e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 Bc4 d5 exd5 Bd6",
                {
                    4: "Prends le pion : c'est la meilleure réponse.",
                    6: "Tu protèges f4 et tu menaces g4.",
                    8: "Tu avances pour chasser le cavalier.",
                    10: "Développement et pression sur e4.",
                    12: "Tu rends un pion pour ouvrir tes lignes.",
                    14: "Le fou attaque le cavalier e5 et protège f4.",
                },
                "Avec ces coups, les noirs sont un peu mieux.",
                side="black",
            ),
        ),
    ),
    Opening(
        "gambit-evans",
        "Gambit Evans",
        "white",
        "Un pion pour gagner du temps et le centre.",
        (
            "Dans l'italienne, tu offres le pion b4. Le fou noir le prend, et tu gagnes un temps avec c3 pour construire le centre.",
            "Le roi noir reste souvent bloqué au centre : c'est ta cible.",
        ),
        Line(
            "Le gambit accepté",
            "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O Nge7",
            {
                7: "Tu offres le pion pour gagner du temps.",
                9: "Le fou doit bouger encore une fois.",
                11: "Voilà ce que tu as acheté : le centre.",
                13: "Tu roques sans perdre de temps à reprendre.",
                14: "La réponse la plus solide des noirs.",
            },
            "Un ou deux pions de moins, mais tes pièces sortent toutes seules.",
        ),
        (
            "Avance de développement et roi déjà roqué.",
            "Le fou peut venir en a3 et empêcher le roque noir.",
            "Le fou c4 et la dame en b3 visent f7.",
        ),
        ("Tu as un pion de moins, parfois deux.", "Si l'attaque s'éteint, la finale est mauvaise pour toi."),
        (
            Plan(
                "Reprendre le centre",
                "Tu reprends en d4 avec le pion : ton centre domine et tu ouvres c3 au cavalier.",
                "cxd4 d5 exd5 Nxd5",
            ),
        ),
        "Pour qui joue déjà l'italienne et veut plus d'attaque.",
        True,
        (
            Line(
                "Si les noirs prennent un pion de plus",
                "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O dxc3 Qb3 Qf6 e5 Qg6 Nxc3",
                {
                    14: "Trop gourmand : les noirs n'ont toujours développé que deux pièces.",
                    15: "La dame vise f7 et b7.",
                    17: "Le pion avance en gagnant du temps sur la dame.",
                    19: "Toutes tes pièces jouent. Le fou viendra en a3.",
                },
                "Deux pions de moins, et la position reste équilibrée : ton activité vaut ces pions.",
                mistakes=(14,),
            ),
            Line(
                "La bonne défense, côté noir",
                "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 d6 Qb3 Qd7",
                {
                    8: "Tu peux accepter sans crainte.",
                    10: "En a5, le fou gêne encore c3.",
                    12: "Tu soutiens e5 au lieu de prendre : le centre reste fermé.",
                    14: "La dame défend f7. Le coup a l'air passif, il est solide.",
                },
                "Garder e5 vaut mieux que gagner un deuxième pion.",
                side="black",
            ),
        ),
    ),
    Opening(
        "gambit-danois",
        "Gambit danois",
        "white",
        "Deux pions contre deux fous braqués.",
        (
            "Tu donnes deux pions pour que tes fous prennent les deux grandes diagonales ouvertes.",
            "Contre un joueur qui ne connaît pas la réponse, l'attaque arrive très vite.",
        ),
        Line(
            "Le gambit accepté",
            "e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 d6",
            {
                3: "Tu ouvres le centre.",
                5: "Tu offres un deuxième pion.",
                7: "Tu laisses même le pion b2.",
                9: "Tes deux fous visent g7 et f7.",
                10: "Un coup prudent, qui laisse l'initiative aux blancs.",
            },
            "Deux pions de moins, mais une avance de développement énorme.",
        ),
        (
            "Tes deux fous visent le roi noir.",
            "Tu développes une pièce à chaque coup.",
            "La dame en b3 attaque f7 et b7.",
        ),
        ("Tu as deux pions de moins.", "Si les noirs rendent un pion par d5, l'attaque s'arrête."),
        (
            Plan(
                "Développer avec des menaces",
                "Cavalier en f3, puis roque et dame en b3 : chaque coup crée une menace.",
                "Nf3 Nc6 O-O",
            ),
        ),
        "Pour les parties rapides, jusqu'à 1400 environ.",
        True,
        (
            Line(
                "Le piège : gagner encore un pion",
                "e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 Bb4+ Nc3 Nf6 Nge2 Nxe4 O-O Nxc3 Nxc3 Bxc3 Bxc3",
                {
                    10: "Un échec qui semble développer avec gain de temps.",
                    13: "Tu protèges c3 et tu prépares le roque.",
                    14: "La gourmandise : le roi noir est encore au centre.",
                    15: "Le roi à l'abri, tout est prêt.",
                    17: "Tu reprends : les échanges ouvrent les lignes pour tes fous.",
                    19: "Les deux fous visent le roi noir et la dame viendra en g4.",
                },
                "Trois pions contre une attaque : les deux fous valent plus ici.",
                mistakes=(12, 14, 16, 18),
            ),
            Line(
                "La bonne défense, côté noir",
                "e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 d5 Bxd5 Nf6 Bxf7+ Kxf7 Qxd8 Bb4+ Qd2 Bxd2+ Nxd2",
                {
                    10: "Le coup à connaître : tu rends un pion pour te développer.",
                    12: "Tu attaques le fou d5 en développant.",
                    14: "Tu prends : la dame semble perdue…",
                    16: "… mais cet échec la récupère tout de suite.",
                    18: "Tu reprends la dame.",
                },
                "Finale équilibrée : l'attaque blanche a disparu.",
                side="black",
            ),
        ),
    ),
    Opening(
        "gambit-viennois",
        "Gambit viennois",
        "white",
        "Le gambit du roi, en plus sûr.",
        (
            "Tu joues d'abord Cc3, puis f4. Le cavalier défend déjà e4 : prendre en f4 devient mauvais pour les noirs.",
            "C'est un gambit sain : même bien joué par l'adversaire, tu ne risques presque rien.",
        ),
        Line(
            "La réponse correcte des noirs",
            "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3 f5",
            {
                3: "Tu protèges e4 avant de pousser f4.",
                5: "Maintenant la poussée est forte.",
                6: "La bonne réponse : contre-attaquer au centre.",
                7: "Tu prends et tu gagnes de l'espace.",
                9: "Tu développes, sans craindre le cavalier e4.",
                11: "Ton centre est soutenu.",
                13: "Tu attaques le cavalier e4.",
                14: "Les noirs le soutiennent.",
            },
            "Matériel égal, plus d'espace pour toi.",
        ),
        (
            "Ton pion e5 gêne tout le camp noir.",
            "La colonne f est à moitié ouverte pour ta tour.",
            "Matériel égal : tu n'as rien sacrifié.",
        ),
        ("Le cavalier noir en e4 est bien placé.", "Ton roi doit roquer avant d'attaquer."),
        (
            Plan(
                "Ouvrir la colonne f",
                "Tu prends en passant : la position s'ouvre pour ta tour et ton fou.",
                "exf6 Bxf6 O-O",
            ),
        ),
        "Le meilleur premier gambit à apprendre : il reste sain même contre la bonne défense.",
        True,
        (
            Line(
                "Le piège : prendre en f4",
                "e4 e5 Nc3 Nf6 f4 exf4 e5 Ng8 Nf3 d6 d4",
                {
                    6: "L'erreur naturelle.",
                    7: "Le cavalier n'a plus aucune bonne case.",
                    8: "Il rentre chez lui : trois coups perdus.",
                    9: "Tu développes en empêchant l'échec en h4.",
                    11: "Tout le centre est à toi.",
                },
                "Les noirs n'ont plus une seule pièce sortie.",
                mistakes=(6,),
            ),
            Line(
                "La bonne défense, côté noir",
                "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7",
                {
                    4: "Développement naturel.",
                    6: "Ne prends pas en f4 : frappe au centre.",
                    8: "Ton cavalier s'installe en e4.",
                    10: "Tu prépares le roque, sans te presser.",
                },
                "Position équilibrée. Tout repose sur d5 au troisième coup.",
                side="black",
            ),
        ),
    ),
    Opening(
        "gambit-morra",
        "Gambit Smith-Morra",
        "white",
        "Un pion pour ouvrir la sicilienne.",
        (
            "Contre la sicilienne, tu donnes un pion pour ouvrir les colonnes c et d à tes tours.",
            "Tu évites toute la théorie de la sicilienne : c'est l'adversaire qui doit réfléchir.",
        ),
        Line(
            "Le gambit accepté",
            "e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7 Rd1 e5",
            {
                3: "Tu ouvres le centre.",
                5: "Tu offres le pion.",
                7: "Le cavalier sort en reprenant.",
                11: "Le fou vise e6 et f7.",
                13: "Roi à l'abri.",
                15: "La dame laisse la colonne d à la tour.",
                17: "La tour vise la dame noire et le pion d6.",
                18: "Les noirs empêchent e5.",
            },
            "Tes tours ont deux colonnes ouvertes, d6 est faible.",
        ),
        (
            "Les colonnes c et d sont ouvertes pour tes tours.",
            "Le pion d6 et la case d5 sont faibles.",
            "Tes pièces sont toutes développées.",
        ),
        ("Tu as un pion de moins.", "Contre une défense précise, il faut continuer à créer des menaces."),
        (
            Plan(
                "Presser sur d6",
                "Le fou va en e3 et l'autre tour en c1 : toutes tes pièces jouent.",
                "Be3 O-O Rac1",
            ),
        ),
        "Pour qui en a assez d'affronter la sicilienne.",
        True,
        (
            Line(
                "Le piège : le cavalier trop tôt",
                "e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 Nf6 e5 dxe5 Qxd8+ Nxd8 Nb5 Rb8 Nxe5",
                {
                    12: "Le coup semble naturel…",
                    13: "… mais tu pousses !",
                    14: "Les noirs prennent.",
                    15: "Tu échanges les dames pour faire reculer le cavalier.",
                    17: "Menace de fourchette en c7.",
                    19: "Tes pièces envahissent la position.",
                },
                "Même sans les dames, les noirs ne peuvent presque plus bouger.",
                mistakes=(12, 14),
            ),
            Line(
                "La bonne défense, côté noir",
                "e4 c5 d4 cxd4 c3 Nf6 e5 Nd5 Nf3 Nc6",
                {
                    2: "Tu joues la sicilienne.",
                    4: "Tu peux prendre ce premier pion.",
                    6: "Tu refuses le second et tu attaques e4.",
                    8: "Le cavalier est bien placé au centre.",
                    10: "Développement simple : rien à craindre.",
                },
                "En refusant, tu enlèves aux blancs leur attaque.",
                side="black",
            ),
        ),
    ),
    Opening(
        "gambit-bdg",
        "Gambit Blackmar-Diemer",
        "white",
        "Attaquer dès le début avec 1. d4.",
        (
            "Après d4 d5, tu offres le pion e4 puis f3 pour ouvrir la colonne f et développer tes pièces vers l'aile roi.",
            "Objectivement, le pion n'est pas entièrement compensé. Il faut donc créer des menaces rapidement.",
        ),
        Line(
            "Le gambit accepté",
            "d4 d5 e4 dxe4 Nc3 Nf6 f3 exf3 Nxf3 g6 Bc4 Bg7 O-O O-O",
            {
                3: "Tu proposes le pion e.",
                5: "Tu attaques e4 en développant.",
                7: "L'idée du gambit : ouvrir la colonne f.",
                9: "Un cavalier de plus dans le jeu.",
                11: "Le fou vise f7.",
                13: "La tour est déjà sur une colonne à moitié ouverte.",
                14: "Les noirs ont choisi la mise en place la plus solide.",
            },
            "Ta dame passera par e1 et h4 pour attaquer.",
        ),
        (
            "La colonne f à moitié ouverte pour ta tour.",
            "La dame a un chemin vers h4.",
            "Ton plan d'attaque est simple à retenir.",
        ),
        ("Tu as un pion de moins, sans garantie.", "Si l'adversaire échange les pièces, tu es moins bien."),
        (
            Plan(
                "La dame vers h4",
                "Par e1 et h4, la dame rejoint le roi noir. Le fou en h6 échangera ensuite le défenseur.",
                "Qe1 Nc6 Qh4",
            ),
        ),
        "Pour les parties rapides avec 1. d4, jusqu'à 1400 environ.",
        True,
        (
            Line(
                "Si les noirs sortent le fou en g4",
                "d4 d5 e4 dxe4 Nc3 Nf6 f3 exf3 Nxf3 Bg4 h3 Bh5 g4 Bg6 Ne5",
                {
                    10: "Un développement naturel, mais le fou va être chassé.",
                    11: "Tu poses la question au fou.",
                    12: "Il garde le clouage…",
                    13: "… et tu gagnes encore de l'espace.",
                    15: "Le cavalier menace le fou et prépare h4.",
                },
                "Le pion n'est pas récupéré, mais ton activité le compense presque.",
                mistakes=(12,),
            ),
            Line(
                "La bonne défense, côté noir",
                "d4 d5 e4 dxe4 Nc3 Nf6 f3 exf3 Nxf3 c6 Bc4 Bf5 Ne5 e6 O-O Bg6",
                {
                    4: "Prends : le pion est bon.",
                    6: "Tu développes en gardant e4.",
                    8: "Tu peux prendre encore.",
                    10: "Un coup calme qui contrôle d5.",
                    12: "Le fou sort avant de fermer la chaîne.",
                    14: "Tu fermes la diagonale vers f7.",
                    16: "Le fou s'éloigne de la tour f1. Structure solide, et un pion de plus.",
                },
                "Joue comme dans une Caro-Kann : solide, avec un pion de plus.",
                side="black",
            ),
        ),
    ),
    Opening(
        "gambit-benko",
        "Gambit Benko",
        "black",
        "Un pion pour deux colonnes, jusqu'en finale.",
        (
            "Contre d4 et c4, tu donnes le pion b pour ouvrir les colonnes a et b. Ce n'est pas une attaque directe sur le roi.",
            "La pression dure toute la partie, même sans les dames : c'est rare pour un gambit.",
        ),
        Line(
            "Le gambit accepté",
            "d4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 d6 e4 Bxf1 Kxf1 g6 g3 Bg7 Kg2 O-O Nf3",
            {
                4: "Tu invites les blancs à avancer.",
                6: "Tu offres le pion b.",
                8: "Tu proposes d'ouvrir la colonne a.",
                10: "Le fou vise f1 et gêne le roque blanc.",
                12: "Tu soutiens c5.",
                14: "L'échange empêche les blancs de roquer normalement.",
                16: "Le fou ira en g7, sur la grande diagonale.",
                18: "Le fou regarde jusqu'en b2.",
                20: "Roi à l'abri, tours prêtes.",
            },
            "Un pion de moins, mais deux colonnes et une grande diagonale.",
        ),
        (
            "Tes tours ont les colonnes a et b.",
            "Le fou de g7 met la pression jusqu'en b2.",
            "Même en finale, tes pièces restent plus actives.",
        ),
        ("Tu as un pion de moins pour longtemps.", "Il ne faut pas te presser : la pression paie lentement."),
        (
            Plan(
                "Doubler la pression",
                "Le cavalier va en d7, la dame en b6 ou a5 et les tours en a8 et b8.",
                "Nbd7 Re1 Qa5",
            ),
        ),
        "Pour qui aime presser longtemps plutôt qu'attaquer vite.",
        True,
        (
            Line(
                "Le piège : le fou en f4",
                "d4 Nf6 c4 c5 d5 b5 cxb5 a6 Nc3 axb5 e4 b4 Nb5 d6 Bf4 g5 Bxg5 Nxe4",
                {
                    8: "Tu proposes d'ouvrir la colonne a.",
                    10: "Tu reprends le pion.",
                    12: "Tu chasses le cavalier.",
                    14: "Tu contrôles e5 et c7.",
                    15: "Les blancs menacent une prise en d6…",
                    16: "… et tu dévies le fou !",
                    18: "Le pion central tombe, et ton cavalier attaque le fou.",
                },
                "Tu as récupéré ton pion et démoli le centre blanc.",
                mistakes=(11, 15),
            ),
            Line(
                "La bonne défense, côté blanc",
                "d4 Nf6 c4 c5 d5 b5 cxb5 a6 b6 Qxb6 Nc3 d6 e4 g6 Nf3 Bg7",
                {
                    7: "Tu prends le pion.",
                    9: "Tu le rends : les colonnes a et b restent moins ouvertes.",
                    11: "Développement simple.",
                    13: "Tu prends tout le centre.",
                    15: "Tu as l'espace, et les noirs n'ont plus leur pression habituelle.",
                },
                "Rendre le pion enlève au gambit l'essentiel de son sens.",
                side="white",
            ),
        ),
    ),
    Opening(
        "gambit-budapest",
        "Gambit de Budapest",
        "black",
        "Un pion rendu, des pièces rapides.",
        (
            "Contre d4 et c4, tu pousses e5 tout de suite. Le cavalier saute en g4 et récupère le pion presque toujours.",
            "Le piège du mat en d3 est célèbre : apprends-le des deux côtés.",
        ),
        Line(
            "La ligne principale",
            "d4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 e3 Ngxe5 Nxe5 Nxe5 Be2 O-O O-O",
            {
                4: "Tu offres le pion.",
                6: "Le cavalier attaque e5.",
                8: "Un deuxième attaquant sur e5.",
                10: "L'échec dérange le développement blanc.",
                12: "Un troisième attaquant : le pion va tomber.",
                14: "Tu récupères le pion.",
                16: "Matériel égal, pièces actives.",
                18: "Roi à l'abri.",
            },
            "Matériel égal et développement facile.",
        ),
        (
            "Tu as récupéré ton pion.",
            "Ton cavalier de e5 est très bien placé.",
            "Ta tour vient naturellement sur la colonne e.",
        ),
        ("Les blancs ont la case d5 et un peu plus d'espace.", "La paire de fous peut leur revenir."),
        (
            Plan(
                "Échanger et garder le bon cavalier",
                "Tu échanges ton fou contre le cavalier d2, puis d6 soutient e5.",
                "Bxd2 Qxd2 d6",
            ),
        ),
        "Une arme surprise saine contre d4 et c4.",
        True,
        (
            Line(
                "Le piège : le mat étouffé",
                "d4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 a3 Ngxe5 axb4 Nd3#",
                {
                    12: "Trois pièces visent e5.",
                    13: "Les blancs attaquent ton fou.",
                    14: "Tu l'ignores !",
                    15: "Ils prennent le fou…",
                    16: "… et c'est mat : le pion e2 est cloué par ta dame.",
                },
                "Le roi blanc est enfermé par ses propres pièces.",
                mistakes=(15,),
            ),
            Line(
                "La bonne défense, côté blanc",
                "d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Bc5 e3 Nc6 Nc3 O-O Be2 Ngxe5",
                {
                    5: "Tu peux prendre.",
                    7: "Tu développes au lieu de t'accrocher au pion.",
                    9: "Tu fermes la diagonale du fou c5 vers f2.",
                    11: "Le cavalier vise d5, une belle case.",
                    13: "Tu prépares le roque et tu rends le pion.",
                },
                "Laisse le pion : tu gardes un petit avantage sans danger.",
                side="white",
            ),
        ),
    ),
    Opening(
        "gambit-albin",
        "Contre-gambit Albin",
        "black",
        "Un pion coincé en d4 qui gêne tout.",
        (
            "Contre le gambit dame, tu réponds par e5. Ton pion avance en d4 et coupe le jeu blanc en deux.",
            "Le pion sacrifié ne revient pas toujours : tu comptes sur l'activité et les erreurs.",
        ),
        Line(
            "La ligne principale",
            "d4 d5 c4 e5 dxe5 d4 Nf3 Nc6 g3 Nge7 Bg2 Ng6 O-O",
            {
                4: "Tu réponds à un gambit par un autre.",
                6: "Ton pion d4 gêne le développement des blancs.",
                8: "Tu soutiens d4 et tu vises e5.",
                10: "Le cavalier passe par e7 pour attaquer e5 depuis g6.",
                12: "Deux cavaliers visent e5.",
            },
            "Tu vas récupérer e5, et d4 gêne toujours les blancs.",
        ),
        (
            "Ton pion d4 prend de la place dans le camp blanc.",
            "Tes deux cavaliers visent e5.",
            "Le grand roque peut lancer une attaque rapide.",
        ),
        ("Tu as un pion de moins au début.", "Si d4 tombe, il ne reste pas grand-chose."),
        (
            Plan(
                "Récupérer le pion",
                "Un cavalier prend en e5 et le matériel redevient égal.",
                "Ngxe5 Nxe5 Nxe5",
            ),
        ),
        "Une surprise contre le gambit dame, surtout en partie rapide.",
        True,
        (
            Line(
                "Le piège de Lasker",
                "d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+",
                {
                    7: "Le coup naturel, et l'erreur.",
                    8: "L'échec d'abord.",
                    10: "Tu laisses ton fou en prise !",
                    11: "Les blancs prennent.",
                    12: "Ton pion arrive en f2 avec échec.",
                    14: "Promotion en cavalier : l'échec continue, et la dame ne suffirait pas.",
                },
                "Un des rares pièges où il faut promouvoir en cavalier.",
                mistakes=(7, 11),
            ),
            Line(
                "La bonne défense, côté blanc",
                "d4 d5 c4 e5 dxe5 d4 Nf3 Nc6 g3 Be6 Nbd2 Qd7 Bg2",
                {
                    5: "Prends le pion.",
                    7: "Surtout pas e3 : développe et attaque d4.",
                    9: "Le fou ira en g2, face à l'aile dame noire.",
                    11: "Tu gardes c4 et tu prépares la suite.",
                    13: "Ton fou vise b7, là où le roi noir veut roquer.",
                },
                "Un pion de plus et un bon fou : les blancs sont mieux.",
                side="white",
            ),
        ),
    ),
    Opening(
        "gambit-stafford",
        "Gambit Stafford",
        "black",
        "Des pièges partout, mais risqué.",
        (
            "Dans la défense russe, tu laisses un pion et tu sors tes pièces vers le roi blanc. Les pièges sont nombreux.",
            "Soyons clairs : bien joué, le gambit est mauvais. Il se joue en partie rapide, contre un adversaire surpris.",
        ),
        Line(
            "Les blancs jouent prudemment",
            "e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5 Be2 h5 c3",
            {
                4: "Tu ne défends pas e5 : tu attaques e4.",
                6: "L'idée du gambit : tu laisses le pion.",
                8: "Tes deux fous et ta dame ont des lignes ouvertes.",
                10: "Le fou vise f2.",
                12: "Tu empêches le roque facile et tu prépares le cavalier en g4.",
                13: "Les blancs préparent d4 pour chasser ton fou.",
            },
            "Un pion de moins. Il te faut des menaces à chaque coup.",
        ),
        (
            "Tes pièces visent toutes l'aile roi.",
            "La colonne h peut s'ouvrir.",
            "L'adversaire doit trouver seul les bons coups.",
        ),
        (
            "Tu as un pion de moins, sans vraie compensation.",
            "Si les blancs connaissent d3, Fe2 et c3, tu es nettement moins bien.",
        ),
        (
            Plan(
                "Menacer f2",
                "Le cavalier saute en g4 : avec le fou c5, il vise f2.",
                "Ng4 d4 Qh4",
            ),
        ),
        "Pour s'amuser en blitz. À éviter en partie longue.",
        True,
        (
            Line(
                "Le piège : clouer le cavalier",
                "e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5 Bg5 Nxe4 Bxd8 Bxf2+ Ke2 Bg4#",
                {
                    8: "Lignes ouvertes pour tes fous.",
                    10: "Le fou vise f2.",
                    11: "Un clouage naturel, et l'erreur.",
                    12: "Tu laisses ta dame !",
                    13: "Les blancs la prennent.",
                    14: "Échec.",
                    16: "Mat, avec trois pièces mineures.",
                },
                "Une dame sacrifiée pour un mat en deux coups.",
                mistakes=(11, 13),
            ),
            Line(
                "La bonne défense, côté blanc",
                "e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5 Be2 h5 c3 Ng4 d4",
                {
                    5: "Prends le pion.",
                    7: "Échange les cavaliers.",
                    9: "Tu protèges e4 calmement.",
                    11: "Tu couvres g4 et tu prépares le roque.",
                    13: "Tu prépares d4 pour chasser le fou de c5.",
                    15: "Le fou doit partir : l'attaque est finie.",
                },
                "Un pion de plus et un beau centre. Retiens d3, Fe2, c3, d4.",
                side="white",
            ),
        ),
    ),
    Opening(
        "gambit-englund",
        "Gambit Englund",
        "black",
        "Le piège le plus connu contre 1. d4.",
        (
            "Tu réponds e5 à d4, puis ta dame sort en e7 et b4 pour récupérer b2. Un seul mauvais coup blanc, et c'est mat.",
            "Soyons clairs : c'est un mauvais gambit si les blancs connaissent la réponse. Utile à connaître surtout pour t'en défendre.",
        ),
        Line(
            "Les blancs connaissent la réponse",
            "d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Nc3 Bb4 Rb1 Qa3 Rb3",
            {
                2: "Tu offres un pion au premier coup.",
                4: "Tu attaques e5.",
                6: "La dame attaque e5 et prépare b4.",
                8: "Échec, et double attaque sur b2 et f4.",
                10: "Tu récupères le pion.",
                11: "La bonne réponse des blancs.",
                12: "Tu continues à attaquer c3.",
                14: "La dame doit fuir la tour.",
                15: "La dame est encore chassée.",
            },
            "Matériel égal, mais ta dame perd du temps et les blancs sont nettement mieux.",
        ),
        ("Tu as récupéré ton pion.", "Les pions blancs de l'aile dame sont abîmés."),
        ("Les blancs ont une énorme avance de développement.", "Ta dame va être chassée plusieurs fois."),
        (
            Plan(
                "Limiter les dégâts",
                "La dame recule en a5 et garde le clouage du cavalier c3.",
                "Qa5 e4 Nge7",
            ),
        ),
        "En blitz seulement. En partie longue, choisis le Budapest.",
        True,
        (
            Line(
                "Le piège : défendre avec le fou",
                "d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1#",
                {
                    8: "Double attaque.",
                    10: "Tu prends b2 et tu menaces la tour.",
                    11: "Les blancs croient piéger ta dame. C'est l'erreur.",
                    12: "Le fou c3 est cloué.",
                    14: "Tu l'échanges…",
                    16: "… et c'est mat sur la première rangée.",
                },
                "Après Dxb2, le fou en c3 perd toujours.",
                mistakes=(11, 13, 15),
            ),
            Line(
                "La bonne défense, côté blanc",
                "d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Nc3 Bb4 Rb1 Qa3 Rb3",
                {
                    3: "Prends le pion.",
                    5: "Tu défends e5 en développant.",
                    7: "Tu défends encore e5. Le piège commence ici.",
                    9: "Le seul bon coup contre l'échec.",
                    11: "Le cavalier, pas le fou !",
                    13: "Tu attaques la dame.",
                    15: "Et encore une fois. Tu es nettement mieux.",
                },
                "Retiens : cavalier en c3, jamais le fou.",
                side="white",
            ),
        ),
    ),
)

ALL: tuple[Opening, ...] = (*OPENINGS, *GAMBITS)
