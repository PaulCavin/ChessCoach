// Lire un échiquier réel sur une photo, sur le téléphone et sans modèle entraîné (D-024).
//
// L'appli ne cherche pas à reconnaître chaque pièce : elle compare des positions possibles à l'image. Les quatre coins
// donnent la place de l'appareil photo, donc ce que chaque pièce cache. Les couleurs du jeu sont apprises sur la photo
// elle-même, d'après la dernière position connue, dont la plupart des cases n'ont pas changé.

const GRID = 9; // points par côté de case
const STEP = 0.1; // pas en hauteur, en cases
const TALLEST = 1.8;
const SCALES = [1, 1.15, 1.3]; // des jeux ont des pièces plus hautes par rapport aux cases
const HEIGHT = [0, 0.9, 1.1, 1.35, 1, 1.65, 1.8]; // par type : p n b r q k
const BINS = [10, 7, 7, 3]; // clarté, deux axes de couleur, contraste local
const CELLS = BINS[0] * BINS[1] * BINS[2] * BINS[3];
const DOUBT = 0.03; // part de points inexplicables (reflet, doigt, ombre)
export const [LIGHT, DARK, WHITE, BLACK] = [0, 1, 2, 3];

// --- géométrie : l'échiquier va de (0, 0), coin de a1, à (8, 8), coin de h8 ---------------------------------------

/** Homographie échiquier -> image, d'après les coins [a1, h1, h8, a8]. */
export function homography(corners) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
  const [dx1, dx2, dy1, dy2] = [x1 - x2, x3 - x2, y1 - y2, y3 - y2];
  const [sx, sy] = [x0 - x1 + x2 - x3, y0 - y1 + y2 - y3];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return [(x1 - x0 + g * x1) / 8, (x3 - x0 + h * x3) / 8, x0, (y1 - y0 + g * y1) / 8, (y3 - y0 + h * y3) / 8, y0, g / 8, h / 8, 1];
}

