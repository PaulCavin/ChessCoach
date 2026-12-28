// Finales à jouer (D-029) : choix de la position, surveillance de l'objectif, résultats.
import { positionKey } from "./bots.js";
import { load, uciOf } from "./classify.js";
import { lessonStates, nextInCourse } from "./path.js";
import { boardOf, reply } from "./session.js";

// Deux regards : le premier est rapide, le second confirme avant d'annoncer une faute au joueur.
const GLANCE = { depth: 16, movetime: 800 };
const CONFIRM = { depth: 26, movetime: 3000 };
const SLIPPED = { win: 80, draw: -300 }; // en dessous, le gain ou la nulle a échappé (centipions, point de vue du joueur)
const SAFE = 500; // une fin anticipée doit encore être nettement gagnée
const VALUE = { p: 0, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** La même position vue dans un miroir : les colonnes a et h s'échangent. Sans roque, elle vaut exactement autant. */
export const mirror = (placement) =>
  placement
    .split("/")
    .map((row) => [...row].reverse().join(""))
    .join("/");

/** Position du prochain essai : chacune son tour, puis les mêmes en miroir. */
export function nextFen(endgame, games) {
  const n = games.filter((g) => g.sparring === endgame.id && g.moves.length).length;
  const [placement, turn] = endgame.fens[n % endgame.fens.length].split(" ");
  const flipped = Math.floor(n / endgame.fens.length) % 2 === 1;
  return `${flipped ? mirror(placement) : placement} ${turn} - - 0 1`;
}

/** Ce qu'il faut à newGame() et push() pour jouer cette finale. */
export const asSparring = (endgame, games) => ({ id: endgame.id, goal: endgame.goal, hold: endgame.hold, fen: nextFen(endgame, games) });

export const reached = (game) => Boolean(game.reason?.startsWith("objectif atteint"));

/** Parties finies -> passages au format des leçons. Réussir après avoir repris un coup ne vaut qu'une moitié. */
export function endgameRuns(games) {
  return games
    .filter((g) => g.sparring && g.result && g.moves.length)
    .sort((a, b) => a.finished - b.finished)
    .map((g) => ({ lesson: g.sparring, correct: reached(g) ? 1 : 0, total: reached(g) && g.retakes ? 2 : 1, ts: g.finished }));
}

/** État de chaque finale, avec les révisions et la règle des leçons (D-018). */
export const endgameStates = (endgames, mastery, games) => lessonStates({ lessons: endgames, mastery }, endgameRuns(games));

/** Finale à revoir, sinon la première à apprendre parmi celles du niveau du joueur, sinon la suivante. */
export function nextEndgame(states, elo, now) {
  const fit = new Map([...states].filter(([, s]) => s.lesson.low <= elo + 100 || s.card));
  return nextInCourse(fit, now) || nextInCourse(states, now);
}

/** Moins de coups possible parmi les réussites sans reprise, ou null. */
export function record(id, games) {
  const counts = games.filter((g) => g.sparring === id && reached(g) && !g.retakes).map((g) => Math.ceil(g.moves.length / 2));
  return counts.length ? Math.min(...counts) : null;
}

/** Éval d'une position du point de vue du joueur ; un mat vaut 100 pions. */
async function score(engine, fen, color, { depth, movetime }) {
  const e = await engine.evaluate(fen, depth, movetime);
  const white = e.winner !== null ? (e.winner ? 10000 : -10000) : e.mate !== null ? Math.sign(e.mate) * 10000 : e.cp;
  return color === "white" ? white : -white;
}

async function slipped(engine, fen, color, goal) {
  if ((await score(engine, fen, color, GLANCE)) > SLIPPED[goal]) return false;
  return (await score(engine, fen, color, CONFIRM)) <= SLIPPED[goal];
}

const TRAPS = { depth: 10, tries: 5, margin: 40 }; // positions nulles : l'adversaire tend des pièges au lieu de répéter

/**
 * Coup de l'adversaire. Quand le joueur doit gagner, la meilleure défense. Quand il doit tenir, tous les coups se valent
 * pour Stockfish : on évite les positions déjà vues et on choisit celle où le plus de réponses perdent.
 */
export async function endgameReply(engine, game, goal) {
  if (goal === "win") return reply(engine, game);
  const board = boardOf(game);
  const scored = (await engine.scores(board.fen(), TRAPS.depth + 4, 800)).sort((a, b) => b.cp - a.cp);
  if (scored[0].cp >= -SLIPPED.draw) return scored[0].move;
  const seen = new Set(game.moves.map((_, ply) => positionKey(fenAt(game, ply))));
  const after = new Map(board.moves({ verbose: true }).map((m) => [uciOf(m), m.after]));
  const near = scored.filter((s) => scored[0].cp - s.cp <= TRAPS.margin);
  const fresh = near.filter((s) => !seen.has(positionKey(after.get(s.move))));
  let best = { move: (fresh[0] || near[0]).move, share: 0 };
  for (const { move } of fresh.slice(0, TRAPS.tries)) {
    const fen = after.get(move);
    if (load(fen).isGameOver()) continue;
    const answers = await engine.scores(fen, TRAPS.depth, 300);
    const share = answers.filter((a) => a.cp <= SLIPPED.draw).length / answers.length;
    if (share > best.share) best = { move, share };
  }
  return best.move;
}

const fenAt = (game, ply) => boardOf({ ...game, moves: game.moves.slice(0, ply) }).fen();

/**
 * Le dernier coup du joueur a-t-il laissé échapper l'objectif ? -> null ou {ply, best}, `ply` étant le demi-coup fautif
 * (0 = le premier) et `best` ce qu'il fallait jouer. Si la position était déjà perdue avant, la faute est cherchée plus tôt.
 */
export async function findSlip(engine, game, goal) {
  if (!(await slipped(engine, fenAt(game, game.moves.length), game.color, goal))) return null;
  let ply = game.moves.length - 1;
  while (ply >= 2 && (await slipped(engine, fenAt(game, ply), game.color, goal))) ply -= 2;
  const { best } = await engine.evaluate(fenAt(game, ply), CONFIRM.depth, CONFIRM.movetime);
  return { ply, best };
}

/** Pat, pièce perdue ou position répétée alors qu'il fallait gagner : le dernier coup du joueur est à reprendre. */
export async function missedWin(engine, game) {
  if (game.result !== "draw" || reached(game) || /50 coups/.test(game.reason)) return game;
  const ply = game.moves.length - (boardOf(game).turn() === game.color[0] ? 2 : 1);
  const { best } = await engine.evaluate(fenAt(game, ply), CONFIRM.depth, CONFIRM.movetime);
  return { ...game, result: null, reason: null, finished: null, slip: { ply, best, why: game.reason.replace(/^objectif manqué : /, "") } };
}

/** Revient avant le coup fautif. La réussite ne comptera plus que pour moitié. */
export const retake = (game) => ({
  ...game,
  moves: game.moves.slice(0, game.slip.ply),
  slip: null,
  retakes: (game.retakes || 0) + 1,
});

export const giveUp = (game, goal) => ({
  ...game,
  slip: null,
  result: goal === "win" ? "draw" : "loss",
  reason: `objectif manqué : ${goal === "win" ? "le gain" : "la nulle"} a échappé`,
  finished: Date.now(),
});

/** Avance en pièces, sans compter les pions, et pions qui restent à l'adversaire. */
function material(fen, color) {
  let lead = 0;
  let pawns = 0;
  for (const piece of load(fen).board().flat().filter(Boolean)) {
    const mine = (piece.color === "w") === (color === "white");
    lead += (mine ? 1 : -1) * VALUE[piece.type];
    if (!mine && piece.type === "p") pawns++;
  }
  return { lead, pawns };
}

/** Au tour du joueur : le but de la leçon est-il atteint avant le mat ? -> la raison, ou null. */
export async function settled(engine, game, { goal, until }) {
  if (goal !== "win" || until === "mate") return null;
  const fen = fenAt(game, game.moves.length);
  const { lead, pawns } = material(fen, game.color);
  if (lead < 5 || (until === "pawn" && pawns)) return null;
  if ((await score(engine, fen, game.color, GLANCE)) < SAFE) return null;
  return until === "pawn" ? "le pion est pris, le reste est un mat de base" : "tu as une grosse pièce d'avance, le reste est un mat de base";
}

export const win = (game, reason) => ({ ...game, result: "win", reason: `objectif atteint : ${reason}`, finished: Date.now() });
