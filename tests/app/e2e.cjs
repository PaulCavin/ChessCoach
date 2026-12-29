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
  const tap = async (uci, black = null) => {
    const box = await page.locator("svg.board").boundingBox();
    const flipped = await page.evaluate(() => document.querySelector("svg.board text").textContent === "a" &&
      +document.querySelector("svg.board text").getAttribute("x") > 180);
    for (const sq of [uci.slice(0, 2), uci.slice(2, 4)].filter(Boolean)) {
      let f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
      if (black ?? flipped) [f, r] = [7 - f, 7 - r];
      await page.touchscreen.tap(box.x + ((f + 0.5) * box.width) / 8, box.y + ((7.5 - r) * box.height) / 8);
    }
    const into = { q: "dame", n: "cavalier", r: "tour", b: "fou" }[uci[4]];
    if (into) await page.getByRole("button", { name: `Promouvoir en ${into}` }).tap();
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

  /** Appuie sur le premier bouton utile ; à défaut, avance d'un coup sans attendre le défilement. */
  const press = (ids) => page.locator(`${ids}, #walk:not([hidden]) #forth:enabled`).first().tap({ timeout: 500 }).catch(() => {});

  // --- partie modèle : rythme et flèches ---
  const reti = content.lessons.find((x) => x.id === "partie-reti");
  const moves = reti.items[0].steps;
  const [first, second] = moves.flatMap((s, i) => (s.user ? [i] : []));
  const lastMove = page.locator("#played");
  const [prev, forth, auto] = ["#prev", "#forth", "#auto"].map((id) => page.locator(id));
  const arrive = (text) => page.waitForFunction((t) => document.querySelector("#played")?.textContent === t, text);
  const board = () => page.locator("#bsq").innerHTML();
  await go(`#/lesson/${reti.id}`, reti.title);
  await page.locator("#start").tap();
  await arrive("1. e4");
  const seen = Date.now();
  await arrive("1… c6");
  assert.ok(Date.now() - seen > 1250, "un coup doit rester affiché environ une seconde et demie");
  await auto.tap();
  await page.getByText("En pause").waitFor();
  await page.waitForTimeout(2500);
  assert.equal(await lastMove.textContent(), "1… c6", "la pause arrête le défilement");
  await prev.tap();
  await prev.tap();
  assert.equal(await lastMove.textContent(), "Position de départ");
  assert.ok(await prev.isDisabled());
  for (const text of ["1. e4", "1… c6", "2. d4", "2… d5"]) {
    await forth.tap();
    assert.equal(await lastMove.textContent(), text);
  }
  await auto.tap(); // relance : un coup part tout de suite, puis les autres suivent
  assert.equal(await lastMove.textContent(), "3. Cc3");
  await arrive("3… dxe4");
  await prev.tap();
  await auto.tap(); // la lecture rejoint la partie et continue
  await arrive("4. Cxe4");
  while (!(await page.locator("#show").count())) await press("#go");
  assert.ok(await forth.isDisabled(), "la flèche ne donne pas la réponse");
  const asked = await board();
  await prev.tap();
  await page.getByText("Tu revois un coup déjà joué").waitFor();
  await shot("41-coup-revu");
  await tap(moves[first].move.slice(0, 4)); // l'échiquier ne répond pas pendant qu'on revoit un coup
  assert.equal(await page.locator("#show").count(), 0);
  while (!(await page.getByText("les noirs ouvrent le centre").count())) await prev.tap();
  await page.locator("#live").tap();
  await page.locator("#show").waitFor();
  assert.equal(await board(), asked, "retour à la même position");
  await shot("42-a-toi");
  await tap(moves[first].move.slice(0, 4));
  await page.locator("#go").tap();
  while (!(await page.locator("#show").count())) await press("#go");
  await prev.tap();
  await page.reload(); // appli fermée pendant qu'on revoit un coup
  await page.locator("#resume").tap();
  await page.locator("#show").waitFor();
  assert.equal(await lastMove.textContent(), "8… Cxe4");
  assert.ok(second > first);
  while (!(await page.locator("#next").count())) {
    if (await page.locator("#show").count()) await tap(moves[(await page.evaluate(async () => (await (await import("./js/db.js")).setting("resume:partie-reti")).step))].move.slice(0, 4));
    else await press("#go");
  }
  await prev.tap();
  assert.equal(await lastMove.textContent(), "10… Rc7");
  await forth.tap();
  await page.locator("#next").tap();
  await page.getByText("4 sur 4 du premier coup").waitFor(); // revoir des coups ne change pas le résultat
  step("partie de Réti : rythme, pause et flèches");

  const model = content.lessons.find((x) => x.game);
  await go(`#/lesson/${model.id}`, model.title);
  await page.locator("#start").tap();
  while (!(await page.locator("#next").count())) {
    await press("#show, #go");
  }
  await page.locator("#next").tap();
  await page.getByText(/^0 sur/).waitFor();
  step("partie modèle parcourue");

  await go("#/play", "Jouer pour l'Elo");
  await page.locator("#opp").selectOption("1400");
  await page.locator("#color").selectOption("black");
  await page.locator("#go").tap();
  let game;
  let seen = 0;
  for (let guard = 0; guard < 300; guard++) {
    await page.waitForFunction(() => /À toi de jouer|Gagné|Perdu|Nulle/.test(document.querySelector("#panel")?.textContent));
    game = (await rows("games")).at(-1);
    if (game.result) break;
    const board = new Chess(game.startFen);
    game.moves.forEach((m) => board.move(m));
    assert.ok(board.turn() === "b" && game.moves.length > seen, "le test joue trop tôt");
    seen = game.moves.length;
    const moves = board.moves({ verbose: true });
    const move = moves[(guard * 7919) % moves.length];
    if (guard === 4) {
      await shot("4-partie");
      await page.reload(); // Android ferme l'appli en pleine partie
      await page.getByText("À toi de jouer").waitFor();
    }
    const before = await page.locator("#moves").textContent();
    await tap(move.from + move.to + (move.promotion ? "q" : ""));
    // Attendre que le coup soit affiché : le panneau dit encore « À toi de jouer » pendant son enregistrement.
    await page.waitForFunction((text) => document.querySelector("#moves").textContent !== text, before);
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

  // --- cours de notation ---
  const course = await page.evaluate(async () => (await import("./js/app.js")).asset("generated/notation.json"));
  await go("#/", "Mon parcours");
  await page.getByText("Lire les coups").waitFor();
  await shot("22-parcours-notation");
  await page.getByRole("link", { name: "Tout le cours : Lire les coups" }).tap();
  await page.getByRole("heading", { name: "Lire les coups", level: 1 }).waitFor();
  await shot("23-notation");
  const answerItem = async (item, { wrong = false } = {}) => {
    if (item.kind === "square") {
      await page.getByText(`Touche la case ${item.square}`).waitFor();
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#bsq > text")).visibility), "hidden");
      await tap(item.square, item.flip);
    } else if (item.kind === "read") {
      for (const s of item.steps) {
        await page.getByText(`Joue ${s.label}`, { exact: true }).waitFor();
        await tap(s.move.slice(0, -1));
        if (s.note) await page.locator("#go").tap();
      }
    } else if (item.kind === "play") {
      await page.locator("#show").waitFor();
      if (wrong) {
        await tap(wrong);
        await page.getByText("ce n'est pas le coup demandé").waitFor();
      }
      await tap(item.move);
    } else {
      const right = await page.evaluate(async (x) => (await import("./js/notation.js")).toItem(x).steps[0].expected, item);
      await page.getByRole("button", { name: right, exact: true }).tap();
    }
    await page.locator("#next").tap();
  };
  for (const id of ["cases", "precision", "promotion", "suite", "sans-bouger", "capablanca-2"]) {
    const x = course.find((l) => l.id === id);
    await go(`#/notation/${id}`, x.title);
    await page.locator("#start").tap();
    if (id === "precision") await shot("24-precision");
    for (const [i, item] of x.items.entries()) {
      if (id === "cases" && i === 0) await shot("25-case");
      if (id === "precision" && i === 5) await shot("26-nommer");
      if (id === "capablanca-2" && i === 0) await shot("27-capablanca");
      await answerItem(item, { wrong: id === "precision" && i === 0 && "e4d6" });
    }
    const total = x.items.reduce((n, item) => n + (item.kind === "read" ? item.steps.length : 1), 0);
    await page.getByText(`${id === "precision" ? total - 1 : total} sur ${total} du premier coup`).waitFor();
    await page.getByText("Prochaine révision").waitFor();
  }
  await go("#/notation/drill/name", "Nommer le coup");
  await page.locator("#start").tap();
  for (let i = 0; i < 10; i++) {
    await page.locator("#show").tap();
    await page.locator("#next").tap();
  }
  await page.getByText("0 sur 10 du premier coup").waitFor();
  await page.getByText("par réponse").waitFor();
  step("cours de notation");

  // --- exercices interrompus : l'appli est fermée, puis rouverte sur l'accueil ---
  const reopen = async (title, where) => {
    await page.waitForTimeout(150);
    await page.evaluate(() => (location.hash = "#/"));
    await page.reload();
    await page.getByRole("link", { name: `Continuer : ${title}` }).waitFor();
    await page.getByText(where, { exact: true }).first().waitFor();
  };
  const back = async (title, where) => {
    await page.getByRole("link", { name: `Continuer : ${title}` }).tap();
    await page.getByRole("button", { name: `Reprendre (${where})` }).tap();
  };
  await go(`#/lesson/${lesson.id}`, lesson.title);
  await page.locator("#start").tap();
  await page.locator("#show").tap(); // premier exercice : une faute, gardée à la reprise
  while (!(await page.locator("#next").count())) await page.locator("#show, #next").first().tap().catch(() => {});
  await page.locator("#next").tap();
  await page.getByText(`Exercice 2 sur ${lesson.items.length}`, { exact: true }).waitFor();
  await reopen(lesson.title, `exercice 2 sur ${lesson.items.length}`);
  await shot("34-continuer");
  await page.getByRole("link", { name: `Continuer : ${lesson.title}` }).tap();
  await page.getByRole("button", { name: "Recommencer du début" }).waitFor();
  await shot("35-reprendre");
  await page.locator("#resume").tap();
  for (const [i, item] of lesson.items.entries()) {
    if (!i) continue;
    await page.getByText(`Exercice ${i + 1} sur ${lesson.items.length}`, { exact: true }).waitFor();
    for (const s of item.steps.filter((x) => x.user)) {
      await page.locator("#show").waitFor();
      await page.waitForTimeout(50);
      await tap(s.move.slice(0, -1).slice(0, 5));
    }
    await page.locator("#next").tap();
  }
  await page.getByText(`${lesson.items.length - 1} sur ${lesson.items.length} du premier coup`).waitFor();
  await page.getByText("Prochaine révision").waitFor();
  await go("#/", "Mon parcours");
  assert.equal(await page.getByText("Continuer :").count(), 0, "une leçon finie n'est plus à reprendre");

  await go("#/notation/drill/play", "Jouer le coup annoncé");
  await page.locator("#start").tap();
  await page.locator("#show").tap();
  await page.locator("#next").tap();
  await page.getByText("Exercice 2 sur 10", { exact: true }).waitFor();
  const drawn = await page.locator("#panel .big").innerText();
  await reopen("Jouer le coup annoncé", "exercice 2 sur 10");
  await back("Jouer le coup annoncé", "exercice 2 sur 10");
  assert.equal(await page.locator("#panel .big").innerText(), drawn, "les mêmes coups tirés au hasard");
  for (let i = 1; i < 10; i++) {
    await page.locator("#show").tap();
    await page.locator("#next").tap();
  }
  await page.getByText("0 sur 10 du premier coup").waitFor();
  await page.getByText("Prochaine révision").waitFor();
  step("exercices interrompus puis repris");

  // --- cours de stratégie ---
  const plans = await page.evaluate(async () => {
    const { asset } = await import("./js/app.js");
    return { strategy: await asset("generated/strategy.json"), tartakover: await asset("generated/tartakover.json") };
  });
  await go("#/tartakover", "Principes avec Tartakover");
  await shot("28-tartakover");
  await go("#/strategy", "Stratégie avec Capablanca");
  await shot("28-strategie");
  const walked = [["strategy", "toutes-les-pieces"], ["strategy", "menace"], ["strategy", "pion-passe"], ["tartakover", "roquer"], ["tartakover", "f7"], ["tartakover", "plan"]];
  for (const [course, id] of walked) {
    const x = plans[course].find((l) => l.id === id);
    await go(`#/${course}/${id}`, x.title);
    if (id === "roquer") await shot("29-lecon-tartakover");
    if (id === "menace") await shot("29-lecon-strategie");
    await page.locator("#start").tap();
    for (const [n, item] of x.items.entries()) {
      for (const [i, s] of item.steps.entries()) {
        if (!s.user) {
          if (s.note) await page.locator("#go").tap();
          continue;
        }
        await page.locator("#show").waitFor();
        if (s.near?.length && !item.tried) {
          item.tried = true;
          await tap(s.near[0].slice(0, -1));
          await page.getByText("est aussi bon, selon Stockfish").waitFor();
          await shot("30-aussi-bon");
        }
        if (id === "menace" && n === 0 && i === 2) {
          // Au milieu d'une partie guidée : retour au même coup.
          const total = item.steps.filter((x) => x.user).length;
          await reopen(x.title, x.items.length > 1 ? `exercice 1 sur ${x.items.length}` : `coup 2 sur ${total}`);
          await page.getByRole("link", { name: `Continuer : ${x.title}` }).tap();
          await page.locator("#resume").tap();
          await page.locator("#show").waitFor();
          await page.waitForTimeout(50);
        }
        if (id === "toutes-les-pieces" && n === 1) await shot("31-trouver-mieux");
        await tap(s.move.slice(0, -1));
        if (s.note) {
          if (id === "menace" && i === 0) await shot("32-note");
          if (id === "roquer" && i === 6) await shot("32-note-tartakover");
          const text = await page.locator(".compare").innerText();
          assert.ok(text.includes(item.who) && /\d,\d/.test(text), text);
          await page.locator("#go").tap();
        }
      }
      await page.locator("#next").waitFor();
      if (id === "toutes-les-pieces" && n === 1) {
        const text = await page.locator(".compare").innerText();
        assert.ok(text.includes("19. exf5") && text.includes("19. Tad1"), text);
        assert.equal(await page.locator("#bsq line").count(), 2);
        await shot("33-comparer");
      }
      await page.locator("#next").tap();
    }
    const total = x.items.reduce((n, item) => n + (item.guess ? item.steps.filter((s) => s.user).length : 1), 0);
    await page.getByText(`${total} sur ${total} du premier coup`).waitFor(); // « aussi bon » ne compte pas comme une faute
    await page.getByText("Prochaine révision").waitFor();
  }
  step("cours de stratégie et de Tartakover");

  // --- adversaire au répertoire inhabituel ---
  const style = content.styles.find((s) => s.id === "orang-outan");
  await go("#/play", "Jouer pour l'Elo");
  await page.locator("#opp").selectOption(style.id);
  await page.getByText(style.brief).waitFor();
  await page.locator("#color").selectOption("black");
  await shot("13-adversaires");
  await page.locator("#go").tap();
  await page.getByRole("heading", { name: `Contre ${style.name} (${style.elo})`, level: 1 }).waitFor();
  await page.getByText("À toi de jouer").waitFor();
  await tap("e7e5");
  await page.waitForFunction(() => document.querySelector("#moves").textContent.includes("2. Fb2"));
  assert.deepEqual((await rows("games")).at(-1).moves, ["b2b4", "e7e5", "c1b2"]);
  await page.locator("#resign").tap();
  await page.locator("#yes").tap();
  await page.locator("#elo").getByText("Elo estimé").waitFor();
  step("adversaire original");

  // --- ouvertures et gambits ---
  const { openings } = await page.evaluate(async () => (await import("./js/app.js")).openingsData());
  const watch = async () => {
    while (!(await page.locator("#next").count())) {
      await press("#go");
    }
    await page.locator("#next").tap();
  };
  const playItems = async (items) => {
    for (const item of items) {
      for (const s of item.steps.filter((x) => x.user)) {
        while (!(await page.locator("#show").count())) {
          await press("#go");
        }
        const uci = s.move.slice(0, -1);
        await tap(uci);
      }
      await watch();
    }
  };
  await go("#/openings", "Ouvertures");
  await shot("14-ouvertures");
  await page.getByText("Comparer").tap();
  await shot("15-comparer");
  const [quiet, gambit] = [openings.find((o) => !o.gambit), openings.find((o) => o.gambit && o.side === "white")];
  await page.locator(`a[href="#/openings/${quiet.id}"]`).first().tap();
  await page.getByRole("heading", { name: quiet.name, level: 1 }).waitFor();
  await page.getByText("En chiffres").tap();
  await shot("16-ouverture");
  await page.locator('[data-plan="0"]').tap();
  await page.getByText(quiet.plans[0].line).waitFor();
  await page.waitForTimeout(1500 * quiet.plans[0].moves.length);
  await shot("17-plan");
  await page.locator('[data-show="0"]').tap();
  await page.locator("#go").waitFor();
  await shot("18-ligne");
  await watch();
  await page.getByRole("button", { name: "La jouer" }).tap();
  await page.locator("#show").tap();
  await page.waitForTimeout(700);
  await go("#/openings", "Ouvertures");
  await page.locator(`a[href="#/openings/${quiet.id}"]`).first().tap();
  await page.getByRole("button", { name: /^Reprendre \(coup 2 sur/ }).waitFor();
  await page.getByRole("button", { name: "Recommencer du début" }).tap();
  await playItems([quiet.lines[0]]);
  const own = quiet.lines[0].steps.filter((s) => s.user).length;
  await page.getByText(`${own} sur ${own} du premier coup`).waitFor();
  await page.getByText("Prochaine révision").waitFor();
  await page.getByRole("button", { name: "Retour à l'ouverture" }).tap();
  if (quiet.exercises.length) {
    await page.locator("[data-drill]").tap();
    await playItems(quiet.exercises);
    await page.getByText(`${quiet.exercises.length} sur ${quiet.exercises.length} du premier coup`).waitFor();
    await page.getByRole("button", { name: "Retour à l'ouverture" }).tap();
  }
  await page.locator("#play").tap();
  await page.getByText("À toi d'appliquer un plan.").waitFor();
  await page.getByText("À toi de jouer").waitFor();
  await tap(quiet.plans[0].moves[0].slice(0, 4));
  await page.waitForFunction(() => document.querySelector("#moves").textContent.split(" ").length > 2); // le coach a répondu
  await shot("19-suite");
  assert.equal((await rows("games")).at(-1).kind, "opening");
  await go(`#/openings/${quiet.id}`, quiet.name);
  await page.getByRole("button", { name: "Reprendre la partie contre le coach" }).tap();
  // Le coach a pu être interrompu avant de répondre : sa réponse arrive alors à la reprise.
  await page.waitForFunction(() => document.querySelector("#moves")?.textContent.split(" ").length > 2);
  assert.match(await page.locator("#moves").innerText(), /^8\. h3 /);
  step("ouverture apprise, exercices et suite jouée");
  await go("#/openings", "Ouvertures");
  await page.locator(".switch").getByRole("link", { name: "Gambits" }).tap();
  await page.getByRole("heading", { name: "Gambits", level: 1 }).waitFor();
  await shot("21-gambits");
  await page.locator(`a[href="#/openings/${gambit.id}"]`).first().tap();
  await page.getByRole("heading", { name: gambit.name, level: 1 }).waitFor();
  await shot("20-gambit");
  for (const i of gambit.lines.keys()) {
    await page.locator(`[data-ask="${i}"]`).tap();
    await playItems([gambit.lines[i]]);
    await page.getByText("Prochaine révision").waitFor();
    await page.locator("#back").tap();
    await page.locator("#play").waitFor();
  }
  const promotion = openings.find((o) => o.id === "gambit-albin");
  assert.ok(promotion.lines.some((l) => l.steps.some((s) => /p$/.test(s.move))));
  step("gambit, piège et défense joués");

  const drill = Object.values(content.sparrings)[0];
  const owner = content.lessons.find((x) => x.sparrings.includes(drill.id));
  await go(`#/lesson/${owner.id}`, owner.title);
  await page.getByRole("button", { name: drill.title }).tap();
  await page.getByText("À toi de jouer").waitFor();
  await shot("6-position-a-jouer");
  step("position à jouer");

  // --- finales à jouer ---
  const { endgames } = await page.evaluate(async () => (await import("./js/app.js")).asset("generated/endgames.json"));
  const ready = () =>
    page.waitForFunction(() => /À toi de jouer|laisse échapper|Objectif/.test(document.querySelector("#panel")?.textContent));
  /** Joue les coups de Stockfish jusqu'à la fin de la finale. */
  const finishEndgame = async () => {
    for (let guard = 0; guard < 60; guard++) {
      await ready();
      const game = (await rows("games")).at(-1);
      if (game.result) return game;
      assert.equal(game.slip ?? null, null, `${game.sparring} : fausse alerte après ${game.moves}`);
      const uci = await page.evaluate(async (g) => {
        const { boardOf } = await import("./js/session.js");
        return (await import("./js/app.js")).engine.play(boardOf(g).fen(), { depth: 18, movetime: 800 });
      }, game);
      await tap(uci);
      await page.waitForFunction(async (n) => (await (await import("./js/db.js")).all("games")).at(-1).moves.length > n, game.moves.length);
    }
    throw new Error("la finale ne se termine pas");
  };
  await go("#/train", "Exercices");
  await page.getByRole("link", { name: "Toutes les finales" }).tap();
  await page.getByRole("heading", { name: "Finales à jouer", level: 1 }).waitFor();
  assert.equal(await page.locator(".list a").count(), endgames.length);
  await shot("34-finales");
  await page.getByRole("link", { name: /La percée/ }).tap();
  await page.getByRole("heading", { name: "La percée", level: 1 }).waitFor();
  await shot("35-methode");
  await page.locator("#start").tap();
  await page.getByText("À toi de jouer").waitFor();
  await tap("g1f1"); // le roi flâne : le gain s'envole
  await page.getByText("Rf1 laisse échapper le gain").waitFor();
  await shot("36-gain-manque");
  await page.reload(); // l'appli est fermée à ce moment-là
  await page.locator("#answer").tap();
  await page.getByText("Il fallait jouer b6.").waitFor();
  assert.equal(await page.locator("#bsq line").count(), 2);
  await shot("37-bon-coup");
  await page.locator("#retake").tap();
  await tap("b5b6");
  let final = await finishEndgame();
  assert.deepEqual([final.result, final.retakes], ["win", 1]);
  await page.getByText("après avoir repris 1 coup").waitFor();
  await page.locator("#again").tap();
  await page.getByText("À toi de jouer").waitFor();
  assert.notEqual((await rows("games")).at(-1).startFen, final.startFen);
  final = await finishEndgame();
  await page.getByText("sans rien laisser échapper").waitFor();
  await shot("38-finale-reussie");
  const square = endgames.find((e) => e.id === "carre-du-pion");
  await go(`#/endgames/${square.id}`, square.title);
  await page.locator("#start").tap();
  assert.equal((await finishEndgame()).reason, "objectif atteint : matériel insuffisant");
  await go("#/endgames", "Finales à jouer");
  assert.equal(await page.locator(".st.done").count(), 2);
  await shot("39-finales-apres");
  step("finales : faute reprise, gain, nulle");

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

  // --- séance du jour : programme, coupure en pleine séance, position reposée à la fin, résumé ---
  await go("#/", "Mon parcours");
  await shot("36-accueil-seance");
  await page.getByRole("link", { name: "Commencer ma séance" }).tap();
  await page.getByText(/Environ \d+ minutes/).waitFor();
  await page.getByText("Ton point faible en ce moment").waitFor();
  await shot("37-programme");
  const counts = async () => Promise.all(["reviews", "tactics", "runs"].map(async (s) => (await rows(s)).length));
  const start = await counts();
  await page.locator("#start").tap();
  const session = () => page.evaluate(async () => (await import("./js/db.js")).setting("daily"));
  const planned = (await (await page.waitForFunction(async () => (await import("./js/db.js")).setting("daily"))).jsonValue()).steps;
  assert.equal(planned[0].kind, "mistake");
  let reopened = false;
  let failed = 0;
  for (let k = 0; ; k++) {
    const state = await session();
    if (state.finished) break;
    assert.equal(state.k, k);
    const at = state.steps[k];
    await page.getByText(`Étape ${k + 1} sur ${state.steps.length}`).waitFor();
    if (at.kind === "lesson") {
      await shot("38-seance-lecon");
      await page.locator("#start, #resume").first().tap();
      if (!reopened) {
        // Android ferme l'appli au milieu de la leçon : même étape, même exercice.
        reopened = true;
        while (!(await page.locator("#next").count())) await press("#show, #go");
        await page.waitForTimeout(150);
        await page.evaluate(() => (location.hash = "#/"));
        await page.reload();
        await page.getByRole("link", { name: "Continuer ma séance" }).tap();
        await page.getByText(`Étape ${k + 1} sur ${state.steps.length}`).waitFor();
        await page.locator("#resume").tap();
      }
      for (const limit = Date.now() + 60000; !(await page.getByText("Prochaine révision").count()); ) {
        assert.ok(Date.now() < limit, "la leçon de la séance doit se terminer");
        await press("#show, #go, #count ~ .panel #next");
      }
    } else {
      await page.locator("#show").waitFor();
      if (k === 0) await shot("39-seance-erreur");
      const item = at.kind === "mistake" ? (await rows("mistakes")).find((x) => x.id === at.id) : puzzles.find((x) => x.id === at.id);
      if (failed < 2 && !at.retry) {
        failed++;
        await page.locator("#show").tap();
      } else await tap(item.best);
    }
    await page.locator("#next").tap(); // sans attendre : l'étape ne doit pas être reposée
    await page.waitForFunction(async (n) => (await (await import("./js/db.js")).setting("daily")).k > n, k);
  }
  await page.getByText("Séance terminée").waitFor();
  await shot("40-resume");
  const played = await session();
  assert.equal(played.steps.filter((s) => s.retry).length, 2);
  const kinds = (kind) => planned.filter((s) => s.kind === kind).length;
  const end = await counts();
  assert.deepEqual(end.map((n, i) => n - start[i]), [kinds("mistake"), kinds("puzzle"), kinds("lesson")], "les positions reposées ne sont pas enregistrées");
  await go("#/", "Mon parcours");
  await page.getByRole("link", { name: "Voir le résumé" }).waitFor();
  step(`séance du jour (${planned.length} étapes)`);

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

  // --- bilan de progression ---
  await go("#/", "Mon parcours");
  await page.getByRole("link", { name: "Mon bilan de progression" }).tap();
  await page.getByRole("heading", { name: "Mon bilan de progression", level: 1 }).waitFor();
  const elo = await page.evaluate(async () => (await (await import("./js/app.js")).currentEstimate()).elo);
  assert.equal(await page.locator("#elo-value").innerText(), String(elo), "la courbe finit sur l'Elo de l'accueil");
  await page.locator("#elo").focus();
  await page.keyboard.press("Home");
  await page.getByText("Niveau déclaré au départ").waitFor();
  await page.getByText("Erreurs par phase de jeu").waitFor();
  await shot("36-progression");
  await page.locator(".bars a").first().tap();
  await page.getByRole("heading", { name: "Rejouer mes erreurs", level: 1 }).waitFor();
  step("bilan de progression");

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
