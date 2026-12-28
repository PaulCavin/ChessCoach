// Cours de stratégie d'après Capablanca (D-023) et d'après Tartakover (D-030).
import { asset, content } from "../app.js";
import * as db from "../db.js";
import { breviaryKey, courseStates, strategyKey } from "../path.js";
import { interrupted } from "../resume.js";
import { esc, top } from "../ui.js";
import { courseScreen } from "./lesson.js";

const COURSES = {
  strategy: {
    title: "Stratégie avec Capablanca",
    text: "Que faire quand il n'y a rien à prendre ? Huit idées, montrées par cinq parties du champion du monde. Conseillé à partir de 1000 environ.",
    of: "de Capablanca",
    key: strategyKey,
  },
  tartakover: {
    title: "Principes avec Tartakover",
    text: "Roquer, frapper en f7, oser un gambit, suivre un plan : sept principes autour du « Bréviaire des échecs », montrés par huit parties. Conseillé à partir de 800 environ.",
    of: "du joueur de la partie",
    key: breviaryKey,
    more: '<div class="card"><b>Mon livre</b><p class="muted">Tu as le livre ? Ajoute tes pages en photos : elles restent sur ce téléphone.</p><div class="row"><a class="btn" href="#/book">Ouvrir mon livre</a></div></div>',
  },
};

const lessonsOf = (path) => asset(`generated/${path}.json`);

async function overview(path) {
  const { title, text, of, key, more = "" } = COURSES[path];
  const [data, lessons, runs, waiting] = await Promise.all([content(), lessonsOf(path), db.all("runs"), interrupted()]);
  const states = courseStates(lessons, key, data.mastery, runs);
  const now = Date.now();
  const rows = lessons.map((x) => {
    const s = states.get(key(x.id));
    const label = waiting.some((w) => w.key === key(x.id)) ? "en cours" : !s.card ? "" : s.card.due <= now ? "à revoir" : s.mastered ? "acquise" : "à refaire";
    return `<li><a href="#/${path}/${x.id}"><span class="st ${s.mastered ? "done" : s.card ? "part" : ""}">${s.mastered ? "✓" : ""}</span><span>${esc(x.title)}</span><small>${label}</small></a></li>`;
  });
  return {
    html: `${top(title, "#/")}
<p class="muted">${text}</p>
<p class="muted">Après chaque coup, tu vois celui ${of} et le meilleur selon Stockfish, avec leur éval en pions, du point de vue ${of}.</p>
<div class="card"><ul class="list" style="margin-top:0">${rows.join("")}</ul></div>${more}
<p class="muted">${esc(lessons[0].source)}</p>`,
  };
}

async function courseLesson(path, id) {
  const [{ mastery }, lessons] = await Promise.all([content(), lessonsOf(path)]);
  const x = lessons.find((l) => l.id === id);
  if (!x) throw new Error("cette leçon n'existe pas");
  return courseScreen({
    title: x.title,
    back: `#/${path}`,
    intro: `${x.idea.map((p) => `<p>${esc(p)}</p>`).join("")}<p><b>À te demander en partie :</b> ${esc(x.habit)}</p>${x.book ? `<p class="muted"><b>Dans le livre :</b> ${esc(x.book)}</p>` : ""}`,
    button: "Commencer",
    items: () => x.items,
    key: COURSES[path].key(x.id),
    mastery,
  });
}

export const strategy = () => overview("strategy");
export const strategyLesson = (id) => courseLesson("strategy", id);
export const breviary = () => overview("tartakover");
export const breviaryLesson = (id) => courseLesson("tartakover", id);