export function project(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/** Les coins forment-ils un quadrilatère convexe assez grand ? */
export function validCorners(corners, width, height) {
  const turns = corners.map((p, i) => {
    const [q, r] = [corners[(i + 1) % 4], corners[(i + 2) % 4]];
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
  });
  const convex = turns.every((t) => t > 0) || turns.every((t) => t < 0);
  const area = Math.abs(corners.reduce((a, p, i) => a + p[0] * corners[(i + 1) % 4][1] - p[1] * corners[(i + 1) % 4][0], 0)) / 2;
  return convex && area > 0.04 * width * height;
}

/** Centre de l'appareil photo, en cases : [x, y, hauteur]. Suppose une photo non recadrée. */
export function camera(corners, width, height) {
  const H = homography(corners.map(([x, y]) => [x - width / 2, y - height / 2]));
  const [a, b, c] = [0, 1, 2].map((i) => [H[i], H[i + 3], H[i + 6]]);
  const size = Math.max(width, height);
  // Deux équations sur la focale (axes perpendiculaires, même échelle) : on garde la mieux conditionnée.
  const flat = (u, v) => u[0] * v[0] + u[1] * v[1];
  const n1 = -flat(a, b);
  const d1 = a[2] * b[2];
  const n2 = flat(b, b) - flat(a, a);
  const d2 = a[2] * a[2] - b[2] * b[2];
  const f2 = (n1 * d1 + n2 * d2) / (d1 * d1 + d2 * d2 || 1e-30);
  const f = Math.min(2 * size, Math.max(0.55 * size, f2 > 0 ? Math.sqrt(f2) : 0.85 * size));
  const ray = (v) => [v[0] / f, v[1] / f, v[2]];
  let [r1, r2, t] = [ray(a), ray(b), ray(c)];
  const scale = 2 / (Math.hypot(...r1) + Math.hypot(...r2));
  [r1, r2, t] = [r1, r2, t].map((v) => v.map((x) => x * scale));
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const r3 = cross(r1, r2);
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return [-dot(r1, t), -dot(r2, t), Math.max(3, Math.abs(dot(r3, t)))];
}

/** Rayon approximatif d'une pièce à la hauteur h, en cases. */
const radius = (type, h) => (h > HEIGHT[type] ? 0 : h < 0.18 ? 0.33 : type === 1 ? 0.16 : 0.19);

let cached = new Map();
/** Pour chaque point de l'échiquier, les cases dont une pièce pourrait le cacher, de la plus proche à la plus loin. */
function occluders([cx, cy, cz], scale) {
  const key = [cx, cy, cz, scale].map((v) => v.toFixed(2)).join();
  if (cached.has(key)) return cached.get(key);
  if (cached.size > 5) cached = new Map();
  const n = 64 * GRID * GRID;
  const start = new Uint32Array(n + 1);
  const list = [];
  let i = 0;
  for (let s = 0; s < 64; s++) {
    for (let k = 0; k < GRID * GRID; k++, i++) {
      const x = (s & 7) + ((k % GRID) + 0.5) / GRID;
      const y = (s >> 3) + (Math.floor(k / GRID) + 0.5) / GRID;
      start[i] = list.length;
      let current = null;
      for (let level = TALLEST; level > -0.01; level -= STEP) {
        const h = level * scale;
        const px = x + ((cx - x) * h) / cz;
        const py = y + ((cy - y) * h) / cz;
        if (px < 0 || px >= 8 || py < 0 || py >= 8) continue;
        const square = Math.floor(py) * 8 + Math.floor(px);
        const d = Math.hypot(px - Math.floor(px) - 0.5, py - Math.floor(py) - 0.5);
        let mask = 0;
        for (let t = 1; t < 7; t++) if (d < radius(t, level)) mask |= 1 << t;
        if (!mask) continue;
        if (current?.square === square) current.mask |= mask;
        else list.push((current = { square, mask }));
      }
    }
  }
  start[n] = list.length;
  const view = { start, square: Uint8Array.from(list, (o) => o.square), mask: Uint8Array.from(list, (o) => o.mask) };
  cached.set(key, view);
  return view;
}

// --- couleurs ---------------------------------------------------------------------------------------------------

/** Mesure la photo en chaque point : numéro de case dans l'espace (clarté, couleur, contraste). */
function sample(image, corners) {
  const { data, width, height } = image;
  const H = homography(corners);
  const n = 64 * GRID * GRID;
  const L = new Float32Array(n);
  const A = new Float32Array(n);
  const B = new Float32Array(n);
  const E = new Float32Array(n);
  const [p, q] = [project(H, 4, 4), project(H, 5, 4)];
  const gap = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / 24));
  let i = 0;
  for (let s = 0; s < 64; s++) {
    for (let k = 0; k < GRID * GRID; k++, i++) {
      const [px, py] = project(H, (s & 7) + ((k % GRID) + 0.5) / GRID, (s >> 3) + (Math.floor(k / GRID) + 0.5) / GRID);
      let [r, g, b, low, high] = [0, 0, 0, 255, 0];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = Math.min(width - 1, Math.max(0, Math.round(px + dx * gap)));
          const y = Math.min(height - 1, Math.max(0, Math.round(py + dy * gap)));
          const o = 4 * (y * width + x);
          r += data[o];
          g += data[o + 1];
          b += data[o + 2];
          const l = 0.3 * data[o] + 0.59 * data[o + 1] + 0.11 * data[o + 2];
          if (l < low) low = l;
          if (l > high) high = l;
        }
      }
      const sum = r + g + b + 90;
      L[i] = Math.sqrt((0.3 * r + 0.59 * g + 0.11 * b) / 9 / 255);
      A[i] = (r - g) / sum;
      B[i] = (g - b) / sum;
      E[i] = high - low;
    }
  }
  const bins = (values, count) => {
    const sorted = Float32Array.from(values).sort();
    const [lo, hi] = [sorted[Math.floor(0.01 * n)], sorted[Math.floor(0.99 * n)]];
    const width = Math.max(hi - lo, 0.04);
    return (v) => Math.min(count - 1, Math.max(0, Math.floor((count * (v - lo)) / width)));
  };
  const [l, a, b] = [bins(L, BINS[0]), bins(A, BINS[1]), bins(B, BINS[2])];
  const e = Float32Array.from(E).sort();
  const [calm, busy] = [e[Math.floor(0.5 * n)], e[Math.floor(0.8 * n)]];
  const cell = new Uint16Array(n);
  cell.light = L;
  for (i = 0; i < n; i++) {
    cell[i] = ((l(L[i]) * BINS[1] + a(A[i])) * BINS[2] + b(B[i])) * BINS[3] + (E[i] > busy ? 2 : E[i] > calm ? 1 : 0);
  }
  return cell;
}

