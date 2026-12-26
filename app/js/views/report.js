// Bilan d'une partie, partagé entre les parties contre le coach et les parties importées.
import { renderBoard, uciSq } from "../../generated/board.js";
import { report } from "../app.js";
import { lessonForTag } from "../path.js";
import { $, errorCard, esc, fr, on, pawns, plural } from "../ui.js";

/** Affiche l'analyse dans `box`, avec les flèches sur l'échiquier de la page. */
export async function showReport(box, { store, key, data, elo, alive, doubts = [] }) {
  box.innerHTML = '<p class="muted" id="wait">Analyse de tes coups…</p><div class="bar"><i id="done" style="width:0"></i></div>';
  let result;
  try {
    result = await report(store, key, (done, total) => {
      const bar = alive() && document.getElementById("done");
      if (bar) bar.style.width = `${(100 * done) / total}%`;
    });
  } catch (error) {
    if (!alive()) return;
    box.innerHTML = errorCard(`Analyse impossible : ${error.message}`, true);
    on("retry", () => showReport(box, { store, key, data, elo, alive, doubts }));
    return;
  }
  if (!alive()) return;
  const { moments } = result;
  if (!moments.length) {
    box.innerHTML = '<p class="ok">Aucune erreur importante trouvée dans cette partie.</p>';
    return;
  }
  const count = `<p class="muted">${plural(result.blunders, "gaffe")} et ${plural(result.mistakes, "erreur")} sur ${plural(result.moves, "coup")}.</p>`;
  const go = (n) => {
    const m = moments[n];
    const lesson = lessonForTag(data, m.tag, elo);
    arrows(m);
    box.innerHTML = `${count}<p><b>Moment ${n + 1} sur ${moments.length}, coup ${m.number}</b><br>Tu as joué <b class="no">${esc(fr(m.san))}</b>${m.bestSan ? `, Stockfish préfère <b class="ok">${esc(fr(m.bestSan))}</b>` : ""}.
<span class="muted">${pawns(m.before)} → ${pawns(m.after)}</span></p>
<p>${esc(data.tagLabels[m.tag])}${lesson ? ` : <a href="#/lesson/${lesson.id}">revoir « ${esc(lesson.title)} »</a>` : ""}${m.replySan ? `<br>Après ton coup, la meilleure réponse est <b>${esc(fr(m.replySan))}</b> : regarde ce qu'elle attaque ou prend.` : ""}</p>
${lesson?.habit ? `<p><b>Conseil.</b> Avant de jouer, demande-toi : « ${esc(lesson.habit)} »</p>` : ""}${doubts.includes(m.ply) ? '<p class="muted">Tu n\'étais pas sûr de ce coup : vérifie qu\'il a bien été joué.</p>' : ""}
<div class="row"><button class="btn" id="prev" ${n ? "" : "disabled"}>Précédent</button><button class="btn" id="nxt" ${n + 1 < moments.length ? "" : "disabled"}>Suivant</button></div>
<p class="muted">Ces positions reviendront dans <a href="#/train/mistakes">Rejouer mes erreurs</a>.</p>`;
    on("prev", () => go(n - 1));
    on("nxt", () => go(n + 1));
  };
  go(0);
}

function arrows(m) {
  const arrow = (uci, color, name) => [...uciSq(uci.slice(0, 2)), ...uciSq(uci.slice(2, 4)), color, name];
  const list = [arrow(m.played, "#e5533d", "red")];
  if (m.best) list.push(arrow(m.best, "#3ca63c", "green"));
  $("#bsq").innerHTML = renderBoard(m.fen, { arrows: list });
}
