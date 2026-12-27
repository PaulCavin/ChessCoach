// Séance du jour (D-027) : une quinzaine de minutes composées d'après ce que le joueur rate vraiment.
// Aucun jugement ici : tout vient des bilans de Stockfish et des réponses déjà enregistrées.
import { courseStates, lessonForTag, lessonStates, nextInCourse, nextLesson, notationKey, openingKey, openingStates, stageFor, strategyKey } from "./path.js";
import { followMistakes, followPuzzles, nextPuzzle, puzzleLevel, sameDay, weaknesses } from "./training.js";

export const TARGET = 15 * 60; // secondes
const MISTAKES = 4;
const MISSED = 2;
const RETRIES = 4;
const PAUSE = 3 * 3600000;

// Durées estimées, en secondes.
const MISTAKE_TIME = 75;
const PUZZLE_TIME = { 1: 40, 2: 60, 3: 90 };
const LESSON_TIME = { intro: 60, move: 30 };

/** Thème de tactique qui travaille chaque type d'erreur. Les autres types n'en ont pas. */
const THEME_OF = {
  hanging_piece: "free",
  missed_mate: "mate",
  ignored_threat: "defend",
  calculation_error: "fork",
  endgame_technique: "endgame",
  passive_piece: "quiet",
};

/** Erreurs à rejouer : révisions dues, puis positions neuves, deux du premier type pour une de chaque autre. */
function pickMistakes(followed, weak, now) {
  const seen = new Set();
  const out = [];
  const add = (f, fresh) => {
    if (seen.has(f.m.fen) || out.length >= MISTAKES) return; // la même position peut venir de deux parties
    seen.add(f.m.fen);
    out.push({ kind: "mistake", id: f.m.id, tag: f.m.tag, fresh });
  };
  const open = followed.filter((f) => !f.acquired);
  open.filter((f) => f.card && f.card.due <= now).sort((a, b) => a.card.due - b.card.due).forEach((f) => add(f, false));
  const queues = weak.map(({ tag }) => open.filter((f) => !f.card && f.m.tag === tag).sort((a, b) => b.m.ts - a.m.ts));
  while (out.length < MISTAKES && queues.some((q) => q.length)) {
    queues.forEach((q, i) => q.splice(0, i ? 1 : 2).forEach((f) => add(f, true)));
  }
  return out;
}

/** Tout ce qui s'apprend par leçon, sous sa clé d'enregistrement : parcours, ouvertures, notation, stratégie. */
export function units(content, openings, notation, strategy) {
  const out = new Map();
  const add = (key, unit) => out.set(key, { key, ...unit });
  for (const x of content.lessons) add(x.id, { title: x.title, path: `#/lesson/${x.id}`, idea: x.idea, habit: x.habit, raw: x.items, guess: x.game });
  for (const o of openings) {
    const place = { title: o.name, path: `#/openings/${o.id}` };
    o.lines.forEach((line, i) =>
      add(openingKey(o.id, i || ""), { ...place, idea: [`${line.title} : joue la ligne de mémoire, avec les ${line.flip ? "noirs" : "blancs"}.`], raw: [line] }),
    );
    if (o.exercises.length) add(openingKey(o.id, "ex"), { ...place, idea: ["Des positions nées de cette ouverture, où un seul coup convient."], raw: o.exercises });
  }
  for (const x of notation) add(notationKey(x.id), { title: x.title, path: `#/notation/${x.id}`, idea: x.idea, raw: x.items, notation: true });
  for (const x of strategy) add(strategyKey(x.id), { title: x.title, path: `#/strategy/${x.id}`, idea: x.idea, habit: x.habit, raw: x.items });
  return out;
}

function lessonTime({ raw }) {
  const moves = raw.reduce((n, x) => n + (x.steps && x.kind !== "read" ? x.steps.filter((s) => s.user).length : x.steps?.length || 1), 0);
  return LESSON_TIME.intro + LESSON_TIME.move * moves;
}

