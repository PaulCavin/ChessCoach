// Pages du livre du joueur, en photos (D-031). Base à part de `db.js` : elles ne quittent jamais le téléphone, et le
// fichier de sauvegarde, que l'on peut partager, ne les contient pas.

const NAME = "chesscoach-book";
const SIZE = 2000; // plus grand côté gardé, assez pour lire les petits caractères
const QUALITY = 0.8;

let opening = null;

const settled = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open() {
  opening ??= (() => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      // Les images à part : la liste des pages se lit sans charger des centaines de photos.
      request.result.createObjectStore("pages", { keyPath: "id", autoIncrement: true }); // {id, number, added, board}
      request.result.createObjectStore("images"); // id -> photo
    };
    return settled(request).then((db) => {
      db.onversionchange = () => db.close();
      db.onclose = () => (opening = null);
      return db;
    });
  })();
  opening.catch(() => (opening = null));
  return opening;
}

const read = async (store, action) => settled(action((await open()).transaction(store).objectStore(store)));

async function write(action) {
  const tx = (await open()).transaction(["pages", "images"], "readwrite");
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () =>
      reject(tx.error?.name === "QuotaExceededError" ? new Error("il n'y a plus assez de place sur le téléphone") : tx.error || new Error("écriture impossible"));
  });
  action(tx.objectStore("pages"), tx.objectStore("images"));
  await done;
}

/** Ordre de lecture : par numéro, les pages sans numéro à la fin, dans l'ordre d'ajout. */
export const inOrder = (pages) => [...pages].sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.id - b.id);

export const label = (page) => (page.number === null ? `Page sans numéro (${page.id})` : `Page ${page.number}`);

export const pages = async () => inOrder(await read("pages", (s) => s.getAll()));
export const image = (id) => read("images", (s) => s.get(id));

/** Une photo par page. `first` : numéro de la première, les suivantes se comptent toutes seules. */
export async function addPages(files, first = null, onProgress = () => {}) {
  for (const [i, file] of files.entries()) {
    onProgress(i, files.length);
    const photo = await shrink(file);
    await write((list, images) => {
      list.add({ number: first === null ? null : first + i, added: Date.now(), board: null }).onsuccess = (event) => {
        images.put(photo, event.target.result);
      };
    });
  }
}

export const savePage = (page) => write((list) => list.put(page));
export const removePage = (id) =>
  write((list, images) => {
    list.delete(id);
    images.delete(id);
  });
export const clearBook = () =>
  write((list, images) => {
    list.clear();
    images.clear();
  });

async function shrink(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`« ${file.name} » n'est pas une photo lisible ici`);
  }
  const scale = Math.min(1, SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const photo = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
  if (!photo) throw new Error(`« ${file.name} » n'a pas pu être enregistrée`);
  return photo;
}
