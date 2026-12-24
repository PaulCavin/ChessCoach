// Adversaires de force calibrée : portage de chesscoach/play/bots.py (D-019).

export const closest = (bots, elo) => bots.reduce((a, b) => (Math.abs(b.elo - elo) < Math.abs(a.elo - elo) ? b : a));

/** Tirage pondéré : poids = exp((score - meilleur) / température). `scored` : [{move, cp}], `random` dans [0, 1[. */
export function softChoice(scored, temperature, clamp, random) {
  const cps = scored.map((s) => Math.max(-clamp, Math.min(clamp, s.cp)));
  const best = Math.max(...cps);
  const weights = cps.map((cp) => Math.exp((cp - best) / temperature));
  let left = random * weights.reduce((a, b) => a + b, 0);
  const i = weights.findIndex((w) => (left -= w) < 0);
  return scored[i < 0 ? scored.length - 1 : i].move;
}

/** Coup de l'adversaire. `engine` : voir engine.js. */
export async function choose(engine, fen, bot, soft, random = Math.random) {
  if (bot.temperature === null) {
    // Stockfish bridé choisit son coup tôt dans la recherche : chercher plus profond ne change rien.
    return engine.play(fen, { depth: bot.elo < 2000 ? 8 : 12, movetime: 3000, elo: bot.elo });
  }
  return softChoice(await engine.scores(fen, soft.depth), bot.temperature, soft.clamp, random());
}
