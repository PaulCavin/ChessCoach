// État partagé par les écrans : contenu, moteur, données du joueur.
import * as db from "./db.js";
import { Engine } from "./engine.js";
import { lessonStates } from "./path.js";
import { DEFAULT_START, estimate } from "./rating.js";
import { analyse, opponentName } from "./session.js";
import { mistakesOf } from "./training.js";
import { parsePgn } from "./chesscom.js";

const cache = new Map();

/** Fichier JSON de l'appli, lu une seule fois. */
export function asset(path) {
  if (!cache.has(path)) {
    const loading = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`fichier manquant : ${path}`);
      return r.json();
    });
    loading.catch(() => cache.delete(path));
    cache.set(path, loading);
  }
  return cache.get(path);
}

export const content = () => asset("generated/content.json");
export const openingsData = () => asset("generated/openings.json");
export const engine = new Engine();

export async function ratedGames() {
  const games = (await db.all("games")).filter((g) => g.kind === "assess" && g.result);
  return games.sort((a, b) => a.finished - b.finished || a.id - b.id);
}

export async function currentEstimate() {
  const start = (await db.setting("startElo")) ?? DEFAULT_START;
  return estimate((await ratedGames()).map((g) => [g.opponent, g.result]), start);
}

export const states = async () => lessonStates(await content(), await db.all("runs"));

/** Dernière cote Chess.com connue, d'après les parties importées. */
export async function chesscomElo() {
  const rated = (await db.all("imported")).filter((g) => g.elo && /^https:\/\/www\.chess\.com\//.test(g.url));
  return rated.sort((a, b) => b.played - a.played)[0]?.elo ?? null;
}

// --- bilans ---------------------------------------------------------------------------------------------------

const running = new Map(); // clé -> {promise, progress}

/** Bilan d'une partie (`store` : games ou imported), calculé une seule fois puis gardé avec ses positions à revoir. */
export function report(store, key, onProgress = () => {}) {
  const id = `${store}:${key}`;
  let job = running.get(id);
  if (!job) {
    job = { listeners: new Set() };
    job.promise = compute(store, key, (done, total) => job.listeners.forEach((f) => f(done, total)));
    running.set(id, job);
    const forget = () => running.delete(id);
    job.promise.then(forget, forget);
  }
  job.listeners.add(onProgress);
  return job.promise;
}

async function compute(store, key, onProgress) {
  const row = await db.get(store, key);
  if (!row) throw new Error("partie introuvable");
  if (row.report) return row.report;
  const played = store === "games" ? row : { ...parsePgn(row.pgn), color: row.color };
  const result = await analyse(played, engine, onProgress);
  const label = store === "games" ? `contre ${opponentName(row, await content())}` : `contre ${row.opponent}`;
  // Une partie reconstituée peut avoir reçu sa suite pendant l'analyse : on recommence avec les nouveaux coups.
  const latest = await db.get(store, key);
  if (latest.pgn !== row.pgn) return compute(store, key, onProgress);
  const ts = store === "games" ? row.finished : row.played;
  // Les positions d'abord : si l'appli est fermée entre les deux écritures, le bilan est simplement refait.
  await db.putAll("mistakes", mistakesOf(`${store}:${key}`, label, result, ts));
  await db.put(store, { ...latest, report: result });
  return result;
}
