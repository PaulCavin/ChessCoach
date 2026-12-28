// Bilan de progression : Elo estimé partie après partie, erreurs par type et par phase de jeu.
import { content, ratedGames } from "../app.js";
import * as db from "../db.js";
import { analysedGames, perGame, periods, phaseErrors, tagCounts } from "../progress.js";
import { DEFAULT_START, history, MIN_GAMES } from "../rating.js";
import { opponentName } from "../session.js";
import { $, day, esc, plural, RESULT, top } from "../ui.js";

const PHASE = {
  opening: ["Ouverture", "les 10 premiers coups"],
  middlegame: ["Milieu de partie", "ensuite"],
  endgame: ["Finale", "quand il reste peu de pièces"],
};
const TREND = { down: "en baisse", up: "en hausse", same: "pas de changement net" };
const decimal = (x, digits = 1) => x.toFixed(digits).replace(".", ",");

export async function progress() {
  const [data, rated, games, imported, mistakes, start] = await Promise.all([
    content(),
    ratedGames(),
    db.all("games"),
    db.all("imported"),
    db.all("mistakes"),
    db.setting("startElo"),
  ]);
  const points = history(rated.map((g) => [g.opponent, g.result]), start ?? DEFAULT_START);
  const analysed = analysedGames(games, imported);
  const waiting = imported.filter((g) => !g.report && g.result).length;
  const replay = new Set(mistakes.map((m) => m.tag));
  return {
    html: `${top("Mon bilan de progression", "#/", "Parcours")}
${eloCard(points, rated, data)}
${analysed.length ? errorCards(data, analysed, replay) : noErrors(waiting)}
${analysed.length && waiting ? `<p class="muted">${plural(waiting, "partie")} importée${waiting > 1 ? "s" : ""} sans analyse, donc absente${waiting > 1 ? "s" : ""} de ce bilan. <a href="#/games">Les analyser</a></p>` : ""}`,
    ready: () => rated.length && explore(points, rated, data),
  };
}

// --- Elo --------------------------------------------------------------------------------------------------------

const W = 340;
const H = 190;
const BOX = { left: 40, right: W - 10, top: 10, bottom: H - 24 };

function scales(points) {
  const low = Math.min(...points.map((p) => p.low));
  const high = Math.max(...points.map((p) => p.high));
  const step = [50, 100, 200, 250, 500].find((s) => (high - low) / s <= 5) || 1000;
  const [min, max] = [Math.floor(low / step) * step, Math.ceil(high / step) * step];
  return {
    ticks: Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step),
    x: (i) => BOX.left + ((BOX.right - BOX.left) * i) / (points.length - 1),
    y: (elo) => BOX.bottom - ((BOX.bottom - BOX.top) * (elo - min)) / (max - min),
  };
}

function eloCard(points, rated, data) {
  const now = points.at(-1);
  if (!rated.length) {
    return `<div class="card"><b>Elo estimé</b><p>Ta courbe commencera avec ta première partie contre le coach.</p>
<div class="row"><a class="btn main" href="#/play">Jouer une partie</a></div></div>`;
  }
  const { ticks, x, y } = scales(points);
  const at = (i, elo) => `${x(i).toFixed(1)},${y(elo).toFixed(1)}`;
  const band = [...points.map((p, i) => at(i, p.high)), ...points.map((p, i) => at(i, p.low)).reverse()].join(" ");
  const gap = now.elo - points[0].elo;
  const moved = gap ? `${gap > 0 ? "+" : "−"}${Math.abs(gap)} par rapport à` : "Au même point que";
  const rows = rated.map((g, i) => {
    const p = points[i + 1];
    return `<tr><td>${day(g.finished)}<br><span class="muted">${RESULT[g.result]} contre ${esc(opponentName(g, data))}</span></td><td>${p.elo}</td><td>${p.low} à ${p.high}</td></tr>`;
  });
  return `<div class="card"><b>Elo estimé, partie après partie</b>
<div class="big" id="elo-value"></div><div class="muted" id="elo-detail" aria-live="polite"></div>
<svg class="chart" id="elo" viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="Elo estimé après chaque partie, de ${points[0].elo} à ${now.elo}. Flèches gauche et droite pour parcourir les parties.">
${ticks.map((t) => `<line class="grid" x1="${BOX.left}" x2="${BOX.right}" y1="${y(t)}" y2="${y(t)}"/><text x="${BOX.left - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join("")}
<polygon class="band" points="${band}"/><polyline class="curve" points="${points.map((p, i) => at(i, p.elo)).join(" ")}"/>
<line class="cursor" id="cursor" y1="${BOX.top}" y2="${BOX.bottom}"/><circle id="dot" r="5"/>
<text x="${BOX.left}" y="${H - 6}">Départ</text><text x="${BOX.right}" y="${H - 6}" text-anchor="end">${rated.length > 1 ? `${rated.length}e partie` : "1re partie"}</text></svg>
<p class="muted">${moved} ton niveau déclaré (${points[0].elo}). La zone claire est la fourchette à 90 % : un écart plus petit qu'elle peut venir du hasard.${rated.length < MIN_GAMES ? ` Estimation provisoire avant ${MIN_GAMES} parties.` : ""} <a href="#/about">Comment c'est calculé</a></p>
<details><summary class="muted">Voir les chiffres</summary><div class="scroll"><table><tr><th>Partie</th><th>Elo</th><th>Fourchette</th></tr>${rows.reverse().join("")}</table></div></details></div>`;
}

/** Le doigt, la souris ou les flèches choisissent une partie ; ses chiffres s'affichent au-dessus de la courbe. */
function explore(points, rated, data) {
  const svg = $("#elo");
  const { x, y } = scales(points);
  let current = -1;
  const show = (i) => {
    i = Math.max(0, Math.min(points.length - 1, i));
    if (i === current) return;
    current = i;
    const p = points[i];
    const g = rated[i - 1];
    $("#elo-value").textContent = p.elo;
    $("#elo-detail").textContent = g
      ? `Entre ${p.low} et ${p.high}. ${day(g.finished)}, ${RESULT[g.result].toLowerCase()} contre ${opponentName(g, data)}.`
      : `Entre ${p.low} et ${p.high}. Niveau déclaré au départ.`;
    for (const [name, value] of [["x1", x(i)], ["x2", x(i)]]) $("#cursor").setAttribute(name, value);
    $("#dot").setAttribute("cx", x(i));
    $("#dot").setAttribute("cy", y(p.elo));
  };
  const follow = (event) => {
    const box = svg.getBoundingClientRect();
    const at = ((event.clientX - box.left) * W) / box.width;
    show(Math.round(((at - BOX.left) / (BOX.right - BOX.left)) * (points.length - 1)));
  };
  svg.onpointerdown = svg.onpointermove = follow;
  svg.onkeydown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -points.length, End: points.length }[event.key];
    if (!step) return;
    event.preventDefault();
    show(current + step);
  };
  show(points.length - 1);
}

// --- erreurs ----------------------------------------------------------------------------------------------------

function noErrors(waiting) {
  const how = waiting
    ? `${plural(waiting, "partie")} importée${waiting > 1 ? "s" : ""} attend${waiting > 1 ? "ent" : ""} une analyse. <a href="#/games">Analyser</a>`
    : 'Termine une partie contre le coach, ou <a href="#/games">importe tes parties Chess.com</a>.';
  return `<div class="card"><b>Tes erreurs</b><p>Elles apparaîtront ici dès qu'une partie aura été analysée.</p><p class="muted">${how}</p></div>`;
}

