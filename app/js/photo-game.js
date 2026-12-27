// Parties reconstituées à partir de photos (D-024) : elles rejoignent les parties importées, sous « photo:… ».
import { Chess } from "../vendor/chess.js";
import { parsePgn } from "./chesscom.js";
import * as db from "./db.js";
import { fromFen, placement } from "./moves.js";

export const START = new Chess().fen();
export const isPhotoGame = (game) => game.url.startsWith("photo:");

/** `ongoing` : la partie a commencé avant la première photo, qui donnera la position de départ. */
export function newPhotoGame({ color, opponent, ongoing }) {
  const now = Date.now();
  return {
    url: `photo:${now.toString(36)}`,
    played: now,
    color,
    opponent: opponent || "adversaire inconnu",
    opponentElo: null,
    elo: null,
    timeClass: null,
    result: null,
    pgn: new Chess().pgn(),
    report: null,
    photo: { setup: ongoing, corners: null, doubts: [] }, // doubts : demi-coups dont le joueur n'était pas sûr
  };
}

export function boardAt(startFen, moves) {
  const board = new Chess(startFen);
  for (const uci of moves) board.move(uci);
  return board;
}

/** Position de départ choisie par le joueur. Le roque reste permis si roi et tour sont chez eux. */
export function startFrom(b, turn) {
  const rights = [["K", 4, 7, 0], ["Q", 4, 0, 0], ["k", 60, 63, 8], ["q", 60, 56, 8]];
  const castle = rights.filter(([, king, rook, side]) => b[king] === side + 6 && b[rook] === side + 4).map(([c]) => c).join("");
  const fen = `${placement(b)} ${turn} ${castle || "-"} - 0 1`;
  for (const [king, who] of [[6, "blanc"], [14, "noir"]]) {
    if (b.reduce((n, p) => n + (p === king), 0) !== 1) throw new Error(`il faut un seul roi ${who}`);
  }
  if ([0, 1, 2, 3, 4, 5, 6, 7, 56, 57, 58, 59, 60, 61, 62, 63].some((s) => (b[s] & 7) === 1)) {
    throw new Error("un pion ne peut pas être sur la première ou la dernière rangée");
  }
  const other = new Chess(fen, { skipValidation: true });
  const waiting = turn === "w" ? "b" : "w";
  if (other.isAttacked(other.findPiece({ type: "k", color: waiting })[0], turn)) {
    throw new Error("le camp qui vient de jouer ne peut pas être en échec : change le trait ou la position");
  }
  return new Chess(fen).fen();
}

/** Enregistre la suite de la partie. Si les coups changent, l'ancien bilan et ses exercices sont retirés. */
export async function savePhotoGame(game, { startFen, moves, result, photo }) {
  const board = boardAt(startFen, moves);
  const pgn = board.pgn();
  const mate = board.isCheckmate() ? ((board.turn() === "w") === (game.color === "white") ? "loss" : "win") : null;
  const next = { ...game, pgn, result: mate || (board.isDraw() ? "draw" : result), photo };
  if (pgn !== game.pgn) {
    next.report = null;
    const source = `imported:${game.url}#`;
    const stale = (await db.all("mistakes")).filter((m) => m.id.startsWith(source)).map((m) => m.id);
    await db.replace("mistakes", stale, "imported", next);
  } else await db.put("imported", next);
  return next;
}

export const movesOf = (game) => parsePgn(game.pgn);
export const squaresOf = (fen) => fromFen(fen).b;
