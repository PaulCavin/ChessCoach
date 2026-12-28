// Exercices : tactique hors connexion et positions ratées dans ses propres parties.
import { applyMove, boardInput, lastHl, renderBoard, setFlip, uciSq } from "../../generated/board.js";
import { asset, content, currentEstimate, engine } from "../app.js";
import { toCp } from "../analysis.js";
import { load, uciOf } from "../classify.js";
import * as db from "../db.js";
import { AGAIN, GOOD } from "../fsrs.js";
import { lessonForTag } from "../path.js";
import { legalCodes, REPORT_DEPTH } from "../session.js";
import { dueTags, gradeLoss, nextPuzzle, puzzleLevel, tagStates } from "../training.js";
import { $, BOARD, day, errorCard, esc, fr, on, pawns, plural, refresh, top } from "../ui.js";
import { endgameAdvice } from "./endgames.js";

export const THEMES = {
  free: "Pièce en prise",
  fork: "Fourchette",
  mate: "Mat en 1, 2 ou 3",
  forcing: "Échecs et prises",
  defend: "Trouver la défense",
  endgame: "Finales",
  quiet: "Coup calme",
};

async function mistakeStates() {
  return tagStates(await db.all("mistakes"), await db.all("reviews"));
}

export async function train() {
  const [data, puzzles, tries, tags, finals] = await Promise.all([
    content(),
    asset("data/puzzles.json"),
    db.all("tactics"),
    mistakeStates(),
    endgameAdvice(),
  ]);
  const now = Date.now();
  const due = dueTags(tags, now);
  const rows = tags
    .sort((a, b) => b.items.length - a.items.length)
    .map(({ tag, items, card }) => {
      const when = !card ? "à commencer" : card.due <= now ? "à revoir" : `le ${day(card.due)}`;
      return `<li><a href="#/train/mistakes/${tag}"><span>${esc(data.tagLabels[tag])}</span><small>${plural(items.length, "position")} · ${when}</small></a></li>`;
    });
  const recent = tries.slice(-20);
  const score = recent.length ? ` Sur les ${recent.length} derniers : ${recent.filter((t) => t.ok).length} réussis.` : "";
  const themes = Object.entries(THEMES).map(
    ([id, name]) =>
      `<li><a href="#/train/tactics/${id}"><span>${name}</span><small>${puzzles.filter((p) => p.theme.startsWith(id)).length}</small></a></li>`,
  );
  return {
    html: `${top("Exercices")}
<div class="card"><b>Tactique</b><p class="muted">${plural(puzzles.length, "position")} où un seul coup convient, choisies selon ton niveau.${score}</p>
<div class="row"><a class="btn main" href="#/train/tactics">S'entraîner</a></div>
<details><summary class="muted">Choisir un thème (le thème donne un indice)</summary><ul class="list">${themes.join("")}</ul></details></div>
<div class="card"><b>Finales à jouer</b> <span class="muted">${finals.done}/${finals.book.endgames.length}</span><p class="muted">Gagne ou tiens des positions clés contre Stockfish : mats de base, pions, tours, pièces mineures.</p>
<div class="row">${finals.next ? `<a class="btn main" href="#/endgames/${finals.next.id}">${esc(finals.next.title)}</a>` : ""}<a class="btn" href="#/endgames">Toutes les finales</a></div></div>
<div class="card"><b>Rejouer mes erreurs</b>
${
  rows.length
    ? `<p class="muted">Les positions que tu as ratées dans tes parties.${due.length ? "" : " Rien à revoir aujourd'hui."}</p>
${due.length ? '<div class="row"><a class="btn main" href="#/train/mistakes">Commencer</a></div>' : ""}<ul class="list">${rows.join("")}</ul>`
    : '<p class="muted">Elles viendront du bilan de tes parties. <a href="#/play">Joue contre le coach</a> ou <a href="#/games">importe tes parties Chess.com</a>.</p>'
}</div>`,
  };
}

