// Partie contre le coach : choix de l'adversaire, jeu, bilan (D-019).
import { boardInput, getFlip, lastHl, renderBoard, setFlip, uciSq } from "../../generated/board.js";
import { content, currentEstimate, engine, openingsData, ratedGames } from "../app.js";
import { closest } from "../bots.js";
import * as db from "../db.js";
import { endgameReply, findSlip, giveUp, missedWin, record, retake, settled, win } from "../endgames.js";
import { estimateText } from "../rating.js";
import { boardOf, legalCodes, myTurn, newGame, opponentName, push, reply, resign } from "../session.js";
import { $, BOARD, day, errorCard, esc, fr, on, plural, RESULT, top } from "../ui.js";
import { endgamesData, goalText, startEndgame } from "./endgames.js";
import { showReport } from "./report.js";

export async function setup() {
  const [data, est, past, all] = await Promise.all([content(), currentEstimate(), ratedGames(), db.all("games")]);
  const pick = closest(data.bots, est.elo);
  const open = all.findLast((g) => g.kind === "assess" && !g.result);
  const options = data.bots.map(
    (b) => `<option value="${b.elo}"${b === pick ? " selected" : ""}>${esc(b.name)} · ${b.elo}${b === pick ? " (conseillé)" : ""}</option>`,
  );
  const styles = data.styles.map((s) => `<option value="${s.id}">${esc(s.name)} · ${s.elo}</option>`);
  const history = past
    .slice(-10)
    .reverse()
    .map((g) => `<li><a href="#/play/${g.id}"><span>${RESULT[g.result]} contre ${esc(opponentName(g, data))}</span><small>${day(g.finished)}</small></a></li>`);
  return {
    html: `${top("Jouer pour l'Elo")}
${open ? `<div class="card"><b>Une partie est en cours.</b><div class="row"><a class="btn main" href="#/play/${open.id}">Reprendre la partie</a></div></div>` : ""}
<div class="card"><p>Pas de pendule et pas de retour en arrière : joue comme en vraie partie. L'adversaire conseillé est celui qui renseigne le mieux ton niveau.</p>
<label>Adversaire<select id="opp"><optgroup label="Jeu classique">${options.join("")}</optgroup><optgroup label="Ouvertures originales">${styles.join("")}</optgroup></select></label>
<p class="muted" id="brief" hidden></p>
<label>Ta couleur<select id="color"><option value="">Au hasard</option><option value="white">Blancs</option><option value="black">Noirs</option></select></label>
<div class="row"><button class="btn ${open ? "" : "main"}" id="go">Commencer</button></div><div id="err"></div></div>
<p class="muted">Elo estimé : <b>${est.elo}</b>. ${estimateText(est)} <a href="#/about">Comment c'est calculé</a></p>
${history.length ? `<div class="card"><b>Dernières parties</b><ul class="list">${history.join("")}</ul></div>` : ""}`,
    ready() {
      const style = () => data.styles.find((s) => s.id === $("#opp").value);
      $("#opp").onchange = () => {
        $("#brief").hidden = !style();
        $("#brief").textContent = style()?.brief || "";
      };
      on("go", async () => {
        const bot = style() || data.bots.find((b) => b.elo === +$("#opp").value);
        const color = $("#color").value || (Math.random() < 0.5 ? "white" : "black");
        $("#go").disabled = true;
        try {
          location.hash = `#/play/${await db.put("games", newGame({ bot, color }))}`;
        } catch (error) {
          $("#go").disabled = false;
          $("#err").innerHTML = errorCard(error.message);
        }
      });
    },
  };
}

export async function board(id) {
  const data = await content();
  const game = await db.get("games", +id);
  if (!game) throw new Error("cette partie n'existe pas");
  const endgame = game.sparring ? (await endgamesData()).endgames.find((e) => e.id === game.sparring) : null;
  const drill = endgame || (game.sparring ? data.sparrings[game.sparring] : null);
  const lesson = drill && !game.endgame && data.lessons.find((x) => x.sparrings.includes(drill.id));
  const opening = game.opening && (await openingsData()).openings.find((o) => o.id === game.opening);
  const back = game.endgame ? `#/endgames/${drill.id}` : lesson ? `#/lesson/${lesson.id}` : opening ? `#/openings/${opening.id}` : "#/play";
  const goal = endgame ? goalText(endgame) : drill && (drill.goal === "win" ? "Gagne cette position." : `Tiens la nulle pendant ${drill.hold} coups.`);
  return {
    html: `${top(drill?.title || opening?.name || `Contre ${opponentName(game, data)}`, back, game.endgame ? "Méthode" : drill ? "Leçon" : "Retour")}
${drill ? `<div class="card" style="margin-bottom:12px"><b>${goal}</b> ${esc(drill.brief)}</div>` : ""}${opening ? `<div class="card" style="margin-bottom:12px"><b>À toi d'appliquer un plan.</b> Adversaire à ${game.opponent}, la partie ne compte pas pour l'Elo.${opening.plans.map((p) => `<br><span class="muted">${esc(p.title)}</span>`).join("")}</div>` : ""}${BOARD}
<div class="card panel" aria-live="polite"><div id="panel"></div><div id="report"></div></div>
<div class="row"><button class="btn" id="flip">Retourner l'échiquier</button></div><p class="muted" id="moves"></p>`,
    ready: (alive) => start({ game, data, drill, endgame, opening, back, alive }),
  };
}

