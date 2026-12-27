// Cours de stratégie d'après Capablanca (D-023).
import { asset, content } from "../app.js";
import * as db from "../db.js";
import { courseStates, strategyKey } from "../path.js";
import { interrupted } from "../resume.js";
import { esc, top } from "../ui.js";
import { courseScreen } from "./lesson.js";

const course = () => asset("generated/strategy.json");

export async function strategy() {
  const [data, lessons, runs, waiting] = await Promise.all([content(), course(), db.all("runs"), interrupted()]);
  const states = courseStates(lessons, strategyKey, data.mastery, runs);
  const now = Date.now();
  const rows = lessons.map((x) => {
    const s = states.get(strategyKey(x.id));
    const label = waiting.some((w) => w.key === strategyKey(x.id)) ? "en cours" : !s.card ? "" : s.card.due <= now ? "à revoir" : s.mastered ? "acquise" : "à refaire";
    return `<li><a href="#/strategy/${x.id}"><span class="st ${s.mastered ? "done" : s.card ? "part" : ""}">${s.mastered ? "✓" : ""}</span><span>${esc(x.title)}</span><small>${label}</small></a></li>`;
  });
  return {
    html: `${top("Stratégie avec Capablanca", "#/")}
<p class="muted">Que faire quand il n'y a rien à prendre ? Huit idées, montrées par cinq parties du champion du monde. Conseillé à partir de 1000 environ.</p>
<p class="muted">Après chaque coup, tu vois celui de Capablanca et le meilleur selon Stockfish, avec leur éval en pions, du point de vue de Capablanca.</p>
<div class="card"><ul class="list" style="margin-top:0">${rows.join("")}</ul></div>
<p class="muted">${esc(lessons[0].source)}</p>`,
  };
}

export async function strategyLesson(id) {
  const [{ mastery }, lessons] = await Promise.all([content(), course()]);
  const x = lessons.find((l) => l.id === id);
  if (!x) throw new Error("cette leçon n'existe pas");
  return courseScreen({
    title: x.title,
    back: "#/strategy",
    intro: `${x.idea.map((p) => `<p>${esc(p)}</p>`).join("")}<p><b>À te demander en partie :</b> ${esc(x.habit)}</p>`,
    button: "Commencer",
    items: () => x.items,
    key: strategyKey(x.id),
    mastery,
  });
}
