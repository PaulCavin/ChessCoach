// `node --test tests/app/*.test.mjs` : la version JavaScript doit donner les mêmes réponses que la version Python.
// vectors.json est produit par `python -m chesscoach.app.build`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { criticalMoments, moveLosses } from "../../app/js/analysis.js";
import { choose, chooseStyle, closest, positionKey, softChoice } from "../../app/js/bots.js";
import { fromApi, fromPgn, parsePgn, recentGames, splitPgn } from "../../app/js/chesscom.js";
import { classify, phaseOf } from "../../app/js/classify.js";
import { advance, begin, compose, doneToday, running, TARGET, units } from "../../app/js/daily.js";
import { asSparring, endgameReply, endgameStates, findSlip, missedWin, nextEndgame, nextFen, record, retake, settled } from "../../app/js/endgames.js";
import { parseInfo } from "../../app/js/engine.js";
import { review } from "../../app/js/fsrs.js";
import { drill, explainMove, nameChoices, toItem } from "../../app/js/notation.js";
import { courseStates, lessonForTag, lessonStates, nextInCourse, nextLesson, openingStates, strategyKey } from "../../app/js/path.js";
import { estimate, history } from "../../app/js/rating.js";
import { analysedGames, periods, phaseErrors, tagCounts, trend } from "../../app/js/progress.js";
import { signature, started, whereabouts } from "../../app/js/resume.js";
import { analyse, boardOf, legalCodes, newGame, opponentName, push, reply, unfinished } from "../../app/js/session.js";
import { dueTags, followMistakes, mistakesOf, nextPuzzle, tagStates, weaknesses } from "../../app/js/training.js";
import { Chess } from "../../app/vendor/chess.js";

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const vectors = json("vectors.json");
const content = json("../../app/generated/content.json");
const { openings } = json("../../app/generated/openings.json");
const strategy = json("../../app/generated/strategy.json");
const tartakover = json("../../app/generated/tartakover.json");
const notation = json("../../app/generated/notation.json");
const DAY = 86400000;

test("Elo : mêmes estimations que rating.py", () => {
  for (const { start, games, elo, low, high } of vectors.rating) {
    assert.deepEqual(estimate(games, start), { elo, low, high, games: games.length });
  }
});

test("bilan de progression : la courbe d'Elo passe par les mêmes chiffres que l'estimation", () => {
  for (const { start, games } of vectors.rating) {
    const curve = history(games, start);
    assert.equal(curve.length, games.length + 1);
    curve.forEach((point, i) => assert.deepEqual(point, estimate(games.slice(0, i), start)));
  }
});

test("bilan de progression : phases de jeu", () => {
  assert.equal(phaseOf(new Chess().fen()), "opening");
  assert.equal(phaseOf("r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 10"), "opening");
  assert.equal(phaseOf("r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 11"), "middlegame");
  assert.equal(phaseOf("4k3/8/8/8/8/8/4P3/R3K3 w - - 0 5"), "endgame");
});

