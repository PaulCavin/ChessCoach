// Exercices interrompus : tout est noté à chaque coup, car Android peut fermer l'appli à tout moment (D-025).
import * as db from "./db.js";

const PREFIX = "resume:";

/** Empreinte du contenu : après une mise à jour qui change la leçon, l'ancienne avancée ne veut plus rien dire. */
export function signature(items) {
  const text = JSON.stringify(items.map((x) => [x.prompt, x.steps.map((s) => [s.fen, s.move, s.square, Boolean(s.user)])]));
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
  return hash;
}

/** Rien à reprendre tant que le joueur n'a pas répondu une première fois. */
export const started = (items, { k, step, missed, results }) =>
  Boolean(k || missed || results.length || items[k].steps.slice(0, step).some((s) => s.user));

/** « exercice 3 sur 6 », ou « coup 4 sur 9 » quand il n'y a qu'une ligne à trouver. */
export function whereabouts(items, { k, phase, results }) {
  if (items.length > 1) return `exercice ${Math.min(k + (phase === "done" ? 2 : 1), items.length)} sur ${items.length}`;
  const total = items[0].guess ? items[0].steps.filter((s) => s.user).length : 1;
  return `coup ${Math.min(results.length + 1, total)} sur ${total}`;
}

/**
 * Marque-page d'une série d'exercices, rangé sous `key` comme ses passages.
 * `drawn` : exercices tirés au hasard, gardés tels quels pour retrouver les mêmes.
 */
export async function bookmark(key, { title, path, items = null, drawn = false }) {
  const id = PREFIX + key;
  let state = await db.setting(id);
  if (state && !drawn && state.signature !== signature(items)) {
    await db.remove("kv", id);
    state = null;
  }
  return {
    state,
    save(list, next, more = {}) {
      if (!started(list, next)) return;
      const kept = drawn ? { items: list } : { signature: signature(list) };
      db.setSetting(id, { ...next, ...more, ...kept, title, path, where: whereabouts(list, next), ts: Date.now() }).catch((e) =>
        console.error("avancée non enregistrée", e),
      );
    },
    clear: () => db.remove("kv", id).catch((e) => console.error("avancée non effacée", e)),
  };
}

/** Exercices interrompus, du plus récent au plus ancien : [{key, title, path, where, …}]. */
export async function interrupted() {
  const rows = (await db.all("kv")).filter((r) => r.key.startsWith(PREFIX));
  return rows.map((r) => ({ ...r.value, key: r.key.slice(PREFIX.length) })).sort((a, b) => b.ts - a.ts);
}

/** Boutons de départ : reprendre d'abord, s'il y a de quoi. */
export const startButtons = (state, text) =>
  state
    ? `<button class="btn main" id="resume">Reprendre (${state.where})</button><button class="btn" id="start">Recommencer du début</button>`
    : `<button class="btn main" id="start">${text}</button>`;
