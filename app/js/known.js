// Suites connues, pour reconnaître d'un coup une partie d'ouverture en photo (D-026) : celles du cours, et des gambits
// et pièges courants que le cours ne détaille pas. Ce ne sont que des propositions : le joueur confirme toujours.
import { Chess } from "../vendor/chess.js";

const EXTRA = [
  ["Gambit Tennison", "e4 d5 Nf3 dxe4 Ng5 Nf6 d3 exd3 Bxd3 h6 Nxf7 Kxf7 Bg6+ Kxg6 Qxd8"],
  ["Gambit Tennison", "Nf3 d5 e4 dxe4 Ng5 Nf6 d3 exd3 Bxd3 h6 Nxf7 Kxf7 Bg6+ Kxg6 Qxd8"],
  ["Gambit Tennison", "e4 d5 Nf3 dxe4 Ng5 Bf5 Nc3 Nf6 Bc4 e6"],
  ["Gambit letton", "e4 e5 Nf3 f5 Nxe5 Qf6 d4 d6 Nc4 fxe4"],
  ["Gambit éléphant", "e4 e5 Nf3 d5 exd5 e4 Qe2 Nf6 d3 Qxd5"],
  ["Mat de Légal", "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#"],
  ["Mat du berger", "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#"],
  ["Mat du berger", "e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#"],
  ["Mat du lion", "f3 e5 g4 Qh4#"],
  ["Piège de Blackburne", "e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#"],
  ["Attaque du foie frit", "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3"],
  ["Gambit Göring", "e4 e5 Nf3 Nc6 d4 exd4 c3 dxc3 Nxc3 Bb4 Bc4 d6"],
  ["Gambit écossais", "e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 e5 d5 Bb5 Ne4 Nxd4"],
  ["Gambit de l'aile", "e4 c5 b4 cxb4 a3 d5 exd5 Qxd5"],
  ["Gambit From", "f4 e5 fxe5 d6 exd6 Bxd6 Nf3 g5"],
  ["Gambit Staunton", "d4 f5 e4 fxe4 Nc3 Nf6 Bg5 Nc6"],
  ["Contre-gambit Falkbeer", "e4 e5 f4 d5 exd5 e4 d3 Nf6 dxe4 Nxe4"],
  ["Gambit Halloween", "e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5 Nxe5 d4 Ng6 e5 Ng8"],
  ["Gambit Marshall", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5"],
  ["Gambit Milner-Barry", "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3 cxd4 cxd4 Bd7 O-O Nxd4"],
  ["Gambit Icelandais", "e4 d5 exd5 Nf6 c4 e6 dxe6 Bxe6"],
  ["Gambit portugais", "e4 d5 exd5 Nf6 d4 Bg4 f3 Bf5"],
  ["Piège Lasker", "d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+"],
  ["Piège de l'éléphant", "d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+"],
];

/** Suites connues : [{name, moves, places}], `places[i]` étant la position (cases et trait) après i coups. */
export function catalogue({ openings }) {
  const course = openings.flatMap((o) => o.lines.map((l) => [o.name, l.steps.map((s) => s.move.replace(/n$/, ""))]));
  return [...EXTRA.map(([name, line]) => [name, line.split(" ")]), ...course].map(([name, played]) => {
    const board = new Chess();
    const place = () => board.fen().split(" ").slice(0, 2).join(" ");
    const places = [place()];
    const moves = played.map((move) => {
      const m = board.move(move);
      places.push(place());
      return m.from + m.to + (m.promotion || "");
    });
    return { name, moves, places };
  });
}

/** Ce qui peut suivre `fen` d'après le catalogue : [{name, moves}]. */
export function fromHere(catalog, fen) {
  const here = fen.split(" ").slice(0, 2).join(" ");
  return catalog
    .map(({ name, moves, places }) => ({ name, moves: places.includes(here) ? moves.slice(places.indexOf(here)) : [] }))
    .filter((line) => line.moves.length);
}
