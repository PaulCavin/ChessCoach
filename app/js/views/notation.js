// Cours de notation et entraînement (D-022).
import { asset, content } from "../app.js";
import * as db from "../db.js";
import { drill, toItem } from "../notation.js";
import { notationKey, notationStates } from "../path.js";
import { $, esc, on, top } from "../ui.js";
import { record, RUNNER, runItems } from "./lesson.js";

const DRILLS = {
  play: { name: "Jouer le coup annoncé", text: "On t'écrit « Cbd6 », tu le joues.", count: 10 },
  name: { name: "Nommer le coup", text: "Une flèche montre un coup, tu choisis son nom.", count: 10 },
  square: { name: "Trouver la case", text: "Coordonnées cachées, des deux côtés de l'échiquier.", count: 20 },
};

const course = () => asset("generated/notation.json");

export async function notation() {
  const [data, lessons, runs] = await Promise.all([content(), course(), db.all("runs")]);
  const states = notationStates(lessons, data.mastery, runs);
  const now = Date.now();
  const rows = lessons.map((x) => {
    const s = states.get(notationKey(x.id));
    const label = !s.card ? "" : s.card.due <= now ? "à revoir" : s.mastered ? "acquise" : "à refaire";
    return `<li><a href="#/notation/${x.id}"><span class="st ${s.mastered ? "done" : s.card ? "part" : ""}">${s.mastered ? "✓" : ""}</span><span>${esc(x.title)}</span><small>${label}</small></a></li>`;
  });
  const drills = Object.entries(DRILLS).map(([kind, d]) => {
    const last = runs.findLast((r) => r.lesson === notationKey(`drill/${kind}`));
    const score = last ? `${last.correct}/${last.total}${last.seconds ? `<br>${seconds(last.seconds)} par coup` : ""}` : "";
    return `<li><a href="#/notation/drill/${kind}"><span><b>${d.name}</b><br><span class="muted">${d.text}</span></span><small>${score}</small></a></li>`;
  });
  return {
    html: `${top("Lire les coups", "#/")}
<p class="muted">Fa7, Cbd6, exd8=D+ : savoir lire et jouer un coup écrit, puis suivre une ligne ou un livre.</p>
<div class="card"><b>Le cours</b><ul class="list">${rows.join("")}</ul></div>
<div class="card"><b>S'entraîner</b><p class="muted">Des coups tirés au hasard dans de vraies positions. Le but est de répondre sans hésiter.</p><ul class="list">${drills.join("")}</ul></div>`,
  };
}

const seconds = (s) => `${s.toFixed(1).replace(".", ",")} s`;

function screen({ title, intro, button, items, key, mastery, timed }) {
  return {
    html: `${top(title, "#/notation")}
<div id="intro"><div class="card">${intro}<div class="row"><button class="btn main" id="start">${button}</button></div></div></div>
<div id="work" hidden>${RUNNER}</div>
<div id="end" class="card" hidden><div class="big" id="score"></div><p id="verdict"></p><p class="muted" id="saved"></p>
<div class="row"><a class="btn main" href="#/notation">Retour au cours</a><button class="btn" id="again">Refaire</button></div></div>`,
    ready(alive) {
      const begin = () => {
        $("#intro").hidden = $("#end").hidden = true;
        $("#work").hidden = false;
        // Un nouvel échiquier à chaque passage : les écouteurs du passage précédent partent avec l'ancien.
        $("#work").innerHTML = RUNNER;
        let spent = 0;
        let since = Date.now();
        const clocked = items().map((x) => ({ ...x, seen: () => (spent += Date.now() - since), begin: () => (since = Date.now()) }));
        runItems({
          items: clocked,
          alive,
          finish: async (correct, total) => {
            $("#work").hidden = true;
            $("#end").hidden = false;
            const each = timed ? spent / 1000 / total : null;
            $("#score").textContent = `${correct} sur ${total} du premier coup`;
            $("#verdict").textContent = `${timed ? `${seconds(each)} par réponse. ` : ""}${correct / total >= mastery ? "C'est acquis." : "À reprendre bientôt."}`;
            const saved = await record(key, correct, total, mastery, timed ? { seconds: each } : {});
            if (alive()) $("#saved").textContent = saved;
          },
        });
      };
      on("start", begin);
      on("again", begin);
    },
  };
}

export async function notationLesson(id) {
  const [{ mastery }, lessons] = await Promise.all([content(), course()]);
  const x = lessons.find((l) => l.id === id);
  if (!x) throw new Error("cette leçon n'existe pas");
  return screen({
    title: x.title,
    intro: `${x.idea.map((p) => `<p>${esc(p)}</p>`).join("")}${x.source ? `<p class="muted">${esc(x.source)}</p>` : ""}`,
    button: "Commencer",
    items: () => x.items.map((item) => toItem(item)),
    key: notationKey(x.id),
    mastery,
  });
}

export async function notationDrill(kind) {
  const [{ mastery }, puzzles] = await Promise.all([content(), asset("data/puzzles.json")]);
  const d = DRILLS[kind];
  if (!d) throw new Error("cet entraînement n'existe pas");
  const positions = puzzles.map((p) => p.fen);
  return screen({
    title: d.name,
    intro: `<p>${d.text}</p><p class="muted">${d.count} questions. Le temps est mesuré, sans limite.</p>`,
    button: "C'est parti",
    items: () => drill(kind, positions, d.count),
    key: notationKey(`drill/${kind}`),
    mastery,
    timed: true,
  });
}
