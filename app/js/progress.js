// Bilan de progression (D-028) : erreurs par type et par phase, comptées dans les bilans déjà enregistrés.
// Calcul pur, sans rien stocker de nouveau. C'est l'historique ; ce qu'il faut travailler maintenant est dans training.js.
import { Chess } from "../vendor/chess.js";
import { phaseOf } from "./classify.js";
import { boardOf } from "./session.js";

export const WINDOW = 20; // parties récentes, comme en D-013
const MIN_COMPARE = 10; // en dessous, trop peu de parties pour en comparer deux moitiés
export const MIN_PHASE_MOVES = 20;
export const PHASES = ["opening", "middlegame", "endgame"];
const Z90 = 1.645;

/** Parties qui ont un bilan, de la plus ancienne à la plus récente. Les positions d'entraînement ne comptent pas. */
export function analysedGames(games, imported) {
  return [
    ...games.filter((g) => g.report && g.kind !== "sparring").map((g) => ({ ts: g.finished, game: g })),
    ...imported.filter((g) => g.report).map((g) => ({ ts: g.played, game: g })),
  ].sort((a, b) => a.ts - b.ts);
}

/** Les dernières parties, et autant de parties juste avant pour comparer (aucune s'il y en a trop peu). */
export function periods(list) {
  if (list.length < MIN_COMPARE) return { recent: list, before: [] };
  const n = Math.min(WINDOW, Math.floor(list.length / 2));
  return { recent: list.slice(-n), before: list.slice(-2 * n, -n) };
}

/** 'down' ou 'up' si l'écart dépasse le hasard (90 %, comptes de Poisson), 'same' sinon, null sans comparaison. */
export function trend(count, games, countBefore, gamesBefore) {
  if (!games || !gamesBefore) return null;
  const gap = count / games - countBefore / gamesBefore;
  const sd = Math.sqrt(count / games ** 2 + countBefore / gamesBefore ** 2);
  return Math.abs(gap) <= Z90 * sd ? "same" : gap < 0 ? "down" : "up";
}

const sum = (list, value) => list.reduce((n, x) => n + value(x.game.report), 0);

/** Compte par partie d'une grandeur du bilan, sur les deux périodes. */
export function perGame({ recent, before }, value) {
  const [count, old] = [sum(recent, value), sum(before, value)];
  return {
    count,
    rate: recent.length ? count / recent.length : null,
    before: before.length ? old / before.length : null,
    trend: trend(count, recent.length, old, before.length),
  };
}

/** Types d'erreur présents dans l'une des deux périodes, le plus fréquent d'abord. */
export function tagCounts(both) {
  const tags = new Set([...both.recent, ...both.before].flatMap((x) => x.game.report.moments.map((m) => m.tag)));
  return [...tags]
    .map((tag) => ({ tag, ...perGame(both, (r) => r.moments.filter((m) => m.tag === tag).length) }))
    .sort((a, b) => b.count - a.count || (b.before ?? 0) - (a.before ?? 0) || a.tag.localeCompare(b.tag));
}

const phaseCache = new WeakMap(); // un bilan recalculé est un nouvel objet

/** Coups du joueur dans chaque phase d'une partie. */
function phaseMoves(game) {
  if (phaseCache.has(game.report)) return phaseCache.get(game.report);
  let board;
  if (game.pgn) (board = new Chess()).loadPgn(game.pgn);
  else board = boardOf(game);
  const count = { opening: 0, middlegame: 0, endgame: 0 };
  for (const m of board.history({ verbose: true })) if (m.color === game.color[0]) count[phaseOf(m.before)]++;
  phaseCache.set(game.report, count);
  return count;
}

/** Erreurs pour 100 coups joués dans chaque phase : une finale est rare, un simple total la cacherait. */
export function phaseErrors(list) {
  const out = PHASES.map((phase) => ({ phase, moves: 0, count: 0 }));
  for (const { game } of list) {
    const moves = phaseMoves(game);
    for (const p of out) {
      p.moves += moves[p.phase];
      p.count += game.report.moments.filter((m) => phaseOf(m.fen) === p.phase).length;
    }
  }
  return out.map((p) => ({ ...p, rate: p.moves >= MIN_PHASE_MOVES ? (100 * p.count) / p.moves : null }));
}
