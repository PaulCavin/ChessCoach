// Type d'erreur d'un moment critique : portage de chesscoach/taxonomy/classify.py (D-006), règle par règle.
// Aucune règle floue : tout est un calcul chess.js ou une comparaison d'évals. Vérifié par tests/app.
import { Chess } from "../vendor/chess.js";

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const OPENING_MAX_PLY = 20;
const ENDGAME_MAX_MATERIAL = 13;

const file = (sq) => sq.charCodeAt(0) - 97;
const rank = (sq) => +sq[1] - 1;
const other = (color) => (color === "w" ? "b" : "w");
export const uciOf = (m) => m.from + m.to + (m.promotion || "");
export const load = (fen) => new Chess(fen, { skipValidation: true });

const isCapture = (m) => m.captured !== undefined;
const isCheck = (m) => /[+#]$/.test(m.san);
const isCastling = (m) => m.flags.includes("k") || m.flags.includes("q");
const find = (board, uci) => board.moves({ verbose: true }).find((m) => uciOf(m) === uci) || null;

/** Prise qui gagne du matériel : victime non défendue, ou plus chère que l'attaquant. */
function winsMaterial(board, m) {
  const victim = board.get(m.to); // absente pour une prise en passant, comme dans la version Python
  if (!victim) return false;
  return VALUE[m.piece] < VALUE[victim.type] || !board.isAttacked(m.to, victim.color);
}

function material(board, color) {
  let sum = 0;
  for (const row of board.board()) for (const p of row) if (p && p.color === color && p.type !== "p") sum += VALUE[p.type];
  return sum;
}

const plyOf = (board) => 2 * (board.moveNumber() - 1) + (board.turn() === "w" ? 0 : 1);
const isEndgame = (board) => Math.max(material(board, "w"), material(board, "b")) <= ENDGAME_MAX_MATERIAL;

/** Phase de jeu, avec les seuils des règles « principe d'ouverture » et « technique de finale ». */
export function phaseOf(fen) {
  const board = load(fen);
  if (isEndgame(board)) return "endgame";
  return plyOf(board) < OPENING_MAX_PLY ? "opening" : "middlegame";
}

/** La même prise existait-elle déjà avant le coup, si l'adversaire avait eu le trait ? */
function availableBefore(ctx, reply) {
  if (!ctx.before.get(reply.to)) return false;
  const parts = ctx.before.fen().split(" ");
  parts[1] = other(parts[1]);
  parts[3] = "-";
  const flipped = load(parts.join(" "));
  return flipped.moves({ verbose: true }).some((m) => m.to === reply.to && isCapture(m) && winsMaterial(flipped, m));
}

function developing(m) {
  if (isCastling(m)) return true;
  if ("pkq".includes(m.piece)) return false;
  return rank(m.from) === (m.color === "w" ? 0 : 7);
}

const RULES = [
  [
    "missed_mate",
    ({ us, evalBefore, evalAfter }) => {
      const ours = (mate) => mate !== null && mate > 0 === (us === "w");
      return ours(evalBefore.mate) && !ours(evalAfter.mate) && evalAfter.winner === null;
    },
  ],
  [
    "hanging_piece",
    (ctx) => {
      const { reply, played, after } = ctx;
      if (!reply || !isCapture(reply)) return false;
      const victim = after.get(reply.to);
      if (!victim || victim.type === "p") return false;
      if (reply.to === played.to && isCapture(played)) return false; // reprise : c'est un échange
      return winsMaterial(after, reply) && !availableBefore(ctx, reply);
    },
  ],
  [
    "ignored_threat",
    (ctx) => {
      const { reply, after } = ctx;
      return !!reply && isCapture(reply) && winsMaterial(after, reply) && availableBefore(ctx, reply);
    },
  ],
  [
    "unnecessary_exchange",
    ({ before, played, reply }) => {
      if (!isCapture(played) || !reply || reply.to !== played.to) return false;
      const victim = before.get(played.to);
      return !!victim && VALUE[victim.type] <= VALUE[played.piece];
    },
  ],
  [
    "king_safety",
    ({ before, played, reply, us }) => {
      if (reply && isCheck(reply) && !isCapture(reply)) return true;
      const rights = before.getCastlingRights(us);
      if (played.piece !== "p" || rights.k || rights.q) return false;
      const [king] = before.findPiece({ type: "k", color: us });
      return Math.abs(file(played.from) - file(king)) <= 1 && [0, 7].includes(rank(king));
    },
  ],
  ["endgame_technique", ({ before }) => isEndgame(before)],
  [
    "opening_principle",
    ({ ply, played, best }) => ply < OPENING_MAX_PLY && !!best && developing(best) && !developing(played),
  ],
  [
    "passive_piece",
    ({ us, played, best, reply }) => {
      if (!best || [best, played, reply].some((m) => m && (isCapture(m) || isCheck(m)))) return false;
      if (best.piece === "p") return false;
      const advance = (m) => (rank(m.to) - rank(m.from)) * (us === "w" ? 1 : -1);
      return advance(best) > 0 && (played.piece === "p" || advance(played) < 0);
    },
  ],
];

/** `fen` : position avant le coup ; `uci` : coup joué ; évals avant et après (voir analysis.js). */
export function classify(fen, uci, evalBefore, evalAfter) {
  const before = load(fen);
  const played = find(before, uci);
  const after = load(fen);
  after.move(uci);
  const ctx = {
    before,
    after,
    played,
    us: before.turn(),
    ply: plyOf(before),
    best: evalBefore.best && find(before, evalBefore.best),
    reply: evalAfter.best && find(after, evalAfter.best),
    evalBefore,
    evalAfter,
  };
  const hit = RULES.find(([, rule]) => rule(ctx));
  return hit ? hit[0] : "calculation_error";
}
