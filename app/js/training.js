// Ce que le joueur a raté et doit revoir : positions de ses parties (par type d'erreur, D-013) et tactique.
import { AGAIN, GOOD, HARD, review } from "./fsrs.js";

/** Positions à rejouer tirées d'un bilan. `source` : identifiant stable de la partie. */
export function mistakesOf(source, label, report, ts) {
  return report.moments
    .filter((m) => m.best)
    .map((m) => ({
      id: `${source}#${m.ply}`,
      label,
      ts,
      fen: m.fen,
      number: m.number,
      played: m.played,
      san: m.san,
      best: m.best,
      bestSan: m.bestSan,
      before: m.before,
      tag: m.tag,
    }));
}

/** Note d'une réponse, d'après la perte mesurée par Stockfish : moins de 50 = bon, moins de 100 = moyen. */
export const gradeLoss = (loss) => (loss < 50 ? GOOD : loss < 100 ? HARD : AGAIN);

/** Une carte FSRS par type d'erreur présent, avec ses positions : la moins travaillée d'abord. */
export function tagStates(mistakes, reviews) {
  const seen = new Map();
  const cards = new Map();
  for (const r of reviews) {
    cards.set(r.tag, review(cards.get(r.tag) || null, r.grade, r.ts));
    seen.set(r.mistake, r.ts);
  }
  const tags = new Map();
  for (const m of mistakes) tags.set(m.tag, [...(tags.get(m.tag) || []), m]);
  return [...tags].map(([tag, items]) => ({
    tag,
    items: items.sort((a, b) => (seen.get(a.id) || 0) - (seen.get(b.id) || 0) || b.ts - a.ts),
    card: cards.get(tag) || null,
  }));
}

/** Types d'erreur à travailler maintenant : révisions dues, puis types jamais travaillés, les plus fréquents d'abord. */
export function dueTags(states, now) {
  const due = states.filter((s) => s.card && s.card.due <= now).sort((a, b) => a.card.due - b.card.due);
  const fresh = states.filter((s) => !s.card).sort((a, b) => b.items.length - a.items.length);
  return [...due, ...fresh];
}

/** Prochain exercice de tactique : un raté dont la révision est due, sinon un exercice neuf du bon niveau. */
export function nextPuzzle(puzzles, tries, { theme = null, level = 1, now, random = Math.random }) {
  const cards = new Map();
  const missed = new Set();
  for (const t of tries) {
    cards.set(t.puzzle, review(cards.get(t.puzzle) || null, t.ok ? GOOD : AGAIN, t.ts));
    if (!t.ok) missed.add(t.puzzle);
  }
  const pool = theme ? puzzles.filter((p) => p.theme.startsWith(theme)) : puzzles;
  const due = pool.filter((p) => missed.has(p.id) && cards.get(p.id).due <= now);
  if (due.length) return due.sort((a, b) => cards.get(a.id).due - cards.get(b.id).due)[0];
  const fresh = pool.filter((p) => !cards.has(p.id));
  if (!fresh.length) return pool.length ? pool[Math.floor(random() * pool.length)] : null;
  const gap = (p) => Math.abs(p.level - level);
  const closest = Math.min(...fresh.map(gap));
  const best = fresh.filter((p) => gap(p) === closest);
  return best[Math.floor(random() * best.length)];
}
