// Séance du jour (D-027) : le programme, puis chaque étape à la suite sur le même écran, puis le résumé.
import { asset, content, currentEstimate, openingsData } from "../app.js";
import { advance, begin, compose, doneToday, running, units } from "../daily.js";
import * as db from "../db.js";
import { AGAIN, GOOD } from "../fsrs.js";
import { toItem } from "../notation.js";
import { lessonForTag } from "../path.js";
import { bookmark, interrupted, startButtons } from "../resume.js";
import { followMistakes, followPuzzles, SPACED } from "../training.js";
import { $, BOARD, day, errorCard, esc, on, plural, refresh, top } from "../ui.js";
import { record, RUNNER, runItems } from "./lesson.js";
import { askMistake, askPuzzle, mistakeSource, saveReview, THEMES } from "./train.js";

const KEY = "daily";
const LONGEST = 5 * 60; // au-delà, le téléphone a sans doute été posé : l'étape compte pour cinq minutes

const minutes = (s) => Math.max(1, Math.round(s / 60));

async function load() {
  const [data, book, notation, strategy, puzzles] = await Promise.all([
    content(),
    openingsData(),
    asset("generated/notation.json"),
    asset("generated/strategy.json"),
    asset("data/puzzles.json"),
  ]);
  return { content: data, openings: book.openings, notation, strategy, puzzles };
}

/** État pour l'accueil : séance en cours, faite, ou à faire. */
export async function dailyState(now) {
  const session = await db.setting(KEY);
  return { current: running(session, now), done: doneToday(session, now) };
}

/** Carte de l'accueil. */
export function dailyCard({ current, done }) {
  const [text, button, main] = current
    ? [`Étape ${current.k + 1} sur ${current.steps.length}.`, "Continuer ma séance", true]
    : done
      ? ["Faite aujourd'hui. La prochaine t'attend demain.", "Voir le résumé", false]
      : ["Un quart d'heure choisi d'après tes erreurs.", "Commencer ma séance", true];
  return `<div class="card"><div class="big">Séance du jour${done && !current ? ' <span class="ok">✓</span>' : ""}</div><p class="muted">${text}</p>
<div class="row"><a class="btn${main ? " main" : ""}" href="#/today">${button}</a></div></div>`;
}

export async function daily() {
  const now = Date.now();
  const [base, session] = await Promise.all([load(), db.setting(KEY)]);
  const all = units(base.content, base.openings, base.notation, base.strategy);
  const current = running(session, now);
  if (current) return player(base, all, current);
  if (doneToday(session, now)) return summary(session);
  return programme(base, all, now);
}

// --- programme --------------------------------------------------------------------------------------------------

async function programme(base, all, now) {
  const [est, runs, mistakes, reviews, tactics, waiting] = await Promise.all([
    currentEstimate(),
    db.all("runs"),
    db.all("mistakes"),
    db.all("reviews"),
    db.all("tactics"),
    interrupted(),
  ]);
  const plan = compose({ ...base, runs, mistakes, reviews, tactics, waiting, elo: est.elo, now });
  const labels = base.content.tagLabels;
  const of = (kind, fresh) => plan.steps.filter((s) => s.kind === kind && s.fresh === fresh);
  const rows = [];
  const row = (title, why) => rows.push(`<li><b>${esc(title)}</b><br><span class="muted">${esc(why)}</span></li>`);
  const [again, first] = [of("mistake", false), of("mistake", true)];
  if (again.length + first.length) {
    const parts = [again.length && `${again.length} à revoir`, first.length && plural(first.length, "nouvelle")].filter(Boolean);
    row(plural(again.length + first.length, "erreur").replace(/$/, " de tes parties"), parts.join(", "));
  }
  const missed = of("puzzle", false).length;
  if (missed) row(`${plural(missed, "problème")} à refaire`, "raté lors d'un entraînement".replace("raté", missed > 1 ? "ratés" : "raté"));
  for (const s of plan.steps.filter((x) => x.kind === "lesson")) {
    row(`Leçon : ${all.get(s.key).title}`, s.tag ? `${s.why} : ${labels[s.tag].toLowerCase()}` : s.why);
  }
  const fresh = of("puzzle", true).length;
  if (fresh) row(plural(fresh, "problème"), plan.theme ? `de ton niveau, dont une partie sur : ${THEMES[plan.theme].toLowerCase()}` : "de ton niveau");
  const [worst] = plan.weak;
  const focus = worst
    ? `<p>Ton point faible en ce moment : <b>${esc(labels[worst.tag].toLowerCase())}</b> <span class="muted">(${plural(worst.count, "position")} à travailler)</span>.</p>`
    : `<p class="muted">Tes points faibles viendront du bilan de tes parties. <a href="#/play">Joue contre le coach</a> ou <a href="#/games">importe tes parties</a>, et la prochaine séance s'y adaptera.</p>`;
  return {
    html: `${top("Séance du jour", "#/", "Parcours")}
<div class="card"><div class="big">Environ ${minutes(plan.seconds)} minutes</div>${focus}<ul class="programme">${rows.join("")}</ul>
<div class="row"><button class="btn main" id="start">Commencer</button></div></div>
<p class="muted">Tu peux t'arrêter à tout moment : la séance reprend là où tu en étais.</p>`,
    ready() {
      on("start", async () => {
        $("#start").disabled = true;
        await db.setSetting(KEY, begin(plan.steps, Date.now()));
        refresh();
      });
    },
  };
}