test("bilan de progression : deux périodes, et un écart annoncé seulement s'il dépasse le hasard", () => {
  const moment = (tag, fen = new Chess().fen()) => ({ tag, fen });
  const game = (ts, tags, more = {}) => ({ kind: "assess", finished: ts, color: "white", startFen: new Chess().fen(),
    moves: ["e2e4", "e7e5", "g1f3"], report: { moments: tags.map((t) => moment(t)), blunders: tags.length }, ...more });
  const games = Array.from({ length: 12 }, (_, i) => game(i, i < 6 ? ["hanging_piece", "hanging_piece"] : i === 6 ? ["missed_mate"] : []));
  const list = analysedGames([...games, game(99, ["king_safety"], { kind: "sparring" }), game(98, [], { report: null })],
    [{ played: -1, report: null }]);
  assert.equal(list.length, 12);
  const both = periods(list);
  assert.deepEqual([both.recent.length, both.before.length], [6, 6]);
  assert.deepEqual(tagCounts(both).map((t) => [t.tag, t.count, t.before, t.trend]), [
    ["missed_mate", 1, 0, "same"],
    ["hanging_piece", 0, 2, "down"],
  ]);
  assert.deepEqual(periods(list.slice(0, 9)).before, []);
  assert.equal(trend(3, 5, 0, 0), null);
  assert.equal(trend(20, 10, 5, 10), "up");
  const [opening, middlegame] = phaseErrors(list);
  assert.deepEqual([opening.moves, opening.count, opening.rate], [24, 13, 1300 / 24]);
  assert.deepEqual([middlegame.moves, middlegame.rate], [0, null]);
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

test("adversaires originaux : même répertoire que styles.py, sur les positions de chess.js", () => {
  const books = new Map(content.styles.map((s) => [s.id, s.book]));
  for (const { style, fen, moves } of vectors.styles) assert.deepEqual(books.get(style)[positionKey(fen)] || [], moves);
  // Rejoué par chess.js : les droits de roque et le placement doivent donner les mêmes clés.
  for (const s of content.styles) {
    for (const [key, moves] of Object.entries(s.book)) {
      const board = new Chess(`${key} - 0 1`);
      for (const uci of moves) assert.equal(positionKey(new Chess(board.fen()).fen()), key, uci);
      for (const uci of moves) assert.ok(new Chess(board.fen()).move(uci));
    }
  }
});

test("adversaires originaux : répertoire, puis mise en place si elle ne coûte rien, puis jeu ordinaire", async () => {
  const style = { book: { "a w -": ["b2b4"] }, setup: { white: ["f1g2", "d2d3"] }, engine: { elo: 800, temperature: 215 } };
  const scores = [{ move: "e2e4", cp: 30 }, { move: "f1g2", cp: -100 }, { move: "d2d3", cp: 0 }];
  const depths = [];
  const engine = { scores: async (_, depth) => (depths.push(depth), scores) };
  const ask = (fen) => chooseStyle(engine, fen, style, content.setup, content.soft, () => 0);
  assert.equal(await ask("a w - - 0 1"), "b2b4");
  assert.deepEqual(depths, []);
  assert.equal(await ask("b w - - 0 5"), "d2d3");
  assert.deepEqual(depths, [content.setup.depth]);
  await ask("b w - - 0 13"); // ply 24 : plus de mise en place
  assert.deepEqual(depths.slice(1), [content.soft.depth]);
  await ask("b b - - 0 5"); // rien de prévu avec les noirs
  assert.equal(depths.at(-1), content.soft.depth);
});

test("partie contre un adversaire original : elle garde son nom et son Elo", async () => {
  const bot = content.styles[1];
  const game = newGame({ bot, color: "black" });
  assert.equal(game.opponent, bot.elo);
  assert.equal(game.kind, "assess");
  assert.equal(opponentName(game, content), `${bot.name} (${bot.elo})`);
  assert.equal(await reply({}, game, content), "b2b4");
  assert.equal(opponentName({ opponent: 1000 }, content), "1000");
});

test("ouvertures : lignes, plans et exercices jouables avec chess.js", () => {
  for (const o of openings) {
    for (const item of [...o.lines, ...o.exercises]) {
      const board = new Chess(item.steps[0].fen);
      for (const s of item.steps) {
        assert.equal(board.fen(), s.fen);
        if (s.user) assert.deepEqual(legalCodes(board).sort(), [...s.legal].sort());
        assert.equal(board.move(s.move.slice(0, -1)).san, s.san);
      }
      assert.equal(board.fen(), item.final);
    }
    for (const plan of o.plans) {
      const board = new Chess(o.fen);
      for (const code of plan.moves) {
        assert.ok(legalCodes(board).includes(code), `${o.id} : ${code}`);
        board.move(code.slice(0, -1));
      }
    }
    const game = newGame({ opening: o, bot: content.bots[0] });
    assert.deepEqual([game.kind, game.color, game.startFen], ["opening", o.side, o.fen]);
  }
});

test("ouvertures : révisions suivies par ligne, sans toucher aux leçons", () => {
  const o = openings.find((x) => x.gambit);
  const states = openingStates([o], content.mastery, [{ lesson: `op:${o.id}/1`, correct: 5, total: 5, ts: 0 }]);
  assert.deepEqual([...states.values()].map((s) => s.mastered), [false, true, ...o.lines.slice(2).map(() => false), false]);
});

test("notation : chaque question a une seule bonne réponse, atteignable", () => {
  const kinds = new Set();
  for (const lesson of notation) {
    for (const raw of lesson.items) {
      kinds.add(raw.kind);
      const item = toItem(raw);
      for (const s of item.steps) {
        if (s.choices) assert.equal(s.choices.filter((c) => c === s.expected).length, 1);
        if (s.choices) assert.equal(new Set(s.choices).size, s.choices.length);
        if (s.legal) assert.deepEqual([...s.legal].sort(), legalCodes(new Chess(s.fen)).sort());
        if (s.legal) assert.ok(s.legal.includes(s.move));
      }
      assert.ok(item.explain && item.final, lesson.id);
    }
  }
  assert.deepEqual([...kinds].sort(), ["name", "play", "quiz", "read", "square"]);
});

test("notation : l'explication suit le coup signe par signe", () => {
  const after = (moves) => {
    const board = new Chess();
    moves.split(" ").forEach((m) => board.move(m));
    return board.fen();
  };
  const two = after("e4 e6 d4 d5 Nc3 dxe4 Nxe4 c5 Nf3 cxd4 Nxd4 Nc6 Nb5 Qb6");
  assert.equal(
    explainMove(two, "b5d6"),
    "C : le cavalier. b : celui de la colonne b. L'autre, en e4, pouvait aussi y aller. d6 : la case d'arrivée. « + » : échec.",
  );
  assert.equal(explainMove(after("e4 d5"), "e4d5"), "Pas de lettre de pièce : c'est le pion de la colonne e. x : prend en d5.");
  assert.match(explainMove(after("e4 e6 e5 d5"), "e5d6"), /en passant\.$/);
  assert.match(explainMove("6k1/5ppp/8/8/3R4/8/5PPP/3R2K1 w - - 0 1", "d1d2"), /^T : la tour\. 1 : celle de la rangée 1\./);
  assert.match(explainMove("3r2k1/4P1pp/8/8/8/8/6PP/6K1 w - - 0 1", "e7d8q"), /=D : le pion devient une dame\. « \+ » : échec\.$/);
  assert.match(explainMove(after("e4 e5 Nf3 Nc6 Bc4 Bc5"), "e1g1"), /^O-O : petit roque/);
  assert.ok(nameChoices(two, "b5d6").includes("Ced6+"), "le coup jumeau doit être proposé");
});

test("notation : tirages variés et toujours jouables", () => {
  const positions = json("../../app/data/puzzles.json").map((p) => p.fen);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const items = drill("play", positions, 200, random);
  assert.ok(items.every((x) => x.steps[0].legal.includes(x.steps[0].move)));
  const precise = items.filter((x) => /Joue [CTDF]([a-h]|\d)x?[a-h]\d/.test(x.prompt)).length;
  assert.ok(precise > 40 && precise < 160, String(precise));
  for (const x of drill("name", positions, 100, random)) assert.ok(x.steps[0].choices.length >= 3 && x.steps[0].choices.includes(x.steps[0].expected));
  const squares = drill("square", positions, 20, random);
  assert.ok(squares.some((x) => x.flip) && squares.some((x) => !x.flip));
});

test("stratégie : chaque coup demandé est jouable, et les coups « aussi bons » sont de vrais autres coups", () => {
  for (const lesson of [...strategy, ...tartakover]) {
    for (const item of lesson.items) {
      const board = new Chess(item.steps[0].fen);
      assert.ok(item.steps.some((s) => s.user), lesson.id);
      for (const s of item.steps) {
        assert.equal(board.fen(), s.fen);
        if (s.user) {
          assert.deepEqual([...s.legal].sort(), legalCodes(board).sort());
          assert.equal(item.flip, board.turn() === "b", lesson.id);
          for (const near of s.near || []) assert.ok(s.legal.includes(near) && near !== s.move);
          if (item.guess) assert.ok(s.note, `${lesson.id} : un coup trouvé doit être expliqué`);
        }
        board.move(s.move.slice(0, -1));
      }
      assert.equal(board.fen(), item.final);
    }
  }
});

test("cours : une leçon due passe avant la suivante", () => {
  const [a, b] = strategy;
  const runs = [{ lesson: strategyKey(a.id), correct: 5, total: 5, ts: 0 }];
  const states = courseStates([a, b], strategyKey, content.mastery, runs);
  const { due } = states.get(strategyKey(a.id)).card;
  assert.equal(nextInCourse(states, due - 1).lesson.short, b.id);
  assert.equal(nextInCourse(states, due).lesson.short, a.id);
});

test("Reprise : ce qui est noté d'un exercice interrompu", () => {
  const { items } = content.lessons.find((x) => !x.game);
  const fresh = { k: 0, step: 0, missed: false, phase: "ask", results: [] };
  assert.equal(started(items, fresh), false, "rien à reprendre avant la première réponse");
  assert.equal(started(items, { ...fresh, missed: true }), true);
  assert.equal(started(items, { ...fresh, k: 1, results: [true] }), true);
  assert.equal(whereabouts(items, { ...fresh, k: 2 }), `exercice 3 sur ${items.length}`);
  assert.equal(whereabouts(items, { ...fresh, k: 2, phase: "done" }), `exercice 4 sur ${items.length}`);
  assert.equal(whereabouts(items, { ...fresh, k: items.length - 1, phase: "done" }), `exercice ${items.length} sur ${items.length}`);
  const [line] = openings[0].lines;
  const mine = line.steps.filter((s) => s.user).length;
  assert.equal(whereabouts([line], { ...fresh, results: [true, false] }), `coup 3 sur ${mine}`);
  assert.equal(signature(items), signature(structuredClone(items)));
  assert.notEqual(signature(items), signature(items.slice(1)), "une leçon modifiée ne se reprend pas");
});

test("Reprise : la partie d'entraînement non terminée", () => {
  const [drill, other] = Object.values(content.sparrings);
  const played = { ...newGame({ sparring: drill }), moves: ["e2e4"] };
  assert.equal(unfinished([played, newGame({ sparring: drill })], { sparring: drill.id }), played, "une partie sans coup ne compte pas");
  assert.equal(unfinished([{ ...played, result: "loss" }], { sparring: drill.id }), null);
  assert.equal(unfinished([played], { sparring: other.id }), null);
});

// --- finales à jouer (D-029) ---

const { endgames } = json("../../app/generated/endgames.json");
const finale = (id) => endgames.find((e) => e.id === id);
/** Moteur de test : `evals` associe le début d'un FEN à une éval du point de vue des blancs. */
const oracle = (evals, rest = 0) => ({
  asked: [],
  async evaluate(fen, depth) {
    this.asked.push([fen, depth]);
    const key = Object.keys(evals).find((k) => fen.startsWith(k));
    return { cp: key ? evals[key] : rest, mate: null, best: "e5e6", winner: null };
  },
});
const played = (e, moves, more = {}) => ({ ...newGame({ sparring: asSparring(e, []) }), moves, ...more });

test("finales : chaque essai change de position, puis passe au miroir", () => {
  const e = finale("pion-gagner");
  const games = [];
  const fens = e.fens.flatMap(() => [0, 1]).map(() => {
    const fen = nextFen(e, games);
    games.push({ sparring: e.id, moves: ["e5e6"] });
    assert.ok(new Chess(fen).moves().length);
    return fen.split(" ")[0];
  });
  assert.equal(new Set(fens).size, 2 * e.fens.length);
  assert.equal(fens[0], "4k3/8/8/4K3/4P3/8/8/8");
  assert.equal(fens[e.fens.length], "3k4/8/8/3K4/3P4/8/8/8");
  assert.equal(nextFen(e, [{ sparring: e.id, moves: [] }]).split(" ")[0], fens[0]); // partie ouverte sans jouer
});

test("finales : une faute est confirmée, située et peut être reprise", async () => {
  const e = finale("pion-gagner");
  const game = played(e, ["e5d5", "e8d7"]); // les deux premières positions sont encore gagnées
  const kept = { ...game, moves: ["e5e6"] };
  assert.equal(await findSlip(oracle({}, 600), kept, "win"), null);
  const lost = { ...game, moves: [...game.moves, "e4e5"] };
  const last = await findSlip(oracle({ "8/3k4/8/3KP3": 0 }, 600), lost, "win");
  assert.deepEqual(last, { ply: 2, best: "e5e6" });
  // Déjà nulle avant le dernier coup : la faute est plus ancienne.
  const older = await findSlip(oracle({ "4k3/8/8/4K3": 600 }, 0), lost, "win");
  assert.equal(older.ply, 0);
  const again = retake({ ...lost, slip: last });
  assert.deepEqual([again.moves, again.slip, again.retakes], [["e5d5", "e8d7"], null, 1]);
  // Un premier regard inquiet, démenti par le second : rien n'est annoncé.
  let looks = 0;
  const wavering = { evaluate: async () => ({ cp: looks++ ? 600 : 0, mate: null, best: "e5e6", winner: null }) };
  assert.equal(await findSlip(wavering, kept, "win"), null);
  assert.equal(looks, 2);
});

test("finales : un pat se reprend, une nulle voulue non", async () => {
  const e = finale("mat-dame");
  const sparring = { ...asSparring(e, []), fen: "7k/8/5K2/8/8/8/6Q1/8 w - - 0 1" };
  const game = push(newGame({ sparring }), "g2g6", sparring);
  assert.equal(game.reason, "objectif manqué : pat");
  const open = await missedWin(oracle({}), game);
  assert.deepEqual([open.result, open.finished, open.slip.ply, open.slip.why], [null, null, 0, "pat"]);
  const held = { ...game, reason: "objectif atteint : pat" };
  assert.equal(await missedWin(oracle({}), held), held);
});

test("finales : la partie s'arrête une fois le pion promu", async () => {
  const e = finale("pion-gagner");
  const start = "8/P7/8/8/8/1K6/8/6k1 w - - 0 1";
  const game = { ...played(e, []), startFen: start };
  assert.equal(await settled(oracle({}, 900), { ...game, moves: [] }, e), null);
  assert.match(await settled(oracle({}, 900), { ...game, moves: ["a7a8q", "g1f2"] }, e), /grosse pièce/);
  assert.equal(await settled(oracle({}, 0), { ...game, moves: ["a7a8q", "g1f2"] }, e), null);
  assert.equal(await settled(oracle({}, 900), { ...game, moves: ["a7a8q", "g1f2"] }, finale("mat-dame")), null);
});

test("finales : l'adversaire évite de répéter et tend un piège", async () => {
  const e = finale("pion-annuler");
  const game = played(e, ["e7d7"]);
  const from = boardOf(game).fen();
  const engine = {
    async scores(fen) {
      if (fen === from) return ["d5c5", "d5e4", "e5e6"].map((move) => ({ move, cp: 0 }));
      const trap = fen.includes(" b ") && fen.startsWith("8/3k4/4P3"); // deux réponses sur trois perdent
      return [0, trap ? -900 : 0, trap ? -900 : 0].map((cp) => ({ move: "x", cp }));
    },
  };
  assert.equal(await endgameReply(engine, game, "draw"), "e5e6");
  assert.equal(await endgameReply({ scores: async () => [{ move: "e5e6", cp: 900 }, { move: "d5e4", cp: 0 }] }, game, "draw"), "e5e6");
});

test("finales : acquise du premier coup, à moitié après une reprise", () => {
  const done = (id, more) => ({ sparring: id, moves: ["a", "b", "c"], result: "win", reason: "objectif atteint : pat", finished: DAY, ...more });
  const games = [
    done("mat-dame"),
    done("mat-tour", { retakes: 1 }),
    done("lucena", { result: "draw", reason: "objectif manqué : pat" }),
    done("philidor", { moves: [] }),
    { kind: "assess", result: "win", moves: ["a"], sparring: null, finished: 1 },
  ];
  const states = endgameStates(endgames, content.mastery, games);
  assert.deepEqual(["mat-dame", "mat-tour", "lucena", "philidor"].map((id) => states.get(id).score), [1, 0.5, 0, null]);
  assert.ok(states.get("mat-dame").mastered && !states.get("mat-tour").mastered);
  assert.ok(states.get("mat-tour").card.due < states.get("mat-dame").card.due);
  assert.equal(record("mat-dame", games), 2);
  assert.equal(record("mat-tour", games), null);
  assert.equal(nextEndgame(endgameStates(endgames, content.mastery, []), 600, DAY).lesson.id, "mat-deux-tours");
  // Tout ce qui est du niveau est acquis : on passe à la suite.
  const easy = endgames.filter((x) => x.low <= 700).map((x) => done(x.id));
  assert.ok(nextEndgame(endgameStates(endgames, content.mastery, easy), 600, DAY).lesson.low > 700);
});

// --- séance du jour (D-027) ---

const puzzles = json("../../app/data/puzzles.json");
const NOW = new Date(2026, 5, 15, 12).getTime();
const wrong = (id, tag, age, fen = id) => ({ id, tag, fen, ts: NOW - age * DAY });
const daily = (more = {}) =>
  compose({ content, openings, notation, strategy, puzzles, runs: [], mistakes: [], reviews: [], tactics: [], waiting: [], elo: 900, now: NOW, random: () => 0.5, ...more });
const answer = (mistake, grade, age, tag = "hanging_piece") => ({ mistake, tag, grade, ts: NOW - age * DAY });

test("erreur acquise : trois réussites de suite, à des jours différents", () => {
  const state = (...reviews) => followMistakes([wrong("a", "hanging_piece", 60)], reviews)[0];
  assert.equal(state().card, null);
  assert.equal(state(answer("a", 3, 20), answer("a", 3, 20), answer("a", 3, 20)).streak, 1, "le même jour ne compte qu'une fois");
  assert.equal(state(answer("a", 3, 30), answer("a", 3, 20), answer("a", 3, 10)).acquired, true);
  assert.equal(state(answer("a", 3, 30), answer("a", 1, 20), answer("a", 3, 10)).streak, 1);
  assert.equal(state(answer("a", 3, 30), answer("a", 3, 20), answer("a", 3, 10), answer("a", 1, 5)).acquired, false);
});

test("points faibles : les erreurs récentes pèsent plus, les acquises plus du tout", () => {
  const mistakes = [wrong("a", "hanging_piece", 200), wrong("b", "hanging_piece", 200), wrong("c", "missed_mate", 1), wrong("d", "king_safety", 0)];
  const reviews = [30, 20, 10].map((age) => answer("d", 3, age, "king_safety"));
  assert.deepEqual(weaknesses(followMistakes(mistakes, reviews), NOW), [
    { tag: "missed_mate", count: 1 },
    { tag: "hanging_piece", count: 2 },
  ]);
});

test("séance sans historique : une leçon du niveau et de la tactique, un quart d'heure environ", () => {
  for (const elo of [450, 900, 1300, 1900]) {
    const { steps, seconds, weak } = daily({ elo });
    assert.deepEqual(weak, []);
    assert.equal(steps.filter((s) => s.kind === "lesson").length, 1);
    assert.ok(steps.filter((s) => s.kind === "puzzle").length >= 2);
    assert.ok(Math.abs(seconds - TARGET) <= 120, `${elo} : ${seconds} s`);
    assert.equal(new Set(steps.map((s) => s.id || s.key)).size, steps.length, "pas de doublon");
  }
});

test("séance : révisions dues d'abord, puis le point faible en leçon et en tactique", () => {
  const mistakes = [
    wrong("due", "hanging_piece", 40), wrong("plus-tard", "hanging_piece", 40), wrong("acquise", "hanging_piece", 40),
    ...[1, 2, 3, 4].map((n) => wrong(`mat${n}`, "missed_mate", n)), wrong("copie", "missed_mate", 9, "mat1"), wrong("roi", "king_safety", 3),
  ];
  const reviews = [
    answer("due", 1, 5), answer("plus-tard", 3, 0),
    ...[39, 30, 20].map((age) => answer("acquise", 3, age)),
  ];
  const missed = puzzles.find((p) => p.level === 1);
  const { steps, seconds, theme } = daily({ mistakes, reviews, tactics: [{ puzzle: missed.id, ok: false, ts: NOW - 5 * DAY }] });
  assert.deepEqual(steps.filter((s) => s.kind === "mistake").map((s) => s.id), ["due", "mat1", "mat2", "roi"]);
  assert.deepEqual(steps[4], { kind: "puzzle", id: missed.id, fresh: false });
  const lesson = content.lessons.find((x) => x.id === steps[5].key);
  assert.ok(lesson.tags.includes("missed_mate"));
  assert.equal(theme, "mate");
  const fresh = steps.slice(6).map((s) => puzzles.find((p) => p.id === s.id));
  assert.ok(fresh.filter((p) => p.theme.startsWith("mate")).length >= fresh.length / 2);
  assert.ok(seconds <= TARGET + 120);
});

test("séance chargée : elle reste courte, une leçon commencée ou due passe avant une nouvelle", () => {
  const mistakes = Array.from({ length: 80 }, (_, i) => wrong(`m${i}`, "calculation_error", i));
  const tactics = puzzles.slice(0, 40).map((p) => ({ puzzle: p.id, ok: false, ts: NOW - 9 * DAY }));
  const runs = content.lessons.map((x, i) => ({ lesson: x.id, correct: 1, total: 4, ts: NOW - (40 - i) * DAY }));
  const full = daily({ mistakes, tactics, runs });
  assert.ok(full.seconds <= TARGET + 150, String(full.seconds));
  assert.equal(full.steps.find((s) => s.kind === "lesson").key, content.lessons[0].id);
  const begun = daily({ runs, waiting: [{ key: "no:drill/play" }, { key: "st:menace" }] });
  assert.deepEqual(begun.steps.find((s) => s.kind === "lesson"), { kind: "lesson", key: "st:menace", why: "commencée" });
  const all = units(content, openings, notation, strategy);
  for (const u of all.values()) assert.ok(u.title && u.path && u.raw.length && u.idea.length, u.key);
});

test("tout est appris : la séance reste possible", () => {
  const runs = [...units(content, openings, notation, strategy).keys()].map((lesson) => ({ lesson, correct: 1, total: 1, ts: NOW }));
  const tactics = puzzles.map((p) => ({ puzzle: p.id, ok: true, ts: NOW }));
  const { steps, seconds } = daily({ runs, tactics });
  assert.ok(steps.every((s) => s.kind === "puzzle"));
  assert.ok(Math.abs(seconds - TARGET) <= 120);
});

test("déroulé : une position ratée revient une fois à la fin, sans compter dans le score", () => {
  let s = begin([{ kind: "puzzle", id: "a" }, { kind: "puzzle", id: "b" }], NOW);
  s = advance(s, { total: 1, failed: true, spent: 10 }, NOW + 1);
  s = advance(s, { good: 1, total: 1, spent: 10 }, NOW + 2);
  assert.equal(s.finished, null);
  assert.deepEqual(s.steps[2], { kind: "puzzle", id: "a", retry: true });
  assert.ok(running(s, NOW + 3));
  assert.equal(running(s, NOW + DAY), null, "le lendemain, une nouvelle séance");
  s = advance(s, { total: 1, failed: true, spent: 5 }, NOW + 4);
  assert.deepEqual([s.good, s.total, s.spent, s.steps.length], [1, 2, 25, 3]);
  assert.ok(doneToday(s, NOW + 5));
  assert.equal(doneToday(s, NOW + DAY), false);
});
