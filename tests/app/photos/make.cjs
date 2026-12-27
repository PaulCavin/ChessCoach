// Fabrique les images de synthèse qui servent à essayer la lecture des photos (D-024). Rien à relancer en temps normal.
//   npm install --prefix /tmp/three three
//   node make.cjs /tmp/three partie                refait les photos de photos.cjs
//   node make.cjs /tmp/three mesure /tmp/mesure 99 fait 96 photos (12 parties), à lire avec measure.mjs
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const [three, mode, out = __dirname, start = "99"] = process.argv.slice(2);
const SETS = {
  bois: { bg: "#7a6a58", frame: "#4a2d1a", light: "#d9b98a", dark: "#8a5a34", white: "#e3c795", black: "#3b241a", grain: 0.06, gloss: 0.45 },
  vinyle: { bg: "#9a9a98", frame: "#e8e6da", light: "#ecead8", dark: "#3f7048", white: "#efe9d6", black: "#1d1d1f", grain: 0.02, gloss: 0.7 },
  brun: { bg: "#c9c2b5", frame: "#2f1c12", light: "#c99d66", dark: "#5b341d", white: "#d8b27a", black: "#2a1810", grain: 0.08, gloss: 0.35 },
  bleu: { bg: "#5c4a3c", frame: "#dfe3e8", light: "#dfe3e8", dark: "#4a6a92", white: "#f3efe4", black: "#252423", grain: 0.02, gloss: 0.6 },
};

async function main() {
  const { Chess } = await import("../../../app/vendor/chess.js");
  const server = http.createServer((request, response) => {
    const file = request.url === "/" ? path.join(__dirname, "scene.html") : path.join(three, path.normalize(request.url));
    if (!fs.existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": file.endsWith("html") ? "text/html" : "text/javascript" });
    response.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction("window.ready");
  fs.mkdirSync(out, { recursive: true });
  const shoot = async (file, options) => {
    const { url, corners } = await page.evaluate((o) => window.shoot(o), options);
    fs.writeFileSync(path.join(out, file), Buffer.from(url.split(",")[1], "base64"));
    return corners.map((c) => c.map(Math.round));
  };
  const after = (moves) => {
    const board = new Chess();
    moves.forEach((m) => board.move(m));
    return board.fen();
  };

  if (mode === "partie") {
    const moves = "e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#".split(" ");
    const photos = [];
    for (const [i, n] of [3, 6, 10, 14].entries()) {
      const file = `partie-${i + 1}.jpg`;
      const corners = await shoot(file, { ...SETS.bois, fen: after(moves.slice(0, n)), seed: 40 + i, jitter: 0.14, ambient: 1.3, sun: 2,
        sx: i - 3, sz: 3, elev: 60 + i, az: 4 * i - 6, dist: 12, roll: i - 1, ox: 0.1 * i, q: 0.72 });
      photos.push({ file, moves: n, corners });
    }
    fs.writeFileSync(path.join(out, "partie.json"), JSON.stringify({ moves, photos }, null, 1));
    // Une seule photo après un gambit plein de prises, avec un dernier coup que l'appli ne connaît pas d'avance.
    const gambit = "e4 d5 Nf3 dxe4 Ng5 Nf6 d3 exd3 Bxd3 h6 Nxf7 Kxf7 Bg6+ Kxg6 Qxd8 Nc6".split(" ");
    const corners = await shoot("gambit.jpg", { ...SETS.vinyle, fen: after(gambit), seed: 61, jitter: 0.1, ambient: 1.4, sun: 1.8,
      sx: 2, sz: 3, elev: 66, az: 5, dist: 12, roll: 1, ox: 0, q: 0.72 });
    fs.writeFileSync(path.join(out, "gambit.json"), JSON.stringify({ moves: gambit, photos: [{ file: "gambit.jpg", moves: gambit.length, corners }] }, null, 1));
  } else {
    let seed = +start;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const { games } = JSON.parse(fs.readFileSync(path.join(__dirname, "../vectors.json"), "utf8"));
    const cases = [];
    for (let g = 0; g < 12; g++) {
      const [name, set] = Object.entries(SETS)[g % 4];
      const { moves } = games[g + 12];
      const height = 0.85 + 0.3 * random(); // des jeux plus ou moins hauts que ce que l'appli suppose
      const elev = [62, 50, 72, 56, 42, 80][g % 6];
      const photos = [];
      let ply = 0;
      for (let k = 0; k < 8; k++) {
        ply += [2, 3, 4, 5, 2, 6, 3, 4][(k + g) % 8];
        const file = `${g}-${k}.jpg`;
        const corners = await shoot(file, { ...set, fen: after(moves.slice(0, ply)), seed: 1000 + g * 100 + k, jitter: 0.16, height,
          ambient: 1.1 + 0.8 * random(), sun: 1.5 + 1.5 * random(), sx: 10 * random() - 5, sz: 10 * random() - 5,
          elev: elev + 6 * random() - 3, az: (g % 3 === 2 ? 180 : 0) + 24 * random() - 12, dist: 11.5 + (65 - elev) * 0.02 + random(),
          roll: 6 * random() - 3, ox: 0.6 * random() - 0.3, oz: 0.6 * random() - 0.3, exposure: 0.8 + 0.5 * random() });
        photos.push({ file, moves: ply, corners });
      }
      cases.push({ set: name, moves, photos });
    }
    fs.writeFileSync(path.join(out, "mesure.json"), JSON.stringify(cases));
  }
  await browser.close();
  server.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