/** Leçons du jour : celle qui est commencée ou due, sinon une nouvelle, choisie d'après le point faible. */
function pickLessons({ content, openings, notation, strategy, runs, waiting, elo, now }, all, weak) {
  const lessons = lessonStates(content, runs);
  const letters = courseStates(notation, notationKey, content.mastery, runs);
  const plans = courseStates(strategy, strategyKey, content.mastery, runs);
  const states = [lessons, openingStates(openings, content.mastery, runs), letters, plans];
  const due = states
    .flatMap((s) => [...s])
    .filter(([key, s]) => all.has(key) && s.card && s.card.due <= now)
    .sort((a, b) => a[1].card.due - b[1].card.due)
    .map(([key]) => key);
  const begun = waiting.map((w) => w.key).find((key) => all.has(key));
  const step = (key, why) => ({ kind: "lesson", key, why });
  if (begun) return [step(begun, "commencée"), ...due.filter((k) => k !== begun).map((k) => step(k, "à revoir"))];
  if (due.length) return due.map((k) => step(k, "à revoir"));
  const here = stageFor(content, elo).number;
  const near = { ...content, lessons: content.lessons.filter((x) => lessons.get(x.id).score === null && Math.abs(x.stage - here) <= 1) };
  for (const { tag, count } of weak) {
    const lesson = count > 1 && lessonForTag(near, tag, elo);
    if (lesson) return [{ ...step(lesson.id, "pour ton point faible"), tag }];
  }
  const next = nextLesson(content, lessons, elo, now);
  if (next) return [step(next.lesson.id, next.why)];
  const course = nextInCourse(elo < 1000 ? letters : plans, now) || nextInCourse(elo < 1000 ? plans : letters, now);
  return course && !course.card ? [step(course.lesson.id, "nouvelle")] : [];
}

/** Thème à travailler : celui du point faible, s'il existe des exercices à la portée du joueur. */
function weakTheme(weak, puzzles, level) {
  const reach = (theme) => puzzles.some((p) => p.theme.startsWith(theme) && Math.abs(p.level - level) <= 1);
  return weak.map(({ tag }) => THEME_OF[tag]).find((theme) => theme && reach(theme)) || null;
}

/** Compose la séance : {steps, seconds, weak, theme}. Rien n'est enregistré. */
export function compose(input) {
  const { content, openings, notation, strategy, mistakes, reviews, tactics, puzzles, elo, now, random = Math.random } = input;
  const all = units(content, openings, notation, strategy);
  const followed = followMistakes(mistakes, reviews);
  const weak = weaknesses(followed, now);
  const steps = pickMistakes(followed, weak, now);
  let seconds = steps.length * MISTAKE_TIME;

  const byId = new Map(puzzles.map((p) => [p.id, p]));
  const missed = followPuzzles(tactics)
    .filter((f) => !f.acquired && f.card.due <= now && byId.has(f.id))
    .sort((a, b) => a.card.due - b.card.due)
    .slice(0, MISSED);
  for (const { id } of missed) {
    steps.push({ kind: "puzzle", id, fresh: false });
    seconds += PUZZLE_TIME[byId.get(id).level];
  }

  // Une deuxième leçon seulement si elle est due et laisse trois minutes à la tactique.
  for (const [i, lesson] of pickLessons(input, all, weak).slice(0, 2).entries()) {
    const time = lessonTime(all.get(lesson.key));
    if (i && seconds + time > TARGET - 180) break;
    steps.push(lesson);
    seconds += time;
  }

  const level = puzzleLevel(elo);
  const tried = new Set(tactics.map((t) => t.puzzle));
  let pool = puzzles.filter((p) => !tried.has(p.id));
  if (!pool.length) pool = puzzles.filter((p) => !missed.some((f) => f.id === p.id)); // tout a été vu : on recommence
  const theme = weakTheme(weak, pool, level);
  for (let n = 0; n < 2 || seconds < TARGET - 30; n++) {
    const inTheme = theme && n % 2 === 0 && weakTheme(weak, pool, level) === theme;
    const p = nextPuzzle(pool, [], { theme: inTheme ? theme : null, level, now, random });
    if (!p) break;
    pool = pool.filter((x) => x.id !== p.id);
    steps.push({ kind: "puzzle", id: p.id, fresh: true });
    seconds += PUZZLE_TIME[p.level];
  }
  return { steps, seconds, weak, theme };
}

// --- déroulé ----------------------------------------------------------------------------------------------------

export const begin = (steps, now) => ({ started: now, touched: now, steps, k: 0, good: 0, total: 0, spent: 0, finished: null });

/** Séance suivante après une étape. Une position ratée est reposée à la fin, sans compter dans le score. */
export function advance(session, { good = 0, total = 0, failed = false, spent = 0 }, now) {
  const step = session.steps[session.k];
  const again = failed && !step.retry && session.steps.filter((s) => s.retry).length < RETRIES;
  const steps = again ? [...session.steps, { ...step, retry: true }] : session.steps;
  const k = session.k + 1;
  return {
    ...session,
    steps,
    k,
    touched: now,
    good: session.good + (step.retry ? 0 : good),
    total: session.total + (step.retry ? 0 : total),
    spent: session.spent + spent,
    finished: k >= steps.length ? now : null,
  };
}

/** Séance à continuer. Celle d'un autre jour est refaite : ce qui n'a pas été vu y revient de toute façon. */
export const running = (session, now) =>
  session && !session.finished && (sameDay(session.started, now) || now - session.touched < PAUSE) ? session : null;

export const doneToday = (session, now) => Boolean(session?.finished && sameDay(session.finished, now));
