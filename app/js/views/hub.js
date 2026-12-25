// Accueil : Elo estimé, quoi faire aujourd'hui, les cinq étapes.
import { asset, chesscomElo, content, currentEstimate, openingsData, states } from "../app.js";
import * as db from "../db.js";
import { nextLesson, notationStates, openingStates, stageFor } from "../path.js";
import { estimateText } from "../rating.js";
import { dueTags, tagStates } from "../training.js";
import { esc, refresh, top } from "../ui.js";

export async function hub() {
  if ((await db.setting("startElo")) === null) return onboarding();
  const [data, est, progress, chesscom, games, mistakes, reviews, runs, book, letters] = await Promise.all([
    content(),
    currentEstimate(),
    states(),
    chesscomElo(),
    db.all("games"),
    db.all("mistakes"),
    db.all("reviews"),
    db.all("runs"),
    openingsData(),
    asset("generated/notation.json"),
  ]);
  const now = Date.now();
  const here = stageFor(data, est.elo);
  const advice = nextLesson(data, progress, est.elo, now);
  const open = games.findLast((g) => g.kind === "assess" && !g.result);
  const due = dueTags(tagStates(mistakes, reviews), now);
  const lesson = advice
    ? `<div class="row"><a class="btn main" href="#/lesson/${advice.lesson.id}">${esc(advice.lesson.title)}</a><span class="muted">${advice.why}</span></div>`
    : '<p class="muted">Toutes les leçons sont faites. Les révisions reviendront à leur date.</p>';
  const review = due.length
    ? `<div class="row"><a class="btn" href="#/train/mistakes">Rejouer mes erreurs</a><span class="muted">${esc(data.tagLabels[due[0].tag].toLowerCase())}</span></div>`
    : "";
  const stale = [...openingStates(book.openings, data.mastery, runs).values()].find((s) => s.card && s.card.due <= now);
  const opening = stale
    ? `<div class="row"><a class="btn" href="#/openings/${stale.lesson.opening.id}">${esc(stale.lesson.opening.name)}</a><span class="muted">ouverture à revoir</span></div>`
    : "";
  const reading = [...notationStates(letters, data.mastery, runs).values()];
  const learned = reading.filter((s) => s.mastered).length;
  // Une leçon commencée ou due d'abord ; au-dessus de 1200, le cours reste accessible sans être poussé.
  const next = reading.find((s) => s.card && s.card.due <= now) || (est.elo < 1200 && reading.find((s) => !s.mastered));
  const course = `<div class="card"><b>Lire les coups</b> <span class="muted">${learned}/${reading.length}</span><p class="muted">Fa7, Cbd6, exd8=D+ : la notation, de la case au livre.</p>
<div class="row">${next ? `<a class="btn main" href="#/notation/${next.lesson.short}">${esc(next.lesson.title)}</a>` : ""}<a class="btn" href="#/notation">Tout le cours</a></div></div>`;
  const play = open
    ? `<a class="btn" href="#/play/${open.id}">Reprendre la partie en cours</a>`
    : `<a class="btn" href="#/play">Jouer une partie qui compte pour l'Elo</a>`;
  return {
    html: `<div class="top"><h1>Mon parcours</h1><a href="#/settings">Réglages</a></div>
<div class="card"><div class="muted">Elo estimé par le jeu</div><div class="elo">${est.elo}</div>
<p class="muted">${estimateText(est)}${chesscom ? ` Dernière cote Chess.com importée : ${chesscom}.` : ""} <a href="#/about">Comment c'est calculé</a></p></div>
<div class="card"><b>Aujourd'hui</b>${lesson}${opening}${review}<div class="row">${play}</div></div>
${course}
${data.stages.map((s) => stageCard(data, progress, s, s === here)).join("")}`,
  };
}

function stageCard(data, progress, stage, mine) {
  const lessons = data.lessons.filter((x) => x.stage === stage.number).map((x) => progress.get(x.id));
  const items = lessons.map(({ lesson, score, mastered }) => {
    const [cls, mark, label] = mastered ? ["done", "✓", "acquise"] : score !== null ? ["part", "", "à refaire"] : ["", "", ""];
    return `<li><a href="#/lesson/${lesson.id}"><span class="st ${cls}">${mark}</span><span>${esc(lesson.title)}</span><small>${label || (lesson.game ? "partie modèle" : "")}</small></a></li>`;
  });
  const done = lessons.filter((x) => x.mastered).length;
  return `<details class="card"${mine ? " open" : ""}><summary><b>${stage.number}. ${esc(stage.title)}</b> <span class="muted">${done}/${lessons.length}${mine ? " · ton étape" : ""}</span></summary>
<p class="muted">${esc(stage.goal)}</p><ul class="list">${items.join("")}</ul></details>`;
}

async function onboarding() {
  const data = await content();
  return {
    html: `${top("Bienvenue")}<div class="card"><div class="big">Où en es-tu ?</div>
<p class="muted">Ce n'est qu'un point de départ : tes parties contre le coach corrigeront l'estimation.</p>
<div class="stack">${data.startLevels.map((l) => `<button class="btn" data-elo="${l.elo}">${esc(l.text)}</button>`).join("")}</div></div>
<p class="muted">Tout reste sur ton téléphone : pas de compte, pas de publicité. Tu as déjà une sauvegarde ? <a href="#/settings">Restaure-la</a>.</p>`,
    ready() {
      for (const b of document.querySelectorAll("[data-elo]")) {
        b.onclick = () => db.setSetting("startElo", +b.dataset.elo).then(refresh);
      }
    },
  };
}
