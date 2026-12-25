// Leçon : l'idée, puis les exercices ou la partie modèle. Même déroulé que chesscoach/report/learn.py (D-018).
import { applyMove, boardInput, lastHl, renderBoard, sanOf, setFlip } from "../../generated/board.js";
import { content } from "../app.js";
import * as db from "../db.js";
import { lessonStates } from "../path.js";
import { newGame } from "../session.js";
import { $, BOARD, day, esc, fr, on, plural, top } from "../ui.js";

export const RUNNER = `<div class="muted" id="count"></div><div class="bar"><i id="bar"></i></div>${BOARD}
<div class="card panel" id="panel" aria-live="polite"></div>`;

/** Enregistre un passage et dit quand il reviendra. */
export async function record(id, correct, total, mastery) {
  try {
    await db.put("runs", { lesson: id, correct, total, ts: Date.now() });
    const { card } = lessonStates({ lessons: [{ id }], mastery }, await db.all("runs")).get(id);
    return `Prochaine révision : ${day(card.due)}`;
  } catch (error) {
    return `Résultat non enregistré : ${error.message}`;
  }
}

export async function lesson(id) {
  const data = await content();
  const lesson = data.lessons.find((x) => x.id === id);
  if (!lesson) throw new Error("cette leçon n'existe pas");
  const drills = lesson.sparrings.map((s) => data.sparrings[s]);
  const drillCard = `<div class="card"><b>À jouer contre le coach</b><p class="muted">Ces positions ne comptent pas pour l'Elo.</p>
<div class="stack">${drills.map((s) => `<button class="btn" data-sparring="${s.id}">${esc(s.title)}</button>`).join("")}</div></div>`;
  const sources = lesson.sources
    .map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.author)} : ${esc(s.title)}</a>`)
    .join("<br>");
  return {
    html: `${top(lesson.title, "#/", "Parcours")}
<div id="intro"><div class="card">${lesson.idea.map((p) => `<p>${esc(p)}</p>`).join("")}
<p><b>À te demander en partie :</b> ${esc(lesson.habit)}</p>
<div class="row"><button class="btn main" id="start">${lesson.game ? "Voir la partie" : `Commencer (${plural(lesson.items.length, "exercice")})`}</button></div></div>
${drills.length ? drillCard : ""}<p class="muted">Pour aller plus loin en vidéo :<br>${sources}</p></div>
<div id="work" hidden>${RUNNER}</div>
<div id="end" class="card" hidden><div class="big" id="score"></div><p id="verdict"></p><p class="muted" id="saved"></p>
<div class="row"><a class="btn main" href="#/">Retour au parcours</a><button class="btn" id="again">Refaire</button></div></div>`,
    ready(alive) {
      for (const b of document.querySelectorAll("[data-sparring]")) {
        b.onclick = async () => {
          b.disabled = true;
          location.hash = `#/play/${await db.put("games", newGame({ sparring: data.sparrings[b.dataset.sparring] }))}`;
        };
      }
      const { mastery } = data;
      const begin = () => {
        $("#intro").hidden = $("#end").hidden = true;
        $("#work").hidden = false;
        runItems({
          items: lesson.items.map((x) => ({ ...x, guess: lesson.game })),
          last: "Terminer la leçon",
          alive,
          finish: async (correct, total) => {
            $("#work").hidden = true;
            $("#end").hidden = false;
            $("#score").textContent = `${correct} sur ${total} du premier coup`;
            $("#verdict").textContent =
              correct / total >= mastery
                ? "Leçon acquise. Elle reviendra en révision."
                : "Elle reviendra bientôt. Tu peux aussi la refaire maintenant.";
            const saved = await record(lesson.id, correct, total, mastery);
            if (alive()) $("#saved").textContent = saved;
          },
        });
      };
      on("start", begin);
      on("again", begin);
    },
  };
}

/**
 * Déroule des exercices (`steps` avec une solution) ou des lignes à deviner (`guess`) dans le bloc RUNNER.
 * `show` : la ligne défile avec ses commentaires, sans question. `finish(correct, total)` est appelé à la fin.
 */
