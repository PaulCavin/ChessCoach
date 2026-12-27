// Retrouver une longue suite de coups jusqu'à une position précise, même avec beaucoup de prises (D-026).
// À chaque étape, on compte les coups qu'il faudrait encore au minimum à chaque camp ; ce qui ne peut plus arriver à temps
// est écarté, et le reste est trié. Ce que le joueur a répondu sur les prises (`facts`) écarte encore des suites.
import { attacked, candidates, fromFen, safe, uciOfMove } from "./moves.js";

export const LONGEST = 16; // demi-coups entre deux photos
const BEAM = 1000;
const DETOUR = 1; // demi-coups de plus que la suite la plus courte
export const SAMPLE = 250; // suites gardées
const SURE = 0.9; // part des suites d'accord à partir de laquelle une prise n'est pas demandée
const FAR = 99;
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const DIAGONAL = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
const STRAIGHT = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const WAYS = { 2: KNIGHT, 3: DIAGONAL, 4: STRAIGHT, 5: [...DIAGONAL, ...STRAIGHT], 6: [...DIAGONAL, ...STRAIGHT] };

/** STEPS[pièce][64 * départ + arrivée] : nombre de coups au moins, échiquier vide ; FAR si c'est impossible. */
const STEPS = Array.from({ length: 15 }, (_, piece) => {
  const type = piece & 7;
  const table = new Uint8Array(4096).fill(FAR);
  if (!type || type > 6) return table;
  for (let from = 0; from < 64; from++) {
    if (type === 1) {
      for (let to = 0; to < 64; to++) {
        const up = piece >> 3 ? (from >> 3) - (to >> 3) : (to >> 3) - (from >> 3);
        const aside = Math.abs((from & 7) - (to & 7));
        if (up < 0 || aside > up) continue;
        const double = from >> 3 === (piece >> 3 ? 6 : 1) && up - aside >= 2;
        table[64 * from + to] = double ? up - 1 : up;
      }
      continue;
    }
    table[64 * from + from] = 0;
    for (let edge = [from], n = 1; edge.length; n++) {
      const next = [];
      for (const s of edge) {
        for (const [dx, dy] of WAYS[type]) {
          for (let x = (s & 7) + dx, y = (s >> 3) + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
            const to = 8 * y + x;
            if (table[64 * from + to] === FAR) {
              table[64 * from + to] = n;
              next.push(to);
            }
            if (type === 2 || type === 6) break;
          }
        }
      }
      edge = next;
    }
  }
  return table;
});

/** Cette pièce peut-elle aller de l'une à l'autre case, prises comprises ? */
export const canReach = (piece, from, to) => STEPS[piece][64 * from + to] < FAR;

/** Pièces prises entre deux positions : [{piece, count}]. Une promotion compte comme un pion pris, faute de mieux. */
export function losses(before, after) {
  const count = new Int8Array(16);
  before.forEach((p) => count[p]++);
  after.forEach((p) => count[p]--);
  return [...count].map((n, piece) => ({ piece, count: n })).filter((l) => l.piece && l.count > 0);
}

