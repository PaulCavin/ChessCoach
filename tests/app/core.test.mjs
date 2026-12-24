// `node --test tests/app/*.test.mjs` : la version JavaScript doit donner les mêmes réponses que la version Python.
// vectors.json est produit par `python -m chesscoach.app.build`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { criticalMoments, moveLosses } from "../../app/js/analysis.js";
import { choose, closest, softChoice } from "../../app/js/bots.js";
import { fromApi, fromPgn, parsePgn, recentGames, splitPgn } from "../../app/js/chesscom.js";
import { classify } from "../../app/js/classify.js";
import { parseInfo } from "../../app/js/engine.js";
import { review } from "../../app/js/fsrs.js";
import { lessonForTag, lessonStates, nextLesson } from "../../app/js/path.js";
import { estimate } from "../../app/js/rating.js";
import { analyse, boardOf, legalCodes, newGame, push } from "../../app/js/session.js";
import { dueTags, mistakesOf, nextPuzzle, tagStates } from "../../app/js/training.js";
import { Chess } from "../../app/vendor/chess.js";

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const vectors = json("vectors.json");
const content = json("../../app/generated/content.json");
const DAY = 86400000;

test("Elo : mêmes estimations que rating.py", () => {
  for (const { start, games, elo, low, high } of vectors.rating) {
    assert.deepEqual(estimate(games, start), { elo, low, high, games: games.length });
  }
});

test("révisions : mêmes cartes que fsrs.py", () => {
  for (const { steps } of vectors.fsrs) {
    let card = null;
    for (const s of steps) {
      card = review(card, s.grade, s.ts);
      assert.ok(Math.abs(card.stability - s.stability) < 1e-9 * s.stability);
      assert.ok(Math.abs(card.difficulty - s.difficulty) < 1e-9);
      assert.equal(card.due, s.due);
      assert.equal(card.state, s.state);
    }
  }
});

test("bilan : mêmes pertes, moments et types d'erreur que la version Python", () => {
  let moves = 0;
  for (const g of vectors.games) {
    const losses = moveLosses(g.evals);
    assert.deepEqual(losses.map((m) => m.loss), g.losses);
    assert.deepEqual(criticalMoments(losses, g.color).map((m) => m.ply), g.critical);
    const board = new Chess();
    g.moves.forEach((uci, i) => {
      const fen = board.fen();
      assert.equal(classify(fen, uci, g.evals[i], g.evals[i + 1]), g.tags[i], `${fen} ${uci}`);
      assert.equal(board.move(uci).san, g.sans[i]);
      moves++;
    });
  }
  assert.ok(moves > 1500);
});

test("leçons : les coups légaux précalculés sont ceux de chess.js", () => {
  for (const lesson of content.lessons) {
    for (const item of lesson.items) {
      for (const s of item.steps.filter((x) => x.user)) {
        assert.deepEqual(legalCodes(new Chess(s.fen)).sort(), [...s.legal].sort());
      }
    }
  }
});

test("parcours : révision due d'abord, puis l'étape du joueur", () => {
  const now = Date.UTC(2026, 0, 10);
  assert.equal(nextLesson(content, lessonStates(content, []), 1200, now).lesson.stage, 3);
  const runs = [{ lesson: content.lessons[0].id, correct: 1, total: 4, ts: now - 5 * DAY }];
  const states = lessonStates(content, runs);
  assert.equal(states.get(content.lessons[0].id).mastered, false);
  assert.deepEqual(nextLesson(content, states, 1200, now), {
    lesson: content.lessons[0],
    why: "à revoir aujourd'hui",
  });
  for (const tag of Object.keys(content.tagLabels)) {
    const lesson = lessonForTag(content, tag, 800);
    if (lesson) assert.ok(lesson.tags.includes(tag));
  }
});

test("adversaires : tirage au sort pondéré et bridage officiel", async () => {
  const scored = [{ move: "a", cp: 100 }, { move: "b", cp: 0 }, { move: "c", cp: -100000 }];
  const share = (random) => softChoice(scored, 100, 1000, random);
  const pA = 1 / (1 + Math.exp(-1) + Math.exp(-11));
  assert.equal(share(0), "a");
  assert.equal(share(pA - 1e-6), "a");
  assert.equal(share(pA + 1e-6), "b");
  assert.equal(share(1 - 1e-9), "c");
  assert.equal(closest(content.bots, 1040).elo, 1000);
  const asked = [];
  const engine = { play: async (_, limits) => (asked.push(limits), "e2e4") };
  await choose(engine, "", content.bots.find((b) => b.elo === 2200), content.soft);
  assert.deepEqual(asked, [{ depth: 12, movetime: 3000, elo: 2200 }]);
});

test("moteur : lecture des lignes info", () => {
  const line = "info depth 3 seldepth 10 multipv 2 score cp -34 nodes 3850 nps 770000 time 5 pv c7c5 g1f3";
  assert.deepEqual(parseInfo(line), { multipv: 2, cp: -34, mate: null, pv: ["c7c5", "g1f3"] });
  assert.equal(parseInfo("info depth 9 score mate -2 pv a1a2").mate, -2);
  assert.equal(parseInfo("info depth 9 score cp 12 lowerbound nodes 1 pv a1a2"), null);
  assert.equal(parseInfo("info depth 0 score mate 0"), null);
});

