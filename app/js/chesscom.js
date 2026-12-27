// Import des parties : API publique de Chess.com (sans clé) ou texte PGN collé.
import { Chess } from "../vendor/chess.js";

const API = "https://api.chess.com/pub/player";
const DRAWS = ["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"];
const LOSSES = ["checkmated", "resigned", "timeout", "abandoned", "lose"];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Les requêtes partent une par une et réessaient : Chess.com refuse parfois une réponse sur plusieurs. */
async function fetchJson(url, { fetcher = fetch, pause = wait } = {}) {
  let failure = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await pause(1500 * attempt);
    let response;
    try {
      response = await fetcher(url, attempt ? { cache: "reload" } : {});
    } catch {
      failure = new Error("Chess.com ne répond pas à l'appli. Vérifie ta connexion, ou colle un PGN plus bas.");
      continue;
    }
    if (response.ok) return response.json();
    if (response.status === 404) throw new Error("Chess.com ne connaît pas ce pseudo.");
    failure = new Error(`Chess.com a répondu par une erreur (${response.status}). Réessaie dans quelques minutes.`);
    if (response.status !== 429 && response.status < 500) throw failure;
  }
  throw failure;
}

function resultOf(raw) {
  if (raw === "win") return "win";
  return DRAWS.includes(raw) ? "draw" : LOSSES.includes(raw) ? "loss" : null;
}

/** Partie de l'API -> ligne `imported`, ou null si elle n'est pas exploitable (variante, sans PGN). */
export function fromApi(username, g) {
  if (!g.pgn || !g.url || (g.rules && g.rules !== "chess")) return null;
  const color = g.white?.username?.toLowerCase() === username.toLowerCase() ? "white" : "black";
  const [me, them] = color === "white" ? [g.white, g.black] : [g.black, g.white];
  return {
    url: g.url,
    played: (g.end_time || 0) * 1000,
    color,
    opponent: them?.username || "?",
    opponentElo: them?.rating ?? null,
    elo: me?.rating ?? null,
    timeClass: g.time_class || null,
    result: resultOf(me?.result),
    pgn: g.pgn,
    report: null,
  };
}

/** Parties des mois les plus récents, jusqu'à `months` mois avant `before` ('AAAA/MM', exclu). */
export async function recentGames(username, { months = 2, before = null, ...io } = {}) {
  const base = `${API}/${encodeURIComponent(username.toLowerCase())}/games`;
  const { archives = [] } = await fetchJson(`${base}/archives`, io);
  const all = archives.map((u) => u.split("/").slice(-2).join("/")).filter((m) => /^\d{4}\/\d{2}$/.test(m)).sort();
  const wanted = all.filter((m) => !before || m < before).slice(-months);
  const games = [];
  for (const month of wanted.reverse()) games.push(...((await fetchJson(`${base}/${month}`, io)).games || []));
  const oldest = wanted.at(-1) || before;
  return { games: games.map((g) => fromApi(username, g)).filter(Boolean), oldest, more: !!oldest && all[0] < oldest };
}

// --- PGN -----------------------------------------------------------------------------------------------------

export function splitPgn(text) {
  const blocks = [];
  let current = [];
  let inMoves = false;
  for (const line of text.split(/\r?\n/)) {
    const header = /^\s*\[\w+\s+".*"\]\s*$/.test(line);
    if (header && inMoves) {
      blocks.push(current.join("\n"));
      current = [];
      inMoves = false;
    } else if (!header && line.trim()) inMoves = true;
    current.push(line.trim());
  }
  blocks.push(current.join("\n"));
  return blocks.map((b) => b.trim()).filter(Boolean);
}

/** PGN -> {startFen, moves: [uci]}. */
export function parsePgn(pgn) {
  const board = new Chess();
  board.loadPgn(pgn);
  const moves = board.history({ verbose: true });
  return { startFen: moves[0]?.before ?? board.fen(), moves: moves.map((m) => m.from + m.to + (m.promotion || "")) };
}

function hash(text) {
  let h = 5381;
  for (const c of text) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

/** Une partie collée. La couleur vient du pseudo s'il figure dans le PGN, sinon de `color`. */
export function fromPgn(pgn, username, color) {
  const board = new Chess();
  try {
    board.loadPgn(pgn);
  } catch {
    throw new Error("je n'arrive pas à lire cette partie");
  }
  if (!board.history().length) throw new Error("aucun coup trouvé dans ce texte");
  const h = board.getHeaders();
  const named = (side) => username && h[side]?.toLowerCase() === username.toLowerCase();
  const mine = named("White") ? "white" : named("Black") ? "black" : color;
  const [me, them] = mine === "white" ? ["White", "Black"] : ["Black", "White"];
  const elo = (side) => (/^\d+$/.test(h[`${side}Elo`] || "") ? +h[`${side}Elo`] : null);
  const winner = { "1-0": "white", "0-1": "black", "1/2-1/2": "draw" }[h.Result];
  const date = Date.parse((h.UTCDate || h.Date || "").replace(/\./g, "-"));
  const known = (v) => (v && v !== "?" ? v : null);
  return {
    url: /^https?:/.test(h.Link || h.Site || "") ? h.Link || h.Site : `pgn:${hash(board.history().join(" "))}`,
    played: Number.isNaN(date) ? Date.now() : date,
    color: mine,
    opponent: known(h[them]) || "adversaire inconnu",
    opponentElo: elo(them),
    elo: elo(me),
    timeClass: null,
    result: !winner ? null : winner === "draw" ? "draw" : winner === mine ? "win" : "loss",
    pgn,
    report: null,
  };
}
