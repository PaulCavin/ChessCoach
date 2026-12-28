// Accueil : Elo estimé, quoi faire aujourd'hui, les cinq étapes.
import { asset, chesscomElo, content, currentEstimate, openingsData, states } from "../app.js";
import * as db from "../db.js";
import { breviaryKey, courseStates, nextInCourse, nextLesson, notationKey, openingStates, stageFor, strategyKey } from "../path.js";
import { estimateText } from "../rating.js";
import { interrupted } from "../resume.js";
import { dueTags, tagStates } from "../training.js";
import { esc, refresh, top } from "../ui.js";
import { dailyCard, dailyState } from "./daily.js";

export async function hub() {
  if ((await db.setting("startElo")) === null) return onboarding();
  const [data, est, progress, chesscom, games, mistakes, reviews, runs, book, letters, plans, principles, waiting, today] = await Promise.all([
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
    asset("generated/strategy.json"),
    asset("generated/tartakover.json"),
    interrupted(),
    dailyState(Date.now()),
  ]);
  const now = Date.now();
  const here = stageFor(data, est.elo);
  const advice = nextLesson(data, progress, est.elo, now);
  const open = games.findLast((g) => g.kind === "assess" && !g.result);
  const due = dueTags(tagStates(mistakes, reviews), now);
  const [last] = waiting;
  const resume = last
    ? `<div class="row"><a class="btn" href="${esc(last.path)}">Continuer : ${esc(last.title)}</a><span class="muted">${esc(last.where)}</span></div>`
    : "";
  const lesson = advice && last?.key === advice.lesson.id
    ? ""
    : advice
    ? `<div class="row"><a class="btn" href="#/lesson/${advice.lesson.id}">${esc(advice.lesson.title)}</a><span class="muted">${advice.why}</span></div>`
    : '<p class="muted">Toutes les leçons sont faites. Les révisions reviendront à leur date.</p>';
  const review = due.length
    ? `<div class="row"><a class="btn" href="#/train/mistakes">Rejouer mes erreurs</a><span class="muted">${esc(data.tagLabels[due[0].tag].toLowerCase())}</span></div>`
    : "";
  const stale = [...openingStates(book.openings, data.mastery, runs).values()].find((s) => s.card && s.card.due <= now);
  const opening = stale
    ? `<div class="row"><a class="btn" href="#/openings/${stale.lesson.opening.id}">${esc(stale.lesson.opening.name)}</a><span class="muted">ouverture à revoir</span></div>`
    : "";
  // Le cours qui correspond au niveau est mis en avant ; l'autre reste à portée.
  const course = (title, text, path, key, lessons, main) => {
    const all = courseStates(lessons, key, data.mastery, runs);
    const next = nextInCourse(all, now);
    const learned = [...all.values()].filter((s) => s.mastered).length;
    return `<div class="card"><b>${title}</b> <span class="muted">${learned}/${lessons.length}</span><p class="muted">${text}</p>
<div class="row">${next ? `<a class="btn${main ? " main" : ""}" href="#/${path}/${next.lesson.short}">${esc(next.lesson.title)}</a>` : ""}<a class="btn" href="#/${path}" aria-label="Tout le cours : ${title}">Tout le cours</a></div></div>`;
  };
  const reading = course("Lire les coups", "Fa7, Cbd6, exd8=D+ : la notation, de la case au livre.", "notation", notationKey, letters, est.elo < 1000);
  const planning = course("Stratégie avec Capablanca", "Que faire quand il n'y a rien à prendre ?", "strategy", strategyKey, plans, est.elo >= 1000);
  const breviary = course("Principes avec Tartakover", "Roquer, frapper en f7, oser un gambit, suivre un plan.", "tartakover", breviaryKey, principles, false);
  const play = open
    ? `<a class="btn" href="#/play/${open.id}">Reprendre la partie en cours</a>`
    : `<a class="btn" href="#/play">Jouer une partie qui compte pour l'Elo</a>`;
  return {
    html: `<div class="top"><h1>Mon parcours</h1><a href="#/settings">Réglages</a></div>
<div class="card"><div class="muted">Elo estimé par le jeu</div><div class="elo">${est.elo}</div>
<p class="muted">${estimateText(est)}${chesscom ? ` Dernière cote Chess.com importée : ${chesscom}.` : ""} <a href="#/about">Comment c'est calculé</a></p>
<div class="row"><a class="btn" href="#/progress">Mon bilan de progression</a></div></div>
${dailyCard(today)}
<div class="card"><b>Ou choisis toi-même</b>${resume}${lesson}${opening}${review}<div class="row">${play}</div></div>
${est.elo < 1000 ? reading + breviary + planning : planning + breviary + reading}
${data.stages.map((s) => stageCard(data, progress, s, s === here, waiting)).join("")}`,
  };
}

function stageCard(data, progress, stage, mine, waiting) {
  const lessons = data.lessons.filter((x) => x.stage === stage.number).map((x) => progress.get(x.id));
  const items = lessons.map(({ lesson, score, mastered }) => {
    const [cls, mark, label] = mastered ? ["done", "✓", "acquise"] : score !== null ? ["part", "", "à refaire"] : ["", "", ""];
    const open = waiting.some((w) => w.key === lesson.id) && "en cours";
    return `<li><a href="#/lesson/${lesson.id}"><span class="st ${cls}">${mark}</span><span>${esc(lesson.title)}</span><small>${open || label || (lesson.game ? "partie modèle" : "")}</small></a></li>`;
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