function start({ game, data, drill, endgame, opening, back, alive }) {
  let position = boardOf(game);
  let legal = legalCodes(position);
  let busy = false;
  let asking = false;
  let answer = false; // le bon coup est montré après une faute en finale
  let best = null; // record en finale
  let error = "";
  setFlip(game.color === "black");
  const input = boardInput($("svg.board"), {
    legal: () => (busy || game.result || game.slip || !myTurn(game, position) ? [] : legal),
    fen: () => position.fen(),
    draw,
    move: (code) => play(code.slice(0, -1)),
  });

  function draw() {
    if (game.slip && answer) {
      const before = boardOf({ ...game, moves: game.moves.slice(0, game.slip.ply) }).fen();
      const arrow = (uci, color, name) => [...uciSq(uci.slice(0, 2)), ...uciSq(uci.slice(2, 4)), color, name];
      const arrows = [arrow(game.moves[game.slip.ply], "#e5533d", "red"), arrow(game.slip.best, "#3ca63c", "green")];
      $("#bsq").innerHTML = renderBoard(before, { arrows });
      return;
    }
    const extra = input.extra();
    lastHl(extra, game.moves.at(-1));
    $("#bsq").innerHTML = renderBoard(position.fen(), extra);
  }

  /** Chaque coup est enregistré tout de suite : Android peut fermer l'appli à tout moment. */
  async function store(next) {
    await db.put("games", next);
    game = next;
    position = boardOf(game);
    legal = legalCodes(position);
  }

  async function guarded(action) {
    busy = true;
    error = "";
    paint();
    try {
      await action();
    } catch (e) {
      error = e.message;
    }
    busy = false;
    if (!alive()) return;
    if (game.result && endgame) best = record(endgame.id, await db.all("games"));
    if (!alive()) return;
    paint();
    if (game.result && !drill && !error) finishGame();
  }

  async function coachMoves() {
    if (game.result || game.slip || myTurn(game, position)) return;
    if (endgame && game.moves.length) {
      const slip = await findSlip(engine, game, endgame.goal);
      if (!alive() || game.result) return;
      if (slip) return store({ ...game, slip });
    }
    const uci = endgame ? await endgameReply(engine, game, endgame.goal) : await reply(engine, game, data);
    if (!alive() || game.result) return; // écran quitté (la réponse viendra à la reprise) ou partie abandonnée
    await advance(uci);
    if (!endgame || game.result || game.slip) return;
    const reason = await settled(engine, game, endgame);
    if (reason && alive() && !game.result) await store(win(game, reason));
  }

  /** Joue un coup. En finale, un pat ou une répétition qui gâche le gain se reprend au lieu de finir la partie. */
  async function advance(uci) {
    const next = push(game, uci, drill);
    await store(endgame ? await missedWin(engine, next) : next);
  }

  function play(uci) {
    input.clear();
    guarded(async () => {
      await advance(uci);
      if (!alive()) return;
      paint();
      await coachMoves();
    });
  }

  /** La partie suivante : en finale, une autre position. */
  async function restart() {
    if (game.endgame) return startEndgame(endgame, await db.all("games"));
    return db.put("games", again());
  }

  async function finishGame() {
    const est = await currentEstimate();
    if (!alive()) return;
    if (!opening) $("#elo").innerHTML = `Elo estimé : <b>${est.elo}</b>. <span class="muted">${estimateText(est)}</span>`;
    showReport($("#report"), { store: "games", key: game.id, data, elo: est.elo, alive });
  }

  const again = () =>
    drill ? newGame({ sparring: { ...drill, fen: game.startFen } }) : newGame({ opening, bot: data.bots.find((b) => b.elo === game.opponent) });

  function finished() {
    const won = drill ? game.reason.startsWith("objectif atteint") : game.result === "win";
    const title = drill ? (won ? "Objectif atteint" : "Objectif manqué") : RESULT[game.result];
    const next = drill || opening
      ? `<button class="btn main" id="again">${game.endgame ? "Autre position" : "Recommencer"}</button>`
      : '<a class="btn main" href="#/play">Nouvelle partie</a>';
    return `<div class="big ${won ? "ok" : "no"}">${title}</div><p class="muted">${esc(game.reason.replace(/^objectif [^:]+: /, ""))}</p>
${endgame && won ? `<p>${endgameScore()}</p>` : ""}${drill ? "" : '<p id="elo"></p>'}<div class="row">${next}<a class="btn" href="${drill || opening ? back : "#/"}">${game.endgame ? "La méthode" : drill ? "Retour à la leçon" : opening ? "Retour à l'ouverture" : "Mon parcours"}</a></div>`;
  }

  function endgameScore() {
    const took = `En ${plural(Math.ceil(game.moves.length / 2), "coup")}`;
    if (game.retakes) return `${took}, après avoir repris ${plural(game.retakes, "coup")}. Elle reviendra bientôt, pour la réussir du premier coup.`;
    return `${took}, sans rien laisser échapper.${endgame.goal === "win" && best ? ` Ton record : ${plural(best, "coup")}.` : ""}`;
  }

  /** Un coup a laissé échapper l'objectif : le reprendre, voir la réponse ou s'arrêter. */
  function slipped() {
    const { ply, why } = game.slip;
    const before = boardOf({ ...game, moves: game.moves.slice(0, ply) });
    const right = fr(before.move(game.slip.best).san);
    before.undo();
    const played = fr(before.move(game.moves[ply]).san);
    const wins = endgame.goal === "win";
    const text = why
      ? `La partie serait nulle : ${esc(why)}.`
      : wins ? "Avec une bonne défense, la position est maintenant nulle." : "La position est maintenant perdue.";
    return `<div class="big no">${esc(played)} laisse échapper ${wins ? "le gain" : "la nulle"}</div><p>${answer ? `Il fallait jouer <b class="ok">${esc(right)}</b>.` : text}</p>
${error ? errorCard(error) : ""}<div class="row"><button class="btn main" id="retake">Reprendre ce coup</button>${answer ? "" : '<button class="btn" id="answer">Voir le bon coup</button>'}<button class="btn" id="stop">Arrêter là</button></div>`;
  }

  function playing() {
    if (game.slip) return slipped();
    if (asking) {
      return `<div class="big">Abandonner la partie ?</div><p class="muted">${drill || opening ? "Tu pourras la recommencer." : "Elle comptera comme une défaite."}</p>
<div class="row"><button class="btn" id="yes">Abandonner</button><button class="btn main" id="no">Continuer</button></div>`;
    }
    const mine = myTurn(game, position);
    return `<div class="big">${mine ? "À toi de jouer" : busy ? "Le coach réfléchit…" : "Au coach de jouer"}</div>
${position.isCheck() && mine ? '<p class="no">Échec !</p>' : ""}${error ? errorCard(error, true) : ""}
<div class="row"><button class="btn" id="resign">Abandonner</button></div>`;
  }

  function paint() {
    draw();
    $("#panel").innerHTML = game.result ? finished() : playing();
    $("#moves").textContent = notation(game);
    const ask = (value) => () => {
      asking = value;
      paint();
    };
    on("answer", () => {
      answer = true;
      paint();
    });
    on("retake", () => {
      answer = false;
      guarded(() => store(retake(game)));
    });
    on("stop", () => {
      answer = false;
      guarded(() => store(giveUp(game, endgame.goal)));
    });
    on("retry", () => guarded(coachMoves));
    on("resign", ask(true));
    on("no", ask(false));
    on("yes", () => {
      asking = false;
      guarded(() => store(resign(game)));
    });
    on("again", async () => {
      location.hash = `#/play/${await restart()}`;
    });
  }

  on("flip", () => {
    setFlip(!getFlip());
    draw();
  });
  guarded(coachMoves);
}

function notation(game) {
  const history = boardOf(game).history({ verbose: true });
  return history
    .map((m, i) => {
      const [, turn, , , , number] = m.before.split(" ");
      return `${turn === "w" ? `${number}. ` : i === 0 ? `${number}… ` : ""}${fr(m.san)}`;
    })
    .join(" ");
}
