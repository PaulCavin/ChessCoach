// Leçon : l'idée, puis les exercices ou la partie modèle. Même déroulé que chesscoach/report/learn.py (D-018).
import { applyMove, boardInput, lastHl, renderBoard, sanOf, setFlip, squareAt, uciSq } from "../../generated/board.js";
import { content } from "../app.js";
import * as db from "../db.js";
import { lessonStates } from "../path.js";
import { bookmark, startButtons } from "../resume.js";
import { newGame, unfinished } from "../session.js";
import { $, BOARD, day, esc, evalText, fr, on, plural, top } from "../ui.js";

const GREEN = "#3ca63c";
const BLUE = "#7fb3e5";

export const RUNNER = `<div class="muted" id="count"></div><div class="bar"><i id="bar"></i></div>${BOARD}
<div class="card panel" id="panel" aria-live="polite"></div>`;

/** Enregistre un passage et dit quand il reviendra. */
export async function record(id, correct, total, mastery, more = {}) {
  try {
    await db.put("runs", { lesson: id, correct, total, ts: Date.now(), ...more });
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
  const items = lesson.items.map((x) => ({ ...x, guess: lesson.game }));
  const mark = await bookmark(id, { title: lesson.title, path: `#/lesson/${id}`, items });
  const drills = lesson.sparrings.map((s) => data.sparrings[s]);
  const games = await db.all("games");
  const open = new Map(drills.map((s) => [s.id, unfinished(games, { sparring: s.id })]));
  const drillCard = `<div class="card"><b>À jouer contre le coach</b><p class="muted">Ces positions ne comptent pas pour l'Elo.</p>
<div class="stack">${drills.map((s) => `<button class="btn" data-sparring="${s.id}">${open.get(s.id) ? "Reprendre : " : ""}${esc(s.title)}</button>`).join("")}</div></div>`;
  const sources = lesson.sources
    .map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.author)} : ${esc(s.title)}</a>`)
    .join("<br>");
  return {
    html: `${top(lesson.title, "#/", "Parcours")}
<div id="intro"><div class="card">${lesson.idea.map((p) => `<p>${esc(p)}</p>`).join("")}
<p><b>À te demander en partie :</b> ${esc(lesson.habit)}</p>
<div class="row">${startButtons(mark.state, lesson.game ? "Voir la partie" : `Commencer (${plural(items.length, "exercice")})`)}</div></div>
${drills.length ? drillCard : ""}<p class="muted">Pour aller plus loin en vidéo :<br>${sources}</p></div>
<div id="work" hidden>${RUNNER}</div>
<div id="end" class="card" hidden><div class="big" id="score"></div><p id="verdict"></p><p class="muted" id="saved"></p>
<div class="row"><a class="btn main" href="#/">Retour au parcours</a><button class="btn" id="again">Refaire</button></div></div>`,
    ready(alive) {
      for (const b of document.querySelectorAll("[data-sparring]")) {
        b.onclick = async () => {
          b.disabled = true;
          const game = open.get(b.dataset.sparring);
          location.hash = `#/play/${game?.id ?? (await db.put("games", newGame({ sparring: data.sparrings[b.dataset.sparring] })))}`;
        };
      }
      const { mastery } = data;
      const begin = (resume = null) => {
        $("#intro").hidden = $("#end").hidden = true;
        $("#work").hidden = false;
        $("#work").innerHTML = RUNNER; // nouvel échiquier : les écouteurs du passage précédent partent avec l'ancien
        runItems({
          items,
          resume,
          save: (state) => mark.save(items, state),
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
            mark.clear();
            if (alive()) $("#saved").textContent = saved;
          },
        });
      };
      on("resume", () => begin(mark.state));
      on("start", () => begin());
      on("again", () => begin());
    },
  };
}

export const seconds = (s) => `${s.toFixed(1).replace(".", ",")} s`;

/**
 * Écran d'un cours : introduction, exercices, résultat enregistré sous `key`. `timed` : temps moyen par réponse.
 * `items()` est relu à chaque passage, pour les tirages au hasard.
 */
