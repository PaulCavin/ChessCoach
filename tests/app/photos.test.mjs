// Lecture des photos (D-024) : règles, géométrie et recherche des coups, sans navigateur.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fromFen, legal, placement, uciOfMove } from "../../app/js/moves.js";
import { boardAt, START, startFrom } from "../../app/js/photo-game.js";
import { catalogue, fromHere } from "../../app/js/known.js";
import { certain, findLines, following, positions } from "../../app/js/reconstruct.js";
import { canReach, decisive, losses, reachable, solve } from "../../app/js/solve.js";
import { camera, homography, Photo, project, refineCorners, validCorners } from "../../app/js/vision.js";
import { Chess } from "../../app/vendor/chess.js";

const { games } = JSON.parse(readFileSync(new URL("vectors.json", import.meta.url)));
const uci = (m) => m.from + m.to + (m.promotion || "");

function agree(fen) {
  const board = new Chess(fen);
  const theirs = new Map(board.moves({ verbose: true }).map((m) => [uci(m), m.after.split(" ").slice(0, 3).join(" ")]));
  const ours = legal(fromFen(fen));
  assert.deepEqual(ours.map(uciOfMove).sort(), [...theirs.keys()].sort(), fen);
  for (const m of ours) {
    const [rows, turn, castle] = theirs.get(uciOfMove(m)).split(" ");
    assert.equal(placement(m.next.b), rows, `${fen} ${uciOfMove(m)}`);
    assert.equal(m.next.white, turn === "w");
    assert.equal([..."KQkq"].filter((_, i) => m.next.castle & (1 << i)).join("") || "-", castle, `${fen} ${uciOfMove(m)}`);
  }
}

test("coups légaux : mêmes coups et mêmes positions que chess.js", () => {
  const tricky = [
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", // roques, clouages
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R b KQkq - 0 1",
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", // prise en passant interdite par un clouage
    "8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 1",
    "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", // promotions, échecs
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
  ];
  tricky.forEach(agree);
  for (const g of games.slice(0, 6)) {
    const board = new Chess();
    for (const move of g.moves) {
      board.move(move);
      agree(board.fen());
    }
  }
});

test("géométrie : la place de l'appareil photo est retrouvée", () => {
  const [focal, width, height] = [1100, 1280, 960];
  const eye = [4.8, -4.5, 9];
  const norm = (v) => v.map((x) => x / Math.hypot(...v));
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const ahead = norm([4 - eye[0], 4 - eye[1], -eye[2]]);
  const right = norm(cross(ahead, [0, 0, 1]));
  const down = cross(ahead, right);
  const see = (x, y) => {
    const v = [x - eye[0], y - eye[1], -eye[2]];
    return [width / 2 + (focal * dot(v, right)) / dot(v, ahead), height / 2 + (focal * dot(v, down)) / dot(v, ahead)];
  };
  const corners = [see(0, 0), see(8, 0), see(8, 8), see(0, 8)];
  camera(corners, width, height).forEach((v, i) => assert.ok(Math.abs(v - eye[i]) < 0.02, `${v} au lieu de ${eye[i]}`));
  project(homography(corners), 3, 5).forEach((v, i) => assert.ok(Math.abs(v - see(3, 5)[i]) < 1e-6));
  assert.ok(validCorners(corners, width, height));
  assert.ok(!validCorners([corners[0], corners[2], corners[1], corners[3]], width, height));
});

