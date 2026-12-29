// Mises à jour : la nouvelle version s'installe au lancement, ou d'un appui si elle arrive pendant l'utilisation.
import { $, on } from "./ui.js";

const EVERY = 60000; // au plus une vérification par minute quand on revient dans l'appli
let registration = null;
let checked = 0;

const apply = () => registration?.waiting?.postMessage("update");

function offer() {
  $("#update").innerHTML = `<div class="card"><b>Une nouvelle version est prête</b><p class="muted">L'appli va se recharger. Tes exercices et tes parties reprennent où tu en es.</p>
<div class="row"><button class="btn main" id="reload">Mettre à jour</button></div></div>`;
  on("reload", apply);
}

/** Appelle `done(état)` quand le téléchargement de `worker` est terminé. */
const follow = (worker, done) =>
  worker.addEventListener("statechange", () => ["installed", "redundant"].includes(worker.state) && done(worker.state));

export async function start() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (event) => event.data === "reload" && location.reload());
  registration = await navigator.serviceWorker.register("sw.js");
  apply(); // prête depuis la dernière fois : autant l'avoir dès le lancement
  // Sans version active, c'est la première installation : rien à proposer.
  const watch = (worker) => worker && follow(worker, (state) => state === "installed" && registration.active && offer());
  watch(registration.installing);
  registration.addEventListener("updatefound", () => watch(registration.installing));
  // Android garde l'appli en mémoire : y revenir ne la relance pas, donc ne vérifie rien de soi-même.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || Date.now() - checked < EVERY) return;
    checked = Date.now();
    registration.update().catch(() => {}); // hors connexion
  });
}

/** Version d'un service worker, qui peut différer de celle affichée. */
const versionOf = (worker) =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (event) => resolve(event.data);
    worker.postMessage("version", [port2]);
  });

/** Version affichée, notée par sw.js. */
const chosen = async () => (await (await caches.open("chesscoach:version")).match("version"))?.text();

/** Vérification demandée par le joueur : « ready », « latest », ou une erreur s'il n'y a pas de réseau. */
export async function check() {
  if (!registration) throw new Error("installation hors connexion indisponible ici");
  await registration.update();
  const worker = registration.installing;
  if (worker) {
    const state = await new Promise((resolve) => follow(worker, resolve));
    if (state === "redundant") throw new Error("téléchargement interrompu");
  }
  if (!registration.waiting || (await versionOf(registration.waiting)) === (await chosen())) return "latest";
  offer();
  return "ready";
}

/** Version installée sur ce téléphone. */
export const version = async () => (await chosen())?.slice("chesscoach-".length) ?? "";