export async function courseScreen({ title, back, intro, button, items, key, mastery, timed }) {
  const path = `#${decodeURIComponent(location.hash.slice(1))}`;
  const mark = await bookmark(key, { title, path, items: timed ? null : items(), drawn: timed });
  return {
    html: `${top(title, back)}
<div id="intro"><div class="card">${intro}<div class="row">${startButtons(mark.state, button)}</div></div></div>
<div id="work" hidden>${RUNNER}</div>
<div id="end" class="card" hidden><div class="big" id="score"></div><p id="verdict"></p><p class="muted" id="saved"></p>
<div class="row"><a class="btn main" href="${back}">Retour au cours</a><button class="btn" id="again">Refaire</button></div></div>`,
    ready(alive) {
      const begin = (resume = null) => {
        $("#intro").hidden = $("#end").hidden = true;
        $("#work").hidden = false;
        // Un nouvel échiquier à chaque passage : les écouteurs du passage précédent partent avec l'ancien.
        $("#work").innerHTML = RUNNER;
        const list = resume?.items || items();
        let spent = resume?.spent || 0;
        let since = Date.now();
        const clocked = list.map((x) => ({ ...x, seen: () => (spent += Date.now() - since), begin: () => (since = Date.now()) }));
        runItems({
          items: clocked,
          resume,
          save: (state) => mark.save(list, state, { spent }),
          alive,
          finish: async (correct, total) => {
            $("#work").hidden = true;
            $("#end").hidden = false;
            const each = timed ? spent / 1000 / total : null;
            $("#score").textContent = `${correct} sur ${total} du premier coup`;
            $("#verdict").textContent = `${timed ? `${seconds(each)} par réponse. ` : ""}${correct / total >= mastery ? "C'est acquis." : "À reprendre bientôt."}`;
            const saved = await record(key, correct, total, mastery, timed ? { seconds: each } : {});
            mark.clear();
            if (alive()) $("#saved").textContent = saved;
          },
        });
      };
      on("resume", () => begin(mark.state));
      on("start", () => begin());
      on("again", () => begin());
    },
  };
}

const differs = (c) => c.played.move !== c.best.move;

/** Le coup de la partie à côté de celui de Stockfish (D-023). `who` : qui l'a joué. */
function compareTable(list, who) {
  const row = (name, color, m) =>
    `<tr><td>${color ? `<span class="dot" style="background:${color}"></span>` : ""}${esc(name)}</td><td><b>${esc(m.san)}</b></td><td>${evalText(m.cp)}</td></tr>`;
  const rows = list.map((c) =>
    differs(c)
      ? row(who, BLUE, c.played) + row("Stockfish", GREEN, c.best)
      : row(`${who} et Stockfish`, "", c.played),
  );
  return `<table class="compare"><tbody>${rows.join("")}</tbody></table>`;
}

/**
 * Déroule des exercices (`steps` avec une solution) ou des lignes à deviner (`guess`) dans le bloc RUNNER.
 * `save(état)` est appelé à chaque changement ; `resume` : un de ces états, pour repartir de là.
 * `show` : la ligne défile avec ses commentaires, sans question. `finish(correct, total)` est appelé à la fin.
 */
