// Une nouvelle version doit arriver sur le téléphone. Demande Playwright et Chromium :
//   python -m chesscoach.app.build --site /tmp/www/ChessCoach
//   node tests/app/update.cjs /tmp/www [ancien site]
// BROWSER=firefox : même parcours sous Firefox, qu'utilise le joueur.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const playwright = require("playwright");

// `legacy` : un site construit avec une ancienne version de l'appli, à la place de celle imitée ici.
const [root, legacy] = process.argv.slice(2);
const engine = process.env.BROWSER || "chromium";
const { isMobile, defaultBrowserType, userAgent, ...pixel } = playwright.devices["Pixel 7"];
const device = engine === "chromium" ? { ...pixel, isMobile, userAgent } : pixel; // isMobile n'existe que sous Chromium
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml",
  png: "image/png", wasm: "application/wasm", webmanifest: "application/manifest+json" };
const OLD_START = 'navigator.serviceWorker.register("sw.js")';

let release = "un"; // version en ligne
let down = false; // réseau coupé : setOffline ne coupe pas la recherche de mise à jour
function read(name) {
  if (release === "ancienne" && legacy) return fs.readFileSync(path.join(legacy, name));
  const file = fs.readFileSync(path.join(root, "ChessCoach", name));
  const edit = (from, to) => {
    assert.match(String(file), from);
    return String(file).replace(from, to);
  };
  if (name === "sw.js") {
    const text = edit(/VERSION = "\w+"/, `VERSION = "${release}"`);
    return release === "ancienne" ? text.replace('"js/update.js", ', "").replaceAll("event.data", "null") : text;
  }
  if (name === "index.html") return edit(/<title>/, `<meta name="release" content="${release}"><title>`);
  if (name === "js/main.js" && release === "ancienne") return edit(/startUpdates\(\)/, OLD_START).replace(/import .*update.js";\n/, "");
  return file;
}

const server = http.createServer((request, response) => {
  if (down) return request.socket.destroy();
  const name = decodeURIComponent(request.url.split("?")[0]).replace("/ChessCoach/", "") || "index.html";
  try {
    const body = read(path.normalize(name));
    response.writeHead(200, { "Content-Type": TYPES[path.extname(name).slice(1)] || "text/plain" }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});

async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const home = `http://127.0.0.1:${server.address().port}/ChessCoach/`;
  const browser = await playwright[engine].launch();
  const phone = async () => {
    const context = await browser.newContext({ ...device, locale: "fr-FR" });
    context.setDefaultTimeout(20000);
    const page = await context.newPage();
    await page.goto(home);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    return { context, page };
  };
  const shown = (page, name) => page.waitForFunction((n) => document.querySelector("meta[name=release]")?.content === n, name);
  const button = (page) => page.getByRole("button", { name: "Mettre à jour" });

  // --- elle arrive pendant l'utilisation, avec un autre onglet oublié ---
  let { context, page } = await phone();
  const forgotten = await context.newPage();
  await forgotten.goto(home);
  await page.evaluate(() => (location.hash = "#/settings"));
  await page.getByText("Version installée : un.").waitFor();
  await page.locator("#check").tap();
  await page.getByText("Tu as la dernière version (un).").waitFor();
  release = "deux";
  await page.locator("#check").tap();
  await button(page).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await shown(page, "un"); // rien ne se recharge sans l'accord du joueur
  await button(page).tap();
  await shown(page, "deux");
  await shown(forgotten, "deux");
  await page.getByText("Version installée : deux.").waitFor();
  console.log("mise à jour acceptée, onglet oublié compris");

  // --- retour dans l'appli gardée en mémoire ---
  release = "trois";
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await button(page).waitFor();
  // Sans toucher le bouton : elle s'installe au lancement suivant.
  await page.goto("about:blank");
  await page.goto(home);
  await shown(page, "trois");
  console.log("mise à jour au retour, puis au lancement");

  down = true;
  await page.reload();
  await page.getByText("Où en es-tu ?").waitFor();
  await page.evaluate(() => (location.hash = "#/settings"));
  await page.locator("#check").tap();
  await page.getByText("Vérification impossible").waitFor();
  await context.close();
  down = false;
  console.log("hors connexion");

  // --- téléphone resté sur une version qui ne sait pas se mettre à jour ---
  release = "ancienne";
  ({ context, page } = await phone());
  const stuck = await context.newPage();
  await stuck.goto(home);
  release = "deux";
  await page.reload(); // l'ancienne version cherche la nouvelle à l'ouverture
  const kept = () => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith("chesscoach-")).join());
  for (const limit = Date.now() + 20000; (await kept()) !== "chesscoach-deux"; await page.waitForTimeout(100)) {
    assert.ok(Date.now() < limit, "la nouvelle version doit remplacer l'ancienne sans accord");
  }
  await page.reload();
  await shown(page, "deux");
  console.log("ancienne version débloquée");
  await browser.close();
  server.close();
  console.log(`tout est bon (${engine})`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