/** Échiquier vu exactement d'en haut, une pastille par pièce, avec un peu de bruit. */
function picture(b, corner = 40, side = 60) {
  const size = 2 * corner + 8 * side;
  const data = new Uint8ClampedArray(4 * size * size);
  let seed = 9;
  const noise = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 16;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [f, r] = [Math.floor((x - corner) / side), 7 - Math.floor((y - corner) / side)];
      let color = [90, 80, 70];
      if (f >= 0 && f < 8 && r >= 0 && r < 8) {
        color = (f + r) % 2 ? [225, 200, 160] : [135, 90, 55];
        const piece = b[r * 8 + f];
        const d = Math.hypot(((x - corner) % side) - side / 2, ((y - corner) % side) - side / 2) / side;
        if (piece && d < 0.33) color = (piece >> 3 ? [45, 35, 30] : [245, 235, 215]).map((c) => (d > 0.29 ? 0.7 * c : c));
      }
      const n = noise();
      data.set([color[0] + n, color[1] + n, color[2] + n, 255], 4 * (y * size + x));
    }
  }
  const [a, z] = [corner, corner + 8 * side];
  return { image: { data, width: size, height: size }, corners: [[a, z], [z, z], [z, a], [a, a]] };
}

test("photo : coins recalés, coups retrouvés, question sur l'ordre", async () => {
  const played = ["e2e4", "e7e5", "g1f3", "b8c6"];
  const after = boardAt(START, played).fen();
  const { image, corners } = picture(fromFen(after).b);
  const before = fromFen(START).b;
  const clumsy = corners.map(([x, y], i) => [x + [6, -5, 4, -6][i], y + [-5, 6, 5, -4][i]]);
  const refined = refineCorners(image, clumsy, before);
  refined.corners.forEach((c, i) => assert.ok(Math.hypot(c[0] - corners[i][0], c[1] - corners[i][1]) < 4, `coin ${i} : ${c}`));
  assert.ok(refineCorners(image, [corners[1], corners[2], corners[3], corners[0]], before).contrast < 0, "damier tourné d'un quart");
  const photo = new Photo(image, refined.corners);
  const seen = photo.read(before);
  assert.deepEqual([...seen].map((p) => p && (p >> 3) + 1), [...fromFen(after).b].map((p) => p && (p >> 3) + 1));
  assert.ok(!photo.upsideDown(seen));
  assert.ok(photo.upsideDown(seen.map((p) => p && p ^ 8)));
  const { lines } = await findLines(photo, START);
  assert.equal(placement(positions(lines)[0]), after.split(" ")[0]);
  const same = lines.filter((l) => l.b.join() === lines[0].b.join());
  assert.equal(same.length, 4); // deux ordres possibles pour chaque camp
  assert.deepEqual(certain(same).options.sort(), ["e2e4", "g1f3"]);
  const step = certain(following(same, ["e2e4"]));
  assert.deepEqual(step.moves, ["e2e4"]);
  assert.deepEqual(step.options.sort(), ["b8c6", "e7e5"]);
  assert.deepEqual(certain(following(same, ["e2e4", "e7e5"])), { moves: played, options: [] });
});

test("position corrigée à la main : suites exactes, ou aucune", async () => {
  for (const [g, from, to] of [[0, 0, 5], [1, 20, 26], [2, 41, 44]]) {
    const { moves } = games[g];
    const start = boardAt(START, moves.slice(0, from)).fen();
    const target = fromFen(boardAt(START, moves.slice(0, to)).fen()).b;
    const lines = await solve(target, start);
    assert.ok(lines.length > 0);
    for (const l of lines) assert.equal(placement(fromFen(boardAt(start, l.moves).fen()).b), placement(target));
  }
  assert.deepEqual((await solve(fromFen(START).b, START)).map((l) => l.moves), [[]]);
  const impossible = fromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKB1Q w - - 0 1").b;
  assert.equal((await solve(impossible, START)).length, 0);
  assert.ok(!reachable(impossible, START));
});

// Partie de l'utilisateur, photographiée une seule fois après ces 15 demi-coups.
const TENNISON = "e2e4 d7d5 g1f3 d5e4 f3g5 g8f6 d2d3 e4d3 f1d3 h7h6 g5f7 e8f7 d3g6 f7g6 d1d8".split(" ");
const at = (name) => name.charCodeAt(0) - 97 + 8 * (name[1] - 1);
const target = fromFen(boardAt(START, TENNISON).fen()).b;

