// Réglages : sauvegarde, niveau de départ, installation, licences ; et l'explication de l'Elo.
import * as db from "../db.js";
import { day, errorCard, esc, on, plural, refresh, top } from "../ui.js";
import { check, version } from "../update.js";

let installer = null; // proposition d'installation de Chrome, à garder jusqu'au toucher
addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installer = event;
  if (location.hash === "#/settings") refresh();
});
addEventListener("appinstalled", () => (installer = null));

const standalone = () => matchMedia("(display-mode: standalone)").matches;

export async function settings() {
  const [runs, games, imported, last, installed] = await Promise.all([
    db.all("runs"),
    db.all("games"),
    db.all("imported"),
    db.setting("lastBackup"),
    version(),
  ]);
  const install = standalone()
    ? ""
    : `<div class="card"><b>Installer l'appli</b><p class="muted">${installer ? "Elle s'ouvrira comme les autres applis, même sans réseau." : "Dans le menu ⋮ du navigateur : « Installer » ou « Ajouter à l'écran d'accueil »."}</p>${installer ? '<div class="row"><button class="btn main" id="install">Installer</button></div>' : ""}</div>`;
  return {
    html: `${top("Réglages", "#/", "Parcours")}${install}
<div class="card"><b>Sauvegarde</b><p class="muted">Tes données ne sont que sur ce téléphone : ${plural(runs.length, "leçon")}, ${plural(games.length, "partie")} contre le coach, ${plural(imported.length, "partie")} importée${imported.length > 1 ? "s" : ""}. Effacer les données de Chrome les efface aussi. Les pages de « Mon livre » ne vont pas dans la sauvegarde.</p>
<p class="muted">${last ? `Dernière sauvegarde : ${day(last)}.` : "Aucune sauvegarde pour l'instant."}</p>
<div class="row"><button class="btn main" id="save">Enregistrer une sauvegarde</button></div>
<label>Restaurer une sauvegarde<input type="file" id="file" accept=".json,application/json" style="margin-top:8px;max-width:100%"></label><div id="msg"></div></div>
<div class="card"><b>Niveau de départ</b><p class="muted">Tu peux le redéclarer. Tes parties sont gardées et continuent de compter.</p><div class="row"><button class="btn" id="level">Changer mon niveau de départ</button></div></div>
<div class="card"><b>Mise à jour</b><p class="muted" id="fresh" role="status">${installed ? `Version installée : ${esc(installed)}.` : "Appli pas encore installée hors connexion."}</p><div class="row"><button class="btn" id="check">Chercher une mise à jour</button></div></div>
<div class="card"><b>À propos</b><p class="muted">ChessCoach est un logiciel libre (licence MIT). Il contient <a href="vendor/stockfish/COPYING.txt">Stockfish 19 (GPL v3)</a>, compilé par le projet <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noopener">Stockfish.js</a>, et <a href="vendor/chess.LICENSE.txt">chess.js (BSD)</a>. Pièces dessinées par Colin M.L. Burnett (BSD). <a href="https://github.com/PaulCavin/ChessCoach" target="_blank" rel="noopener">Code source</a>.</p></div>`,
    ready() {
      const msg = document.getElementById("msg");
      on("install", async () => {
        await installer.prompt();
        installer = null;
        refresh();
      });
      on("check", async () => {
        const button = document.getElementById("check");
        const fresh = document.getElementById("fresh");
        button.disabled = true;
        fresh.textContent = "Recherche en cours…";
        try {
          const ready = (await check()) === "ready";
          fresh.textContent = ready ? "Une nouvelle version est prête : le bouton est en haut de l'écran." : `Tu as la dernière version (${installed}).`;
          if (ready) scrollTo(0, 0);
        } catch {
          fresh.textContent = "Vérification impossible. Es-tu connecté à Internet ?";
        }
        button.disabled = false;
      });
      on("level", () => db.setSetting("startElo", null).then(() => (location.hash = "#/")));
      on("save", async () => {
        try {
          await db.setSetting("lastBackup", Date.now());
          const blob = new Blob([JSON.stringify(await db.dump())], { type: "application/json" });
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = `chesscoach-${new Date().toISOString().slice(0, 10)}.json`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 60000);
          msg.innerHTML = '<p class="ok">Le fichier est dans tes téléchargements.</p>';
        } catch (error) {
          msg.innerHTML = errorCard(`Sauvegarde impossible : ${error.message}`);
        }
      });
      document.getElementById("file").onchange = async (event) => {
        const [file] = event.target.files;
        if (!file) return;
        let backup;
        try {
          backup = JSON.parse(await file.text());
          if (backup?.app !== "chesscoach") throw new Error();
        } catch {
          msg.innerHTML = errorCard("Ce fichier n'est pas une sauvegarde de ChessCoach.");
          return;
        }
        msg.innerHTML = `<p>Remplacer toutes les données de l'appli par la sauvegarde du ${esc(day(backup.date))} ?</p>
<div class="row"><button class="btn" id="replace">Remplacer</button><button class="btn main" id="cancel">Annuler</button></div>`;
        on("cancel", refresh);
        on("replace", async () => {
          try {
            await db.restore(backup);
            msg.innerHTML = '<p class="ok">Sauvegarde restaurée.</p>';
          } catch (error) {
            msg.innerHTML = errorCard(`Rien n'a été changé : ${error.message}.`);
          }
        });
      };
    },
  };
}

export async function about() {
  return {
    html: `${top("Comment l'Elo est estimé", "#/", "Parcours")}<div class="card">
<p>Tu joues contre des adversaires de force connue. Battre un adversaire à 1000 fait monter l'estimation, perdre la fait descendre, et l'écart dépend de la surprise : c'est la formule Elo habituelle.</p>
<p>Le coach part du niveau que tu as déclaré, puis tes parties prennent vite le dessus. Les plus récentes pèsent davantage, pour suivre tes progrès.</p>
<p>La fourchette dit où se trouve ton niveau avec 90 % de confiance. Elle se resserre à chaque partie. Avant 5 parties, le chiffre est provisoire.</p>
<p><b>Ce que ce chiffre n'est pas.</b> La force des adversaires a été mesurée entre programmes, sur l'échelle de Stockfish. Elle peut s'écarter de ta cote Chess.com, Lichess ou FFE, et elle est sans doute plus haute pour un débutant : un joueur à 790 sur Chess.com perd à peu près autant par coup que notre adversaire à 1000. Sers-t'en surtout pour suivre ta progression.</p>
<p>Les gaffes et les erreurs de tes parties sont montrées dans le bilan, mais elles n'entrent pas dans le calcul.</p></div>`,
  };
}
