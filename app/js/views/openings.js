// Ouvertures et gambits (D-021) : la ligne, puis ce qu'elle donne en milieu de partie.
import { applyMove, renderBoard, setFlip, lastHl } from "../../generated/board.js";
import { content, currentEstimate, openingsData } from "../app.js";
import { closest } from "../bots.js";
import * as db from "../db.js";
import { openingKey, openingStates } from "../path.js";
import { bookmark, interrupted } from "../resume.js";
import { newGame, unfinished } from "../session.js";
import { $, BOARD, esc, evalText, on, plural, refresh, top } from "../ui.js";
import { PACE, record, RUNNER, runItems } from "./lesson.js";

const points = ({ games, wins, draws }) => Math.round((100 * (wins + draws / 2)) / games);

const PAGES = {
  openings: {
    title: "Ouvertures",
    text: "La suite de coups, puis tes avantages et tes plans en milieu de partie. Choisis-en une par couleur et garde-la un moment : comprendre un plan vaut mieux que réciter dix lignes.",
  },
  gambits: {
    title: "Gambits",
    text: "Tu donnes un pion pour jouer plus vite. Pour chacun : ce que tu gagnes, ce que tu risques, le piège à connaître et la bonne défense quand on le joue contre toi.",
  },
};

export const openings = () => list("openings");
export const gambits = () => list("gambits");

async function list(page) {
  const [data, book, runs, waiting] = await Promise.all([content(), openingsData(), db.all("runs"), interrupted()]);
  const shown = book.openings.filter((o) => o.gambit === (page === "gambits"));
  const states = openingStates(shown, data.mastery, runs);
  const now = Date.now();
  const row = (o) => {
    const s = states.get(openingKey(o.id));
    const label = waiting.some((w) => w.path === `#/openings/${o.id}`) ? "en cours" : !s.card ? "" : s.card.due <= now ? "à revoir" : s.mastered ? "sue" : "à refaire";
    return `<li><a href="#/openings/${o.id}"><span class="st ${s.mastered ? "done" : s.card ? "part" : ""}">${s.mastered ? "✓" : ""}</span>
<span><b>${esc(o.name)}</b><br><span class="muted">${esc(o.summary)}</span></span><small>${label}</small></a></li>`;
  };
  const card = (side, name) =>
    `<div class="card"><b>${name}</b><ul class="list">${shown.filter((o) => o.side === side).map(row).join("")}</ul></div>`;
  const tabs = Object.entries(PAGES)
    .map(([id, p]) => `<a class="btn" href="#/${id}"${id === page ? ' aria-current="page"' : ""}>${p.title}</a>`)
    .join("");
  const table = [...shown]
    .sort((a, b) => points(b.simulated) - points(a.simulated))
    .map((o) => `<tr><td><a href="#/openings/${o.id}">${esc(o.name)}</a><br><span class="muted">${o.side === "white" ? "blancs" : "noirs"}</span></td><td>${evalText(o.eval)}</td><td>${points(o.simulated)} %</td></tr>`)
    .join("");
  return {
    html: `${top(PAGES[page].title)}<div class="switch" role="group" aria-label="Ouvertures ou gambits">${tabs}</div>
<p class="muted">${PAGES[page].text}</p>
${card("white", "Avec les blancs")}${card("black", "Avec les noirs")}
<details class="card"><summary><b>Comparer</b></summary>
<p class="muted">Éval : avis de Stockfish en sortie d'ouverture, de ton point de vue, en pions. Points : ta part des points dans ${shown[0].simulated.games} parties simulées par ligne, entre deux adversaires du coach à ${book.level}, donc à 10 points près.</p>
<table><thead><tr><th>Ligne</th><th>Éval</th><th>Points</th></tr></thead><tbody>${table}</tbody></table></details>`,
  };
}