const change = (x) => (x.trend ? `avant : ${decimal(x.before)}, ${TREND[x.trend]}` : "");

const bar = (value, most) => (value ? `<i style="width:${((100 * value) / most).toFixed(1)}%"></i>` : "");

function errorCards(data, analysed, replay) {
  const both = periods(analysed);
  const { recent, before } = both;
  const n = recent.length;
  const tags = tagCounts(both);
  const blunders = perGame(both, (r) => r.blunders);
  const scope = before.length
    ? `Tes ${n} dernières parties analysées, comparées aux ${before.length} précédentes.`
    : `${n > 1 ? `Tes ${n} parties analysées` : "Ta seule partie analysée"}. La comparaison avec avant commence à 10 parties.`;
  const most = Math.max(...tags.map((t) => t.rate));
  const rows = tags.map((t) => {
    const inside = `<div><span>${esc(data.tagLabels[t.tag])}</span><b>${decimal(t.rate)}</b></div>${bar(t.rate, most)}<small>${[plural(t.count, "erreur"), change(t)].filter(Boolean).join(" · ")}</small>`;
    return `<li>${replay.has(t.tag) ? `<a href="#/train/mistakes/${t.tag}">${inside}</a>` : inside}</li>`;
  });
  return `<div class="card"><b>Gaffes par partie</b><div class="big">${decimal(blunders.rate)}</div>
<p class="muted">${blunders.trend ? `${change(blunders)[0].toUpperCase()}${change(blunders).slice(1)}. ` : ""}Une gaffe coûte au moins 3 pions. ${scope}</p></div>
<div class="card"><b>Erreurs par type</b><p class="muted">Nombre moyen par partie, en comptant les 4 plus graves de chaque partie.${replay.size && tags.length ? " Touche un type pour rejouer tes positions." : ""}</p>
${rows.length ? `<ul class="bars">${rows.join("")}</ul>` : '<p class="ok">Aucune erreur importante dans ces parties.</p>'}</div>
${tags.length ? phaseCard(phaseErrors(recent)) : ""}`;
}

function phaseCard(phases) {
  const most = Math.max(...phases.map((p) => p.rate ?? 0));
  const rows = phases.map((p) => {
    const [name, when] = PHASE[p.phase];
    const known = p.rate !== null;
    const detail = `${plural(p.count, "erreur")} en ${plural(p.moves, "coup")}${known ? "" : ", trop peu pour conclure"}`;
    return `<li><div><span>${name} <small>${when}</small></span><b>${known ? decimal(p.rate) : "–"}</b></div>${known ? bar(p.rate, most) : ""}<small>${detail}</small></li>`;
  });
  return `<div class="card"><b>Erreurs par phase de jeu</b><p class="muted">Pour 100 coups joués dans chaque phase, sur les mêmes parties récentes.</p><ul class="bars">${rows.join("")}</ul></div>`;
}
