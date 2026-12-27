// Reconstituer une partie en photos, sur un téléphone simulé. Mêmes prérequis que e2e.cjs :
//   node tests/app/photos.cjs /tmp/www [dossier des captures]
// Les photos (tests/app/photos/) sont des images de synthèse faites par make.cjs, pas de vraies photos.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const [root, shots] = process.argv.slice(2);
const HERE = path.join(__dirname, "photos");
const story = JSON.parse(fs.readFileSync(path.join(HERE, "partie.json"), "utf8"));
const gambit = JSON.parse(fs.readFileSync(path.join(HERE, "gambit.json"), "utf8"));
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml",
  png: "image/png", wasm: "application/wasm", webmanifest: "application/manifest+json" };

const server = http.createServer((request, response) => {
  let file = path.join(root, path.normalize(decodeURIComponent(request.url.split("?")[0])));
  if (file.endsWith("/")) file += "index.html";
  if (!fs.existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { "Content-Type": TYPES[path.extname(file).slice(1)] || "application/octet-stream" });
  response.end(fs.readFileSync(file));
});

let page;
async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch();
  page = await (await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" })).newPage();
  page.setDefaultTimeout(15000);
  const problems = [];
  const sent = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("request", (r) => r.method() !== "GET" && sent.push(r.url()));
  const t0 = Date.now();
  const step = (name) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s  ${name}`);
  let count = 0;
  const shot = async (name) => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name} : la page déborde`);
    if (shots) await page.screenshot({ path: path.join(shots, `photos-${++count}-${name}.png`), fullPage: true });
  };
  const rows = (store) => page.evaluate(async (s) => (await import("./js/db.js")).all(s), store);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const photo = (n) => (n === "gambit" ? gambit.photos[0] : story.photos[n - 1]);
  const files = (...numbers) =>
    page.locator("#file").setInputFiles(numbers.map((n) => ({ name: photo(n).file, mimeType: "image/jpeg", buffer: fs.readFileSync(path.join(HERE, photo(n).file)) })));
  /** Fait glisser les quatre poignées, à quelques pixels près comme avec un doigt. */
  const place = async (n) => {
    await page.locator("#shot [data-i]").first().waitFor();
    const box = await page.locator("#shot svg").boundingBox();
    const scale = box.width / 1280;
    for (const [i, [x, y]] of photo(n).corners.entries()) {
      const [a, b] = await page.evaluate((k) => {
        const m = document.querySelector(`#shot [data-i="${k}"]`).transform.baseVal[0].matrix;
        return [m.e, m.f];
      }, i);
      await page.mouse.move(box.x + a * scale, box.y + b * scale);
      await page.mouse.down();
      await page.mouse.move(box.x + (x + [9, -8, 6, -9][i]) * scale, box.y + (y + [-7, 8, 8, -6][i]) * scale, { steps: 3 });
      if (i === 1 && n === 1) await shot("coins");
      await page.mouse.up();
    }
  };
  /** Choisit, comme le ferait le joueur, la position qui est vraiment sur la photo ; la corrige si elle manque. */
  const recognise = async (n) => {
    await page.getByText(/Voici la position|J'hésite/).waitFor();
    const { Chess } = await import("../../app/vendor/chess.js");
    const board = new Chess();
    story.moves.slice(0, photo(n).moves).forEach((san) => board.move(san));
    const wanted = board.fen().split(" ")[0];
    const shown = () => page.evaluate(() => {
      const at = {};
      for (const p of document.querySelectorAll("#bsq .pc")) at[`${p.dataset.f}${p.dataset.r}`] = p.getAttribute("href");
      return [7, 6, 5, 4, 3, 2, 1, 0].map((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((f) => {
        const [, color, type] = at[`${f}${r}`] || "";
        return type ? (color === "w" ? type.toUpperCase() : type) : 1;
      }).join("").replace(/1+/g, (x) => x.length)).join("/");
    });
    const choices = Math.max(1, await page.locator("[data-pos]").count());
    for (let i = 0; i < choices; i++) {
      if (choices > 1) await page.locator(`[data-pos="${i}"]`).tap();
      if ((await shown()) === wanted) return console.log(`        photo ${n} : position ${i + 1} sur ${choices}`);
    }
    throw new Error(`photo ${n} : la bonne position n'est pas proposée`);
  };
  /** Répond aux questions jusqu'à ce que la partie compte `total` coups. */
  const answer = async (total) => {
    const { Chess } = await import("../../app/vendor/chess.js");
    const board = new Chess();
    const codes = story.moves.map((san) => board.move(san)).map((m) => m.from + m.to);
    let asked = 0;
    for (;;) {
      await page.waitForFunction((n) => document.querySelector("[data-uci]:not([data-old])") ||
        document.querySelector("#no") || document.querySelector("#panel").textContent.includes(`${n} demi-coups retrouvés`) || document.querySelector("#read"), total);
      if (await page.locator("#no").count()) {
        // Suite proposée d'un coup : acceptée seulement si ce sont les bons coups.
        const list = story.moves.map((san) => san.replace(/[KQRBN]/g, (c) => ({ K: "R", Q: "D", R: "T", B: "F", N: "C" })[c]));
        const offered = await page.evaluate(() => document.querySelectorAll("#panel p")[1].textContent.split(" ").filter((w) => !/^\d+[.…]/.test(w)));
        const right = offered.join(" ") === list.slice(total - offered.length, total).join(" ");
        await page.locator(right ? "#yes" : "#no").tap();
        await page.waitForFunction(() => !document.querySelector("#no"));
        continue;
      }
      if (!(await page.locator("[data-uci]").count())) return asked;
      const uci = await page.evaluate((all) => {
        const played = document.querySelector("#moves").textContent.split(" ").filter((w) => w && !/^\d+[.…]/.test(w)).length;
        const right = all[played];
        for (const b of document.querySelectorAll("[data-uci]")) b.dataset.old = 1;
        return right;
      }, codes);
      if (!asked++) await shot("question");
      await page.locator(`[data-uci="${uci}"]`).tap();
    }
  };

  await page.goto(`http://127.0.0.1:${server.address().port}/ChessCoach/`);
  await page.getByRole("button", { name: /de temps en temps/ }).tap();
  await page.getByText("Elo estimé par le jeu").waitFor();
  await page.evaluate(() => (location.hash = "#/games"));
  await page.getByRole("link", { name: "Reconstituer avec des photos" }).tap();
  await page.locator("#opponent").fill("Léa <b>");
  await shot("nouvelle");
  await button("Commencer").tap();

  // Les deux premières photos d'un coup, données dans le désordre.
  await files(2, 1);
  await page.getByText("Vérifie l'ordre des photos").waitFor();
  await shot("ordre");
  assert.equal(await page.locator(".shots img").count(), 2);
  await page.getByRole("button", { name: "Avancer la photo 2" }).tap();
  await button("Lire les photos").tap();
  await place(1);
  await button("Lire la photo").tap();
  await recognise(1);
  await shot("position");
  await page.locator("#yes").tap();
  await answer(3);
  step("première photo lue");
  await place(2);
  await button("Lire la photo").tap();
  await recognise(2);
  await page.locator("#yes").tap();
  await answer(6);
  await page.getByText("6 demi-coups retrouvés").waitFor();
  let [game] = await rows("imported");
  assert.match(game.pgn, /1\. e4 e5 2\. Nf3 Nc6 3\. Bc4 Nd4/);
  await shot("partie");
  step("deuxième photo : les six premiers coups sont justes");

  // Le bilan, puis la suite envoyée plus tard, après fermeture de l'appli.
  await page.getByRole("link", { name: "Voir mes erreurs" }).tap();
  await page.locator("#report p").filter({ hasNotText: "Analyse de tes coups" }).first().waitFor();
  await page.reload();
  await page.getByRole("link", { name: "Ajouter la suite ou corriger" }).tap();
  await page.getByText("6 demi-coups retrouvés").waitFor();

  await files(3);
  await place(3);
  await button("Lire la photo").tap();
  await recognise(3);
  await button("Corriger").tap();
  await shot("corriger");
  await button("Valider la position").tap();
  await answer(10);
  await page.getByText("10 demi-coups retrouvés").waitFor();
  step("suite ajoutée, position validée à la main");
  await files(4);
  await place(4);
  await button("Lire la photo").tap();
  await recognise(4);
  await page.locator("#yes").tap();
  await page.waitForFunction(() => document.querySelector("#guess") || /14 demi-coups/.test(document.querySelector("#panel").textContent));
  if (await page.locator("#guess").count()) await page.locator("#guess").tap();
  await page.getByText("14 demi-coups retrouvés").waitFor();
  [game] = await rows("imported");
  assert.equal(game.result, "loss", "le mat termine la partie");
  assert.equal(game.report, null, "l'ancien bilan est retiré");
  step(`mat retrouvé, coups devinés : ${JSON.stringify(game.photo.doubts)}`);

  await page.getByRole("link", { name: "Voir mes erreurs" }).tap();
  await page.getByText(/Moment 1 sur/).waitFor({ timeout: 60000 });
  await page.getByText("Après ton coup, la meilleure réponse est").waitFor();
  await shot("bilan");
  [game] = await rows("imported");
  const mistakes = await rows("mistakes");
  assert.equal(mistakes.length, game.report.moments.filter((m) => m.best).length, "aucun exercice de l'ancien bilan ne reste");
  assert.equal(await page.locator("h1 b").count(), 0, "un nom ne doit pas injecter de HTML");
  step("bilan de la partie complète");

  // Corrections à la main.
  await page.getByRole("link", { name: "Ajouter la suite ou corriger" }).tap();
  await page.getByText("Coups à la main, corrections, résultat").tap();
  await button("Effacer le dernier coup").tap();
  await page.getByText("13 demi-coups retrouvés").waitFor();
  await page.getByText("Coups à la main, corrections, résultat").tap();
  await button("Jouer un coup à la main").tap();
  const box = await page.locator("svg.board").boundingBox();
  for (const [f, r] of [[3, 3], [5, 2]]) await page.touchscreen.tap(box.x + ((f + 0.5) * box.width) / 8, box.y + ((7.5 - r) * box.height) / 8);
  await page.getByText("La partie est finie.").waitFor();
  await button("Terminé").tap();
  await page.getByText("14 demi-coups retrouvés").waitFor();
  assert.equal((await rows("imported"))[0].result, "loss");
  step("correction à la main");

  // Partie déjà avancée : la première photo donne la position de départ.
  await page.evaluate(() => (location.hash = "#/photos"));
  await page.locator("#ongoing").selectOption("1");
  await button("Commencer").tap();
  await files(3);
  await place(3);
  await button("Lire la photo").tap();
  await page.getByText("Position de départ.").waitFor();
  await shot("depart");
  await button("Valider la position").tap();
  await page.getByText("ne peut pas être en échec").waitFor(); // un pion est supposé en f7 : le joueur dit que c'est un cavalier
  const put = async (name, f, r) => {
    await button(name).tap();
    await page.locator("svg.board").scrollIntoViewIfNeeded();
    const area = await page.locator("svg.board").boundingBox();
    await page.touchscreen.tap(area.x + ((f + 0.5) * area.width) / 8, area.y + ((7.5 - r) * area.height) / 8);
  };
  await put("cavalier blanc", 5, 6);
  await put("fou blanc", 2, 3);
  await put("cavalier noir", 3, 3);
  await put("dame noire", 6, 1);
  await button("Valider la position").tap();
  await page.getByText("Position de départ enregistrée").waitFor();
  const second = (await rows("imported")).find((g) => g.url !== game.url);
  assert.match(second.pgn, /FEN "r1b1kbnr\/pppp1Npp\/8\/8\/2BnP3\/8\/PPPP1PqP\/RNBQK2R w KQkq - 0 1"/);
  step("partie prise en cours de route");

  await button("Le meilleur coup ici").tap();
  await page.getByText(/Meilleur coup blanc :/).waitFor();
  await shot("conseil");

  // Un piège connu, sur une seule photo : reconnu et accepté d'un coup.
  const start = async () => {
    await page.evaluate(() => (location.hash = "#/photos"));
    await page.locator("#opponent").fill("Léa");
    await button("Commencer").tap();
  };
  const latest = async () => (await rows("imported")).sort((a, b) => a.played - b.played).at(-1);
  await start();
  await files(4);
  await place(4);
  await button("Lire la photo").tap();
  await recognise(4);
  await page.locator("#yes").tap();
  await page.getByText("Je reconnais une suite connue : Piège de Blackburne").waitFor();
  await shot("reconnu");
  await page.locator("#yes").tap();
  await page.getByText("14 demi-coups retrouvés").waitFor();
  assert.equal((await latest()).result, "loss");
  step("piège connu retrouvé d'après une seule photo");

  // Un gambit prolongé d'un coup inconnu : l'appli demande les pièces, puis où elles ont été prises.
  await start();
  await files("gambit");
  await place("gambit");
  await button("Lire la photo").tap();
  const { Chess } = await import("../../app/vendor/chess.js");
  const truth = new Chess();
  const played = gambit.moves.map((san) => truth.move(san));
  const names = { p: "pion", n: "cavalier", b: "fou", r: "tour", q: "dame", k: "roi" };
  const asked = { pieces: 0, takes: 0, moves: 0 };
  for (let old = ""; ; ) {
    await page.waitForFunction((o) => document.querySelector("#panel").innerHTML !== o &&
      (/Quelle pièce|Sur quelle|la position de ta photo|dans cette position|Est-ce bien ce qui|demi-coups retrouvés/.test(document.querySelector("#panel").textContent)), old, { timeout: 40000 });
    old = await page.locator("#panel").innerHTML();
    const words = await page.locator("#panel").textContent();
    if (/demi-coups retrouvés/.test(words)) break;
    const square = words.match(/est en ([a-h][1-8])/)?.[1];
    if (square) {
      if (!asked.pieces++) await shot("piece");
      const { type, color } = truth.get(square);
      const label = `${names[type]} ${color === "w" ? "blanc" : "noir"}${"rq".includes(type) ? (color === "w" ? "he" : "e") : ""}`;
      await button(label).tap();
    } else if (/la position de ta photo/.test(words)) {
      await shot("verifier");
      // Pion blanc sur case claire, presque de la même teinte : la lecture l'a manqué, le joueur le remet.
      await button("Corriger").tap();
      await put("pion blanc", 2, 1);
      await button("Valider la position").tap();
    } else if (/Sur quelle/.test(words)) {
      if (!asked.takes++) await shot("prise");
      const color = /ton adversaire/.test(words) ? "b" : "w";
      const type = Object.keys(names).find((t) => new RegExp(names[t]).test(words.split("?")[0]));
      const at = played.filter((m) => m.captured === type && m.color !== color).map((m) => m.to);
      const area = await page.locator("svg.board").boundingBox();
      for (const to of at) await page.touchscreen.tap(area.x + ((to.charCodeAt(0) - 96.5) * area.width) / 8, area.y + ((8.5 - to[1]) * area.height) / 8);
    } else if (/Est-ce bien ce qui/.test(words)) {
      await shot("proposition");
      await button("Non, pose-moi des questions").tap(); // la suite proposée est presque la bonne
    } else {
      const done = (await page.locator("#moves").textContent()).split(" ").filter((w) => w && !/^\d+[.…]/.test(w)).length;
      const right = page.locator(`[data-uci="${played[done].from}${played[done].to}"]`);
      const onTrack = await page.evaluate(() => document.querySelector("#moves").textContent);
      if (!asked.moves++) await shot("ordre-des-coups");
      if (await right.count()) await right.tap();
      else {
        console.log(`        vrai coup absent après « ${onTrack} »`);
        await page.locator("#guess").tap();
      }
    }
  }
  game = await latest();
  const rebuilt = new Chess();
  rebuilt.loadPgn(game.pgn);
  assert.equal(rebuilt.fen().split(" ")[0], truth.fen().split(" ")[0], "la position de la photo est atteinte");
  assert.ok(asked.pieces > 0 && asked.pieces + asked.takes + asked.moves < 25, JSON.stringify(asked));
  step(`gambit inconnu : questions ${JSON.stringify(asked)}, coups ${rebuilt.history().join(" ")}`);

  // La même photo, mais la partie repart de là.
  await start();
  await files("gambit");
  await place("gambit");
  await button("Lire la photo").tap();
  await page.getByText("La photo est mal lue, ou autre chose").tap();
  await button("Repartir de cette photo").tap();
  await page.getByText("Position de départ.").waitFor();
  const last = await latest();
  assert.deepEqual([last.opponent, last.photo.setup], ["Léa", true]);
  assert.ok(page.url().endsWith(last.url));
  step("nouvelle partie à partir de la photo");

  assert.deepEqual(problems, []);
  assert.deepEqual(sent, [], "aucune photo ne doit être envoyée");
  await browser.close();
  server.close();
  console.log("tout est bon");
}

main().catch(async (error) => {
  console.error(error);
  if (shots) await page?.screenshot({ path: path.join(shots, "photos-echec.png"), fullPage: true });
  process.exit(1);
});
