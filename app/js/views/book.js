// Le livre du joueur : ses pages en photos, avec un échiquier pour rejouer les coups (D-031).
import { boardInput, getFlip, lastHl, renderBoard, setFlip, squareAt, uciSq } from "../../generated/board.js";
import { engine } from "../app.js";
import { addPages, clearBook, image, label, pages, removePage, savePage } from "../book.js";
import { placement } from "../moves.js";
import { boardAt, squaresOf, START, startFrom } from "../photo-game.js";
import { legalCodes } from "../session.js";
import { $, BOARD, errorCard, esc, fr, on, pawns, PIECE_CODES, pieceKey, plural, refresh, top } from "../ui.js";

const DEPTH = 14;
const ZOOM = 2.2;

export async function book() {
  const all = await pages();
  const rows = all.map((p) => `<li><a href="#/book/${p.id}"><span>${label(p)}</span><small>${p.board ? "échiquier commencé" : ""}</small></a></li>`);
  const next = Math.max(0, ...all.map((p) => p.number ?? 0)) + 1;
  return {
    html: `${top("Mon livre", "#/tartakover")}
<div class="card"><p>Photographie les pages d'un livre que tu possèdes. Tu les liras ici, avec un échiquier juste en dessous pour rejouer les coups.</p>
<ul class="points plus"><li>Une photo par page, bien à plat, avec de la lumière.</li><li>Les pages restent sur ce téléphone. Rien n'est envoyé en ligne.</li></ul>
<label>Numéro de la première page (facultatif)<input id="first" type="number" inputmode="numeric" min="1" max="9999" value="${all.length && next > 1 ? next : ""}"></label>
<div class="row"><label class="btn main" style="margin:0">Ajouter des pages<input type="file" id="files" accept="image/*" multiple class="hide"></label>
<label class="btn" style="margin:0">Appareil photo<input type="file" id="camera" accept="image/*" capture="environment" class="hide"></label></div><div id="msg" aria-live="polite"></div></div>
${all.length ? `<div class="card"><b>${plural(all.length, "page")}</b><ul class="list">${rows.join("")}</ul></div>
<p class="muted">Ces pages ne sont pas dans la sauvegarde de l'appli : garde tes photos. Effacer les données de Chrome les efface.</p>
<div class="row" id="danger"><button class="btn" id="clear">Effacer toutes les pages</button></div>` : ""}`,
    ready(alive) {
      const msg = $("#msg");
      const receive = async (field) => {
        // Même ordre que dans le livre : les photos ont été prises page après page.
        const files = [...field.files].sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, "fr", { numeric: true }));
        if (!files.length) return;
        const first = parseInt($("#first").value, 10);
        try {
          await addPages(files, first > 0 ? first : null, (done, total) => {
            if (alive()) msg.innerHTML = `<p class="muted">Page ${done + 1} sur ${total}…</p>`;
          });
          if (alive()) refresh();
        } catch (error) {
          if (!alive()) return;
          console.warn(error);
          msg.innerHTML = `${errorCard(`Arrêté en route : ${error.message}. Les pages déjà ajoutées sont gardées.`)}<div class="row"><button class="btn" id="see">Voir les pages</button></div>`;
          on("see", refresh);
        }
      };
      for (const id of ["files", "camera"]) document.getElementById(id).onchange = (event) => receive(event.target);
      on("clear", () => {
        $("#danger").innerHTML = `<p style="width:100%">Effacer ${plural(all.length, "page")} de l'appli ? Tes photos d'origine ne sont pas touchées.</p><button class="btn" id="yes">Effacer</button><button class="btn main" id="no">Garder</button>`;
        on("no", refresh);
        on("yes", () => clearBook().then(refresh, (e) => (msg.innerHTML = errorCard(e.message))));
      });
    },
  };
}