/** Échiquier où l'on joue un seul coup. `answered(uci)` est appelé une fois. */
function oneMove(fen, answered) {
  const legal = legalCodes(load(fen));
  let open = true;
  let shown = null;
  let arrows = [];
  setFlip(fen.split(" ")[1] === "b");
  const input = boardInput($("svg.board"), { legal: () => (open ? legal : []), fen: () => fen, draw, move });
  function draw() {
    const extra = { ...input.extra(), arrows };
    if (shown) lastHl(extra, shown);
    $("#bsq").innerHTML = renderBoard(shown ? applyMove(fen, shown) : fen, extra);
  }
  function move(code) {
    open = false;
    shown = code;
    input.clear();
    draw();
    answered(code.slice(0, -1));
  }
  draw();
  return {
    /** Montre la position de départ avec le bon coup, et le coup joué s'il était différent. */
    solution(best, played = null) {
      open = false;
      shown = null;
      const arrow = (uci, color, name) => [...uciSq(uci.slice(0, 2)), ...uciSq(uci.slice(2, 4)), color, name];
      arrows = [arrow(best, "#3ca63c", "green")];
      if (played && played !== best) arrows.unshift(arrow(played, "#e5533d", "red"));
      input.clear();
      draw();
    },
  };
}

const sanOfUci = (fen, uci) => fr(load(fen).move(uci).san);
const turnText = (fen) => (fen.split(" ")[1] === "w" ? "Aux blancs de jouer." : "Aux noirs de jouer.");

// --- tactique ---------------------------------------------------------------------------------------------------

export async function tactics(theme = null) {
  if (theme && !THEMES[theme]) throw new Error("ce thème n'existe pas");
  const puzzles = await asset("data/puzzles.json");
  return {
    html: `${top(theme ? THEMES[theme] : "Tactique", "#/train")}${BOARD}<div class="card panel" id="panel" aria-live="polite"></div>`,
    ready(alive) {
      const next = async () => {
        const [est, tries] = await Promise.all([currentEstimate(), db.all("tactics")]);
        if (alive()) ask(nextPuzzle(puzzles, tries, { theme, level: puzzleLevel(est.elo), now: Date.now() }));
      };
      const save = (p, ok) => db.put("tactics", { puzzle: p.id, ok, ts: Date.now() });
      const ask = (p) => askPuzzle(p, { alive, next, themed: Boolean(theme), save: (ok) => save(p, ok) });
      next();
    },
  };
}

/**
 * Pose un exercice dans l'échiquier et le panneau de la page. `save(ok)` enregistre la réponse, `next` passe à la suite.
 * `themed` : le joueur connaît déjà le thème.
 */
export function askPuzzle(p, { alive, next, save, themed = false, label = "Suivant", lead = "Trouve le meilleur coup" }) {
  const finish = async (ok, played) => {
    const line = `<p class="muted">${esc(p.line)}</p>`;
    const title = ok ? "Bien vu" : "À retenir";
    const wrong = ok || !played ? "" : `<p>${esc(sanOfUci(p.fen, played))} n'était pas le bon coup.</p>`;
    if (!ok) view.solution(p.best, played);
    $("#panel").innerHTML = `<div class="big ${ok ? "ok" : "no"}">${title}</div>${wrong}<p>La solution : <b>${esc(sanOfUci(p.fen, p.best))}</b>. ${themed ? "" : `Thème : ${themeName(p.theme)}.`}</p>${line}
<div class="row"><button class="btn main" id="next">${label}</button></div>`;
    on("next", next);
    try {
      await save(ok);
    } catch (error) {
      if (alive()) $("#panel").insertAdjacentHTML("beforeend", errorCard(`Réponse non enregistrée : ${error.message}`));
    }
  };
  const view = oneMove(p.fen, (uci) => finish(uci === p.best, uci));
  $("#panel").innerHTML = `<div class="big">${lead}</div><p class="muted">${turnText(p.fen)}</p>
<div class="row"><button class="btn" id="show">Voir la solution</button></div>`;
  on("show", () => finish(false, null));
}

const themeName = (theme) => (theme.startsWith("mate") ? `mat en ${theme.at(-1)}` : THEMES[theme].toLowerCase());

// --- ses propres erreurs ----------------------------------------------------------------------------------------

