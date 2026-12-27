// Hors connexion : tous les fichiers de l'appli sont copiés à l'installation, puis servis depuis le téléphone.
// VERSION et FILES sont remplacés par `python -m chesscoach.app.build --site DOSSIER` à la mise en ligne.
const VERSION = "dev";
const FILES = [];
const CACHE = `chesscoach-${VERSION}`;

self.addEventListener("install", (event) => {
  // Pas de skipWaiting : une mise à jour attend la prochaine ouverture, jamais au milieu d'une partie.
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  const old = (keys) => keys.filter((k) => k.startsWith("chesscoach-") && k !== CACHE);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(old(keys).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  url.search = url.hash = "";
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(url.href, { ignoreVary: true }))
      .then((hit) => hit || fetch(event.request)),
  );
});