// --- déroulé ----------------------------------------------------------------------------------------------------

async function player(base, all, start) {
  const [est, mistakes] = await Promise.all([currentEstimate(), db.all("mistakes")]);
  const mistakeById = new Map(mistakes.map((m) => [m.id, m]));
  const puzzleById = new Map(base.puzzles.map((p) => [p.id, p]));
  let session = start;
  let since = Date.now();
  let busy = false;

  return {
    html: `${top("Séance du jour", "#/", "Quitter")}<div class="muted" id="stepcount"></div><div class="bar"><i id="stepbar"></i></div><div id="stage"></div>`,
    ready(alive) {
      // La séance avance avant toute écriture : « Continuer » peut être touché avant la fin de l'enregistrement.
      const move = async (result, write = null) => {
        const spent = Math.min(LONGEST, (Date.now() - since) / 1000);
        session = advance(session, { ...result, spent }, Date.now());
        await write?.();
        await db.setSetting(KEY, session);
      };

      /** Affiche l'étape en cours. Celles qui n'existent plus (partie refaite, contenu mis à jour) sont sautées. */
      const next = async () => {
        if (busy) return; // double appui
        busy = true;
        try {
          await show();
        } finally {
          busy = false;
        }
      };

      const show = async () => {
        since = Date.now();
        while (!session.finished) {
          const step = session.steps[session.k];
          const ready = await prepare(step);
          if (!alive()) return;
          if (ready) {
            const { k, steps } = session;
            $("#stepcount").textContent = `Étape ${k + 1} sur ${steps.length} : ${name(step)}`;
            $("#stepbar").style.width = `${(100 * k) / steps.length}%`;
            scrollTo(0, 0);
            await ready();
            return;
          }
          await move({});
        }
        if (alive()) refresh();
      };

      const name = ({ kind, retry }) =>
        retry ? "encore une fois" : kind === "mistake" ? "une erreur de tes parties" : kind === "puzzle" ? "un problème" : "la leçon";
      const label = "Continuer";
      const board = (below = "") => ($("#stage").innerHTML = `${BOARD}<div class="card panel" id="panel" aria-live="polite"></div>${below}`);

      async function prepare(step) {
        if (step.kind === "mistake") {
          const m = mistakeById.get(step.id);
          return m && (() => mistake(step, m));
        }
        if (step.kind === "puzzle") {
          const p = puzzleById.get(step.id);
          return p && (() => puzzle(step, p));
        }
        const unit = all.get(step.key);
        // Leçon terminée entre-temps depuis son propre écran : rien à refaire.
        const done = unit && (await db.all("runs")).some((r) => r.lesson === step.key && r.ts > session.started);
        return unit && !done && (() => lesson(unit));
      }

      // Une position reposée juste après la solution ne prouve rien : elle n'est pas enregistrée.
      function mistake({ retry }, m) {
        board(mistakeSource(m));
        askMistake(m, {
          data: base.content,
          lesson: lessonForTag(base.content, m.tag, est.elo),
          alive,
          next,
          label,
          lead: retry ? "Encore une fois" : undefined,
          save: (grade) =>
            move({ good: grade === GOOD ? 1 : 0, total: 1, failed: grade === AGAIN }, () => !retry && saveReview(m, grade)),
        });
      }

      function puzzle({ retry }, p) {
        board();
        askPuzzle(p, {
          alive,
          next,
          label,
          lead: retry ? "Encore une fois" : undefined,
          save: (ok) =>
            move({ good: ok ? 1 : 0, total: 1, failed: !ok }, () => !retry && db.put("tactics", { puzzle: p.id, ok, ts: Date.now() })),
        });
      }

      async function lesson(unit) {
        const items = unit.notation ? unit.raw.map((x) => toItem(x)) : unit.raw.map((x) => (unit.guess ? { ...x, guess: true } : x));
        // Le même marque-page que l'écran de la leçon : commencée ici, elle se reprend aussi là-bas, et l'inverse.
        const mark = await bookmark(unit.key, { title: unit.title, path: unit.path, items });
        if (!alive()) return;
        $("#stage").innerHTML = `<div class="card"><div class="big">${esc(unit.title)}</div>${unit.idea.map((t) => `<p>${esc(t)}</p>`).join("")}
${unit.habit ? `<p><b>À te demander en partie :</b> ${esc(unit.habit)}</p>` : ""}
<div class="row">${startButtons(mark.state, "Commencer")}<button class="btn" id="skip">Passer</button></div></div>`;
        const run = (resume = null) => {
          $("#stage").innerHTML = RUNNER;
          runItems({
            items,
            resume,
            alive,
            save: (state) => mark.save(items, state),
            finish: async (correct, total) => {
              $("#stage").innerHTML = ""; // un double appui sur « Terminer » ne doit pas compter deux fois
              const saved = await record(unit.key, correct, total, base.content.mastery);
              mark.clear();
              await move({ good: correct, total });
              if (!alive()) return;
              $("#stage").innerHTML = `<div class="card"><div class="big">${correct} sur ${total} du premier coup</div><p class="muted">${esc(saved)}</p>
<div class="row"><button class="btn main" id="next">${label}</button></div></div>`;
              on("next", next);
            },
          });
        };
        on("start", () => run());
        on("resume", () => run(mark.state));
        on("skip", async () => {
          $("#skip").disabled = true;
          await move({});
          next();
        });
      }

      next().catch((error) => {
        if (alive()) $("#stage").innerHTML = `<div class="card">${errorCard(error.message)}</div>`;
      });
    },
  };
}

