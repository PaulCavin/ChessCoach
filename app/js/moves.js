// Coups légaux, version rapide : la reconstitution d'une partie essaie des dizaines de milliers de positions, ce que
// chess.js ferait en plusieurs minutes. Les tests comparent les deux, coup par coup.
//
// Position : {b, white, castle, ep}. `b` : 64 cases (a1 = 0, h8 = 63), 0 si vide, sinon type 1 à 6 (p n b r q k),
// plus 8 pour les noirs. `castle` : bits 1 K, 2 Q, 4 k, 8 q. `ep` : case de prise en passant ou -1.

export const TYPES = " pnbrqk";
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const DIAGONAL = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
const STRAIGHT = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const ALL = [...DIAGONAL, ...STRAIGHT];
const RAYS = { 3: DIAGONAL, 4: STRAIGHT, 5: ALL };
const LOST = { 0: 2, 4: 3, 7: 1, 56: 8, 60: 12, 63: 4 }; // droits de roque perdus quand cette case bouge ou est prise

export const squareName = (s) => "abcdefgh"[s & 7] + ((s >> 3) + 1);
export const squareIndex = (name) => name.charCodeAt(0) - 97 + 8 * (+name[1] - 1);
export const uciOfMove = (m) => squareName(m.from) + squareName(m.to) + (m.promo ? TYPES[m.promo] : "");

export function fromFen(fen) {
  const [rows, turn, castle = "-", ep = "-"] = fen.split(" ");
  const b = new Uint8Array(64);
  rows.split("/").forEach((row, i) => {
    let f = 0;
    for (const c of row) {
      if (/\d/.test(c)) f += +c;
      else b[(7 - i) * 8 + f++] = TYPES.indexOf(c.toLowerCase()) + (c === c.toLowerCase() ? 8 : 0);
    }
  });
  const rights = [..."KQkq"].reduce((bits, c, i) => bits | (castle.includes(c) ? 1 << i : 0), 0);
  return { b, white: turn !== "b", castle: rights, ep: ep === "-" ? -1 : squareIndex(ep) };
}

/** Cases -> première partie d'une FEN. */
export function placement(b) {
  const row = (r) => {
    let text = "";
    for (let f = 0; f < 8; f++) {
      const piece = b[r * 8 + f];
      text += piece ? (piece >> 3 ? TYPES[piece & 7] : TYPES[piece & 7].toUpperCase()) : "1";
    }
    return text.replace(/1+/g, (ones) => ones.length);
  };
  return [7, 6, 5, 4, 3, 2, 1, 0].map(row).join("/");
}

export function attacked(b, s, byWhite) {
  const f = s & 7;
  const r = s >> 3;
  const side = byWhite ? 0 : 8;
  const at = (x, y) => (x < 0 || x > 7 || y < 0 || y > 7 ? 0 : b[y * 8 + x]);
  const back = byWhite ? r - 1 : r + 1;
  if (at(f - 1, back) === side + 1 || at(f + 1, back) === side + 1) return true;
  for (const [x, y] of KNIGHT) if (at(f + x, r + y) === side + 2) return true;
  for (let i = 0; i < 8; i++) {
    const [dx, dy] = ALL[i];
    for (let x = f + dx, y = r + dy, n = 1; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy, n++) {
      const p = b[y * 8 + x];
      if (!p) continue;
      if (p >> 3 === side >> 3) {
        const t = p & 7;
        if (t === 5 || t === (i < 4 ? 3 : 4) || (t === 6 && n === 1)) return true;
      }
      break;
    }
  }
  return false;
}

export function play(p, m) {
  const b = p.b.slice();
  const piece = b[m.from];
  const type = piece & 7;
  b[m.from] = 0;
  b[m.to] = m.promo ? (piece & 8) | m.promo : piece;
  if (type === 1 && m.to === p.ep) b[m.to + (p.white ? -8 : 8)] = 0;
  if (type === 6 && Math.abs(m.to - m.from) === 2) {
    const [corner, next] = m.to > m.from ? [m.to + 1, m.to - 1] : [m.to - 2, m.to + 1];
    b[next] = b[corner];
    b[corner] = 0;
  }
  return {
    b,
    white: !p.white,
    castle: p.castle & ~(LOST[m.from] || 0) & ~(LOST[m.to] || 0),
    ep: type === 1 && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1,
  };
}

/** Le camp qui vient de jouer n'a pas laissé son roi en prise. */
export function safe({ b, white }) {
  const king = b.indexOf(white ? 14 : 6);
  return king < 0 || !attacked(b, king, white);
}

/** Coups légaux avec la position obtenue : [{from, to, promo, next}]. */
export const legal = (p) => candidates(p).filter((m) => safe(m.next));

/** Comme `legal`, sans vérifier que le roi reste à l'abri : à faire ensuite avec `safe`. */
export function candidates(p) {
  const { b, white } = p;
  const mine = white ? 0 : 1;
  const out = [];
  const add = (from, to, promo = 0) => {
    const move = { from, to, promo };
    move.next = play(p, move);
    out.push(move);
  };
  const pawn = (from, to) => {
    if (to >> 3 === 0 || to >> 3 === 7) for (const t of [5, 4, 3, 2]) add(from, to, t);
    else add(from, to);
  };
  for (let s = 0; s < 64; s++) {
    const piece = b[s];
    if (!piece || piece >> 3 !== mine) continue;
    const type = piece & 7;
    const f = s & 7;
    const r = s >> 3;
    if (type === 1) {
      const up = white ? 8 : -8;
      if (!b[s + up]) {
        pawn(s, s + up);
        if (r === (white ? 1 : 6) && !b[s + 2 * up]) add(s, s + 2 * up);
      }
      for (const dx of [-1, 1]) {
        if (f + dx < 0 || f + dx > 7) continue;
        const to = s + up + dx;
        if (b[to] ? b[to] >> 3 !== mine : to === p.ep) pawn(s, to);
      }
      continue;
    }
    for (const [dx, dy] of type === 2 ? KNIGHT : type === 6 ? ALL : RAYS[type]) {
      for (let x = f + dx, y = r + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
        const to = y * 8 + x;
        if (b[to] && b[to] >> 3 === mine) break;
        add(s, to);
        if (b[to] || type === 2 || type === 6) break;
      }
    }
    if (type === 6 && s === (white ? 4 : 60) && !attacked(b, s, !white)) {
      const rook = white ? 4 : 12;
      if (p.castle & (white ? 1 : 4) && b[s + 3] === rook && !b[s + 1] && !b[s + 2] && !attacked(b, s + 1, !white)) add(s, s + 2);
      if (p.castle & (white ? 2 : 8) && b[s - 4] === rook && !b[s - 1] && !b[s - 2] && !b[s - 3] && !attacked(b, s - 1, !white)) add(s, s - 2);
    }
  }
  return out;
}