test("partie : fin par mat, nulle, position d'entraînement tenue", () => {
  let g = newGame({ bot: { elo: 800 }, color: "black" });
  for (const m of ["f2f3", "e7e5", "g2g4", "d8h4"]) g = push(g, m);
  assert.deepEqual([g.result, g.reason], ["win", "échec et mat"]);
  assert.throws(() => push(newGame({ bot: { elo: 800 }, color: "white" }), "e2e5"));
  g = newGame({ bot: { elo: 800 }, color: "white" });
  for (const m of ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]) g = push(g, m);
  assert.deepEqual([g.result, g.reason], ["draw", "triple répétition"]);
  const hold = { ...Object.values(content.sparrings).find((s) => s.goal === "draw"), hold: 1 };
  g = newGame({ sparring: hold });
  for (let i = 0; i < 2; i++) g = push(g, legalCodes(boardOf(g))[0].slice(0, -1), hold);
  assert.equal(g.result, "draw");
  assert.match(g.reason, /^objectif atteint/);
});

test("bilan complet : le coup qui pend la dame est retrouvé, avec la leçon à revoir", async () => {
  const game = { startFen: new Chess().fen(), color: "white", moves: ["e2e4", "e7e5", "d1h5", "b8c6", "h5h7", "h8h7"] };
  const cps = [30, 30, 30, 0, 0, -900, -900];
  const best = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "h8h7", "g1f3"];
  let i = 0;
  const report = await analyse(game, {
    evaluate: async () => ({ cp: cps[i], mate: null, best: best[i++], winner: null }),
  });
  assert.equal(report.blunders, 1);
  assert.equal(report.moments[0].san, "Qxh7");
  assert.equal(report.moments[0].bestSan, "Bc4");
  const mistakes = mistakesOf("jeu:1", "x", report, 1);
  assert.equal(mistakes[0].id, "jeu:1#5");
  const states = tagStates(mistakes, []);
  assert.equal(dueTags(states, 0)[0].tag, report.moments[0].tag);
  const later = tagStates(mistakes, [{ tag: mistakes[0].tag, mistake: mistakes[0].id, grade: 3, ts: 0 }]);
  assert.equal(dueTags(later, 1).length, 0);
  assert.equal(dueTags(later, 30 * DAY).length, 1);
});

test("tactique : un exercice raté revient, un exercice réussi laisse la place", () => {
  const puzzles = [
    { id: "a", level: 1, theme: "free" },
    { id: "b", level: 3, theme: "quiet" },
  ];
  const at = (tries, opts) => nextPuzzle(puzzles, tries, { now: 5 * DAY, random: () => 0, ...opts }).id;
  assert.equal(at([], { level: 1 }), "a");
  assert.equal(at([], { level: 3 }), "b");
  assert.equal(at([{ puzzle: "a", ok: true, ts: 0 }], { level: 1 }), "b");
  assert.equal(at([{ puzzle: "a", ok: false, ts: 0 }], { level: 3 }), "a");
  assert.equal(at([], { theme: "quiet", level: 1 }), "b");
});

test("import Chess.com : parties récentes, variantes écartées, nouvel essai après un refus", async () => {
  const pgn = readFileSync(new URL("../fixtures/sample_chesscom.pgn", import.meta.url), "utf8");
  const blocks = splitPgn(pgn);
  assert.ok(blocks.length >= 2);
  const api = (over) => ({
    url: "https://www.chess.com/game/live/1",
    end_time: 1700000000,
    rules: "chess",
    pgn: blocks[0],
    white: { username: "Moi", rating: 810, result: "win" },
    black: { username: "Autre", rating: 790, result: "resigned" },
    ...over,
  });
  const urls = [];
  let refused = false;
  const fetcher = async (url) => {
    urls.push(url);
    if (url.endsWith("/2026/02") && !refused) {
      refused = true;
      throw new TypeError("Failed to fetch");
    }
    const body = url.endsWith("archives")
      ? { archives: ["2025/12", "2026/01", "2026/02"].map((m) => `https://api.chess.com/pub/player/moi/games/${m}`) }
      : { games: [api(), api({ rules: "chess960" })] };
    return { ok: true, json: async () => body };
  };
  const io = { fetcher, pause: async () => {} };
  const got = await recentGames("Moi", io);
  assert.equal(got.games.length, 2);
  assert.deepEqual([got.oldest, got.more], ["2026/01", true]);
  assert.equal(urls.filter((u) => u.endsWith("/2026/02")).length, 2);
  assert.deepEqual([got.games[0].color, got.games[0].result, got.games[0].elo], ["white", "win", 810]);
  assert.equal((await recentGames("Moi", { ...io, before: "2026/01" })).more, false);
  assert.equal(fromApi("autre", api()).result, "loss");
  await assert.rejects(recentGames("x", { fetcher: async () => ({ ok: false, status: 404 }) }), /pseudo/);
  for (const b of blocks) assert.ok(parsePgn(b).moves.length > 0);
});

test("PGN collé : couleur, résultat, texte illisible", () => {
  const pgn = '[White "Moi"]\n[Black "Autre"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1';
  assert.deepEqual([fromPgn(pgn, "moi", "black").color, fromPgn(pgn, "moi", "black").result], ["white", "loss"]);
  assert.equal(fromPgn(pgn, "", "black").result, "win");
  assert.equal(fromPgn("1. e4 e5 2. Nf3", "", "white").result, null);
  assert.throws(() => fromPgn("bonjour", "", "white"));
  assert.throws(() => fromPgn("1. e5 e4", "", "white"));
});
