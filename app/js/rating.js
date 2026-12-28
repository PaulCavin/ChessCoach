// Elo estimé par le jeu : portage de chesscoach/play/rating.py (D-019), vérifié par tests/app.

const GRID = Array.from({ length: 421 }, (_, i) => -600 + 10 * i);
const PRIOR_SD = 350;
const DECAY = 0.95;
const Z90 = 1.645;
const FLOOR = 100;
const POINTS = { win: 1, draw: 0.5, loss: 0 };
export const DEFAULT_START = 800;
export const MIN_GAMES = 5;

const tens = (x) => Math.round(x / 10) * 10;

/** `games` : [Elo de l'adversaire, 'win' | 'draw' | 'loss'], de la plus ancienne à la plus récente. */
export function estimate(games, start = DEFAULT_START) {
  const n = games.length;
  const logs = GRID.map((r) => {
    let v = (-(DECAY ** n) * (r - start) ** 2) / (2 * PRIOR_SD ** 2);
    games.forEach(([opponent, result], i) => {
      const e = 1 / (1 + 10 ** ((opponent - r) / 400));
      const points = POINTS[result];
      v += DECAY ** (n - 1 - i) * (points * Math.log(e) + (1 - points) * Math.log(1 - e));
    });
    return v;
  });
  return summary(logs, n);
}

/** Estimation après chaque partie, du niveau déclaré (indice 0) à la dernière : mêmes chiffres que `estimate`. */
export function history(games, start = DEFAULT_START) {
  let logs = GRID.map((r) => -((r - start) ** 2) / (2 * PRIOR_SD ** 2));
  const out = [summary(logs, 0)];
  games.forEach(([opponent, result], i) => {
    const points = POINTS[result];
    logs = logs.map((v, k) => {
      const e = 1 / (1 + 10 ** ((opponent - GRID[k]) / 400));
      return DECAY * v + points * Math.log(e) + (1 - points) * Math.log(1 - e);
    });
    out.push(summary(logs, i + 1));
  });
  return out;
}

function summary(logs, n) {
  const top = Math.max(...logs);
  const mass = logs.map((v) => Math.exp(v - top));
  const total = mass.reduce((a, b) => a + b, 0);
  const mean = GRID.reduce((a, r, i) => a + r * mass[i], 0) / total;
  const sd = Math.sqrt(GRID.reduce((a, r, i) => a + (r - mean) ** 2 * mass[i], 0) / total);
  return {
    elo: Math.max(FLOOR, tens(mean)),
    low: Math.max(FLOOR, tens(mean - Z90 * sd)),
    high: tens(mean + Z90 * sd),
    games: n,
  };
}

export function estimateText(e) {
  if (!e.games) return "Point de départ déclaré. Joue une première partie pour commencer l'estimation.";
  const text = `Entre ${e.low} et ${e.high} (90 % de confiance), sur ${e.games} partie${e.games > 1 ? "s" : ""}.`;
  return e.games < MIN_GAMES ? `${text} Estimation provisoire avant ${MIN_GAMES} parties.` : text;
}