/** Ce qu'on devrait voir en un point si la position est `b`. */
function labelAt(view, b, i) {
  const { start, square, mask } = view;
  for (let o = start[i]; o < start[i + 1]; o++) {
    const piece = b[square[o]];
    if (piece && mask[o] & (1 << (piece & 7))) return piece >> 3 ? BLACK : WHITE;
  }
  const s = Math.floor(i / (GRID * GRID));
  return ((s & 7) + (s >> 3)) % 2 ? LIGHT : DARK;
}

function blur(h) {
  const strides = [BINS[1] * BINS[2] * BINS[3], BINS[2] * BINS[3], BINS[3], 1];
  strides.forEach((stride, axis) => {
    const src = h.slice();
    const side = axis === 3 ? 0.15 : 0.25;
    for (let c = 0; c < CELLS; c++) {
      const at = Math.floor(c / stride) % BINS[axis];
      const [down, up] = [at > 0 ? src[c - stride] : src[c], at < BINS[axis] - 1 ? src[c + stride] : src[c]];
      h[c] = (1 - 2 * side) * src[c] + side * (down + up);
    }
  });
}

/** Une photo cadrée : `learn(position)` apprend les couleurs, `score(position)` dit si la photo lui ressemble. */
export class Photo {
  constructor(image, corners) {
    this.cell = sample(image, corners);
    const eye = camera(corners, image.width, image.height);
    this.views = SCALES.map((scale) => occluders(eye, scale));
    this.view = this.views[0];
    this.points = this.cell.length;
  }

  /** Hauteur des pièces qui explique le mieux la photo, si la position est à peu près `b`. */
  fit(b) {
    let best = -Infinity;
    let chosen = this.view;
    for (const view of this.views) {
      this.view = view;
      this.learn(b);
      const score = this.score(b);
      if (score > best) [best, chosen] = [score, view];
    }
    this.view = chosen;
  }

  learn(b) {
    const { cell, view, points } = this;
    const hist = [0, 1, 2, 3].map(() => new Float32Array(CELLS));
    const total = [0, 0, 0, 0];
    for (let i = 0; i < points; i++) {
      const label = labelAt(view, b, i);
      hist[label][cell[i]]++;
      total[label]++;
    }
    hist.forEach(blur);
    // Vraisemblance de chaque étiquette, rapportée à la moyenne des quatre : 0 veut dire « ce point n'apprend rien ».
    const table = new Float32Array(4 * CELLS);
    for (let c = 0; c < CELLS; c++) {
      const p = hist.map((h, k) => (h[c] + 0.02) / (total[k] + 0.02 * CELLS));
      const mean = (p[0] + p[1] + p[2] + p[3]) / 4;
      for (let k = 0; k < 4; k++) table[4 * c + k] = Math.log((1 - DOUBT) * (p[k] / mean) + DOUBT);
    }
    this.gain = new Float32Array(4 * points);
    for (let i = 0; i < points; i++) this.gain.set(table.subarray(4 * cell[i], 4 * cell[i] + 4), 4 * i);
    return this;
  }

  /** Accord entre la photo et une position, en cases : 1 point de plus = une case nettement mieux expliquée. */
  score(b) {
    const { gain, view, points } = this;
    let sum = 0;
    for (let i = 0; i < points; i++) sum += gain[4 * i + labelAt(view, b, i)];
    return sum / (GRID * GRID);
  }

  /** Vrai si les pièces annoncées blanches sont les plus foncées : l'échiquier est sans doute à l'envers. */
  upsideDown(b) {
    const sum = [0, 0, 0, 0];
    const count = [0, 0, 0, 0];
    for (let i = 0; i < this.points; i++) {
      const label = labelAt(this.view, b, i);
      sum[label] += this.cell.light[i];
      count[label]++;
    }
    return count[WHITE] > 0 && count[BLACK] > 0 && sum[WHITE] / count[WHITE] < sum[BLACK] / count[BLACK];
  }

