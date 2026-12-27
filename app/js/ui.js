// Petits outils communs aux écrans.
import { esc, fr } from "../generated/board.js";

export const $ = (selector) => document.querySelector(selector);
export { esc, fr };

export const BOARD =
  '<div class="boardwrap"><svg class="board" viewBox="0 0 360 360" role="img" aria-label="Échiquier"><g id="bsq"></g></svg></div>';

export const top = (title, back = "", label = "Retour") =>
  `<div class="top"><h1>${esc(title)}</h1>${back ? `<a href="${back}">${label}</a>` : ""}</div>`;

export function on(id, handler) {
  const element = document.getElementById(id);
  if (element) element.onclick = handler;
}

/** Centipions en pions, à la française. */
export const pawns = (cp) => (cp / 100).toFixed(1).replace(".", ",");

/** Éval en pions avec son signe ; une position gagnée ou perdue est dite en mots. */
export const evalText = (cp) => (cp >= 900 ? "gagnant" : cp <= -900 ? "perdant" : `${cp > 0 ? "+" : ""}${pawns(cp)}`);

export const day = (ts) => new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
export const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;
export const RESULT = { win: "Gagné", draw: "Nulle", loss: "Perdu" };

export const errorCard = (text, retry = false) =>
  `<p class="no" role="alert">${esc(text)}</p>${retry ? '<div class="row"><button class="btn" id="retry">Réessayer</button></div>' : ""}`;

/** Réaffiche l'écran courant après un changement de données. */
export const refresh = () => dispatchEvent(new Event("hashchange"));