/** Compte, pour une position, les coups encore nécessaires à chaque camp : null si `target` est hors d'atteinte. */
function measure(target, start, facts) {
  const goals = [];
  const wanted = new Uint8Array(16);
  target.forEach((piece, s) => {
    if (!piece) return;
    goals.push([piece, s]);
    wanted[piece]++;
  });
  const white = goals.filter(([piece]) => piece < 8).length;
  const black = goals.length - white;
  const at = Array.from({ length: 16 }, () => new Uint8Array(64));
  const n = new Uint8Array(16);
  const moves = [0, 0];
  const straight = [0, 0];
  const aside = [0, 0];
  const nearest = (piece, to) => {
    let best = FAR;
    for (let i = 0; i < n[piece]; i++) best = Math.min(best, STEPS[piece][64 * at[piece][i] + to]);
    return best;
  };
  return (p, done) => {
    n.fill(0);
    const taken = [-white, -black];
    for (let s = 0; s < 64; s++) {
      const piece = p.b[s];
      if (!piece) continue;
      at[piece][n[piece]++] = s;
      taken[piece >> 3]++;
    }
    if (taken[0] < 0 || taken[1] < 0) return null;
    // Chaque pièce en trop vient d'un pion promu, qui n'est donc plus un pion.
    const promoted = [0, 0];
    for (let piece = 2; piece < 14; piece++) promoted[piece >> 3] += Math.max(0, wanted[piece] - n[piece]);
    if (promoted[0] > n[1] - wanted[1] || promoted[1] > n[9] - wanted[9]) return null;
    moves[0] = moves[1] = straight[0] = straight[1] = aside[0] = aside[1] = 0;
    for (const [piece, to] of goals) {
      const side = piece >> 3;
      const type = piece & 7;
      let steps = nearest(piece, to);
      const home = side ? 56 : 0;
      const castle = side ? p.castle >> 2 : p.castle & 3;
      if (type === 6 && steps > 1 && ((castle & 1 && to === home + 6) || (castle & 2 && to === home + 2))) steps = 1;
      if (type === 4 && steps && ((castle & 1 && to === home + 5) || (castle & 2 && to === home + 3))) steps = 0;
      if (type === 1) {
        if (steps === FAR) return null;
        if (steps) {
          let shift = 9;
          for (let i = 0; i < n[piece]; i++) {
            if (STEPS[piece][64 * at[piece][i] + to] < FAR) shift = Math.min(shift, Math.abs((at[piece][i] & 7) - (to & 7)));
          }
          aside[side] += shift;
          straight[side] += Math.max(0, steps - shift);
        }
      } else if (steps === FAR || n[piece] < wanted[piece]) {
        // Il manque une pièce : un pion doit être promu.
        const pawn = side * 8 + 1;
        let left = FAR;
        for (let i = 0; i < n[pawn]; i++) left = Math.min(left, side ? at[pawn][i] >> 3 : 7 - (at[pawn][i] >> 3));
        if (type === 6 || left === FAR) return null;
        steps = Math.min(steps, Math.max(1, left - 1));
      }
      moves[side] += steps;
    }
    // Les pions changent de colonne en prenant.
    if (aside[0] > taken[1] || aside[1] > taken[0]) return null;
    facts.forEach((fact, i) => {
      if (done & (1 << i)) return;
      moves[fact.piece >> 3] += nearest(fact.piece, fact.at);
      if (fact.by && !n[fact.by]) moves[0] = FAR;
    });
    let out = 0; // pièces à perdre qui sont déjà sorties
    for (let piece = 1; piece < 15; piece++) {
      if (n[piece] <= wanted[piece]) continue;
      for (let i = 0; i < n[piece]; i++) {
        const s = at[piece][i];
        if (start[s] !== piece && target[s] !== piece) {
          out++;
          break;
        }
      }
    }
    return {
      white: Math.max(moves[0], taken[1] + straight[0]),
      black: Math.max(moves[1], taken[0] + straight[1]),
      rank: moves[0] + moves[1] + 2 * (taken[0] + taken[1]) - 0.7 * out,
    };
  };
}

const VALUE = [0, 1, 3, 3, 5, 9, 0];

/** Matière que le camp au trait peut gagner tout de suite, à peu près : une prise, puis la reprise si la case est défendue. */
function prey(p) {
  let best = 0;
  for (const m of candidates(p)) {
    const taken = VALUE[p.b[m.to] & 7];
    if (taken <= best) continue;
    const risk = attacked(m.next.b, m.to, m.next.white) ? VALUE[p.b[m.from] & 7] || 99 : 0;
    best = Math.max(best, taken - risk);
  }
  return best;
}

/** À quel point ce coup surprend : pièce laissée en prise, prise manquée, dame ou roi sortis pour rien, pion du bord. */
function surprise(node, m, piece, taken, left) {
  const type = piece & 7;
  const gain = VALUE[taken & 7];
  let cost = 0.6 * Math.max(0, left - gain) + 0.6 * Math.max(0, node.prey - gain);
  if (!taken && (type === 5 || (type === 6 && Math.abs(m.to - m.from) !== 2))) cost += 0.7;
  if (type === 1 && !taken && ((m.from & 7) === 0 || (m.from & 7) === 7)) cost += 0.4;
  if (type === 1 && !taken && [27, 28, 35, 36].includes(m.to)) cost -= 0.4;
  if ([2, 3].includes(type) && !taken && m.from >> 3 !== (piece >> 3 ? 7 : 0)) cost += 0.4;
  return cost + 0.2;
}

const NATURAL = 0.3; // poids de la vraisemblance dans le tri
const pause = () => new Promise((resolve) => setTimeout(resolve));

/**
 * Suites de coups de `fen` à la position `target` : [{moves, takes, b}], au plus SAMPLE, ou null si `alive` devient faux.
 * `facts` : prises connues, [{piece, at, by}], `by` facultatif. Une pièce citée n'est prise que sur ces cases.
 * `book` : suites connues depuis `fen` ({moves}), toujours essayées même si le tri les écarterait.
 */
