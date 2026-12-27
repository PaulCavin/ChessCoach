"""Parties contre le coach : évaluation (compte pour l'Elo) et positions d'entraînement (D-019).

Le navigateur n'envoie qu'un coup ; python-chess décide de la légalité et de la fin de partie, Stockfish joue.
"""

from __future__ import annotations

import json
import random
import sqlite3
import threading
from collections.abc import Callable
from contextlib import closing

import chess
import chess.engine

from chesscoach.engine.analysis import PositionEval, critical_moments, move_losses
from chesscoach.engine.stockfish import Stockfish, default_binary
from chesscoach.learn.curriculum import SPARRINGS, Sparring
from chesscoach.play.bots import by_elo, choose
from chesscoach.report.board import legal_moves
from chesscoach.taxonomy.classify import MomentContext, classify

REPORT_DEPTH = 12  # bilan à chaud sur téléphone ; le corpus Chess.com reste à la profondeur 14 (D-005)
SPARRING_LIMIT = chess.engine.Limit(depth=14, time=1.0)

REASONS = {
    chess.Termination.CHECKMATE: "échec et mat",
    chess.Termination.STALEMATE: "pat",
    chess.Termination.INSUFFICIENT_MATERIAL: "matériel insuffisant",
    chess.Termination.FIFTY_MOVES: "50 coups sans prise ni coup de pion",
    chess.Termination.SEVENTYFIVE_MOVES: "75 coups sans prise ni coup de pion",
    chess.Termination.THREEFOLD_REPETITION: "triple répétition",
    chess.Termination.FIVEFOLD_REPETITION: "quintuple répétition",
}


class EngineMissing(RuntimeError):
    """Stockfish absent ou impossible à lancer : le message est montré tel quel au joueur."""


def board_of(game: sqlite3.Row) -> chess.Board:
    board = chess.Board(game["start_fen"])
    for uci in game["moves"].split():
        board.push_uci(uci)
    return board


def state(game: sqlite3.Row) -> dict:
    """Tout ce que la page affiche ; les coups légaux viennent toujours de python-chess."""
    board = chess.Board(game["start_fen"])
    sans = []
    for uci in game["moves"].split():
        move = chess.Move.from_uci(uci)
        sans.append(board.san(move))
        board.push(move)
    mine = board.turn == (game["color"] == "white")
    return {
        "id": game["id"],
        "ply": len(sans),
        "fen": board.fen(),
        "sans": sans,
        "last": game["moves"].split()[-1] if sans else None,
        "check": board.is_check(),
        "legal": legal_moves(board) if mine and game["result"] is None else [],
        "my_turn": mine,
        "result": game["result"],
        "reason": game["reason"],
    }


