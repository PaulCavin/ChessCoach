// Hors connexion : tous les fichiers de l'appli sont copiés à l'installation, puis servis depuis le téléphone.
// VERSION et FILES sont remplacés par `python -m chesscoach.app.build --site DOSSIER` à la mise en ligne.
const VERSION = "dev";
const FILES = [];
const CACHE = `chesscoach-${VERSION}`;

// Version à servir, notée à part et lue aussi par js/update.js. Une mise à jour ne change que ce choix : l'ancien service
// worker sert alors les nouveaux fichiers, et le nouveau prend la suite quand tout est fermé. Le remplacer page ouverte
// (skipWaiting) échouait parfois dans Chrome avec un second onglet, ou figeait le rechargement.
const CHOICE = "chesscoach:version";

const chosen = async () => (await (await caches.open(CHOICE)).match("version"))?.text();
const choose = async () => (await caches.open(CHOICE)).put("version", new Response(CACHE));
const others = async () => (await caches.keys()).filter((k) => k.startsWith("chesscoach-") && k !== CACHE);

self.addEventListener("install", (event) => {
  // Une mise à jour attend l'accord de la page (js/update.js), jamais au milieu d'une partie.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
      .then(outdated)
      .then((yes) => yes && self.skipWaiting()),
  );
});

/** Les versions d'avant js/update.js ne savent pas donner cet accord : elles bloqueraient la mise à jour. */
async function outdated() {
  const able = await Promise.all((await others()).map(async (k) => (await caches.open(k)).match("js/update.js")));
  return able.some((hit) => !hit);
}

self.addEventListener("message", (event) => {
  if (event.data === "version") event.ports[0].postMessage(CACHE);
  if (event.data === "update") event.waitUntil(update());
});

async function update() {
  if ((await chosen()) === CACHE) return; // déjà affichée, sous l'ancien service worker
  const before = await chosen();
  await choose();
  await Promise.all((await others()).filter((k) => k !== before).map((k) => caches.delete(k)));
  for (const page of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) page.postMessage("reload");
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    choose()
      .then(others)
      .then((old) => Promise.all(old.map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  url.search = url.hash = "";
  event.respondWith(
    chosen()
      .then((cacheName) => cacheName && caches.match(url.href, { cacheName, ignoreVary: true }))
      .then((hit) => hit || caches.match(url.href, { ignoreVary: true })) // version tout juste remplacée
      .then((hit) => hit || fetch(event.request)),
  );
});
