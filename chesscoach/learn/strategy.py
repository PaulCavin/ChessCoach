"""Cours de stratégie d'après « Chess Fundamentals » de Capablanca, 1921, libre de droits (D-023).

Les coups viennent du livre (exemples 50 à 54) ; pour les exemples 50 et 51, il ne donne que la fin et le début vient de
la partie complète. Les textes sont écrits pour ChessCoach. ``python -m chesscoach.learn.strategy`` vérifie chaque coup
demandé avec Stockfish et écrit ``strategy_facts.json`` : pour chaque coup de Capablanca, son éval, le meilleur coup de
Stockfish et les coups aussi bons.

``Course`` sert aussi au cours d'après Tartakover (``tartakover.py``, D-030).
"""

from __future__ import annotations

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

import chess
import chess.engine

from chesscoach.engine.stockfish import default_binary
from chesscoach.learn.model import Exercise

FACTS = Path(__file__).with_name("strategy_facts.json")
DEPTH = 18
MAX_LOSS = 45  # un coup à deviner perd au plus cela, en centipions
NEAR = 35  # un autre coup qui perd moins que cela est signalé « aussi bon »
CLEAR = 50  # dans un exercice, le deuxième coup doit être au moins si loin derrière
SOURCE = "José Raúl Capablanca, « Chess Fundamentals » (1921). Commentaires écrits pour ChessCoach."


@dataclass(frozen=True)
class Game:
    white: str
    black: str
    event: str
    moves: str

    @property
    def name(self) -> str:
        return f"{self.white} – {self.black}, {self.event}"


@dataclass(frozen=True)
class Guided:
    """Un morceau de partie. ``guess`` : demi-coups que l'élève doit trouver -> commentaire montré ensuite."""

    game: str
    title: str
    first: int  # premier demi-coup joué (1 = premier coup des blancs)
    last: int
    guess: dict[int, str]
    end: str
    notes: dict[int, str] = field(default_factory=dict)


@dataclass(frozen=True)
class Find:
    """Trouver le meilleur coup avant ce demi-coup de la partie."""

    game: str
    ply: int
    line: str
    prompt: str
    explain: str


@dataclass(frozen=True)
class StrategyLesson:
    id: str
    title: str
    idea: tuple[str, ...]
    habit: str
    items: tuple[Exercise | Find | Guided, ...]
    book: str = ""  # ce que le livre en dit, avec la page


def _measure(job: tuple[chess.Board, chess.Move]) -> dict[str, int]:
    """Éval des quatre meilleurs coups et du coup donné, du point de vue du joueur au trait."""
    board, move = job
    binary = default_binary()
    assert binary, "Stockfish introuvable"
    with chess.engine.SimpleEngine.popen_uci(binary) as engine:
        engine.configure({"Threads": 1, "Hash": 64})
        limit = chess.engine.Limit(depth=22 if len(board.piece_map()) < 12 else DEPTH)

        def value(info: chess.engine.InfoDict) -> int:
            score = info["score"].pov(board.turn).score(mate_score=100_000)
            assert score is not None
            return max(-1000, min(1000, score))

        infos = engine.analyse(board, limit, multipv=min(4, board.legal_moves.count()))
        found = {i["pv"][0].uci(): value(i) for i in infos}
        if move.uci() not in found:
            found[move.uci()] = value(engine.analyse(board, limit, root_moves=[move]))
    return found


def _pupil(item: Guided) -> int:
    """1 si l'élève a les blancs, 0 s'il a les noirs."""
    return next(iter(item.guess)) % 2


def compared(item: Exercise | Find | Guided) -> list[int]:
    """Demi-coups de la partie à comparer avec Stockfish."""
    if isinstance(item, Guided):
        return [ply for ply in range(item.first, item.last + 1) if ply % 2 == _pupil(item)]
    if isinstance(item, Find):
        return [item.ply + i for i in range(0, len(item.line.split()), 2)]
    return []