export function runItems({ items, show = false, last = "Terminer", finish: finished, alive }) {
  const svg = $("svg.board");
  let k = 0;
  let step = 0;
  let missed = false;
  let phase = "auto"; // ask : au joueur ; auto : l'adversaire répond ; note : commentaire ; done : corrigé
  let message = "";
  let variant = null; // autre coup accepté, montré à la place de la solution
  let results = [];
  let token = 0;

  const item = () => items[k];
  const isGame = () => item().guess;
  const now = () => item().steps[step];
  const input = boardInput(svg, { legal: () => (phase === "ask" ? now().legal : []), fen: () => now().fen, draw, move: answer });

  function draw() {
    const extra = input.extra();
    const last = variant || item().steps[step - 1]?.move;
    if (last) lastHl(extra, last);
    const fen = variant ? applyMove(now().fen, variant) : step >= item().steps.length ? item().final : now().fen;
    $("#bsq").innerHTML = renderBoard(fen, extra);
  }

  function start(n) {
    [k, step, missed, message, variant] = [n, 0, false, "", null];
    input.clear();
    setFlip(item().flip);
    scrollTo(0, 0);
    advance();
  }

  function advance() {
    const mine = ++token;
    if (step >= item().steps.length) return finish();
    if (now().user && !show) {
      phase = "ask";
      return paint();
    }
    phase = "auto";
    paint();
    setTimeout(() => {
      if (mine !== token || !alive()) return;
      const { note } = now();
      step++;
      if (note) comment(note);
      else advance();
    }, show ? 900 : isGame() ? 450 : 600);
  }

  function comment(text) {
    phase = "note";
    message = text;
    paint();
  }

  function answer(code) {
    const s = now();
    input.clear();
    if (code !== s.move && !s.accept.includes(code)) {
      missed = true;
      message = `${fr(sanOf(s.fen, code))} : ce n'est pas ${isGame() ? "le coup attendu" : "la solution"}. Regarde encore.`;
      return paint();
    }
    message = "";
    if (isGame()) {
      results.push(!missed);
      missed = false;
      step++;
      return s.note ? comment(s.note) : advance();
    }
    if (code !== s.move) {
      variant = code;
      return finish();
    }
    step++;
    advance();
  }

  function finish() {
    token++;
    if (!isGame()) results.push(!missed);
    phase = "done";
    paint();
  }

  function paint() {
    draw();
    const it = item();
    const done = phase === "done";
    $("#count").textContent = isGame() ? it.title || "" : `Exercice ${k + 1} sur ${items.length}`;
    $("#bar").style.width = `${100 * (isGame() ? step / it.steps.length : (k + (done ? 1 : 0)) / items.length)}%`;
    let html = '<p class="muted">…</p>';
    if (phase === "ask") {
      html = `<div class="big">${esc(it.prompt)}</div><p class="muted">${now().fen.split(" ")[1] === "w" ? "Aux blancs de jouer." : "Aux noirs de jouer."}</p>
${message ? `<p class="no">${esc(message)}</p>` : ""}<div class="row"><button class="btn" id="show">Montrer le coup</button></div>`;
    } else if (phase === "note") {
      html = `<p>${esc(message)}</p><div class="row"><button class="btn main" id="go">Continuer</button></div>`;
    } else if (done) {
      const good = results.at(-1);
      const verdict = `<div class="big ${good ? "ok" : "no"}">${good ? "Trouvé du premier coup" : "À retenir"}</div>`;
      html = `${isGame() ? "" : verdict}<p>${esc(it.explain)}</p>${it.line ? `<p class="muted">${esc(it.line)}</p>` : ""}
<div class="row"><button class="btn main" id="next">${k + 1 < items.length ? "Exercice suivant" : last}</button></div>`;
    }
    $("#panel").innerHTML = html;
    on("show", () => {
      missed = true;
      answer(now().move);
    });
    on("go", () => {
      message = "";
      advance();
    });
    on("next", () => (k + 1 < items.length ? start(k + 1) : finished(results.filter(Boolean).length, results.length)));
  }

  start(0);
}