// --- résumé -----------------------------------------------------------------------------------------------------

async function summary(session) {
  const [mistakes, reviews, tactics] = await Promise.all([db.all("mistakes"), db.all("reviews"), db.all("tactics")]);
  const mine = followMistakes(mistakes, reviews);
  const missed = followPuzzles(tactics);
  const learned = mine.filter((f) => f.acquired).length;
  const seen = new Set(session.steps.filter((s) => !s.retry && s.kind !== "lesson").map((s) => s.id));
  const back = [...mine.map((f) => ({ ...f, id: f.m.id })), ...missed].filter((f) => seen.has(f.id) && f.card && !f.acquired);
  const dates = new Map();
  for (const { card } of back.sort((a, b) => a.card.due - b.card.due)) dates.set(day(card.due), (dates.get(day(card.due)) || 0) + 1);
  const returns = [...dates].map(([date, n]) => `<li>${esc(date)} : ${plural(n, "position")}</li>`).join("");
  return {
    html: `${top("Séance du jour", "#/", "Parcours")}
<div class="card"><div class="big ok">Séance terminée</div>
<p>${session.total ? `<b>${session.good} sur ${session.total}</b> du premier coup, en ` : "Terminée en "}${plural(minutes(session.spent), "minute")}.</p>
${returns ? `<p>Ce qui reviendra dans tes prochaines séances :</p><ul>${returns}</ul>` : ""}
${mine.length ? `<p>Erreurs de tes parties acquises : <b>${learned} sur ${mine.length}</b>. <span class="muted">Une erreur est acquise quand tu trouves le bon coup ${SPACED} fois de suite, à des jours différents.</span></p>` : ""}
<div class="row"><a class="btn main" href="#/play">Jouer une partie</a><button class="btn" id="more">Encore une séance</button></div></div>
<p class="muted">Tes parties contre le coach nourrissent les prochaines séances.</p>`,
    ready() {
      on("more", async () => {
        $("#more").disabled = true;
        await db.remove("kv", KEY);
        refresh();
      });
    },
  };
}
