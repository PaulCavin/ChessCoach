// Mesure de la lecture des photos (D-024), sur les images de `make.cjs … mesure`. Demande ffmpeg pour décoder les JPEG.
//   node measure.mjs /tmp/mesure [parties, par exemple 0,1,2]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fromFen, placement } from "../../../app/js/moves.js";
import { catalogue, fromHere } from "../../../app/js/known.js";
import { boardAt, START } from "../../../app/js/photo-game.js";
import { findLines, positions } from "../../../app/js/reconstruct.js";
import { Photo, refineCorners } from "../../../app/js/vision.js";

const catalog = catalogue(JSON.parse(readFileSync(new URL("../../../app/generated/openings.json", import.meta.url))));
const [dir, only] = process.argv.slice(2);
const cases = JSON.parse(readFileSync(`${dir}/mesure.json`));
const wanted = only ? only.split(",").map(Number) : [...cases.keys()];
const decode = (file) => ({
  width: 1280,
  height: 960,
  data: new Uint8ClampedArray(execFileSync("ffmpeg", ["-v", "error", "-i", `${dir}/${file}`, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1e8 })),
});
let seed = 5;
const finger = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 24; // 12 pixels d'erreur
const count = { photos: 0, first: 0, offered: 0, sure: 0, wrong: 0, moves: 0 };
for (const g of wanted) {
  let done = 0;
  for (const { file, moves, corners } of cases[g].photos) {
    const image = decode(file);
    const fen = boardAt(START, cases[g].moves.slice(0, done)).fen();
    const truth = boardAt(START, cases[g].moves.slice(0, moves)).fen().split(" ")[0];
    const placed = refineCorners(image, corners.map(([x, y]) => [x + finger(), y + finger()]), fromFen(fen).b).corners;
    const photo = new Photo(image, placed);
    photo.read(fromFen(fen).b);
    const { lines } = await findLines(photo, fen, { book: fromHere(catalog, fen) });
    const found = positions(lines).map(placement);
    const played = cases[g].moves.slice(done, moves).join();
    count.photos++;
    count.first += found[0] === truth;
    count.offered += found.includes(truth);
    count.sure += found.length === 1;
    count.wrong += found.length === 1 && found[0] !== truth;
    count.moves += lines.some((l) => l.moves.join() === played);
    done = moves;
  }
}
console.log(JSON.stringify(count));