@dataclass(frozen=True)
class Course:
    games: dict[str, Game]
    lessons: tuple[StrategyLesson, ...]
    facts: Path
    source: str

    def before(self, game: str, ply: int) -> chess.Board:
        """Position avant ce demi-coup."""
        board = chess.Board()
        for san in self.games[game].moves.split()[: ply - 1]:
            board.push_san(san)
        return board

    def played(self, game: str, ply: int) -> chess.Move:
        return self.before(game, ply).parse_san(self.games[game].moves.split()[ply - 1])

    def who(self, item: Find | Guided) -> str:
        """Le joueur dont l'élève prend la place."""
        white = _pupil(item) if isinstance(item, Guided) else item.ply % 2
        return self.games[item.game].white if white else self.games[item.game].black

    def exercise(self, item: Exercise | Find) -> Exercise:
        if isinstance(item, Exercise):
            return item
        return Exercise(self.before(item.game, item.ply).fen(), item.prompt, item.line, item.explain)

    def measure(self) -> tuple[dict[str, dict[str, dict]], list[str]]:
        """Faits pour l'appli ({partie: {demi-coup: ...}}) et problèmes trouvés dans les coups demandés."""
        items = [(lesson.id, item) for lesson in self.lessons for item in lesson.items]
        plies = sorted({(item.game, ply) for _, item in items for ply in compared(item)})  # type: ignore[union-attr]
        asked = []  # exercices : (nom, position, coups acceptés)
        for lesson_id, item in items:
            if not isinstance(item, Guided):
                ex = self.exercise(item)
                board = chess.Board(ex.fen)
                for i, sans in enumerate(ex.steps()):
                    moves = [board.parse_san(san) for san in sans]
                    if i % 2 == 0:
                        asked.append((f"{lesson_id} {sans[0]}", board.copy(), moves))
                    board.push(moves[0])
        jobs = [(self.before(g, ply), self.played(g, ply)) for g, ply in plies] + [
            (board, moves[0]) for _, board, moves in asked
        ]
        with ThreadPoolExecutor(4) as pool:
            results = list(pool.map(_measure, jobs))

        facts: dict[str, dict[str, dict]] = {}
        for (game, ply), found in zip(plies, results, strict=False):
            move = self.played(game, ply).uci()
            top = max(found.values())
            # À égalité, le joueur a trouvé le meilleur coup : pas de fausse différence.
            best = move if found[move] == top else max(found, key=lambda u: found[u])
            near = sorted(u for u, cp in found.items() if u != move and top - cp <= NEAR)
            facts.setdefault(game, {})[str(ply)] = {"cp": found[move], "best": best, "bestCp": top, "near": near}
        problems = []
        for lesson_id, item in items:
            for ply in item.guess if isinstance(item, Guided) else ():
                fact = facts[item.game][str(ply)]
                if fact["bestCp"] - fact["cp"] > MAX_LOSS:
                    problems.append(f"{lesson_id} {item.game} {ply} : perd {fact['bestCp'] - fact['cp']}")
        for (name, board, moves), found in zip(asked, results[len(plies) :], strict=True):
            accepted = {m.uci() for m in moves}
            top = max(found.values())
            others = [top - cp for u, cp in found.items() if u not in accepted]
            board.push(moves[0])
            if board.is_checkmate():
                continue  # un mat immédiat vaut mieux qu'un mat plus long, que l'éval bornée ne distingue pas
            if found[moves[0].uci()] < top or min(others, default=CLEAR) < CLEAR:
                problems.append(f"{name} : {found}")
        return facts, problems

    def main(self) -> int:
        facts, problems = self.measure()
        print("\n".join(problems) or "tous les coups demandés sont bons")
        if not problems:
            self.facts.write_text(json.dumps(facts, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        return int(bool(problems))


GAMES: dict[str, Game] = {
    "molina": Game(
        "Capablanca",
        "Molina",
        "Buenos Aires, 1911",
        "d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 e3 c6 Nf3 Be7 cxd5 Nxd5 Bxe7 Nxe7 Bd3 c5 O-O O-O dxc5 Nxc5 Bxh7+ Kxh7 Ng5+ Kg6 "
        "Qg4 f5 Qg3 Kh6 Qh4+ Kg6 Qh7+ Kf6 e4 Ng6 exf5 exf5 Rad1 Nd3 Qh3 Ndf4 Qg3 Qc7 Rfe1 Ne2+ Rxe2 Qxg3 Nh7+ Kf7 "
        "hxg3 Rh8 Ng5+ Kf6 f4",
    ),
    "bernstein": Game(
        "Capablanca",
        "O. Bernstein",
        "Saint-Pétersbourg, 1914",
        "d4 d5 Nf3 Nf6 c4 e6 Nc3 Nbd7 Bg5 Be7 e3 c6 Bd3 dxc4 Bxc4 b5 Bd3 a6 e4 e5 dxe5 Ng4 Bf4 Bc5 O-O Qc7 Rc1 f6 Bg3 "
        "fxe5 b4 Ba7 Bxb5 axb5 Nxb5 Qd8 Nd6+ Kf8 Rxc6 Nb6 Bh4 Qd7 Nxc8 Qxc6 Qd8+ Qe8 Be7+ Kf7 Nd6+ Kg6 Nh4+ Kh5 Nxe8 "
        "Rxd8 Nxg7+ Kh6 Ngf5+ Kh5 h3",
    ),
    "blanco": Game(
        "Capablanca",
        "R. Blanco",
        "La Havane, 1913",
        "e4 e6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Nf3 Ngf6 Nxf6+ Nxf6 Ne5 Bd6 Qf3 c6 c3 O-O Bg5 Be7 Bd3 Ne8 Qh3 f5 Bxe7 Qxe7 O-O "
        "Rf6 Rfe1 Nd6 Re2 Bd7 Rae1 Re8 c4 Nf7 d5 Nxe5 Rxe5 g6 Qh4 Kg7 Qd4 c5 Qc3 b6 dxe6 Bc8 Be2 Bxe6 Bf3 Kf7 Bd5 Qd6 "
        "Qe3 Re7 Qh6 Kg8 h4 a6 h5 f4 hxg6 hxg6 Rxe6",
    ),
    "janowski": Game(
        "Capablanca",
        "D. Janowski",
        "La Havane, 1913",
        "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O d6 Bxc6+ bxc6 d4 Be7 Nc3 Nd7 dxe5 dxe5 Qe2 O-O Rd1 Bd6 Bg5 Qe8 Nh4 g6 Bh6 Nc5 Rd2 "
        "Rb8 Nd1 Rb4 c4 Ne6 Bxf8 Qxf8 Ne3 Nd4 Qd1 c5 b3 Rb8 Nf3 f5 exf5 gxf5 Nf1 f4 Nxd4 cxd4 Qh5 Bb7 Re1 c5 f3 Re8 "
        "Rde2 Re6 Rxe5 Bxe5 Rxe5 Rh6 Qe8 Qxe8 Rxe8+ Kf7 Re5 Rc6 Nd2 Kf6 Rd5 Re6 Ne4+ Ke7 Rxc5 d3 Kf2 Bxe4 fxe4 Rxe4 "
        "Rd5 Re3 b4 Re4 Rxd3 Rxc4 Rh3 Rxb4 Rxh7+ Kf6 Rxa7 Kf5 Kf3 Rb2 Ra5+ Kf6 Ra4 Kg5 Rxf4 Rxa2 h4+ Kh5 Rf5+ Kh6 g4",
    ),
    "winter": Game(
        "W. Winter",
        "Capablanca",
        "Hastings, 1919",
        "e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O Bxc6 dxc6 d3 Bd6 Bg5 h6 Bh4 c5 Nd5 g5 Nxf6+ Qxf6 Bg3 Bg4 h3 Bxf3 Qxf3 "
        "Qxf3 gxf3 f6 Kg2 a5 a4 Kf7 Rh1 Ke6 h4 Rfb8 hxg5 hxg5 b3 c6 Ra2 b5 Rha1 c4 axb5 cxb3 cxb3 Rxb5 Ra4 Rxb3 d4 Rb5 "
        "Rc4 Rb4 Rxc6 Rxd4",
    ),
}

LESSONS: tuple[StrategyLesson, ...] = (
    StrategyLesson(
        "avant-poste",
        "Installer une pièce forte",
        (
            "Un cavalier au centre, que les pions adverses ne chassent pas facilement, gêne toute la position. Le reste "
            "de l'armée peut alors sortir tranquillement.",
            "Ici, Capablanca place un cavalier en e5 dès le 7e coup. Chaque coup suivant le soutient ou ajoute un "
            "attaquant : ce sont des coups simples, qui vont tous dans le même sens.",
        ),
        "Quelle est ma meilleure pièce, et comment l'aider à rester là ?",
        (
            Guided(
                "blanco",
                "Le cavalier e5",
                13,
                25,
                {
                    13: "le cavalier s'installe avant même le reste du développement. Aucun pion noir ne l'attaque.",
                    17: "d4 est soutenu. Le cavalier e5 garde donc un appui solide.",
                    19: "le fou sort en clouant le cavalier f6 devant la dame.",
                    21: "la dernière pièce légère vise h7. Toutes les pièces regardent maintenant vers le roi.",
                    23: "la dame rejoint le fou sur h7. Les noirs doivent affaiblir leurs pions pour parer le mat.",
                },
                "Les noirs ont dû jouer f5 : le pion e6 est devenu faible, et la case e5 ne peut plus être disputée "
                "par le pion f. L'avantage est là sans aucune combinaison.",
            ),
        ),
    ),
    StrategyLesson(
        "enfermer",
        "Enfermer une pièce adverse",
        (
            "Une pièce qui ne peut plus jouer ne compte presque pas. Si tu enfermes un fou d'un côté, tu joues de "
            "l'autre côté avec une pièce de plus.",
            "Tu as les noirs contre Winter. Tu connais la partie si tu as suivi le cours de notation ; cette fois, "
            "c'est à toi de trouver les coups.",
        ),
        "Quelle pièce adverse ne participe pas ? De quel côté est-elle absente ?",
        (
            Guided(
                "winter",
                "Le fou de g3",
                19,
                34,
                {
                    20: "le fou h4 est chassé, et le cavalier f6 est protégé par la dame. Capablanca tenait 10. Cd5 "
                    "pour l'erreur des blancs.",
                    22: "la dame reprend et surveille f3.",
                    24: "clouage : le cavalier f3 ne peut pas bouger sans perdre la dame.",
                    28: "une fois les dames parties, le fou g3 reste seul derrière les pions e5 et g5.",
                    30: "la porte se ferme. Les pions e5, f6 et g5 laissent au fou la seule case h2.",
                },
                "Le matériel est égal, mais les blancs jouent sans leur fou. Les noirs vont ouvrir l'aile dame.",
            ),
            Find(
                "winter",
                46,
                "c4",
                "Le fou blanc est enfermé à droite. Où ouvres-tu le jeu ?",
                "Le pion c attaque b3. Une colonne s'ouvre à gauche, là où les blancs ont une pièce de moins.",
            ),
            Find(
                "winter",
                58,
                "Rxd4",
                "Les blancs viennent de prendre en c6. Reste précis.",
                "La tour prend en d4 et protège le fou d6. Les blancs ont abandonné ici.",
            ),
        ),
    ),
    StrategyLesson(
        "toutes-les-pieces",
        "Attaquer avec toutes ses pièces",
        (
            "Une attaque contre le roi demande toutes les pièces disponibles, et elle ne s'arrête pas à moitié. "
            "Avant de prendre un pion, compte les pièces qui ne participent pas encore.",
            "Capablanca sacrifie son fou en h7. Stockfish juge le sacrifice équilibré si les noirs trouvent tout : il "
            "ne gagne que parce que la défense est difficile.",
        ),
        "Quelle pièce n'attaque pas encore ? Puis-je l'amener avec un coup utile ?",
        (
            Guided(
                "molina",
                "Le sacrifice en h7",
                23,
                32,
                {
                    25: "échec, et le chemin de la dame s'ouvre vers g4 et h5.",
                    27: "la dame arrive avec une menace : le cavalier va se déplacer avec échec à la découverte.",
                    31: "les noirs ont manqué 15... f4. L'attaque reprend avec échec.",
                },
                "Le roi noir est sorti, mais les deux tours blanches dorment encore. C'est le moment d'y penser.",
                {23: "le sacrifice : le fou contre un pion et la protection du roi."},
            ),
            Find(
                "molina",
                37,
                "Rad1/Rfd1",
                "Capablanca a pris en f5 tout de suite. Trouve encore mieux.",
                "Une tour arrive sur la colonne d et vise la dame ; celle de a1, qui ne faisait rien, est la meilleure. En "
                "prenant d'abord en f5, les blancs perdent presque tout leur avantage, selon Stockfish.",
            ),
            Find(
                "molina",
                49,
                "Nh7+ Kf7 hxg3/fxg3",
                "Ta dame est prise. Ne reprends pas trop vite.",
                "L'échec d'abord : le roi doit bouger, puis tu reprends la dame, et ton cavalier attaque encore "
                "la tour f8.",
            ),
            Find(
                "molina",
                53,
                "Ng5+ Kf6 f4",
                "Le cavalier est attaqué. Trouve les deux coups qui enferment le roi noir.",
                "Le cavalier revient avec échec, puis f4 le protège et ferme e5 au roi. Les noirs abandonnent.",
            ),
        ),
    ),
    StrategyLesson(
        "initiative",
        "Garder l'initiative",
        (
            "Avoir l'initiative, c'est obliger l'autre à répondre. On ne la rend que contre quelque chose de concret : "
            "du matériel ou une meilleure position.",
            "Le roi noir est resté au centre. Capablanca donne du matériel pour ouvrir les lignes avant qu'il ne "
            "puisse roquer. Cette partie a reçu un prix de beauté.",
        ),
        "Mon coup l'oblige-t-il à répondre ? Que fera-t-il si je ralentis ?",
        (
            Guided(
                "bernstein",
                "Le roi resté au centre",
                25,
                40,
                {
                    27: "la tour se place face à la dame, sur la colonne qui va s'ouvrir.",
                    31: "le fou c5 est attaqué : les noirs perdent encore un temps au lieu de roquer.",
                    33: "le fou se donne pour ouvrir la colonne c et amener le cavalier en b5.",
                    35: "la dame noire est attaquée. Le cavalier va entrer en d6.",
                    37: "échec : le roi perd le droit de roquer.",
                    39: "la tour prend un pion et entre dans la position. Les pièces noires se gênent.",
                },
                "Le roi noir ne trouvera plus d'abri. Stockfish donne plus de cinq pions d'avance aux blancs.",
                {34: "les noirs acceptent la pièce."},
            ),
            Find(
                "bernstein",
                49,
                "Nd6+ Kg6 Nh4+",
                "Ta dame est attaquée par deux pièces. Continue par des échecs.",
                "Chaque coup est un échec, donc les noirs n'ont jamais le temps de prendre la dame.",
            ),
            Find(
                "bernstein",
                55,
                "Nxg7+ Kh6 Ngf5+",
                "Le roi noir est au bord. Garde-le sous les échecs.",
                "Un pion de plus au passage, et le roi reste enfermé sur la colonne h.",
            ),
        ),
    ),
    StrategyLesson(
        "menace",
        "La menace qui paralyse",
        (
            "Une menace oblige les pièces adverses à rester en défense, même si tu ne l'exécutes pas. Pendant ce "
            "temps, tu renforces ta position.",
            "Suite de la partie contre Blanco. La dame blanche va d'une aile à l'autre ; les noirs, liés à la "
            "défense de e6, ne peuvent pas suivre.",
        ),
        "Quelle pièce adverse est clouée à sa défense ? Que puis-je attaquer d'autre ?",
        (
            Guided(
                "blanco",
                "Tout contre e6",
                43,
                57,
                {
                    43: "au centre, la dame menace un échec à la découverte de la tour et surveille les deux ailes.",
                    45: "la dame reste sur la diagonale du roi noir.",
                    51: "le fou prend la grande diagonale. Il ira en d5, face au fou e6.",
                    53: "tout le poids tombe sur e6. Le fou noir est cloué devant son roi.",
                    57: "la dame change de cible : h7 et g6. Les pièces noires sont occupées à tenir e6.",
                },
                "Les noirs n'ont plus de bon coup : toutes leurs pièces sont occupées à tenir e6.",
                {49: "l'idée est de passer par f3, pour viser e6 et la grande diagonale."},
            ),
            Find(
                "blanco",
                65,
                "Rxe6",
                "Le fou e6 tient encore. Est-ce bien sûr ?",
                "Il était attaqué par la tour et le fou. Tout le jeu contre e6 trouve ici sa récompense : les noirs abandonnent.",
            ),
        ),
    ),
    StrategyLesson(
        "rendre",
        "Rendre le matériel au bon moment",
        (
            "Après un gain de matériel, l'adversaire a souvent un peu de jeu en échange. Laisse passer son attaque, "
            "puis rends une partie du gain pour entrer dans une position simple.",
            "Contre Janowski, Capablanca gagne la qualité, subit la pression, puis donne une tour contre un fou et "
            "un pion.",
        ),
        "Puis-je rendre un peu de matériel pour éteindre son attaque ?",
        (
            Find(
                "janowski",
                25,
                "Bh6",
                "Les noirs viennent de jouer 12... g6. Qu'est-ce que ce coup a affaibli ?",
                "La case h6. Le fou attaque la tour f8, qui n'a pas de bonne case : les blancs gagnent la qualité, "
                "une tour contre un fou.",
            ),
            Guided(
                "janowski",
                "Absorber, puis rendre",
                46,
                64,
                {
                    47: "un échange qui enlève aux noirs leur cavalier d4, très bien placé.",
                    51: "toutes les pièces reviennent en jeu. La tour vise e5.",
                    59: "la tour se donne pour le fou d6 et le pion e5 : c'étaient les bases de l'attaque noire.",
                    63: "les dames disparaissent, et l'attaque avec elles.",
                },
                "Il reste une finale tour et cavalier contre tour et fou. Stockfish donne deux pions d'avance aux blancs.",
            ),
        ),
    ),
    StrategyLesson(
        "pion-passe",
        "Créer un pion passé",
        (
            "Avec plus de pions que l'autre sur une aile, avance d'abord celui qui n'a pas de pion en face. Les "
            "autres l'accompagnent.",
            "Parfois, un seul pion en bloque deux. Et parfois, il faut donner deux pions pour que le troisième passe.",
        ),
        "Quel pion n'a personne devant lui ?",
        (
            Exercise(
                "8/ppp3k1/8/PPP5/8/8/6K1/8 w - - 0 1",
                "Trois pions contre trois, rois loin. Fais passer un pion.",
                "b6 cxb6 a6 bxa6 c6",
                "La percée : deux pions se donnent, le troisième n'a plus personne devant lui. Sur 1... axb6, c'est "
                "2. c6 qui gagne.",
            ),
            Exercise(
                "8/1p3kp1/p7/8/P7/8/5KPP/8 w - - 0 1",
                "Empêche ses deux pions de l'aile dame d'avancer ensemble.",
                "a5",
                "Le pion a5 bloque a6, et si b7 avance, il est pris au passage. Un pion en tient deux, et ton roi "
                "s'occupe de l'autre aile.",
            ),
            Exercise(
                "8/6k1/8/8/ppp5/8/PPP3K1/8 b - - 0 1",
                "La même idée, avec les noirs. Les blancs prendront de l'autre côté.",
                "b3 axb3 c3 bxc3 a3",
                "Après b3, si le pion a prend, c'est c3 qui suit, puis le pion a passe.",
            ),
        ),
    ),
    StrategyLesson(
        "convertir",
        "Gagner une finale sans se presser",
        (
            "En finale, active d'abord la tour et le roi, puis ramasse les pions faibles. Une tour derrière ou à côté "
            "des pions vaut mieux qu'une tour qui défend.",
            "Fin de la partie contre Janowski : regarde comme chaque échange garde l'avantage et retire du jeu aux "
            "noirs.",
        ),
        "Ma tour attaque-t-elle, ou est-ce qu'elle défend ?",
        (
            Guided(
                "janowski",
                "De la tour active au gain",
                69,
                103,
                {
                    71: "le cavalier arrive avec échec : le pion c5 va tomber.",
                    73: "un pion de plus, et la tour reste active.",
                    75: "le roi avance vers les pions. En finale, il doit jouer.",
                    77: "la reprise garde des pions passés.",
                    79: "la tour passe derrière le pion d3.",
                    83: "le pion passé des noirs disparaît.",
                    85: "la tour attaque h7 au lieu de protéger c4.",
                    87: "encore un pion, avec échec.",
                    89: "et un autre.",
                    91: "le roi s'approche et protège ses pions.",
                },
                "Deux pions liés, soutenus par le roi et la tour : les noirs abandonnent.",
            ),
        ),
    ),
)

COURSE = Course(GAMES, LESSONS, FACTS, SOURCE)

if __name__ == "__main__":
    sys.exit(COURSE.main())
