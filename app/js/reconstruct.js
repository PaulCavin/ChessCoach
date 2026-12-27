// Retrouver les coups joués entre deux photos (D-024). Les règles du jeu font l'essentiel : parmi les suites de coups
// légaux, on garde celles dont la position finale ressemble à la photo. S'il en reste plusieurs, c'est au joueur de dire.
import { fromFen, legal, uciOfMove } from "./moves.js";

const MAX_PLIES = 16;
const BEAM = 260;
const PATIENCE = 4; // demi-coups sans progrès avant d'arrêter
const PER_MOVE = 0.25; // à ressemblance égale, la suite la plus courte
const PER_KNOWN = 0.1; // pareil pour une suite connue, qui a de meilleures raisons d'être longue
const SHORT = 8; // une suite connue plus courte n'empêche pas d'essayer les autres ordres de coups
const DOUBT = 0.4; // écart de ressemblance (en cases) sous lequel deux positions restent possibles
const MAX_LINES = 200; // par position finale

const pause = () => new Promise((resolve) => setTimeout(resolve));
const keyOf = (p) => `${String.fromCharCode(...p.b)}${p.castle},${p.ep}`;

/** Suites de coups de `fen` jusqu'à la photo : {lines: [{moves, score, b}]}, la plus ressemblante d'abord.
 *  `book` : suites connues depuis `fen` ({moves}), essayées en entier. */
export async function findLines(photo, fen, { book = [], alive = () => true, onProgress = () => {} } = {}) {
  const root = { p: fromFen(fen), parents: [], depth: 0 };
  let ends = [];
  // Deux passages : les couleurs apprises sur la position d'avant, puis sur la meilleure trouvée.
  let model = root.p.b;
  for (let pass = 0; pass < 2; pass++) {
    photo.learn(model);
    root.score = photo.score(root.p.b);
    let layer = [root];
    let best = root;
    let since = 0;
    ends = [root];
    for (const { moves } of book) {
      let node = root;
      for (const uci of moves) {
        const m = legal(node.p).find((x) => uciOfMove(x) === uci);
        if (!m) break;
        const depth = node.depth + 1;
        node = { p: m.next, parents: [{ node, uci }], depth, score: photo.score(m.next.b) - PER_KNOWN * depth, known: true };
        ends.push(node);
        if (node.score > best.score) best = node;
      }
    }
    for (let depth = 1; depth <= MAX_PLIES && (since < PATIENCE || depth <= Math.min(best.depth, SHORT)); depth++) {
      const seen = new Map();
      for (const [i, node] of layer.entries()) {
        for (const m of legal(node.p)) {
          const key = keyOf(m.next);
          const known = seen.get(key);
          const link = { node, uci: uciOfMove(m) };
          if (known) known.parents.push(link);
          else seen.set(key, { p: m.next, parents: [link], depth, score: photo.score(m.next.b) - PER_MOVE * depth });
        }
        if (i % 12 === 11) {
          await pause();
          if (!alive()) return null;
        }
      }
      layer = [...seen.values()].sort((a, b) => b.score - a.score).slice(0, BEAM);
      if (!layer.length) break;
      if (layer[0].score > best.score) [best, since] = [layer[0], 0];
      else since++;
      ends.push(...layer.filter((n) => n.score > best.score - DOUBT));
      onProgress(pass, depth);
    }
    // Une même position obtenue en plus de coups n'est qu'un détour ; `b` seul est visible sur la photo.
    const seen = new Set();
    const shortest = new Map();
    for (const n of ends) shortest.set(n.p.b.join(), Math.min(n.depth, shortest.get(n.p.b.join()) ?? 99));
    ends = ends.filter((n) => n.score > best.score - DOUBT && (n.known || n.depth === shortest.get(n.p.b.join())) && !seen.has(n) && seen.add(n));
    ends.sort((a, b) => b.score - a.score);
    if (model.join() === best.p.b.join()) break;
    model = best.p.b;
  }
  const lines = [];
  for (const end of ends) {
    const room = lines.length + MAX_LINES;
    const walk = (node, tail) => {
      if (lines.length >= room) return;
      if (!node.parents.length) lines.push({ moves: tail, score: end.score, b: end.p.b });
      for (const { node: up, uci } of node.parents) walk(up, [uci, ...tail]);
    };
    walk(end, []);
  }
  return { lines: [...new Map(lines.map((l) => [l.moves.join(), l])).values()] };
}

/** Avance tant qu'il n'y a pas de doute : les coups sûrs, puis les coups possibles ensuite s'il reste un choix. */
export function certain(lines) {
  const moves = [];
  for (;;) {
    const next = [...new Set(lines.map((l) => l.moves[moves.length]))].filter(Boolean);
    if (next.length !== 1) return { moves, options: next };
    moves.push(next[0]);
  }
}

/** Suites encore possibles une fois ces premiers coups connus. */
export const following = (lines, moves) => lines.filter((l) => moves.every((m, i) => l.moves[i] === m));

/** Positions finales différentes, la plus ressemblante d'abord. */
export const positions = (lines) => [...new Map(lines.map((l) => [l.b.join(), l.b])).values()];