export async function opening(id) {
  const [data, book, runs] = await Promise.all([content(), openingsData(), db.all("runs")]);
  const o = book.openings.find((x) => x.id === id);
  if (!o) throw new Error("cette ouverture n'existe pas");
  const states = openingStates([o], data.mastery, runs);
  const done = (part) => (states.get(openingKey(o.id, part)).mastered ? ' <span class="ok">✓</span>' : "");
  const place = { title: o.name, path: `#/openings/${o.id}` };
  const marks = new Map([["ex", await bookmark(openingKey(o.id, "ex"), { ...place, items: o.exercises })]]);
  for (const [i, line] of o.lines.entries()) marks.set(i || "", await bookmark(openingKey(o.id, i || ""), { ...place, items: [line] }));
  const game = unfinished(await db.all("games"), { opening: o.id });
  /** Bouton d'exercice, doublé d'un nouveau départ s'il est en cours. */
  const ask = (part, attribute, text) => {
    const { state } = marks.get(part);
    if (!state) return `<button class="btn" ${attribute}>${text}</button>`;
    return `<button class="btn main" ${attribute} data-resume>Reprendre (${state.where})</button><button class="btn" ${attribute}>Recommencer du début</button>`;
  };
  const lineButtons = (i) => `<div class="row"><button class="btn${i ? "" : " main"}" data-show="${i}">Voir la ligne commentée</button>
${ask(i || "", `data-ask="${i}"`, `${i ? "La jouer" : "La jouer de mémoire"}${done(i || "")}`)}</div>`;
  const list = (items, cls) => `<ul class="points ${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const { games, wins, draws } = o.simulated;
  const extra = o.lines
    .slice(1)
    .map((l, i) => `<div class="card"><b>${esc(l.title)}</b><p class="muted">Tu joues les ${l.flip ? "noirs" : "blancs"}. Stockfish à la fin : ${evalText(o.ends[i + 1])} pour toi.</p>${lineButtons(i + 1)}</div>`)
    .join("");
  return {
    html: `${top(o.name, o.gambit ? "#/gambits" : "#/openings")}
<div id="intro">
<div class="card">${o.idea.map((p) => `<p>${esc(p)}</p>`).join("")}<p class="muted">${esc(o.suits)}</p>${lineButtons(0)}</div>
<div class="card"><div class="big">Une fois en milieu de partie</div>
<p class="muted">La position après la ligne. Tu as les ${o.side === "white" ? "blancs" : "noirs"}, c'est à toi de jouer.</p>
<div style="margin-top:12px">${BOARD}</div><div id="plan" aria-live="polite"></div>
<p><b>Tes avantages</b></p>${list(o.pros, "plus")}<p><b>Ce que tu acceptes</b></p>${list(o.cons, "minus")}
<p><b>Tes plans</b></p><div class="stack">${o.plans.map((p, i) => `<button class="btn" data-plan="${i}">${esc(p.title)}</button>`).join("")}</div>
<div class="row"><button class="btn main" id="play">${game ? "Reprendre la partie contre le coach" : "Jouer la suite contre le coach"}</button></div></div>
<details class="card"><summary><b>En chiffres</b></summary>
<table><thead><tr><th></th><th>Toi</th><th>L'autre</th></tr></thead><tbody>${o.compare.map(([label, a, b]) => `<tr><td>${esc(label)}</td><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody></table>
<p>Stockfish : <b>${evalText(o.eval)}</b> <span class="muted">(en pions, de ton point de vue)</span></p>
<p>À ${book.level} contre ${book.level} : <b>${points(o.simulated)} % des points</b> <span class="muted">(${wins} gagnées, ${draws} nulles sur ${games} parties simulées entre adversaires du coach, donc à 10 points près)</span></p></details>
${extra}
${o.exercises.length ? `<div class="card"><b>Occasions typiques${done("ex")}</b><p class="muted">Des positions nées de cette ouverture, où un seul coup convient.</p><div class="row">${ask("ex", "data-drill", `Commencer (${plural(o.exercises.length, "exercice")})`)}</div></div>` : ""}</div>
<div id="work" hidden></div>
<div id="end" class="card" hidden><div class="big" id="score"></div><p id="verdict"></p><p class="muted" id="saved"></p>
<div class="row"><button class="btn main" id="back">Retour à l'ouverture</button><button class="btn" id="again">Recommencer</button></div></div>`,
    ready: (alive) => wire(o, data, { marks, game, alive }),
  };
}

