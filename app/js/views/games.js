// Parties Chess.com ou PGN : import, liste, bilan calculé sur le téléphone.
import { renderBoard, setFlip } from "../../generated/board.js";
import { content, currentEstimate, report } from "../app.js";
import { fromPgn, parsePgn, recentGames, splitPgn } from "../chesscom.js";
import * as db from "../db.js";
import { isPhotoGame } from "../photo-game.js";
import { boardOf } from "../session.js";
import { $, BOARD, day, errorCard, esc, on, plural, refresh, RESULT, top } from "../ui.js";
import { showReport } from "./report.js";

const BATCH = 5; // parties analysées d'un coup
const SHOWN = 30;
let limit = SHOWN;

/** Ajoute les parties encore inconnues ; un bilan déjà calculé n'est jamais écrasé. */
async function add(games) {
  const known = new Set((await db.all("imported")).map((g) => g.url));
  const fresh = [...new Map(games.map((g) => [g.url, g])).values()].filter((g) => !known.has(g.url));
  await db.putAll("imported", fresh);
  return fresh.length;
}

export async function games() {
  const [all, username, oldest] = await Promise.all([db.all("imported"), db.setting("username"), db.setting("oldestMonth")]);
  all.sort((a, b) => b.played - a.played);
  const waiting = all.filter((g) => !g.report && g.result);
  const rows = all.slice(0, limit).map((g) => {
    const elo = g.opponentElo ? ` (${g.opponentElo})` : "";
    const errors = g.report ? plural(g.report.blunders, "gaffe") : "à analyser";
    return `<li><a href="#/games/${encodeURIComponent(g.url)}"><span>${g.result ? RESULT[g.result] : "Partie"} contre ${esc(g.opponent)}${elo}</span><small>${day(g.played)}<br>${errors}</small></a></li>`;
  });
  return {
    html: `${top("Mes parties")}
<div class="card"><label style="margin-top:0">Ton pseudo Chess.com<input id="user" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(username || "")}"></label>
<div class="row"><button class="btn ${waiting.length ? "" : "main"}" id="load">Chercher mes parties récentes</button>${username && oldest ? '<button class="btn" id="older">Plus anciennes</button>' : ""}</div>
<div id="msg" role="status"></div>
<details><summary class="muted">Ou coller une partie (PGN)</summary>
<label>Texte ou fichier PGN<textarea id="pgn" spellcheck="false" placeholder="1. e4 e5 2. Nf3…"></textarea></label>
<input type="file" id="file" accept=".pgn,.txt,text/plain,application/x-chess-pgn" aria-label="Fichier PGN" style="margin-top:8px;max-width:100%">
<label>Si ton pseudo n'est pas dans le texte, tu avais<select id="side"><option value="white">les blancs</option><option value="black">les noirs</option></select></label>
<div class="row"><button class="btn" id="paste">Ajouter</button></div></details></div>
<div class="card"><b>Une partie sur un vrai échiquier</b><p class="muted">Prends l'échiquier en photo de temps en temps : l'appli retrouve les coups, puis t'explique tes erreurs.</p>
<div class="row"><a class="btn" href="#/photos">Reconstituer avec des photos</a></div></div>
${
  waiting.length
    ? `<div class="card"><b>${plural(waiting.length, "partie")} à analyser</b><p class="muted">Stockfish tourne sur ton téléphone. Garde l'appli ouverte pendant l'analyse.</p>
<div class="row"><button class="btn main" id="analyse">Analyser les ${Math.min(BATCH, waiting.length)} plus récentes</button></div><div id="progress" role="status"></div></div>`
    : ""
}
${rows.length ? `<div class="card"><ul class="list" style="margin-top:0">${rows.join("")}</ul>${all.length > limit ? '<div class="row"><button class="btn" id="more">Afficher la suite</button></div>' : ""}</div>` : ""}`,
    ready(alive) {
      const say = (html) => alive() && ($("#msg").innerHTML = html);
      const fetchGames = async (before) => {
        const name = $("#user").value.trim();
        if (!name) return say(errorCard("Écris d'abord ton pseudo."));
        for (const id of ["load", "older"]) document.getElementById(id)?.setAttribute("disabled", "");
        say('<p class="muted">Lecture des parties sur Chess.com…</p>');
        try {
          const same = name.toLowerCase() === username?.toLowerCase();
          await db.setSetting("username", name);
          if (!same) await db.setSetting("oldestMonth", null);
          const got = await recentGames(name, { before: same ? before : null });
          const count = await add(got.games);
          // Chercher les récentes ne fait pas oublier jusqu'où on était remonté.
          const reached = same && oldest && got.oldest && !before ? (oldest < got.oldest ? oldest : got.oldest) : got.oldest;
          await db.setSetting("oldestMonth", before && !got.more ? null : reached);
          if (!alive()) return;
          sayAfterRefresh(count ? `${plural(count, "partie")} ajoutée${count > 1 ? "s" : ""}.` : "Aucune nouvelle partie.");
        } catch (error) {
          say(errorCard(error.message));
          for (const id of ["load", "older"]) document.getElementById(id)?.removeAttribute("disabled");
        }
      };
      on("load", () => fetchGames(null));
      on("older", () => fetchGames(oldest));
      on("more", () => {
        limit += SHOWN;
        refresh();
      });
      $("#file").onchange = async (e) => ($("#pgn").value = (await e.target.files[0]?.text()) || "");
      on("paste", async () => {
        const blocks = splitPgn($("#pgn").value);
        const good = [];
        let failure = blocks.length ? "" : "Colle d'abord une partie.";
        for (const block of blocks) {
          try {
            good.push(fromPgn(block, $("#user").value.trim(), $("#side").value));
          } catch (error) {
            failure = `Partie ignorée : ${error.message}.`;
          }
        }
        const count = await add(good);
        if (!count) return say(errorCard(failure || "Cette partie est déjà dans la liste."));
        sayAfterRefresh(`${plural(count, "partie")} ajoutée${count > 1 ? "s" : ""}. ${failure}`);
      });
      on("analyse", async () => {
        $("#analyse").disabled = true;
        const batch = waiting.slice(0, BATCH);
        for (const [i, g] of batch.entries()) {
          const text = `Partie ${i + 1} sur ${batch.length}, contre ${esc(g.opponent)}`;
          const show = (done, total) => {
            if (alive()) $("#progress").innerHTML = `<p class="muted">${text}</p><div class="bar"><i style="width:${(100 * done) / total}%"></i></div>`;
          };
          show(0, 1);
          try {
            await report("imported", g.url, show);
          } catch (error) {
            if (alive()) $("#progress").innerHTML = errorCard(`Analyse arrêtée : ${error.message}`);
            if (alive()) $("#analyse").disabled = false;
            return;
          }
          if (!alive()) return; // l'écran est quitté : la partie en cours est finie, on s'arrête là
        }
        sayAfterRefresh("Analyse terminée. Tes erreurs sont dans les exercices.");
      });
      if (notice) {
        say(`<p class="ok">${esc(notice)}</p>`);
        notice = "";
      }
    },
  };
}

