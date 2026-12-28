// Démarrage et navigation. Chaque écran est une fonction (paramètres) -> {html, ready}.
import { PIECES } from "../generated/board.js";
import { $, errorCard, top } from "./ui.js";
import { about, settings } from "./views/settings.js";
import { daily } from "./views/daily.js";
import { endgame, endgames } from "./views/endgames.js";
import { book, bookPage } from "./views/book.js";
import { games, gameReport } from "./views/games.js";
import { hub } from "./views/hub.js";
import { lesson } from "./views/lesson.js";
import { notation, notationDrill, notationLesson } from "./views/notation.js";
import { gambits, opening, openings } from "./views/openings.js";
import { photoGame, photos } from "./views/photos.js";
import { board, setup } from "./views/play.js";
import { progress } from "./views/progress.js";
import { breviary, breviaryLesson, strategy, strategyLesson } from "./views/strategy.js";
import { mistakes, tactics, train } from "./views/train.js";

const ROUTES = [
  [/^\/?$/, "", hub],
  [/^\/today$/, "", daily],
  [/^\/lesson\/([\w-]+)$/, "", lesson],
  [/^\/settings$/, "", settings],
  [/^\/about$/, "", about],
  [/^\/progress$/, "", progress],
  [/^\/notation$/, "", notation],
  [/^\/notation\/drill\/(\w+)$/, "", notationDrill],
  [/^\/notation\/([\w-]+)$/, "", notationLesson],
  [/^\/strategy$/, "", strategy],
  [/^\/strategy\/([\w-]+)$/, "", strategyLesson],
  [/^\/book$/, "", book],
  [/^\/book\/(\d+)$/, "", bookPage],
  [/^\/tartakover$/, "", breviary],
  [/^\/tartakover\/([\w-]+)$/, "", breviaryLesson],
  [/^\/openings$/, "openings", openings],
  [/^\/gambits$/, "openings", gambits],
  [/^\/openings\/([\w-]+)$/, "openings", opening],
  [/^\/play$/, "play", setup],
  [/^\/play\/(\d+)$/, "play", board],
  [/^\/train$/, "train", train],
  [/^\/train\/tactics(?:\/(\w+))?$/, "train", tactics],
  [/^\/train\/mistakes(?:\/(\w+))?$/, "train", mistakes],
  [/^\/endgames$/, "train", endgames],
  [/^\/endgames\/([\w-]+)$/, "train", endgame],
  [/^\/games$/, "games", games],
  [/^\/photos$/, "games", photos],
  [/^\/photos\/(photo:\w+)$/, "games", photoGame],
  [/^\/games\/(.+)$/, "games", gameReport],
];

let current = 0; // un écran quitté ne doit plus rien afficher
let leave = null;

async function show() {
  const turn = ++current;
  const alive = () => turn === current;
  leave?.();
  leave = null;
  const path = decodeURIComponent(location.hash.slice(1)) || "/";
  const [match, tab, view] = ROUTES.map(([re, t, v]) => [re.exec(path), t, v]).find(([m]) => m) || [[], "", hub];
  for (const a of document.querySelectorAll("#nav a")) {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  try {
    const screen = await view(...match.slice(1));
    if (!alive()) return;
    $("#view").innerHTML = screen.html;
    document.title = `${$("#view h1")?.textContent || "ChessCoach"} · ChessCoach`;
    window.scrollTo(0, 0);
    leave = screen.ready?.(alive) || null;
  } catch (error) {
    if (!alive()) return;
    console.error(error);
    $("#view").innerHTML = `${top("Un problème est survenu", "#/", "Mon parcours")}<div class="card">${errorCard(error.message, true)}</div>`;
    $("#retry").onclick = show;
  }
}

$("#pieces").outerHTML = PIECES;
addEventListener("hashchange", show);
show();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch((e) => console.error(e));
// Demande à Chrome de ne pas effacer les données quand le téléphone manque de place.
navigator.storage?.persist?.().catch(() => {});
