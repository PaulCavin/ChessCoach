// Où en est le joueur et quoi faire maintenant : portage de chesscoach/learn/path.py (D-018).
import { AGAIN, GOOD, HARD, review } from "./fsrs.js";

export function stageFor(content, elo) {
  return content.stages.filter((s) => elo >= s.low || s.number === 1).at(-1);
}

export function gradeOf(score, mastery) {
  return score >= mastery ? GOOD : score >= 0.5 ? HARD : AGAIN;
}

/** Rejoue les passages dans FSRS, une carte par leçon. `runs` : {lesson, correct, total, ts}, dans l'ordre. */
export function lessonStates(content, runs) {
  const out = new Map(content.lessons.map((lesson) => [lesson.id, { lesson, score: null, card: null, mastered: false }]));
  for (const run of runs) {
    const s = out.get(run.lesson);
    if (!s) continue; // leçon retirée du parcours depuis
    s.score = run.correct / run.total;
    s.card = review(s.card, gradeOf(s.score, content.mastery), run.ts);
    s.mastered = s.score >= content.mastery;
  }
  return out;
}

/** Passages enregistrés pour les ouvertures : la ligne principale, les autres lignes, les exercices. */
export const openingKey = (id, part = "") => `op:${id}${part === "" ? "" : `/${part}`}`;

/** État de chaque ligne et série d'exercices, avec la même règle que les leçons. */
export function openingStates(openings, mastery, runs) {
  const parts = openings.flatMap((o) => [
    ...o.lines.map((_, i) => ({ id: openingKey(o.id, i || ""), opening: o })),
    { id: openingKey(o.id, "ex"), opening: o },
  ]);
  return lessonStates({ lessons: parts, mastery }, runs);
}

export const notationKey = (id) => `no:${id}`;

export const strategyKey = (id) => `st:${id}`;

export const breviaryKey = (id) => `ta:${id}`;

/** Cours à part (notation D-022, stratégie D-023, Tartakover D-030), avec la même règle que les leçons. */
export function courseStates(lessons, key, mastery, runs) {
  return lessonStates({ lessons: lessons.map((x) => ({ ...x, id: key(x.id), short: x.id })), mastery }, runs);
}

/** Leçon due, sinon la première à apprendre. */
export function nextInCourse(states, now) {
  const all = [...states.values()];
  return all.find((s) => s.card && s.card.due <= now) || all.find((s) => !s.mastered) || null;
}

/** Révision due, puis étape du joueur, puis suite, puis étapes précédentes. */
export function nextLesson(content, states, elo, now) {
  const all = [...states.values()];
  const due = all.filter((s) => s.card && s.card.due <= now).sort((a, b) => a.card.due - b.card.due);
  if (due.length) return { lesson: due[0].lesson, why: "à revoir aujourd'hui" };
  const here = stageFor(content, elo).number;
  const rank = (s) => (s.lesson.stage < here ? 100 : 0) + s.lesson.stage;
  const todo = all.filter((s) => s.score === null).sort((a, b) => rank(a) - rank(b));
  if (!todo.length) return null;
  const { lesson } = todo[0];
  return { lesson, why: lesson.stage === here ? "conseillée pour ton niveau" : "pour continuer" };
}

/** Leçon qui travaille ce type d'erreur, la plus proche du niveau du joueur. */
export function lessonForTag(content, tag, elo) {
  const here = stageFor(content, elo).number;
  const fit = content.lessons.filter((x) => x.tags.includes(tag));
  return fit.sort((a, b) => Math.abs(a.stage - here) - Math.abs(b.stage - here))[0] || null;
}
