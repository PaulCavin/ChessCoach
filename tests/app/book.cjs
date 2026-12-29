// « Mon livre » sur un téléphone simulé, coupure du réseau comprise. Mêmes prérequis que e2e.cjs :
//   node tests/app/book.cjs /tmp/www [dossier des captures]
// Les « pages » sont des images fabriquées ici : aucune page d'un vrai livre n'entre dans le dépôt.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const [root, shots] = process.argv.slice(2);
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml",
  png: "image/png", wasm: "application/wasm", webmanifest: "application/manifest+json" };

const server = http.createServer((request, response) => {
  let file = path.join(root, path.normalize(decodeURIComponent(request.url.split("?")[0])));
  if (file.endsWith("/")) file += "index.html";
  if (!fs.existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { "Content-Type": TYPES[path.extname(file).slice(1)] || "application/octet-stream" });
  response.end(fs.readFileSync(file));
});

async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const home = `http://127.0.0.1:${server.address().port}/ChessCoach/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const problems = [];
  const sent = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("request", (r) => r.method() !== "GET" && sent.push(r.url()));
  const shot = async (name) => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name} : la page déborde`);
    if (shots) await page.screenshot({ path: path.join(shots, `livre-${name}.png`) });
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const title = (name) => page.getByRole("heading", { name, level: 1, exact: true }).waitFor();
  const tap = async (...squares) => {
    await page.locator("svg.board").evaluate((board) => board.scrollIntoView({ block: "center" }));
    const box = await page.locator("svg.board").boundingBox();
    for (const s of squares) {
      await page.touchscreen.tap(box.x + ((s.charCodeAt(0) - 96.5) * box.width) / 8, box.y + ((8.5 - s[1]) * box.height) / 8);
    }
  };
  const stored = () => page.evaluate(async () => (await import("./js/book.js")).pages());

  await page.goto(home);
  const scans = await page.evaluate(async () => {
    const out = [];
    for (const n of [1, 2, 3]) {
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [2400, 3400];
      const ink = canvas.getContext("2d");
      ink.fillStyle = "#f6f1e4";
      ink.fillRect(0, 0, 2400, 3400);
      ink.fillStyle = "#222";
      ink.font = "120px serif";
      ink.fillText(`Page d'essai ${n}`, 200, 300);
      ink.font = "64px serif";
      for (let i = 0; i < 38; i++) ink.fillText(`${i + 1}. Texte fabriqué pour le test, ligne ${i + 1} de la page ${n}.`, 200, 480 + i * 74);
      out.push(canvas.toDataURL("image/jpeg", 0.8).split(",")[1]);
    }
    return out;
  });
  const file = (n) => ({ name: `page-${n}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(scans[n - 1], "base64") });

  await page.evaluate(async () => (await import("./js/db.js")).setSetting("startElo", 1000));
  await page.evaluate(() => (location.hash = "#/tartakover"));
  await page.getByRole("link", { name: "Ouvrir mon livre" }).tap();
  await title("Mon livre");
  await page.locator("#first").fill("12");
  await page.locator("#files").setInputFiles([file(1), file(2)]);
  await page.getByRole("link", { name: "Page 13" }).waitFor();
  assert.equal(await page.locator("#first").inputValue(), "14", "la suite est proposée");
  await page.locator("#files").setInputFiles({ name: "note.jpg", mimeType: "image/jpeg", buffer: Buffer.from("pas une image") });
  await page.getByText("n'est pas une photo lisible ici").waitFor();
  await page.locator("#first").fill("5");
  await page.locator("#files").setInputFiles(file(3));
  await page.getByRole("link", { name: "Page 5" }).waitFor();
  assert.deepEqual((await stored()).map((p) => p.number), [5, 12, 13]);
  await shot("1-pages");

  // Lire, agrandir, jouer une ligne, revenir en arrière.
  await page.getByRole("link", { name: "Page 12" }).tap();
  await title("Page 12");
  await page.waitForFunction(() => document.querySelector("#page img").naturalWidth > 0);
  assert.equal(await page.evaluate(() => document.querySelector("#page img").naturalHeight), 2000, "photo réduite");
  await tap("e2", "e4");
  await tap("e7", "e5");
  await tap("g1", "f3");
  await page.getByText("1. e4 e5 2. Cf3").waitFor();
  await button("Coup précédent").tap();
  await button("Coup suivant").tap();
  await page.getByText("1. e4 e5 2. Cf3").waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await shot("2-lecture");
  await page.locator("#page").tap();
  assert.ok(await page.evaluate(() => document.querySelector("#page").scrollWidth > 1.9 * document.querySelector("#page").clientWidth));
  await shot("3-agrandie");

  // Un diagramme recopié, son meilleur coup, puis la page suivante garde son propre échiquier.
  await page.getByRole("link", { name: "Page suivante" }).tap();
  await title("Page 13");
  await page.getByText("Aux blancs de jouer.").waitFor();
  await button("Recopier un diagramme").tap();
  await button("Vider").tap();
  await button("Jouer depuis cette position").tap();
  await page.getByText("il faut un seul roi blanc").waitFor();
  for (const [piece, square] of [["roi blanc", "g6"], ["tour blanche", "a1"], ["roi noir", "g8"]]) {
    await button(piece).tap();
    await tap(square);
  }
  await shot("4-diagramme");
  await button("Jouer depuis cette position").tap();
  await button("Meilleur coup").tap();
  await page.getByText("Mat en 1 pour les blancs.").waitFor();
  await page.getByText("Ta8#").waitFor();
  await shot("5-meilleur-coup");

  // Appli fermée puis rouverte sans réseau : tout est encore là.
  await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await title("Page 13");
  await page.waitForFunction(() => document.querySelector("#page img").naturalWidth > 0);
  assert.match((await stored())[2].board.start, /^6k1\/8\/6K1\/8\/8\/8\/8\/R7 w/);
  const backup = await page.evaluate(async () => JSON.stringify(await (await import("./js/db.js")).dump()));
  assert.ok(!backup.includes("6k1/8/6K1"), "les pages ne vont pas dans la sauvegarde");

  await page.getByText("Numéro, suppression").tap();
  await button("Supprimer cette page").tap();
  await button("Supprimer").tap();
  await title("Mon livre");
  assert.deepEqual((await stored()).map((p) => p.number), [5, 12]);
  await button("Effacer toutes les pages").tap();
  await button("Effacer").tap();
  await page.locator("#clear").waitFor({ state: "detached" });
  assert.deepEqual(await stored(), []);

  assert.deepEqual(problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)), []);
  assert.deepEqual(sent, [], "aucune page n'est envoyée");
  console.log("tout est bon");
  await browser.close();
  server.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