function wire(o, data, { marks, game, alive }) {
  const middle = $("#intro .boardwrap");
  let token = 0; // une nouvelle démonstration arrête la précédente
  const paint = (fen, move) => {
    setFlip(o.side === "black");
    middle.querySelector("#bsq").innerHTML = renderBoard(fen, lastHl({ hl: [] }, move));
  };

  function demo(plan) {
    const mine = ++token;
    let fen = o.fen;
    paint(fen);
    middle.scrollIntoView({ block: "center", behavior: "smooth" });
    $("#plan").innerHTML = `<p><b>${esc(plan.title)}</b><br>${esc(plan.text)}</p><p class="muted">${esc(plan.line)}</p>`;
    plan.moves.forEach((code, i) =>
      setTimeout(
        () => {
          if (mine !== token || !alive() || $("#intro").hidden) return;
          fen = applyMove(fen, code);
          paint(fen, code);
        },
        PACE * (i + 0.5),
      ),
    );
  }

  /** Ouvre une ligne ou les exercices à la place de la page. */
  function work(items, { show = false, part, resume = null }) {
    const mark = marks.get(part);
    token++;
    middle.remove(); // un seul échiquier à la fois dans la page
    $("#intro").hidden = true;
    $("#end").hidden = true;
    $("#work").innerHTML = RUNNER;
    $("#work").hidden = false;
    const again = () => work(items, { show, part });
    runItems({
      items,
      show,
      resume,
      save: show ? undefined : (state) => mark.save(items, state),
      last: show ? "J'ai compris" : "Terminer",
      alive,
      finish: async (correct, total) => {
        $("#work").hidden = true;
        $("#work").innerHTML = "";
        $("#end").hidden = false;
        on("back", home);
        on("again", again);
        if (show) {
          $("#score").textContent = "Ligne parcourue";
          $("#verdict").textContent = "Maintenant, joue-la toi-même : c'est là qu'on la retient.";
          $("#saved").textContent = "";
          $("#again").textContent = "La jouer";
          on("again", () => work(items, { part }));
          return;
        }
        $("#again").textContent = "Recommencer";
        $("#score").textContent = `${correct} sur ${total} du premier coup`;
        $("#verdict").textContent = correct / total >= data.mastery ? "C'est acquis." : "À reprendre bientôt.";
        const saved = await record(openingKey(o.id, part), correct, total, data.mastery);
        mark.clear();
        if (alive()) $("#saved").textContent = saved;
      },
    });
  }

  const home = refresh;
  const resumed = (button, part) => ("resume" in button.dataset ? marks.get(part).state : null);
  for (const b of document.querySelectorAll("[data-show]")) {
    b.onclick = () => work([o.lines[+b.dataset.show]], { show: true, part: +b.dataset.show || "" });
  }
  for (const b of document.querySelectorAll("[data-ask]")) {
    b.onclick = () => work([o.lines[+b.dataset.ask]], { part: +b.dataset.ask || "", resume: resumed(b, +b.dataset.ask || "") });
  }
  for (const b of document.querySelectorAll("[data-plan]")) b.onclick = () => demo(o.plans[+b.dataset.plan]);
  for (const b of document.querySelectorAll("[data-drill]")) {
    b.onclick = () => work(o.exercises, { part: "ex", resume: resumed(b, "ex") });
  }
  on("play", async () => {
    $("#play").disabled = true;
    if (game) {
      location.hash = `#/play/${game.id}`;
      return;
    }
    const bot = closest(data.bots, (await currentEstimate()).elo);
    location.hash = `#/play/${await db.put("games", newGame({ opening: o, bot }))}`;
  });
  paint(o.fen);
}
