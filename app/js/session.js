// Parties contre le coach et bilans : portage de chesscoach/play/session.py (D-019).
import { Chess } from "../vendor/chess.js";
import { criticalMoments, moveLosses, severity } from "./analysis.js";
import { choose, chooseStyle } from "./bots.js";
import { classify, uciOf } from "./classify.js";

export const REPORT_DEPTH = 12;
const SPARRING_LIMIT = { depth: 14, movetime: 1000 };
const START = new Chess().fen();

export function boardOf(game) {
  const board = new Chess(game.startFen);
  for (const uci of game.moves) board.move(uci);
  return board;
}

/** Coups légaux « uci + type », le format qu'attend l'échiquier partagé (chesscoach/report/board.py). */
export function legalCodes(board) {
  const kind = (m) => (/[kq]/.test(m.flags) ? "c" : m.flags.includes("e") ? "e" : m.promotion ? "p" : "n");
  return board.moves({ verbose: true }).map((m) => uciOf(m) + kind(m));
}

/** Partie pour l'Elo (`bot`), position d'entraînement (`sparring`) ou suite d'une ouverture (`opening` et `bot`). */
export function newGame({ bot, sparring, opening, color }) {
  const startFen = (sparring || opening)?.fen ?? START;
  return {
    created: Date.now(),
    finished: null,
    kind: sparring ? "sparring" : opening ? "opening" : "assess",
    opponent: bot ? bot.elo : null,
    style: bot?.book ? bot.id : null, // adversaire au répertoire inhabituel
    opening: opening ? opening.id : null,
    sparring: sparring ? sparring.id : null,
    color: sparring || opening ? (startFen.split(" ")[1] === "w" ? "white" : "black") : color,
    startFen,
    moves: [],
    result: null,
    reason: null,
    report: null,
  };
}

/** Dernière partie commencée et non terminée sur cette position (`sparring`) ou cette ouverture (`opening`). */
export const unfinished = (games, { sparring = null, opening = null }) =>
  games.findLast((g) => !g.result && g.moves.length && g.sparring === sparring && g.opening === opening && (sparring || opening)) || null;

/** « 1000 » ou « L'Albatros (1250) ». */
export function opponentName(game, content) {
  const style = game.style && content.styles.find((s) => s.id === game.style);
  return style ? `${style.name} (${game.opponent})` : String(game.opponent);
}

export const myTurn = (game, board) => (board.turn() === "w") === (game.color === "white");

function drawReason(board) {
  if (board.isStalemate()) return "pat";
  if (board.isInsufficientMaterial()) return "matériel insuffisant";
  if (board.isThreefoldRepetition()) return "triple répétition";
  return board.isDrawByFiftyMoves() ? "50 coups sans prise ni coup de pion" : null;
}

/** Ajoute un coup et termine la partie s'il y a lieu. `sparring` : position d'entraînement ou null. */
export function push(game, uci, sparring = null) {
  const board = boardOf(game);
  board.move(uci); // lève une erreur si le coup est illégal
  const next = { ...game, moves: [...game.moves, uci] };
  const finish = (result, reason) => Object.assign(next, { result, reason, finished: Date.now() });
  const draw = drawReason(board);
  if (board.isCheckmate() || draw) {
    const result = draw ? "draw" : myTurn(game, board) ? "loss" : "win";
    const reason = draw || "échec et mat";
    if (!sparring) return finish(result, reason);
    const reached = result === "win" || (result === "draw" && sparring.goal === "draw");
    return finish(result, `objectif ${reached ? "atteint" : "manqué"} : ${reason}`);
  }
  if (sparring?.goal === "draw" && next.moves.length >= 2 * sparring.hold) {
    return finish("draw", `objectif atteint : tu as tenu ${sparring.hold} coups`);
  }
  return next;
}

export const resign = (game) => ({ ...game, result: "loss", reason: "abandon", finished: Date.now() });

export function reply(engine, game, content) {
  const fen = boardOf(game).fen();
  if (game.kind === "sparring") return engine.play(fen, SPARRING_LIMIT);
  const style = game.style && content.styles.find((s) => s.id === game.style);
  if (style) return chooseStyle(engine, fen, style, content.setup, content.soft);
  return choose(engine, fen, content.bots.find((b) => b.elo === game.opponent), content.soft);
}

/** Pertes par coup et moments critiques. `onProgress(fait, total)` après chaque position. */
export async function analyse(game, engine, onProgress = () => {}) {
  const board = new Chess(game.startFen);
  const whiteStarts = board.turn() === "w";
  const steps = [];
  for (const uci of game.moves) {
    const fen = board.fen();
    const number = board.moveNumber();
    steps.push({ fen, number, uci, san: board.move(uci).san });
  }
  const fens = [...steps.map((s) => s.fen), board.fen()];
  const evals = [];
  for (const fen of fens) {
    evals.push(await engine.evaluate(fen, REPORT_DEPTH));
    onProgress(evals.length, fens.length);
  }
  const losses = moveLosses(evals, whiteStarts);
  const mine = losses.filter((m) => m.color === game.color);
  const moments = criticalMoments(losses, game.color).map((m) => {
    const { fen, number, uci, san } = steps[m.ply - 1];
    const best = evals[m.ply - 1].best;
    const reply = evals[m.ply].best; // ce que l'adversaire pouvait en tirer
    return {
      ply: m.ply,
      number,
      fen,
      san,
      played: uci,
      best,
      bestSan: best && new Chess(fen).move(best).san,
      reply,
      replySan: reply && new Chess(fens[m.ply]).move(reply).san,
      before: m.before,
      after: m.after,
      severity: severity(m.loss),
      tag: classify(fen, uci, evals[m.ply - 1], evals[m.ply]),
    };
  });
  return {
    moments,
    moves: mine.length,
    blunders: mine.filter((m) => severity(m.loss) === "blunder").length,
    mistakes: mine.filter((m) => severity(m.loss) === "mistake").length,
    averageLoss: mine.length ? Math.round(mine.reduce((a, m) => a + m.loss, 0) / mine.length) : null,
  };
}
