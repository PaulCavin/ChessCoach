// Parcours complet sur un téléphone simulé, coupure du réseau comprise. Demande Playwright et Chromium :
//   python -m chesscoach.app.build --site /tmp/www/ChessCoach
//   node tests/app/e2e.cjs /tmp/www [dossier des captures]
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const [root, shots] = process.argv.slice(2);
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml",
  png: "image/png", wasm: "application/wasm", webmanifest: "application/manifest+json", txt: "text/plain" };

const server = http.createServer((request, response) => {
  let file = path.join(root, path.normalize(decodeURIComponent(request.url.split("?")[0])));
  if (file.endsWith("/")) file += "index.html";
  if (!fs.existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { "Content-Type": TYPES[path.extname(file).slice(1)] || "application/octet-stream" });
  response.end(fs.readFileSync(file));
});

async function main() {
  const { Chess } = await import("../../app/vendor/chess.js");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const home = `http://127.0.0.1:${server.address().port}/ChessCoach/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR", acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const problems = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));

  const step = (name) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s  ${name}`);
  const shot = async (name) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(wide, false, `${name} : la page déborde en largeur`);
    if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) });
  };
  const go = async (hash, title) => {
    await page.evaluate((h) => (location.hash = h), hash);
    await page.getByRole("heading", { name: title, level: 1 }).waitFor();
  };
  /** Touche les deux cases ; l'orientation se lit sur l'échiquier affiché. */
  const tap = async (uci) => {
    const box = await page.locator("svg.board").boundingBox();
    const flipped = await page.evaluate(() => document.querySelector("svg.board text").textContent === "a" &&
      +document.querySelector("svg.board text").getAttribute("x") > 180);
    for (const sq of [uci.slice(0, 2), uci.slice(2, 4)]) {
      let f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
      if (flipped) [f, r] = [7 - f, 7 - r];
      await page.touchscreen.tap(box.x + ((f + 0.5) * box.width) / 8, box.y + ((7.5 - r) * box.height) / 8);
    }
    if (uci[4]) await page.getByRole("button", { name: "Promouvoir en dame" }).tap();
  };
  const rows = (store) => page.evaluate(async (s) => (await import("./js/db.js")).all(s), store);

  const t0 = Date.now();
  await page.goto(home);
  await page.getByRole("button", { name: /de temps en temps/ }).tap();
  await page.getByText("Elo estimé par le jeu").waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await shot("1-parcours");
  step("accueil");

  // --- à partir d'ici, plus aucun réseau ---
  await context.setOffline(true);
  server.close();
  server.closeAllConnections();
  await page.reload();
  await page.getByText("Elo estimé par le jeu").waitFor();
  step("rechargé hors connexion");

  const content = await page.evaluate(async () => (await import("./js/app.js")).content());
  const lesson = content.lessons.find((x) => !x.game);
  await go(`#/lesson/${lesson.id}`, lesson.title);
  await shot("2-lecon");
  await page.locator("#start").tap();
  for (const [i, item] of lesson.items.entries()) {
    if (i === 0) {
      await shot("3-exercice");
      const wrong = item.steps[0].legal.find((c) => c !== item.steps[0].move && !item.steps[0].accept.includes(c) && !c.endsWith("p"));
      await tap(wrong.slice(0, -1));
      await page.getByText("ce n'est pas la solution").waitFor();
    }
    for (const s of item.steps.filter((x) => x.user)) {
      await page.locator("#show").waitFor();
      await page.waitForTimeout(50);
      await tap(s.move.slice(0, -1).slice(0, 5));
    }
    await page.locator("#next").tap();
  }
  await page.getByText(`${lesson.items.length - 1} sur ${lesson.items.length} du premier coup`).waitFor();
  await page.getByText("Prochaine révision").waitFor();
  step("leçon faite");

  const model = content.lessons.find((x) => x.game);
  await go(`#/lesson/${model.id}`, model.title);
  await page.locator("#start").tap();
  while (!(await page.locator("#next").count())) {
    const button = page.locator("#show, #go").first();
    if (await button.count()) await button.tap().catch(() => {});
    else await page.waitForTimeout(60);
  }
  await page.locator("#next").tap();
  await page.getByText(/^0 sur/).waitFor();
  step("partie modèle parcourue");

  await go("#/play", "Jouer pour l'Elo");
  await page.locator("#opp").selectOption("1400");
  await page.locator("#color").selectOption("black");
  await page.locator("#go").tap();
  let game;
  for (let guard = 0; guard < 300; guard++) {
    await page.waitForFunction(() => /À toi de jouer|Gagné|Perdu|Nulle/.test(document.querySelector("#panel")?.textContent));
    game = (await rows("games")).at(-1);
    if (game.result) break;
    const board = new Chess(game.startFen);
    game.moves.forEach((m) => board.move(m));
    const moves = board.moves({ verbose: true });
    const move = moves[(guard * 7919) % moves.length];
    if (guard === 4) {
      await shot("4-partie");
      await page.reload(); // Android ferme l'appli en pleine partie
      await page.getByText("À toi de jouer").waitFor();
    }
    await tap(move.from + move.to + (move.promotion ? "q" : ""));
    await page.waitForFunction((n) => document.querySelector("#moves").textContent.split(" ").length > n, game.moves.length + 1);
  }
  assert.ok(game.result, "la partie doit se terminer");
  await page.getByText(/Moment 1 sur/).waitFor({ timeout: 120000 });
  await shot("5-bilan");
  step(`partie finie en ${game.moves.length} demi-coups (${game.result}, ${game.reason}) et bilan`);

  await go("#/play", "Jouer pour l'Elo");
  await page.locator("#go").tap();
  await page.locator("#resign").tap();
  await page.locator("#yes").tap();
  await page.getByText("abandon", { exact: true }).waitFor();
  await page.waitForTimeout(500);
  assert.equal((await rows("games")).at(-1).result, "loss");
  step("abandon");

  const drill = Object.values(content.sparrings)[0];
  const owner = content.lessons.find((x) => x.sparrings.includes(drill.id));
  await go(`#/lesson/${owner.id}`, owner.title);
  await page.getByRole("button", { name: drill.title }).tap();
  await page.getByText("À toi de jouer").waitFor();
  await shot("6-position-a-jouer");
  step("position à jouer");

  await go("#/train/mistakes", "Rejouer mes erreurs");
  let mistakes = await rows("mistakes");
  assert.ok(mistakes.length > 0);
  await page.getByText("Tu t'es trompé ici").waitFor();
  const label = await page.locator("main > p.muted").textContent();
  const m = mistakes.find((x) => label.includes(`coup ${x.number},`));
  const other = new Chess(m.fen).moves({ verbose: true }).find((x) => ![m.best, m.played].includes(x.from + x.to) && !x.promotion);
  await tap(other.from + other.to);
  await page.getByText("Meilleur coup :").waitFor();
  await shot("7-erreur-rejouee");
  assert.equal((await rows("reviews")).length, 1);
  step("erreur rejouée");

  const puzzles = await page.evaluate(async () => (await import("./js/app.js")).asset("data/puzzles.json"));
  await go("#/train", "Exercices");
  await shot("8-exercices");
  await go("#/train/tactics", "Tactique");
  await page.getByText("Trouve le meilleur coup").waitFor();
  await shot("9-tactique");
  await page.locator("#show").tap();
  await page.getByText("À retenir").waitFor();
  await page.locator("#next").tap();
  await page.getByText("Trouve le meilleur coup").waitFor();
  assert.deepEqual((await rows("tactics")).map((t) => t.ok), [false]);
  assert.ok(puzzles.some((p) => p.theme === "free"));
  step("tactique");

  // --- import ---
  await go("#/games", "Mes parties");
  await page.locator("#user").fill("coachtest");
  await page.locator("#load").tap();
  await page.getByText(/ne répond pas à l'appli/).waitFor();
  problems.length = 0; // erreurs réseau attendues : le téléphone est hors connexion
  const pgn = fs.readFileSync(path.join(__dirname, "../fixtures/sample_chesscom.pgn"), "utf8");
  await page.getByText("Ou coller une partie (PGN)").tap();
  await page.locator("#pgn").fill(pgn);
  await page.locator("#paste").tap();
  await page.getByText(/parties? ajoutée/).waitFor();
  const before = (await rows("imported")).length;
  await page.locator("#analyse").tap();
  await page.getByText("Analyse terminée").waitFor({ timeout: 120000 });
  assert.ok((await rows("imported")).every((g) => g.report || !g.result));
  await shot("10-mes-parties");
  await page.locator(".list a").first().tap();
  await page.locator("#report p").first().waitFor();
  step(`${before} parties importées et analysées`);

  await context.setOffline(false);
  const one = pgn.split(/\n(?=\[Event )/)[0];
  await context.route("https://api.chess.com/**", (route) => {
    const list = { archives: ["https://api.chess.com/pub/player/coachtest/games/2026/01"] };
    const month = { games: [{ url: "https://www.chess.com/game/live/42", pgn: one, rules: "chess", end_time: 1767200000,
      time_class: "rapid", white: { username: "CoachTest", rating: 812, result: "win" },
      black: { username: '<img src=x onerror="document.title=1">', rating: 805, result: "resigned" } }] };
    route.fulfill({ json: route.request().url().endsWith("archives") ? list : month, headers: { "access-control-allow-origin": "*" } });
  });
  await go("#/games", "Mes parties");
  await page.locator("#user").fill("coachtest");
  await page.locator("#load").tap();
  await page.getByText("1 partie ajoutée.").waitFor();
  assert.equal(await page.locator("main img").count(), 0, "un pseudo ne doit pas injecter de HTML");
  step("import Chess.com simulé");

  await go("#/settings", "Réglages");
  await shot("11-reglages");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#save").tap()]);
  const file = await download.path();
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(saved.data.imported.length, before + 1);
  await page.evaluate(async () => (await import("./js/db.js")).put("runs", { lesson: "x", correct: 0, total: 1, ts: 0 }));
  await page.locator("#file").setInputFiles({ name: "autre.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await page.getByText("n'est pas une sauvegarde").waitFor();
  await page.locator("#file").setInputFiles({ name: "s.json", mimeType: "application/json", buffer: fs.readFileSync(file) });
  await page.locator("#replace").tap();
  await page.getByText("Sauvegarde restaurée").waitFor();
  assert.deepEqual(await rows("runs"), saved.data.runs);
  step("sauvegarde et restauration");

  await go("#/", "Mon parcours");
  await shot("12-parcours-apres");
  assert.deepEqual(problems, []);
  await browser.close();
  console.log("tout est bon");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