export async function mistakes(tag = null) {
  const data = await content();
  const tags = await mistakeStates();
  const state = tag ? tags.find((s) => s.tag === tag) : dueTags(tags, Date.now())[0];
  if (!state) {
    return {
      html: `${top("Rejouer mes erreurs", "#/train")}<div class="card"><p>Rien à revoir pour l'instant.</p>
<p class="muted">Les erreurs de tes prochaines parties arriveront ici.</p><div class="row"><a class="btn main" href="#/play">Jouer une partie</a></div></div>`,
    };
  }
  const [m] = state.items;
  const est = await currentEstimate();
  const lesson = lessonForTag(data, state.tag, est.elo);
  return {
    html: `${top("Rejouer mes erreurs", "#/train")}${BOARD}<div class="card panel" id="panel" aria-live="polite"></div>
${mistakeSource(m)}`,
    ready: (alive) => askMistake(m, { data, lesson, alive, next: refresh, save: (grade) => saveReview(m, grade) }),
  };
}

export const saveReview = (m, grade) => db.put("reviews", { tag: m.tag, mistake: m.id, grade, ts: Date.now() });
export const mistakeSource = (m) => `<p class="muted">Partie ${esc(m.label)}, coup ${m.number}, ${day(m.ts)}.</p>`;

/** Fait rejouer une position ratée dans l'échiquier et le panneau de la page. `save(note)` enregistre la réponse. */
export function askMistake(m, { data, lesson, alive, next, save, label = "Position suivante", lead = "Tu t'es trompé ici" }) {
  const view = oneMove(m.fen, answer);
  const panel = $("#panel");
  panel.innerHTML = `<div class="big">${lead}</div><p>Que joues-tu cette fois ?</p><p class="muted">${turnText(m.fen)}</p>
<div class="row"><button class="btn" id="show">Voir la solution</button></div>`;
  on("show", () => finish(AGAIN, null, ""));

  async function answer(uci) {
    if (uci === m.best) return finish(GOOD, uci, "C'est le coup préféré de Stockfish.");
    if (uci === m.played) return finish(AGAIN, uci, "C'est le coup que tu avais joué dans la partie.");
    panel.innerHTML = '<p class="muted">Stockfish regarde ton coup…</p>';
    try {
      const loss = await lossOf(m, uci);
      const text = `Ton coup cède ${pawns(loss)} pion${loss >= 200 ? "s" : ""} par rapport au meilleur.`;
      if (alive()) finish(gradeLoss(loss), uci, loss < 50 ? "Ton coup est aussi bon, ou presque." : text);
    } catch (error) {
      if (!alive()) return;
      panel.innerHTML = errorCard(error.message, true);
      on("retry", () => answer(uci));
    }
  }

  async function finish(grade, uci, text) {
    const [cls, title] = grade === GOOD ? ["ok", "Corrigé"] : grade === AGAIN ? ["no", "Pas encore"] : ["", "Mieux, pas idéal"];
    view.solution(m.best, uci);
    panel.innerHTML = `<div class="big ${cls}">${title}</div>${text ? `<p>${text}</p>` : ""}
<p>Meilleur coup : <b class="ok">${esc(fr(m.bestSan))}</b>. Dans la partie : <b class="no">${esc(fr(m.san))}</b>.</p>
<p class="muted">${esc(data.tagLabels[m.tag])}${lesson ? ` : <a href="#/lesson/${lesson.id}">revoir « ${esc(lesson.title)} »</a>` : ""}</p>
<div class="row"><button class="btn main" id="next">${label}</button></div><div id="save"></div>`;
    on("next", next);
    try {
      await save(grade);
    } catch (error) {
      if (alive()) $("#save").innerHTML = errorCard(`Réponse non enregistrée : ${error.message}`);
    }
  }
}

/** Perte d'un autre coup que celui de la partie, à la même profondeur que le bilan. */
async function lossOf(m, uci) {
  const board = load(m.fen);
  const sign = board.turn() === "w" ? 1 : -1;
  const move = board.moves({ verbose: true }).find((x) => uciOf(x) === uci);
  const after = sign * toCp(await engine.evaluate(move.after, REPORT_DEPTH));
  return Math.max(0, m.before - after);
}
