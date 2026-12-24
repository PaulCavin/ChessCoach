// Révisions espacées FSRS-5 : portage de chesscoach/memory/fsrs.py (D-013), vérifié par tests/app.

const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605,
  2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];
const DECAY = -0.5;
const FACTOR = 0.9 ** (1 / DECAY) - 1;
const RETENTION = 0.9;
const MAX_INTERVAL_DAYS = 365;
const DAY = 86400000;
export const AGAIN = 1;
export const HARD = 2;
export const GOOD = 3;
export const EASY = 4;

const clampD = (d) => Math.min(10, Math.max(1, d));
const initialD = (grade) => clampD(W[4] - Math.exp(W[5] * (grade - 1)) + 1);

function intervalDays(stability) {
  const raw = (stability / FACTOR) * (RETENTION ** (1 / DECAY) - 1);
  return Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(raw)));
}

/** Carte suivante. `card` null = première révision ; `now` en millisecondes. */
export function review(card, grade, now) {
  let { stability, difficulty, lapses, reps } = card || {};
  if (!card) {
    stability = Math.max(W[grade - 1], 0.1);
    difficulty = initialD(grade);
    lapses = grade === AGAIN ? 1 : 0;
    reps = 1;
  } else {
    const elapsed = Math.max(0, (now - card.last) / DAY);
    const r = (1 + (FACTOR * elapsed) / Math.max(stability, 1e-6)) ** DECAY;
    difficulty = clampD(W[7] * initialD(EASY) + (1 - W[7]) * (difficulty - W[6] * (grade - 3)));
    if (grade === AGAIN) {
      const forget = W[11] * difficulty ** -W[12] * ((stability + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r));
      stability = Math.max(0.1, Math.min(stability, forget));
      lapses += 1;
    } else {
      const bonus = (grade === HARD ? W[15] : 1) * (grade === EASY ? W[16] : 1);
      const growth =
        1 +
        Math.exp(W[8]) * (11 - difficulty) * stability ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) * bonus;
      stability = Math.max(0.1, stability * growth);
    }
    reps += 1;
  }
  const state = grade === AGAIN || reps < 2 ? "learning" : "review";
  return { stability, difficulty, lapses, reps, state, last: now, due: now + intervalDays(stability) * DAY };
}