export function runItems({ items, show = false, last = "Terminer", resume = null, save = () => {}, finish: finished, alive }) {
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
  const input = boardInput(svg, { legal: () => (phase === "ask" && now().legal) || [], fen: () => now().fen, draw, move: answer });

  svg.addEventListener("pointerdown", (event) => {
    const at = phase === "ask" && now().square && squareAt(svg, event);
    if (at) choose("abcdefgh"[at[0]] + (at[1] + 1), now().square);
  });

  /** Comparaisons à montrer maintenant : après un coup de la partie, ou à la fin d'un exercice tiré d'une partie. */
  const compared = () =>
    phase === "done" ? item().compare || [] : phase === "note" && item().steps[step - 1].compare ? [item().steps[step - 1].compare] : [];

  function draw() {
    const shown = compared();
    if (shown.length === 1 && differs(shown[0])) {
      // Deux coups différents : on revient à la position d'avant, avec une flèche pour chacun.
      const { fen, played, best } = shown[0];
      const arrow = (m, color, name) => [...uciSq(m.move.slice(0, 2)), ...uciSq(m.move.slice(2, 4)), color, name];
      $("#bsq").innerHTML = renderBoard(fen, { arrows: [arrow(played, BLUE, "blue"), arrow(best, GREEN, "green")] });
      return;
    }
    const extra = input.extra();
    const { arrow } = phase === "ask" ? now() : {};
    if (arrow) extra.arrows = [[...uciSq(arrow.slice(0, 2)), ...uciSq(arrow.slice(2, 4)), GREEN, "green"]];
    if (phase === "done" && item().mark) extra.hl.push([...uciSq(item().mark), "#f6f669"]);
    svg.classList.toggle("blind", Boolean(item().blind) && phase === "ask");
    const last = variant || item().steps[step - 1]?.move;
    if (last) lastHl(extra, last);
    const fen = variant ? applyMove(now().fen, variant) : step >= item().steps.length ? item().final : now().fen;
    $("#bsq").innerHTML = renderBoard(fen, extra);
  }

  function start(n) {
    [k, step, missed, message, variant] = [n, 0, false, "", null];
    input.clear();
    setFlip(item().flip);
    item().begin?.();
    scrollTo(0, 0);
    advance();
  }

  /** Repart d'un état enregistré par `save`. */
  function restore(state) {
    results = [...state.results];
    if (state.phase === "done" && state.k + 1 < items.length) return start(state.k + 1);
    ({ k, step, missed, message, variant, phase } = state);
    setFlip(item().flip);
    item().begin?.();
    scrollTo(0, 0);
    if (phase === "auto") advance();
    else paint();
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

  /** Réponse qui n'est pas un coup joué : une case touchée ou une proposition. */
  function choose(given, expected) {
    if (given !== expected) {
      missed = true;
      message = `${given} : ce n'est pas ça. Regarde encore.`;
      return paint();
    }
    message = "";
    step++;
    finish();
  }

  function answer(code) {
    const s = now();
    input.clear();
    if (s.near?.includes(code)) {
      message = `${fr(sanOf(s.fen, code))} est aussi bon, selon Stockfish. ${item().who} a choisi un autre coup : lequel ?`;
      return paint();
    }
    if (code !== s.move && !s.accept.includes(code)) {
      missed = true;
      message = `${fr(sanOf(s.fen, code))} : ce n'est pas ${item().asked || (isGame() ? "le coup attendu" : "la solution")}. Regarde encore.`;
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
    item().seen?.(!missed);
    if (!isGame()) results.push(!missed);
    phase = "done";
    paint();
  }

  function paint() {
    draw();
    save({ k, step, missed, message, variant, phase, results });
    const it = item();
    const done = phase === "done";
    $("#count").textContent = isGame() ? it.title || "" : `Exercice ${k + 1} sur ${items.length}`;
    $("#bar").style.width = `${100 * (isGame() ? step / it.steps.length : (k + (done ? 1 : 0)) / items.length)}%`;
    const table = compared().length ? compareTable(compared(), item().who) : "";
    let html = '<p class="muted">…</p>';
    if (phase === "ask") {
      const { fen, label, choices } = now();
      const turn = fen.split(" ")[1] === "w" ? "Aux blancs de jouer." : "Aux noirs de jouer.";
      html = `<div class="big">${esc(label ? `Joue ${label}` : it.prompt)}</div><p class="muted">${esc(it.sub ?? turn)}</p>
${message ? `<p class="no">${esc(message)}</p>` : ""}${choices ? `<div class="stack${choices.every((c) => c.length < 9) ? " two" : ""}">${choices.map((c, i) => `<button class="btn" data-choice="${i}">${esc(c)}</button>`).join("")}</div>` : ""}<div class="row"><button class="btn" id="show">${now().legal ? "Montrer le coup" : "Montrer la réponse"}</button></div>`;
    } else if (phase === "note") {
      html = `<p>${esc(message)}</p>${table}<div class="row"><button class="btn main" id="go">Continuer</button></div>`;
    } else if (done) {
      const good = results.at(-1);
      const verdict = `<div class="big ${good ? "ok" : "no"}">${good ? "Trouvé du premier coup" : "À retenir"}</div>`;
      html = `${isGame() ? "" : verdict}<p>${esc(it.explain)}</p>${table}${it.line ? `<p class="muted">${esc(it.line)}</p>` : ""}
<div class="row"><button class="btn main" id="next">${k + 1 < items.length ? "Exercice suivant" : last}</button></div>`;
    }
    $("#panel").innerHTML = html;
    on("show", () => {
      missed = true;
      const { square, expected, move } = now();
      if (square || expected) choose(square || expected, square || expected);
      else answer(move);
    });
    for (const b of document.querySelectorAll("[data-choice]")) {
      b.onclick = () => choose(now().choices[+b.dataset.choice], now().expected);
    }
    on("go", () => {
      message = "";
      advance();
    });
    on("next", () => (k + 1 < items.length ? start(k + 1) : finished(results.filter(Boolean).length, results.length)));
  }

  if (resume) restore(resume);
  else start(0);
}