class PlayService:
    """Un seul processus Stockfish, ouvert à la première partie et relancé s'il meurt (Android tue vite)."""

    def __init__(self, connect: Callable[[], sqlite3.Connection], rng: random.Random | None = None):
        self.connect, self.rng = connect, rng or random.Random()
        self.lock = threading.Lock()
        self._engine: chess.engine.SimpleEngine | None = None
        self._reports: set[int] = set()
        self._report_errors: dict[int, str] = {}  # gardées en mémoire : redemander le bilan relance le calcul
        self._reports_lock = threading.Lock()

    def close(self) -> None:
        with self.lock:
            self._drop_engine()

    def _drop_engine(self) -> None:
        if self._engine is not None:
            self._engine.close()
            self._engine = None

    def _open_engine(self) -> chess.engine.SimpleEngine:
        if self._engine is None:
            binary = default_binary()
            if not binary:
                raise EngineMissing("Stockfish est introuvable : lance sh scripts/install_stockfish.sh")
            try:
                self._engine = chess.engine.SimpleEngine.popen_uci(binary)
                self._engine.configure({"Threads": 1, "Hash": 16})
            except (OSError, chess.engine.EngineError, TimeoutError) as exc:
                self._engine = None
                raise EngineMissing(
                    f"Stockfish ne démarre pas ({exc}) : relance sh scripts/install_stockfish.sh"
                ) from exc
        return self._engine

    def _reply(self, game: sqlite3.Row, board: chess.Board) -> chess.Move:
        for attempt in (1, 2):
            engine = self._open_engine()
            try:
                if game["kind"] == "assess":
                    return choose(engine, board, by_elo(game["opponent"]), self.rng)
                engine.configure({"UCI_LimitStrength": False})
                move = engine.play(board, SPARRING_LIMIT).move
                assert move is not None
                return move
            except chess.engine.EngineError as exc:
                self._drop_engine()
                if attempt == 2:
                    raise EngineMissing(f"Stockfish s'est arrêté ({exc}). La partie est gardée : réessaie.") from exc
        raise AssertionError("inatteignable")

    # --- partie ---------------------------------------------------------------------------------------------

    def new(
        self, username: str, *, opponent: int | None = None, color: str = "random", sparring: str | None = None
    ) -> int:
        if sparring is not None:
            sp = SPARRINGS.get(sparring)
            if sp is None:
                raise ValueError("position d'entraînement inconnue")
            kind, fen = "sparring", sp.fen
            color = "white" if chess.Board(fen).turn else "black"
        else:
            if opponent is None:
                raise ValueError("adversaire manquant")
            by_elo(opponent)
            kind, fen = "assess", chess.STARTING_FEN
            if color == "random":
                color = self.rng.choice(("white", "black"))
            if color not in ("white", "black"):
                raise ValueError("couleur inconnue")
        with self.lock, closing(self.connect()) as conn:
            self._open_engine()  # échouer avant de créer une partie injouable
            cur = conn.execute(
                "INSERT INTO games (username, kind, opponent, sparring, color, start_fen) VALUES (?, ?, ?, ?, ?, ?)",
                (username, kind, opponent if kind == "assess" else None, sparring, color, fen),
            )
            conn.commit()
            self._advance(conn, self.get(conn, username, cur.lastrowid))
            return cur.lastrowid

    @staticmethod
    def get(conn: sqlite3.Connection, username: str, game_id: int) -> sqlite3.Row:
        row = conn.execute("SELECT * FROM games WHERE id = ? AND username = ?", (game_id, username)).fetchone()
        if row is None:
            raise ValueError("partie inconnue")
        return row

    def move(self, username: str, game_id: int, ply: int, uci: str) -> dict:
        """Joue le coup puis la réponse. ``ply`` écarte un double envoi (réseau, double tap)."""
        with self.lock, closing(self.connect()) as conn:
            game = self.get(conn, username, game_id)
            board = board_of(game)
            if game["result"] is None and ply == len(board.move_stack):
                move = chess.Move.from_uci(uci)
                if move not in board.legal_moves or board.turn != (game["color"] == "white"):
                    raise ValueError("coup illégal")
                self._store(conn, game, board, move)
                game = self.get(conn, username, game_id)
            self._advance(conn, game)
            return state(self.get(conn, username, game_id))

    def resume(self, username: str, game_id: int) -> dict:
        """État de la partie ; si l'adversaire devait encore répondre (coupure), il répond maintenant."""
        with self.lock, closing(self.connect()) as conn:
            self._advance(conn, self.get(conn, username, game_id))
            return state(self.get(conn, username, game_id))

    def resign(self, username: str, game_id: int) -> dict:
        with self.lock, closing(self.connect()) as conn:
            game = self.get(conn, username, game_id)
            if game["result"] is None:
                self._finish(conn, game["id"], "loss", "abandon")
            return state(self.get(conn, username, game_id))

    def _advance(self, conn: sqlite3.Connection, game: sqlite3.Row) -> None:
        board = board_of(game)
        if game["result"] is None and board.turn != (game["color"] == "white"):
            self._store(conn, game, board, self._reply(game, board))

    def _store(self, conn: sqlite3.Connection, game: sqlite3.Row, board: chess.Board, move: chess.Move) -> None:
        board.push(move)
        conn.execute(
            "UPDATE games SET moves = ? WHERE id = ?", (" ".join(m.uci() for m in board.move_stack), game["id"])
        )
        conn.commit()
        me = game["color"] == "white"
        sparring = SPARRINGS.get(game["sparring"]) if game["sparring"] else None
        outcome = board.outcome(claim_draw=True)
        if outcome is not None:
            result = "draw" if outcome.winner is None else "win" if outcome.winner == me else "loss"
            reason = REASONS.get(outcome.termination, "fin de partie")
            if sparring is not None:
                reached = result == "win" or (result == "draw" and sparring.goal == "draw")
                reason = f"objectif atteint : {reason}" if reached else f"objectif manqué : {reason}"
            self._finish(conn, game["id"], result, reason)
        elif sparring is not None and sparring.goal == "draw" and len(board.move_stack) >= 2 * sparring.hold:
            self._finish(conn, game["id"], "draw", f"objectif atteint : tu as tenu {sparring.hold} coups")

    @staticmethod
    def _finish(conn: sqlite3.Connection, game_id: int, result: str, reason: str) -> None:
        conn.execute(
            "UPDATE games SET result = ?, reason = ?, finished_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?",
            (result, reason, game_id),
        )
        conn.commit()

    # --- bilan ----------------------------------------------------------------------------------------------

    def report(self, username: str, game_id: int) -> dict:
        """Bilan de la partie : le calcul part en arrière-plan au premier appel, la page redemande ensuite."""
        with closing(self.connect()) as conn:
            game = self.get(conn, username, game_id)
        if game["kind"] != "assess" or game["result"] is None:
            raise ValueError("pas de bilan pour cette partie")
        if game["report"]:
            return {"status": "ready", **json.loads(game["report"])}
        with self._reports_lock:
            if game_id in self._report_errors:
                return {"status": "error", "error": self._report_errors.pop(game_id)}
            if game_id not in self._reports:
                self._reports.add(game_id)
                threading.Thread(target=self._compute, args=(username, game_id), daemon=True).start()
        return {"status": "pending"}

    def _compute(self, username: str, game_id: int) -> None:
        try:
            with closing(self.connect()) as conn:
                game = self.get(conn, username, game_id)
                with Stockfish(hash_mb=32) as sf:
                    result = analyse(game, lambda b: sf.evaluate(b, REPORT_DEPTH))
                conn.execute("UPDATE games SET report = ? WHERE id = ?", (json.dumps(result), game_id))
                conn.commit()
        except Exception as exc:  # fil d'arrière-plan : sans cela, la page attendrait un bilan qui ne viendra pas
            with self._reports_lock:
                self._report_errors[game_id] = f"analyse impossible : {exc}"
        finally:
            with self._reports_lock:
                self._reports.discard(game_id)