export async function solve(target, fen, { facts = [], book = [], alive = () => true, onProgress = () => {} } = {}) {
  const root = { p: fromFen(fen), done: 0, up: [], depth: 0, line: "", cost: 0 };
  root.prey = prey(root.p);
  const goal = target.join();
  const all = (1 << facts.length) - 1;
  const bound = new Set(facts.map((f) => f.piece));
  const need = measure(target, root.p.b, facts);
  const ends = root.p.b.join() === goal && !facts.length ? [root] : [];
  const longest = () => (ends.length ? Math.min(LONGEST, ends[0].depth + (ends[0].depth && DETOUR)) : LONGEST);
  let layer = need(root.p, 0) ? [root] : [];
  let clock = Date.now();
  for (let depth = 1; depth <= longest() && layer.length; depth++) {
    const seen = new Map();
    const known = new Set(book.map(({ moves }) => moves.slice(0, depth).join()).filter((line) => line.split(",").length === depth));
    for (const node of layer) {
      for (const m of candidates(node.p)) {
        let { done } = node;
        const piece = node.p.b[m.from];
        const taken = node.p.b[m.to] || ((piece & 7) === 1 && (m.from ^ m.to) & 1 ? piece ^ 8 : 0);
        if (taken && bound.has(taken)) {
          const i = facts.findIndex((f, k) => !(done & (1 << k)) && f.piece === taken && f.at === m.to && (!f.by || f.by === piece));
          if (i < 0) continue;
          done |= 1 << i;
        }
        const link = { node, uci: uciOfMove(m), taken, at: m.to, by: piece, m };
        const line = node.line !== undefined ? (node.line ? `${node.line},${link.uci}` : link.uci) : undefined;
        const key = `${String.fromCharCode(...m.next.b)}${m.next.castle},${m.next.ep},${done}`;
        const same = seen.get(key);
        if (same) {
          same.up.push(link);
          link.cost = node.cost + surprise(node, m, piece, taken, same.prey);
          if (link.cost < same.cost) same.cost = link.cost;
          if (known.has(line)) same.line = line;
          continue;
        }
        const left = need(m.next, done);
        if (!left) continue;
        const { white, black } = left;
        if (depth + (m.next.white ? Math.max(2 * white - 1, 2 * black) : Math.max(2 * black - 1, 2 * white)) > LONGEST) continue;
        if (!safe(m.next)) continue;
        const next = prey(m.next);
        link.cost = node.cost + surprise(node, m, piece, taken, next);
        seen.set(key, { p: m.next, done, up: [link], depth, rank: left.rank + NATURAL * link.cost, cost: link.cost, prey: next, line: known.has(line) ? line : undefined });
      }
      if (Date.now() - clock > 40) {
        await pause();
        if (!alive()) return null;
        clock = Date.now();
      }
    }
    layer = [...seen.values()].sort((a, b) => a.rank - b.rank);
    ends.push(...layer.filter((node) => node.done === all && node.p.b.join() === goal));
    layer = layer.filter((node, i) => i < BEAM || node.line !== undefined);
    onProgress(depth / LONGEST);
  }
  return sample(ends.filter((e) => e.depth <= longest()), target);
}

/** Faux si `target` demande plus de coups que LONGEST, ou des coups impossibles. */
export function reachable(target, fen) {
  const p = fromFen(fen);
  const left = measure(target, p.b, [])(p, 0);
  return !!left && Math.min(2 * left.white, 2 * left.black) <= LONGEST + 1 && left.white + left.black <= LONGEST;
}

/** Des suites tirées au hasard, toujours les mêmes : il peut en exister des millions, dans des ordres différents. */
function sample(ends, b) {
  ends.sort((x, y) => x.cost - y.cost);
  const lines = new Map();
  let seed = 7;
  const pick = (list) => list[(seed = (seed * 48271) % 2147483647) % list.length];
  for (let i = 0; ends.length && i < 4 * SAMPLE && lines.size < SAMPLE; i++) {
    const moves = [];
    const takes = [];
    for (let node = ends[i % ends.length]; node.up.length; ) {
      const link = i < ends.length ? node.up.reduce((a, b) => (b.cost < a.cost ? b : a)) : pick(node.up);
      moves.unshift(link.uci);
      if (link.taken) takes.unshift({ piece: link.taken, at: link.at, by: link.by, ply: node.depth });
      node = link.node;
    }
    lines.set(moves.join(), { moves, takes, b, score: 0 });
  }
  return [...lines.values()];
}

const sorted = (takes) => [...takes].sort((a, b) => a.at - b.at || a.by - b.by);
const same = (takes) => sorted(takes).map((t) => `${t.at},${t.by}`).join(";");

/**
 * La question sur les prises qui en apprend le plus : {piece, count, options}, ou null si les prises sont connues.
 * `options` : listes de prises possibles de cette pièce, la plus fréquente d'abord ; aucune si rien n'a été trouvé.
 * `doubt` : demander même si toutes les suites trouvées sont d'accord.
 * `asked` : pièces sur lesquelles le joueur a déjà répondu, même par « je ne sais plus ».
 */
export function decisive(lines, lost, asked = [], doubt = false) {
  let best = null;
  for (const { piece, count } of lost) {
    if (asked.includes(piece)) continue;
    const groups = new Map();
    for (const line of lines) {
      const takes = sorted(line.takes.filter((t) => t.piece === piece));
      const key = same(takes);
      if (groups.has(key)) groups.get(key).size++;
      else groups.set(key, { takes, size: 1 });
    }
    const options = [...groups.values()].sort((a, b) => b.size - a.size);
    if (lines.length && !doubt && options[0].size > SURE * lines.length) continue;
    // Entropie du choix ; sans aucune suite, la pièce la plus forte, dont on se souvient le mieux.
    const value = lines.length
      ? options.reduce((sum, o) => sum - (o.size / lines.length) * Math.log(o.size / lines.length), 0)
      : (piece & 7) / count;
    if (!best || value > best.value) best = { piece, count, value, options: options.map((o) => o.takes) };
  }
  return best;
}