export async function bookPage(id) {
  const all = await pages();
  const at = all.findIndex((p) => p.id === +id);
  if (at < 0) throw new Error("cette page n'est pas dans l'appli");
  const page = all[at];
  const photo = await image(page.id);
  if (!photo) throw new Error("la photo de cette page a disparu");
  const url = URL.createObjectURL(photo);
  const beside = (p, text) => (p ? `<a class="btn" href="#/book/${p.id}">${text}</a>` : "");
  return {
    html: `${top(label(page), "#/book", "Mon livre")}
<div id="page"><img src="${url}" alt="${esc(label(page))}"></div>
<div class="row">${beside(all[at - 1], "← Page précédente")}${beside(all[at + 1], "Page suivante →")}<span class="muted">Touche la page pour l'agrandir.</span></div>
<div class="card" id="side">${BOARD}<div id="panel" aria-live="polite"></div></div>
<details class="card"><summary>Numéro, suppression</summary><label>Numéro de la page<input id="number" type="number" inputmode="numeric" min="1" max="9999" value="${page.number ?? ""}"></label>
<div class="row"><button class="btn" id="rename">Enregistrer le numéro</button><button class="btn" id="drop">Supprimer cette page</button></div><div id="err"></div></details>`,
    ready(alive) {
      zoomable($("#page"));
      const fail = (error) => alive() && ($("#err").innerHTML = errorCard(`Impossible : ${error.message}`));
      on("rename", () => {
        const number = parseInt($("#number").value, 10);
        savePage({ ...page, number: number > 0 ? number : null }).then(refresh, fail);
      });
      on("drop", () => {
        $("#err").innerHTML = '<p>Supprimer cette page de l\'appli ?</p><div class="row"><button class="btn" id="yes">Supprimer</button><button class="btn main" id="no">Garder</button></div>';
        on("no", () => ($("#err").innerHTML = ""));
        on("yes", () => removePage(page.id).then(() => (location.hash = "#/book"), fail));
      });
      explorer(page, alive);
      return () => URL.revokeObjectURL(url);
    },
  };
}

/** Un toucher agrandit autour du doigt, un autre revient à la page entière. */
function zoomable(box) {
  box.onclick = (event) => {
    const area = box.getBoundingClientRect();
    const [x, y] = [event.clientX - area.left, event.clientY - area.top];
    const [left, top] = [box.scrollLeft + x, box.scrollTop + y];
    const big = box.classList.toggle("big");
    const k = big ? ZOOM : 1 / ZOOM;
    box.scrollTo(left * k - x, top * k - y);
  };
}