def analyse(game: sqlite3.Row, evaluate: Callable[[chess.Board], PositionEval]) -> dict:
    """Pertes par coup et moments critiques classés avec la taxonomie du projet (D-006). Calcul pur."""
    board = chess.Board(game["start_fen"])
    boards, sans, played = [board.copy()], [], []
    for uci in game["moves"].split():
        move = chess.Move.from_uci(uci)
        sans.append(board.san(move))
        played.append(move)
        board.push(move)
        boards.append(board.copy())
    evals = [evaluate(b) for b in boards]
    losses = move_losses(evals, sans)
    mine = [m for m in losses if m.color == game["color"]]
    moments = []
    for cm in critical_moments(losses, game["color"]):
        ply = cm.move.ply
        before = boards[ply - 1]
        tag = classify(MomentContext(before, played[ply - 1], evals[ply - 1], evals[ply], None)).primary
        best = chess.Move.from_uci(cm.move.best_move) if cm.move.best_move else None
        moments.append(
            {
                "ply": ply,
                "number": before.fullmove_number,
                "fen": before.fen(),
                "san": cm.move.san,
                "played": played[ply - 1].uci(),
                "best": best.uci() if best else None,
                "best_san": before.san(best) if best else None,
                "before": cm.move.before_cp,
                "after": cm.move.after_cp,
                "severity": cm.move.severity,
                "tag": tag.value,
            }
        )
    return {
        "moments": moments,
        "moves": len(mine),
        "blunders": sum(1 for m in mine if m.severity == "blunder"),
        "mistakes": sum(1 for m in mine if m.severity == "mistake"),
        "average_loss": round(sum(m.loss for m in mine) / len(mine)) if mine else None,
    }


__all__ = ["EngineMissing", "PlayService", "Sparring", "analyse", "board_of", "state"]