  /** Position la plus ressemblante case par case, sans tenir compte des règles, en partant de `b`. */
  read(b) {
    let current = Uint8Array.from(b);
    for (let round = 0; round < 4; round++) {
      if (round) this.fit(current);
      this.learn(current);
      let best = this.score(current);
      const before = current.join();
      for (let pass = 0; pass < 2; pass++) {
        for (let s = 0; s < 64; s++) {
          const kept = current[s];
          // Pion, fou ou dame : seule la hauteur compte ici, pour savoir ce que la pièce cache derrière elle.
          for (const piece of new Set([0, b[s], 1, 3, 5, 9, 11, 13])) {
            if (piece === kept) continue;
            const next = current.slice();
            next[s] = piece;
            const score = this.score(next);
            if (score > best) [best, current] = [score, next];
          }
        }
      }
      if (current.join() === before) break;
    }
    // Type d'une pièce : celui de la dernière position si la couleur est la même ; sinon pion ou, plus haute, fou.
    return current.map((piece, s) => (piece && b[s] && piece >> 3 === b[s] >> 3 ? b[s] : (piece & 7) === 5 ? piece - 2 : piece));
  }
}

// --- cadrage ----------------------------------------------------------------------------------------------------

/** Netteté du damier : contraste clair / foncé juste de part et d'autre des lignes, entre cases sans pièce. */
function gridScore(gray, width, height, corners, free) {
  const H = homography(corners);
  let sum = 0;
  let count = 0;
  const at = (x, y) => {
    const [px, py] = project(H, x, y);
    const [ix, iy] = [Math.floor(px), Math.floor(py)];
    if (ix < 0 || iy < 0 || ix >= width - 1 || iy >= height - 1) return 128;
    const [u, v, o] = [px - ix, py - iy, iy * width + ix];
    return (1 - v) * ((1 - u) * gray[o] + u * gray[o + 1]) + v * ((1 - u) * gray[o + width] + u * gray[o + width + 1]);
  };
  for (const [s, across] of free) {
    const f = s & 7;
    const r = s >> 3;
    const sign = (f + r) % 2 ? 1 : -1;
    for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      for (const d of [0.02, 0.05, 0.12, 0.25]) {
        const diff = across ? at(f + 1 - d, r + u) - at(f + 1 + d, r + u) : at(f + u, r + 1 - d) - at(f + u, r + 1 + d);
        sum += Math.max(-150, Math.min(150, sign * diff));
        count++;
      }
    }
  }
  return count ? sum / count : 0;
}

/** Recale les coins posés au doigt sur les lignes du damier. `b` : dernière position connue. */
export function refineCorners(image, corners, b) {
  const { data, width, height } = image;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.3 * data[4 * i] + 0.59 * data[4 * i + 1] + 0.11 * data[4 * i + 2];
  const free = [];
  for (let s = 0; s < 64; s++) {
    if (b[s]) continue;
    if ((s & 7) < 7 && !b[s + 1]) free.push([s, true]);
    if (s < 56 && !b[s + 8]) free.push([s, false]);
  }
  let best = corners.map((c) => [...c]);
  let score = gridScore(gray, width, height, best, free);
  const first = score;
  const side = Math.hypot(corners[0][0] - corners[1][0], corners[0][1] - corners[1][1]) / 8;
  for (let step = side / 6; step >= 0.35; step /= 1.7) {
    for (let moved = true, guard = 0; moved && guard < 12; guard++) {
      moved = false;
      // Chaque coin seul, puis deux coins voisins, puis tous ensemble.
      for (const group of [[0], [1], [2], [3], [0, 1], [1, 2], [2, 3], [3, 0], [0, 1, 2, 3]]) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const next = best.map((c, i) => (group.includes(i) ? [c[0] + dx * step, c[1] + dy * step] : c));
          const value = gridScore(gray, width, height, next, free);
          if (value > score + 0.002) [best, score, moved] = [next, value, true];
        }
      }
    }
  }
  const far = Math.max(...best.map((c, i) => Math.hypot(c[0] - corners[i][0], c[1] - corners[i][1])));
  // Contraste nettement inversé au départ : damier tourné d'un quart. Le recalage, lui, l'aurait décalé d'une case.
  return far > side / 2 || first < -score / 2 ? { corners, contrast: first } : { corners: best, contrast: score };
}