/** Échiquier libre : les deux camps jouent, depuis le début ou depuis un diagramme recopié. Noté dans la page. */
function explorer(page, alive) {
  let { start, moves, flip } = page.board || { start: START, moves: [], flip: false };
  let undone = []; // coups annulés, pour avancer à nouveau
  let placing = null; // position en cours de saisie
  let piece = 6;
  let turn = "w";
  const panel = $("#panel");
  const svg = $("#side svg.board");
  setFlip(flip);

  const board = () => boardAt(start, moves);
  const save = () => {
    page.board = start === START && !moves.length ? null : { start, moves, flip: getFlip() };
    savePage(page).catch((error) => alive() && (panel.innerHTML = errorCard(`Position non enregistrée : ${error.message}`)));
  };

  const hands = boardInput(svg, {
    legal: () => (placing ? [] : legalCodes(board())),
    fen: () => board().fen(),
    draw,
    move: (code) => {
      const uci = code.slice(0, -1);
      hands.clear();
      undone = undone.at(-1) === uci ? undone.slice(0, -1) : [];
      go([...moves, uci]);
    },
  });
  svg.addEventListener("pointerdown", (event) => {
    const at = placing && squareAt(svg, event);
    if (!at) return;
    const s = at[1] * 8 + at[0];
    placing[s] = placing[s] === piece ? 0 : piece;
    draw();
  });

  function draw() {
    $("#side #bsq").innerHTML = placing
      ? renderBoard(`${placement(placing)} w - - 0 1`, { hl: [] })
      : renderBoard(board().fen(), lastHl(hands.extra(), moves.at(-1)));
  }

  function go(next) {
    moves = next;
    save();
    home();
  }

  function written() {
    const game = boardAt(start, []);
    let out = "";
    for (const [i, uci] of moves.entries()) {
      const white = game.turn() === "w";
      const number = game.moveNumber();
      out += `${white ? `${number}. ` : i ? "" : `${number}… `}${fr(game.move(uci).san)} `;
    }
    return out;
  }

  function home() {
    if (!alive()) return;
    placing = null;
    draw();
    const now = board();
    const over = now.isCheckmate() ? "Échec et mat." : now.isGameOver() ? "Partie nulle." : `Aux ${now.turn() === "w" ? "blancs" : "noirs"} de jouer.`;
    panel.innerHTML = `<p>${over}</p>${moves.length ? `<p class="muted">${esc(written())}</p>` : ""}
<div class="row"><button class="btn" id="undo" aria-label="Coup précédent"${moves.length ? "" : " disabled"}>←</button><button class="btn" id="redo" aria-label="Coup suivant"${undone.length ? "" : " disabled"}>→</button><button class="btn" id="flip">Tourner</button>${now.isGameOver() ? "" : '<button class="btn" id="best">Meilleur coup</button>'}</div>
<div class="row"><button class="btn" id="place">Recopier un diagramme</button>${moves.length || start !== START ? '<button class="btn" id="reset">Position de départ</button>' : ""}</div><div id="advice"></div>`;
    on("undo", () => {
      undone.push(moves.at(-1));
      go(moves.slice(0, -1));
    });
    on("redo", () => go([...moves, undone.pop()]));
    on("flip", () => {
      setFlip(!getFlip());
      save();
      draw();
    });
    on("reset", () => {
      start = START;
      undone = [];
      go([]);
    });
    on("best", advise);
    on("place", () => {
      placing = Uint8Array.from(squaresOf(now.fen()));
      turn = now.turn();
      hands.clear();
      palette();
    });
  }

  function palette() {
    draw();
    panel.innerHTML = `<p><b>Recopie le diagramme.</b> Choisis une pièce, puis touche ses cases. Touche-la encore pour l'enlever.</p>
<div class="palette">${PIECE_CODES.map((code) => pieceKey(code, code === piece)).join("")}</div>
<label>C'est aux<select id="turn"><option value="w">blancs de jouer</option><option value="b">noirs de jouer</option></select></label>
<div class="row"><button class="btn main" id="ok">Jouer depuis cette position</button><button class="btn" id="empty">Vider</button><button class="btn" id="cancel">Annuler</button></div><div id="bad"></div>`;
    $("#turn").value = turn;
    $("#turn").onchange = () => (turn = $("#turn").value);
    for (const b of panel.querySelectorAll("[data-piece]")) {
      b.onclick = () => {
        piece = +b.dataset.piece;
        for (const other of panel.querySelectorAll("[data-piece]")) other.setAttribute("aria-pressed", other === b);
      };
    }
    on("empty", () => {
      placing.fill(0);
      draw();
    });
    on("cancel", home);
    on("ok", () => {
      try {
        start = startFrom(placing, turn);
      } catch (error) {
        $("#bad").innerHTML = errorCard(`Cette position n'est pas possible : ${error.message}.`);
        return;
      }
      undone = [];
      go([]);
    });
  }

  async function advise() {
    const box = $("#advice");
    const now = board();
    box.innerHTML = '<p class="muted">Stockfish regarde la position…</p>';
    try {
      const { cp, mate, best } = await engine.evaluate(now.fen(), DEPTH);
      if (!alive() || !box.isConnected) return; // un coup a été joué entre-temps
      const side = (mate ?? cp) > 0 ? "blancs" : "noirs";
      const verdict = mate !== null ? `Mat en ${Math.abs(mate)} pour les ${side}.` : Math.abs(cp) < 50 ? "Position à peu près égale." : `Avantage aux ${side} : ${pawns(Math.abs(cp))} pions.`;
      $("#side #bsq").innerHTML = renderBoard(now.fen(), { arrows: [[...uciSq(best.slice(0, 2)), ...uciSq(best.slice(2, 4)), "#3ca63c", "green"]] });
      box.innerHTML = `<p>${verdict} Meilleur coup selon Stockfish : <b class="ok">${esc(fr(now.move(best).san))}</b>.</p>`;
    } catch (error) {
      if (alive() && box.isConnected) box.innerHTML = errorCard(error.message);
    }
  }

  home();
}
