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

export const NAMES = ["", "pion", "cavalier", "fou", "tour", "dame", "roi"];
export const she = (piece) => [4, 5].includes(piece & 7);

/** Palette pour poser des pièces : blanches, case vide, noires. */
export const PIECE_CODES = [6, 5, 4, 3, 2, 1, 0, 14, 13, 12, 11, 10, 9];
export const pieceKey = (code, on = false) => `<button class="piece" data-piece="${code}" aria-pressed="${on}" aria-label="${code ? `${NAMES[code & 7]} ${code >> 3 ? "noir" : "blanc"}${she(code) ? (code >> 3 ? "e" : "he") : ""}` : "Vider la case"}">${code ? `<svg viewBox="0 0 45 45"><use href="#${code >> 3 ? "b" : "w"}${" pnbrqk"[code & 7]}" width="45" height="45"/></svg>` : "✕"}</button>`;

/** Réaffiche l'écran courant après un changement de données. */
export const refresh = () => dispatchEvent(new Event("hashchange"));
