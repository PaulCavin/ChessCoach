// L'API de Chess.com répond-elle à l'appli depuis un navigateur ? Essai réel, lancé par la CI à titre d'information.
//   node tests/app/chesscom_live.cjs https://paulcavin.github.io [pseudo public]
const { chromium, devices } = require("playwright");

const [origin, player = "erik"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext(devices["Pixel 7"])).newPage();
  page.on("response", (r) => {
    if (!r.url().startsWith(origin)) console.log(r.status(), r.url(), JSON.stringify(r.headers()["access-control-allow-origin"] ?? null));
  });
  await page.route(`${origin}/**`, (route) => route.fulfill({ contentType: "text/html", body: "<title>essai</title>" }));
  await page.goto(`${origin}/`);
  const results = await page.evaluate(async (base) => {
    const out = [];
    const read = async (url) => {
      try {
        const response = await fetch(url);
        out.push(`${response.status} ${url}`);
        return response.ok ? response.json() : null;
      } catch (error) {
        out.push(`REFUS ${url} : ${error.message}`);
        return null;
      }
    };
    const list = await read(`${base}/archives`);
    for (const url of (list?.archives || []).slice(-4)) await read(url);
    return out;
  }, `https://api.chess.com/pub/player/${player}/games`);
  console.log(results.join("\n"));
  await browser.close();
  process.exit(results.length > 1 && results.every((r) => r.startsWith("200")) ? 0 : 1);
})();
