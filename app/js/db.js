// Données du joueur, dans IndexedDB : elles restent sur le téléphone (D-020).

const NAME = "chesscoach";
const VERSION = 1;
export const STORES = {
  kv: { keyPath: "key" }, // réglages : niveau déclaré, pseudo Chess.com…
  runs: { keyPath: "id", autoIncrement: true }, // passages de leçon {lesson, correct, total, ts}
  games: { keyPath: "id", autoIncrement: true }, // parties contre le coach
  imported: { keyPath: "url" }, // parties Chess.com ou PGN
  mistakes: { keyPath: "id" }, // positions ratées à rejouer
  reviews: { keyPath: "id", autoIncrement: true }, // réponses sur ces positions {tag, mistake, grade, ts}
  tactics: { keyPath: "id", autoIncrement: true }, // réponses aux exercices de tactique {puzzle, ok, ts}
};

let opening = null;

const settled = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open() {
  opening ??= (() => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      for (const [name, options] of Object.entries(STORES)) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, options);
      }
    };
    return settled(request).then((db) => {
      db.onversionchange = () => db.close(); // une version plus récente de l'appli s'ouvre dans un autre onglet
      db.onclose = () => (opening = null);
      return db;
    });
  })();
  opening.catch(() => (opening = null));
  return opening;
}

async function write(names, action) {
  const db = await open();
  const tx = db.transaction(names, "readwrite");
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error || new Error("écriture impossible"));
  });
  const result = action(tx);
  await done;
  return result?.result;
}

export const get = async (store, key) => settled((await open()).transaction(store).objectStore(store).get(key));
export const all = async (store) => settled((await open()).transaction(store).objectStore(store).getAll());
export const put = (store, value) => write([store], (tx) => tx.objectStore(store).put(value));
export const putAll = (store, values) => write([store], (tx) => values.forEach((v) => tx.objectStore(store).put(v)));
export const remove = (store, key) => write([store], (tx) => tx.objectStore(store).delete(key));
/** Retire `keys` de `from` et écrit `value` dans `store`, en une seule fois. */
export const replace = (from, keys, store, value) =>
  write([from, store], (tx) => {
    for (const key of keys) tx.objectStore(from).delete(key);
    tx.objectStore(store).put(value);
  });

export const setting = async (key) => (await get("kv", key))?.value ?? null;
export const setSetting = (key, value) => put("kv", { key, value });

// --- sauvegarde ---------------------------------------------------------------------------------------------

export async function dump() {
  const data = {};
  for (const name of Object.keys(STORES)) data[name] = await all(name);
  return { app: NAME, version: VERSION, date: new Date().toISOString(), data };
}

/** Remplace toutes les données par celles d'une sauvegarde. Tout ou rien. */
export async function restore(backup) {
  if (backup?.app !== NAME || backup.version !== VERSION || typeof backup.data !== "object") {
    throw new Error("ce fichier n'est pas une sauvegarde de ChessCoach");
  }
  const names = Object.keys(STORES);
  if (!names.every((n) => Array.isArray(backup.data[n]))) throw new Error("sauvegarde incomplète");
  await write(names, (tx) => {
    for (const name of names) {
      const store = tx.objectStore(name);
      store.clear();
      for (const row of backup.data[name]) store.put(row);
    }
  });
}
