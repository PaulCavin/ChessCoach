// Finales à jouer contre le coach (D-029) : la liste, puis la méthode et le départ de chacune.
import { renderBoard, setFlip } from "../../generated/board.js";
import { asset, content, currentEstimate } from "../app.js";
import * as db from "../db.js";
import { asSparring, endgameStates, nextEndgame, nextFen, record } from "../endgames.js";
import { newGame, unfinished } from "../session.js";
import { $, BOARD, day, errorCard, esc, on, plural, top } from "../ui.js";

export const endgamesData = () => asset("generated/endgames.json");

export const goalText = (e) => (e.goal === "win" ? "Gagne cette position." : `Tiens la nulle, ${e.hold} coups au plus.`);

/** Finale conseillée et avancée, aussi pour l'écran des exercices. */
export async function endgameAdvice() {
  const [data, book, est, games] = await Promise.all([content(), endgamesData(), currentEstimate(), db.all("games")]);
  const states = endgameStates(book.endgames, data.mastery, games);
  const now = Date.now();
  const next = nextEndgame(states, est.elo, now);
  return { book, games, states, now, next: next?.lesson || null, done: [...states.values()].filter((s) => s.mastered).length };
}

export async function endgames() {
  const { book, games, states, now, next, done } = await endgameAdvice();
  const row = (e) => {
    const s = states.get(e.id);
    const label = unfinished(games, { sparring: e.id })
      ? "en cours"
      : !s.card
        ? e.low ? `dès ${e.low}` : ""
        : s.card.due <= now ? "à revoir" : s.mastered ? "acquise" : "à refaire";
    return `<li><a href="#/endgames/${e.id}"><span class="st ${s.mastered ? "done" : s.card ? "part" : ""}">${s.mastered ? "✓" : ""}</span>
<span>${esc(e.title)}<br><span class="muted">${e.goal === "win" ? "à gagner" : "à tenir"}</span></span><small>${label}</small></a></li>`;
  };
  const family = (f) => {
    const list = book.endgames.filter((e) => e.family === f.id);
    return `<div class="card"><b>${esc(f.title)}</b><ul class="list">${list.map(row).join("")}</ul></div>`;
  };
  return {
    html: `${top("Finales à jouer", "#/train", "Exercices")}
<p class="muted">Des positions à gagner ou à tenir contre Stockfish. Si un coup laisse échapper le résultat, le coach t'arrête tout de suite et tu peux le reprendre. Rien ne compte pour l'Elo.</p>
${next ? `<div class="card"><b>Pour toi maintenant</b> <span class="muted">${done}/${book.endgames.length} acquises</span><div class="row"><a class="btn main" href="#/endgames/${next.id}">${esc(next.title)}</a></div></div>` : `<div class="card"><b>Tout est acquis.</b><p class="muted">Les révisions reviendront à leur date.</p></div>`}
${book.families.map(family).join("")}`,
  };
}

export async function endgame(id) {
  const [data, book, games] = await Promise.all([content(), endgamesData(), db.all("games")]);
  const e = book.endgames.find((x) => x.id === id);
  if (!e) throw new Error("cette finale n'existe pas");
  const state = endgameStates([e], data.mastery, games).get(id);
  const open = unfinished(games, { sparring: id });
  const best = record(id, games);
  const fen = nextFen(e, games);
  const past = [
    state.card && (state.mastered ? "Acquise." : "Pas encore acquise."),
    state.card && `Prochaine révision le ${day(state.card.due)}.`,
    best && e.goal === "win" && `Ton record : ${plural(best, "coup")}.`,
  ].filter(Boolean);
  return {
    html: `${top(e.title, "#/endgames", "Finales")}
<div class="card" style="margin-bottom:12px"><b>${goalText(e)}</b> ${esc(e.brief)}
<div class="row">${open ? `<a class="btn main" href="#/play/${open.id}">Reprendre la partie</a>` : ""}<button class="btn${open ? "" : " main"}" id="start">${open ? "Nouvelle position" : "Jouer"}</button></div><div id="err"></div></div>
${BOARD}
<div class="card"><b>La méthode</b><ol class="steps">${e.method.map((m) => `<li>${esc(m)}</li>`).join("")}</ol></div>
<p class="muted">${past.length ? `${past.join(" ")} ` : ""}${plural(e.fens.length, "position")}, et leur image en miroir : elles changent à chaque essai.</p>`,
    ready() {
      setFlip(fen.split(" ")[1] === "b");
      $("#bsq").innerHTML = renderBoard(fen, {});
      on("start", async () => {
        $("#start").disabled = true;
        try {
          location.hash = `#/play/${await startEndgame(e, games)}`;
        } catch (error) {
          $("#start").disabled = false;
          $("#err").innerHTML = errorCard(error.message);
        }
      });
    },
  };
}

/** Enregistre une nouvelle partie sur la position suivante -> son identifiant. */
export const startEndgame = (e, games) => db.put("games", { ...newGame({ sparring: asSparring(e, games) }), endgame: true });
