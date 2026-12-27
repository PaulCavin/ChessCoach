// Pertes par coup et moments critiques : portage de chesscoach/engine/analysis.py (D-005).
//
// Éval d'une position, point de vue des blancs : {cp, mate, best, winner}.
// `winner` : true/false si les blancs/noirs ont maté, sinon null.

export const MATE_CP = 1000;
const LEVELS = [
  [300, "blunder"],
  [100, "mistake"],
  [50, "inaccuracy"],
];
const CRITICAL_CP = 100;
const MAX_MOMENTS = 4;

export function toCp(e) {
  if (e.winner !== null) return e.winner ? MATE_CP : -MATE_CP;
  if (e.mate !== null) return e.mate > 0 ? MATE_CP : -MATE_CP;
  return Math.max(-MATE_CP, Math.min(MATE_CP, e.cp));
}

export const severity = (loss) => (LEVELS.find(([floor]) => loss >= floor) || [0, null])[1];

/** `evals` compte une entrée de plus que de coups. `whiteStarts` : les blancs ont joué le premier coup. */
export function moveLosses(evals, whiteStarts = true) {
  return evals.slice(1).map((e, i) => {
    const white = (i % 2 === 0) === whiteStarts;
    const sign = white ? 1 : -1;
    const before = sign * toCp(evals[i]);
    const after = sign * toCp(e);
    return { ply: i + 1, color: white ? "white" : "black", before, after, loss: Math.max(0, before - after) };
  });
}

export function criticalMoments(losses, color) {
  return losses
    .filter((m) => m.color === color && m.loss >= CRITICAL_CP)
    .sort((a, b) => b.loss - a.loss || a.ply - b.ply)
    .slice(0, MAX_MOMENTS);
}