test("gambit plein de prises : une suite est trouvée, et les réponses sur les prises sont respectées", async () => {
  assert.ok(reachable(target, START));
  const lost = losses(fromFen(START).b, target);
  assert.deepEqual(lost, [{ piece: 1, count: 2 }, { piece: 2, count: 1 }, { piece: 3, count: 1 }, { piece: 9, count: 2 }, { piece: 13, count: 1 }]);
  const lines = await solve(target, START);
  assert.ok(lines.length > 0);
  for (const l of lines) assert.equal(placement(fromFen(boardAt(START, l.moves).fen()).b), placement(target));
  const facts = [{ piece: 3, at: at("g6"), by: 14 }, { piece: 2, at: at("f7") }];
  const sure = await solve(target, START, { facts });
  assert.ok(sure.length > 0);
  for (const { takes } of sure) {
    assert.deepEqual(takes.filter((t) => t.piece === 3).map(({ at: square, by }) => [square, by]), [[at("g6"), 14]]);
    assert.deepEqual(takes.filter((t) => t.piece === 2).map((t) => t.at), [at("f7")]);
  }
  const known = await solve(target, START, { book: [{ moves: TENNISON }] });
  assert.ok(known.some((l) => l.moves.join() === TENNISON.join()), "la suite connue est parmi les réponses");
});

test("question décisive : la prise qui départage le mieux, jamais deux fois la même", () => {
  const line = (...takes) => ({ takes: takes.map(([piece, square, by]) => ({ piece, at: at(square), by })) });
  const lines = [line([3, "f7", 14], [13, "d8", 5]), line([3, "g6", 14], [13, "d8", 5]), line([3, "g6", 14], [13, "d8", 5])];
  const lost = [{ piece: 3, count: 1 }, { piece: 13, count: 1 }];
  const question = decisive(lines, lost);
  assert.equal(question.piece, 3);
  assert.deepEqual(question.options.map(([t]) => t.at), [at("g6"), at("f7")]);
  assert.equal(decisive(lines, lost, [3]), null, "la dame est toujours prise en d8");
  assert.equal(decisive(lines, lost, [3], true).piece, 13, "sauf si le joueur a refusé la suite");
  assert.equal(decisive([], lost).piece, 13);
  assert.ok(canReach(3, at("f1"), at("g6")) && !canReach(3, at("f1"), at("d8")) && !canReach(1, at("e4"), at("e3")));
});

test("suites connues : coups légaux, reconnues d'après une seule photo", async () => {
  const catalog = catalogue(JSON.parse(readFileSync(new URL("../../app/generated/openings.json", import.meta.url))));
  assert.ok(catalog.length > 60);
  const book = fromHere(catalog, START);
  assert.ok(book.some((k) => k.name === "Gambit Tennison" && k.moves.join() === TENNISON.join()));
  assert.equal(fromHere(catalog, boardAt(START, TENNISON.slice(0, 5)).fen())[0].moves[0], TENNISON[5]);
  const { image, corners } = picture(target);
  const photo = new Photo(image, corners);
  photo.read(fromFen(START).b);
  const { lines } = await findLines(photo, START, { book });
  assert.deepEqual(lines[0].moves, TENNISON);
});

test("position de départ : roques déduits, positions impossibles refusées", () => {
  const squares = (rows) => fromFen(`${rows} w - - 0 1`).b;
  assert.equal(startFrom(squares("r3k2r/8/8/8/8/8/8/4K2R"), "w"), "r3k2r/8/8/8/8/8/8/4K2R w Kkq - 0 1");
  assert.throws(() => startFrom(squares("4k3/8/8/8/8/8/8/8"), "w"), /un seul roi blanc/);
  assert.throws(() => startFrom(squares("4k2P/8/8/8/8/8/8/4K3"), "w"), /pion/);
  assert.throws(() => startFrom(squares("4k3/8/8/8/8/8/4R3/4K3"), "w"), /échec/);
  assert.ok(startFrom(squares("4k3/8/8/8/8/8/4R3/4K3"), "b"));
});
