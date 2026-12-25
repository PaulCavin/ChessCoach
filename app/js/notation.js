// Notation des coups (D-022) : expliquer un coup écrit, fabriquer des propositions, tirer des coups au hasard.
// Tout découle des règles du jeu : aucun coup n'est jugé.
import { applyMove, fr } from "../generated/board.js";
import { load, uciOf } from "./classify.js";
import { legalCodes } from "./session.js";

const NAMES = { p: "pion", n: "cavalier", b: "fou", r: "tour", q: "dame", k: "roi" };
const THE = { p: "le pion", n: "le cavalier", b: "le fou", r: "la tour", q: "la dame", k: "le roi" };

const find = (moves, uci) => moves.find((m) => uciOf(m) === uci);

/** Pourquoi le coup s'écrit ainsi, signe par signe. */
export function explainMove(fen, uci) {
  const moves = load(fen).moves({ verbose: true });
  const m = find(moves, uci);
  const san = fr(m.san);
  const end = san.endsWith("#") ? " « # » : échec et mat." : san.endsWith("+") ? " « + » : échec." : "";
  if (san.startsWith("O-O")) {
    const long = san.startsWith("O-O-O");
    return `${long ? "O-O-O : grand roque, le roi va vers la colonne a." : "O-O : petit roque, le roi va vers la colonne h."}${end}`;
  }
  const parts = [];
  if (m.piece === "p") {
    parts.push(m.captured ? `Pas de lettre de pièce : c'est le pion de la colonne ${m.from[0]}.` : "Pas de lettre de pièce : c'est un pion.");
  } else {
    parts.push(`${san[0]} : ${THE[m.piece]}.`);
    const twins = moves.filter((x) => x.piece === m.piece && x.to === m.to && x.from !== m.from);
    const hint = san.slice(1).replace(/x?[a-h][1-8][+#]?$/, "");
    if (hint) {
      const which = /^[a-h]$/.test(hint) ? `de la colonne ${hint}` : /^\d$/.test(hint) ? `de la rangée ${hint}` : `de ${hint}`;
      const other = twins.map((x) => x.from).join(" et ");
      const [one, who] = ["r", "q"].includes(m.piece) ? ["celle", "L'autre"] : ["celui", "L'autre"];
      parts.push(`${hint} : ${one} ${which}. ${who}, en ${other}, pouvait aussi y aller.`);
    }
  }
  parts.push(m.captured ? `x : prend en ${m.to}${m.flags.includes("e") ? ", en passant" : ""}.` : `${m.to} : la case d'arrivée.`);
  if (m.promotion) parts.push(`=${fr(m.promotion.toUpperCase())} : le pion devient ${["r", "q"].includes(m.promotion) ? "une" : "un"} ${NAMES[m.promotion]}.`);
  return parts.join(" ") + end;
}

const shuffle = (list, random) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Quatre noms, dont le bon : d'abord des coups vers la même case, puis de la même pièce, puis les autres. */
export function nameChoices(fen, uci, random = Math.random) {
  const moves = load(fen).moves({ verbose: true });
  const m = find(moves, uci);
  const rank = (x) => (x.to === m.to ? 0 : x.piece === m.piece ? 1 : 2);
  const others = shuffle(moves, random)
    .filter((x) => x.san !== m.san)
    .sort((a, b) => rank(a) - rank(b));
  const names = [...new Set(others.map((x) => fr(x.san)))].slice(0, 3);
  return shuffle([fr(m.san), ...names], random);
}

const black = (fen) => fen.split(" ")[1] === "b";

/** Exercice affichable par runItems, à partir de ce qu'exporte chesscoach/learn/notation.py ou d'un tirage. */
export function toItem(item, random = Math.random) {
  const { kind, fen } = item;
  if (kind === "read") return { ...item, guess: true, prompt: "", sub: item.text, line: item.text, asked: "le coup écrit", flip: false };
  if (kind === "quiz") {
    const { prompt, text, explain, final, flip, choices, answer } = item;
    return { prompt, sub: text, explain, line: text, final, flip, steps: [{ fen, user: true, choices, expected: choices[answer] }] };
  }
  if (kind === "square") {
    return {
      prompt: `Touche la case ${item.square}`,
      sub: item.flip ? "Tu es du côté des noirs." : "Tu es du côté des blancs.",
      explain: `${item.square} : colonne ${item.square[0]}, rangée ${item.square[1]}.`,
      final: fen,
      flip: item.flip,
      blind: true,
      mark: item.square,
      steps: [{ fen, user: true, square: item.square }],
    };
  }
  const board = load(fen);
  const legal = legalCodes(board);
  const move = legal.find((c) => c.slice(0, -1) === item.move);
  const m = find(board.moves({ verbose: true }), item.move);
  const san = fr(m.san);
  const base = { explain: explainMove(fen, item.move), final: applyMove(fen, move), flip: black(fen) };
  if (kind === "name") {
    const choices = nameChoices(fen, item.move, random);
    return { ...base, prompt: "Quel est le nom de ce coup ?", steps: [{ fen, move, user: true, arrow: item.move, choices, expected: san }] };
  }
  const old = item.written ? { explain: `${item.written} s'écrit ${san} aujourd'hui. ${item.note}` } : {};
  return { ...base, ...old, prompt: `Joue ${item.written || san}`, asked: "le coup demandé", steps: [{ fen, move, user: true, legal, accept: [] }] };
}

/** Coup qui apprend quelque chose à lire : précision, prise de pion, promotion, échec ou roque. */
const rich = (san) => /^[NRQB][a-h1-8]x?[a-h]|^[a-h]x|=|[+#]$|^O/.test(san);

/** `count` coups au hasard pris dans de vraies positions, un sur deux au moins demandant une lecture attentive. */
export function drill(kind, positions, count, random = Math.random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const items = [];
  while (items.length < count) {
    if (kind === "square") {
      const square = pick([..."abcdefgh"]) + pick([..."12345678"]);
      if (square !== items.at(-1)?.square) items.push({ kind, square, flip: random() < 0.4, fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" });
      continue;
    }
    // Un coup sur trois environ est du type « Cbd6 » : peu de positions en offrent, il faut les chercher.
    const wanted = random() < 0.35;
    let fen, moves, precise;
    for (let tries = 0; tries < 30; tries++) {
      fen = pick(positions);
      moves = load(fen).moves({ verbose: true });
      precise = moves.filter((m) => /^[NRQB]([a-h]|\d|[a-h]\d)x?[a-h]\d/.test(m.san));
      if (!wanted || precise.length) break;
    }
    if (moves.length < 4) continue;
    const hard = moves.filter((m) => rich(m.san));
    const group = wanted && precise.length ? precise : random() < 0.6 && hard.length ? hard : moves;
    items.push({ kind, fen, move: uciOf(pick(group)) });
  }
  return items.map((item) => toItem(item, random));
}