let notice = ""; // message à montrer une fois la liste réaffichée
function sayAfterRefresh(text) {
  notice = text;
  refresh();
}

export async function gameReport(url) {
  const [data, game, est] = await Promise.all([content(), db.get("imported", url), currentEstimate()]);
  if (!game) throw new Error("cette partie n'est pas dans l'appli");
  const link = /^https:\/\//.test(game.url) ? `<p><a href="${esc(game.url)}" target="_blank" rel="noopener">Voir la partie en ligne</a></p>` : "";
  const more = isPhotoGame(game) ? `<div class="row"><a class="btn" href="#/photos/${game.url}">Ajouter la suite ou corriger</a></div>` : "";
  return {
    html: `${top(`Contre ${game.opponent}`, "#/games")}${BOARD}
<div class="card panel"><p class="muted">${game.result ? RESULT[game.result] : "Partie"}, ${day(game.played)}</p><div id="report" aria-live="polite"></div></div>${more}${link}`,
    ready(alive) {
      setFlip(game.color === "black");
      $("#bsq").innerHTML = renderBoard(boardOf(parsePgn(game.pgn)).fen(), {});
      showReport($("#report"), { store: "imported", key: game.url, data, elo: est.elo, alive, doubts: game.photo?.doubts });
    },
  };
}
