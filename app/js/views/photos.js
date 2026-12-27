// Reconstituer une partie jouée sur un vrai échiquier (D-024) : photos, coins, position lue, questions, suite.
import { boardInput, lastHl, renderBoard, setFlip, squareAt, uciSq } from "../../generated/board.js";
import { engine, openingsData } from "../app.js";
import * as db from "../db.js";
import { catalogue, fromHere } from "../known.js";
import { placement, squareName } from "../moves.js";
import { boardAt, isPhotoGame, movesOf, newPhotoGame, savePhotoGame, squaresOf, START, startFrom } from "../photo-game.js";
import { certain, findLines, following, positions } from "../reconstruct.js";
import { legalCodes } from "../session.js";
import { canReach, decisive, losses, reachable, SAMPLE, solve } from "../solve.js";
import { $, BOARD, day, errorCard, esc, fr, on, pawns, plural, refresh, RESULT, top } from "../ui.js";
import { Photo, refineCorners, validCorners } from "../vision.js";

const SIZE = 1280; // plus grand côté de la photo analysée
const TOO_FAR = 1; // la photo, lue sans les règles, ressemble nettement plus à autre chose (en cases)
const FLAT = 6; // contraste sous lequel aucun damier n'est visible entre les coins
const LABELS = ["a1", "h1", "h8", "a8"];
const NAMES = ["", "pion", "cavalier", "fou", "tour", "dame", "roi"];
const FEW = 4; // jusqu'à ce nombre de suites, on demande directement les coups
const she = (piece) => [4, 5].includes(piece & 7);

export async function photos() {
  const all = (await db.all("imported")).filter(isPhotoGame).sort((a, b) => b.played - a.played);
  const rows = all.map(
    (g) => `<li><a href="#/photos/${g.url}"><span>${g.result ? RESULT[g.result] : "En cours"} contre ${esc(g.opponent)}</span><small>${day(g.played)}</small></a></li>`,
  );
  return {
    html: `${top("Partie en photos", "#/games")}
<div class="card"><p>Photographie ton échiquier pendant la partie. L'appli retrouve les coups joués entre deux photos et te pose une question quand elle hésite.</p>
<ul class="points plus"><li>Une photo tous les deux ou trois coups : au-delà, trop de suites sont possibles.</li><li>L'échiquier entier, vu d'assez haut, sans main devant.</li><li>Les photos ne quittent pas ton téléphone et ne sont pas gardées.</li></ul></div>
<div class="card"><b>Nouvelle partie</b>
<label>Tu avais<select id="color"><option value="white">les blancs</option><option value="black">les noirs</option></select></label>
<label>Ton adversaire (facultatif)<input id="opponent" autocomplete="off" maxlength="40"></label>
<label>Sur la première photo<select id="ongoing"><option value="">quelques coups ont été joués, ou aucun</option><option value="1">la partie est déjà bien avancée</option></select></label>
<div class="row"><button class="btn main" id="go">Commencer</button></div><div id="err"></div></div>
${rows.length ? `<div class="card"><b>Tes parties en photos</b><ul class="list">${rows.join("")}</ul></div>` : ""}`,
    ready() {
      on("go", async () => {
        const game = newPhotoGame({ color: $("#color").value, opponent: $("#opponent").value.trim(), ongoing: !!$("#ongoing").value });
        try {
          await db.put("imported", game);
          location.hash = `#/photos/${game.url}`;
        } catch (error) {
          $("#err").innerHTML = errorCard(error.message);
        }
      });
    },
  };
}

export async function photoGame(url) {
  const game = await db.get("imported", url);
  if (!game) throw new Error("cette partie n'est pas dans l'appli");
  return {
    html: `${top(`Contre ${game.opponent}`, "#/photos")}<div id="shot" hidden><canvas></canvas><svg><polygon></polygon></svg><canvas id="lens" width="132" height="132" hidden></canvas></div>
<div id="play">${BOARD}</div><div class="card panel" aria-live="polite" id="panel"></div><p class="muted" id="moves"></p>`,
    ready: (alive) => session(game, alive),
  };
}

/** Photo ramenée à une taille raisonnable, dans le sens où elle a été prise. */
async function open(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`« ${file.name} » n'est pas une photo lisible ici`);
  }
  const scale = Math.min(1, SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = $("#shot canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ink = canvas.getContext("2d", { willReadFrequently: true });
  ink.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return ink.getImageData(0, 0, canvas.width, canvas.height);
}

function session(initial, alive) {
  let game = initial;
  let { startFen, moves } = movesOf(game);
  let queue = []; // photos à lire, dans l'ordre de la partie
  let image = null;
  let corners = null; // en pixels de la photo : a1, h1, h8, a8
  let shown = null; // ce que montre l'échiquier : {b, hl}, sinon la partie
  let tapped = null; // case touchée, pendant une correction
  let playing = null; // que faire d'un coup joué à la main
  const panel = $("#panel");
  const svg = $("svg.board");
  setFlip(game.color === "black");

  const fen = () => boardAt(startFen, moves).fen();
  let catalog = null;
  /** Ouvertures et gambits connus qui peuvent suivre la position actuelle. */
  const known = async (from = fen()) => fromHere((catalog ||= catalogue(await openingsData())), from);
  const say = (html) => (panel.innerHTML = html);
  const show = (what = null) => {
    shown = what;
    draw();
  };

  function draw() {
    if (shown) $("#bsq").innerHTML = renderBoard(`${placement(shown.b)} w - - 0 1`, { hl: shown.hl || [] });
    else $("#bsq").innerHTML = renderBoard(fen(), lastHl(hands.extra(), moves.at(-1)));
    $("#moves").textContent = shown ? "" : text(startFen, moves);
  }

  /** L'échiquier sert soit à jouer, soit à toucher une case, soit seulement à regarder. */
  const hands = boardInput(svg, {
    legal: () => (playing ? legalCodes(boardAt(startFen, moves)) : []),
    fen,
    draw,
    move: (code) => {
      hands.clear();
      playing?.(code.slice(0, -1));
    },
  });
  svg.addEventListener("pointerdown", (event) => {
    const at = tapped && squareAt(svg, event);
    if (at) tapped(at[1] * 8 + at[0]);
  });
  const mode = ({ play = null, tap = null } = {}) => {
    hands.clear();
    playing = play;
    tapped = tap;
  };

  /** Photo et échiquier en pleine largeur, ou réduits pour tenir ensemble à l'écran. */
  const full = (yes = true) => [$("#shot"), $("#play")].forEach((box) => box.classList.toggle("small", !yes));

  /** Une étape longue ou risquée : l'erreur s'affiche avec une façon de continuer. */
  const attempt = async (action, back = home) => {
    try {
      await action();
    } catch (error) {
      if (!alive()) return;
      console.warn(error);
      say(`${errorCard(`Impossible de continuer : ${error.message}.`)}<div class="row"><button class="btn" id="back">Retour</button></div>`);
      on("back", () => back());
    }
  };

  const save = async (change = {}) => {
    game = await savePhotoGame(game, { startFen, moves, result: game.result, photo: game.photo, ...change });
  };

  async function add(played, unsure = []) {
    const from = moves.length;
    moves = [...moves, ...played];
    await save({ photo: { ...game.photo, doubts: [...game.photo.doubts, ...unsure.map((i) => from + i + 1)] } });
  }

  // --- accueil de la partie ---------------------------------------------------------------------------------

  function home(notice = "") {
    if (!alive()) return;
    full();
    mode();
    image = null;
    $("#shot").hidden = true;
    $("#play").hidden = game.photo.setup;
    show();
    const over = boardAt(startFen, moves).isGameOver();
    const many = plural(moves.length, "demi-coup");
    const next = moves.length ? "Ajouter la suite" : "Première photo";
    say(`${notice}${queue.length ? `<p><b>${plural(queue.length, "photo")} en attente.</b></p>` : ""}
<p class="muted">${game.photo.setup ? "La première photo donnera la position de départ. Tu pourras corriger la lecture." : moves.length ? `${many} retrouvés. C'est enregistré : tu peux envoyer la suite plus tard.` : "Envoie une photo, ou plusieurs d'un coup."}</p>
<div class="row">${queue.length ? '<button class="btn main" id="resume">Lire la photo suivante</button>' : over ? "" : `<label class="btn ${moves.length ? "" : "main"}" style="margin:0">${next}<input type="file" id="file" accept="image/*" multiple class="hide"></label>
<label class="btn" style="margin:0">Appareil photo<input type="file" id="camera" accept="image/*" capture="environment" class="hide"></label>`}
${moves.length ? `<a class="btn ${queue.length ? "" : "main"}" href="#/games/${encodeURIComponent(game.url)}">Voir mes erreurs</a>` : ""}</div>
${game.photo.setup || over ? "" : '<div class="row"><button class="btn" id="best">Le meilleur coup ici</button></div><div id="advice"></div>'}
${
  game.photo.setup
    ? ""
    : `<details><summary class="muted">Coups à la main, corrections, résultat</summary><div class="row">${over ? "" : '<button class="btn" id="hand">Jouer un coup à la main</button>'}${moves.length ? '<button class="btn" id="undo">Effacer le dernier coup</button>' : ""}</div>
<label>Résultat<select id="result"><option value="">Partie en cours</option>${Object.entries(RESULT).map(([k, v]) => `<option value="${k}"${game.result === k ? " selected" : ""}>${v}</option>`).join("")}</select></label></details>`
}`);
    for (const id of ["file", "camera"]) {
      const field = document.getElementById(id);
      if (field) field.onchange = () => field.files.length && receive([...field.files]);
    }
    on("resume", nextPhoto);
    on("best", () => attempt(advise));
    on("hand", () => byHand());
    on("undo", () =>
      attempt(async () => {
        moves = moves.slice(0, -1);
        await save({ result: null, photo: { ...game.photo, doubts: game.photo.doubts.filter((p) => p <= moves.length) } });
        home();
      }),
    );
    const result = $("#result");
    if (result) result.onchange = () => attempt(() => save({ result: result.value || null }));
  }

  // --- photos ---------------------------------------------------------------------------------------------------

  function receive(files) {
    queue = files.sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, "fr", { numeric: true }));
    if (queue.length > 1) order();
    else nextPhoto();
  }

  function order() {
    const urls = queue.map((file) => URL.createObjectURL(file));
    const free = () => urls.forEach((u) => URL.revokeObjectURL(u));
    $("#play").hidden = true;
    say(`<p><b>Vérifie l'ordre des photos</b>, de la plus ancienne à la plus récente.</p>
<ol class="shots">${queue.map((_, i) => `<li><img src="${urls[i]}" alt="Photo ${i + 1}"><span>${i + 1}</span><button class="btn" data-up="${i}" ${i ? "" : "disabled"} aria-label="Avancer la photo ${i + 1}">↑</button><button class="btn" data-drop="${i}" aria-label="Retirer la photo ${i + 1}">✕</button></li>`).join("")}</ol>
<div class="row"><button class="btn main" id="read">Lire les photos</button><button class="btn" id="cancel">Annuler</button></div>`);
    const change = (action) => () => {
      free();
      action();
      if (queue.length) order();
      else home();
    };
    for (const b of panel.querySelectorAll("[data-up]")) {
      b.onclick = change(() => queue.splice(+b.dataset.up - 1, 0, ...queue.splice(+b.dataset.up, 1)));
    }
    for (const b of panel.querySelectorAll("[data-drop]")) b.onclick = change(() => queue.splice(+b.dataset.drop, 1));
    on("read", () => {
      free();
      nextPhoto();
    });
    on("cancel", change(() => (queue = [])));
  }

  function nextPhoto() {
    if (!queue.length) return home();
    mode();
    show();
    const file = queue.shift(); // une photo illisible ne bloque pas les suivantes
    return attempt(async () => {
      say('<p class="muted">Ouverture de la photo…</p>');
      image = await open(file);
      if (!alive()) return;
      const { width, height } = image;
      const last = game.photo.corners;
      if (last) {
        corners = last.map(([x, y]) => [x * width, y * height]);
        // Appareil resté à peu près en place : le damier est souvent retrouvé tout seul.
        const found = refineCorners(image, corners, squaresOf(fen()));
        if (found.contrast > FLAT) corners = found.corners;
      } else {
        const [x0, x1, y0, y1] = [0.15 * width, 0.85 * width, 0.2 * height, 0.8 * height];
        corners = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]];
        if (game.color === "black") corners = [2, 3, 0, 1].map((i) => corners[i]);
      }
      frame();
    });
  }

  /** Étape des coins : quatre poignées à poser sur les coins du damier. */
  function frame(notice = "") {
    full();
    mode();
    $("#play").hidden = true;
    $("#shot").hidden = false;
    $("#moves").textContent = "";
    say(`${notice}<p><b>Pose chaque point sur le coin du damier</b>, sans le bord en bois. a1 est la case noire, à gauche côté blancs.</p>
<div class="row"><button class="btn main" id="read">Lire la photo</button><button class="btn" id="turn">Tourner</button><button class="btn" id="skip">Passer</button></div>`);
    handles(true);
    on("turn", () => {
      corners = [corners[1], corners[2], corners[3], corners[0]];
      handles(true);
    });
    on("skip", nextPhoto);
    on("read", () => attempt(read, frame));
  }

  function handles(active) {
    const layer = $("#shot svg");
    const { width, height } = image;
    const r = width / 26;
    layer.setAttribute("viewBox", `0 0 ${width} ${height}`);
    layer.innerHTML = `<polygon points="${corners.map((c) => c.join()).join(" ")}"/>${active ? corners.map(([x, y], i) => `<g data-i="${i}" transform="translate(${x} ${y})"><circle r="${2 * r}" fill="transparent"/><circle class="dot" r="${r}"/><circle r="${r / 9}" fill="#fff"/><text y="${-1.4 * r}" font-size="${1.5 * r}">${LABELS[i]}</text></g>`).join("") : ""}`;
    layer.onpointerdown = layer.onpointermove = layer.onpointerup = layer.onpointercancel = null;
    if (!active) return;
    const at = (event) => {
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(layer.getScreenCTM().inverse());
      return [p.x, p.y];
    };
    let held = null;
    layer.onpointerdown = (event) => {
      const [x, y] = at(event);
      const far = corners.map((c) => Math.hypot(c[0] - x, c[1] - y));
      const i = far.indexOf(Math.min(...far));
      if (far[i] > 3 * r) return;
      held = { i, dx: corners[i][0] - x, dy: corners[i][1] - y };
      layer.setPointerCapture(event.pointerId);
      lens(corners[i]);
    };
    layer.onpointermove = (event) => {
      if (!held) return;
      const [x, y] = at(event);
      corners[held.i] = [Math.min(width, Math.max(0, x + held.dx)), Math.min(height, Math.max(0, y + held.dy))];
      layer.querySelector(`[data-i="${held.i}"]`).setAttribute("transform", `translate(${corners[held.i].join(" ")})`);
      layer.querySelector("polygon").setAttribute("points", corners.map((c) => c.join()).join(" "));
      lens(corners[held.i]);
    };
    layer.onpointerup = layer.onpointercancel = () => {
      held = null;
      $("#lens").hidden = true;
    };
  }

  /** Loupe : le doigt cache le coin visé. */
  function lens([x, y]) {
    const glass = $("#lens");
    const ink = glass.getContext("2d");
    const side = image.width / 9;
    glass.hidden = false;
    glass.style[x > image.width / 2 ? "left" : "right"] = "8px";
    glass.style[x > image.width / 2 ? "right" : "left"] = "auto";
    ink.fillStyle = "#000";
    ink.fillRect(0, 0, 132, 132);
    ink.drawImage($("#shot canvas"), x - side / 2, y - side / 2, side, side, 0, 0, 132, 132);
    ink.strokeStyle = "#fff";
    ink.beginPath();
    ink.moveTo(66, 50);
    ink.lineTo(66, 82);
    ink.moveTo(50, 66);
    ink.lineTo(82, 66);
    ink.stroke();
  }

  async function read() {
    const { width, height } = image;
    if (!validCorners(corners, width, height)) {
      return frame('<p class="no" role="alert">Ces quatre points ne forment pas un échiquier. Replace-les.</p>');
    }
    say('<p class="muted" id="wait">Lecture de la photo…</p>');
    await new Promise((resolve) => setTimeout(resolve, 30));
    const before = squaresOf(game.photo.setup ? START : fen());
    const found = refineCorners(image, corners, before);
    if (found.contrast < FLAT) {
      return frame(`<p class="no" role="alert">${found.contrast < -FLAT ? "Les cases claires et foncées sont inversées : touche « Tourner »." : "Je ne vois pas le damier entre ces points. Replace-les, ou prends une photo plus nette."}</p>`);
    }
    corners = found.corners;
    handles(false);
    const photo = new Photo(image, corners);
    const seen = photo.read(before);
    if (photo.upsideDown(seen)) {
      frame(`<p class="no" role="alert">Les blancs et les noirs semblent inversés. Touche « Tourner » deux fois si a1 n'est pas au bon endroit.</p><div class="row"><button class="btn" id="anyway">Non, c'est le bon sens</button></div>`);
      on("anyway", () => attempt(() => interpret(photo, seen), frame));
      return;
    }
    await interpret(photo, seen);
  }

  async function interpret(photo, seen) {
    const spot = corners.map(([x, y]) => [x / image.width, y / image.height]);
    await save({ photo: { ...game.photo, corners: spot } });
    if (game.photo.setup) return edit(seen, { start: true });
    const wait = '<p class="muted">Recherche des coups possibles depuis la photo précédente…</p><div class="bar"><i id="done" style="width:4%"></i></div>';
    say(wait);
    const onProgress = (pass, depth) => {
      const bar = document.getElementById("done");
      if (bar) bar.style.width = `${Math.min(96, 50 * pass + 6 * depth)}%`;
    };
    const found = await findLines(photo, fen(), { alive, onProgress, book: await known() });
    if (!found || !alive()) return;
    const [best] = found.lines;
    if (photo.score(seen) - photo.score(best.b) > TOO_FAR) return lost(seen);
    confirm(found.lines);
  }

  // --- position lue -----------------------------------------------------------------------------------------------

  const compare = () => {
    mode();
    full(false);
    $("#shot").hidden = false;
    $("#play").hidden = false;
  };
  /** Cases où `b` diffère d'au moins une des positions `others`. */
  const doubtful = (b, others) =>
    [...b.keys()].filter((s) => others.some((o) => o[s] !== b[s])).map((s) => [s & 7, s >> 3, "#e89b3c"]);

  function confirm(lines, index = 0) {
    compare();
    const options = positions(lines).slice(0, 6);
    const b = options[index];
    const { moves: sure } = certain(lines.filter((l) => l.b.join() === b.join()));
    show({ b, hl: doubtful(b, options) });
    const same = !lines[0].moves.length && options.length === 1;
    say(`<p><b>${options.length > 1 ? `J'hésite entre ${options.length} positions.` : "Voici la position que je lis."}</b> ${options.length > 1 ? "Les cases orange changent de l'une à l'autre. Laquelle est sur ta photo ?" : same ? "Rien n'a bougé depuis la photo précédente." : "Est-ce bien celle de ta photo ?"}</p>
${options.length > 1 ? `<div class="row">${options.map((_, i) => `<button class="btn" data-pos="${i}" aria-pressed="${i === index}">Position ${i + 1}</button>`).join("")}</div>` : ""}
${sure.length ? `<p class="muted">Coups retrouvés : ${esc(text(startFen, [...moves, ...sure], moves.length))}</p>` : ""}
<div class="row"><button class="btn main" id="yes">${options.length > 1 ? `C'est la position ${index + 1}` : "C'est bien ça"}</button><button class="btn" id="fix">Corriger</button><button class="btn" id="corners">Replacer les coins</button></div>`);
    for (const button of panel.querySelectorAll("[data-pos]")) button.onclick = () => confirm(lines, +button.dataset.pos);
    on("yes", () => attempt(() => follow(lines.filter((l) => l.b.join() === b.join()), b)));
    on("fix", () => edit(b));
    on("corners", () => frame());
  }

  /** Beaucoup de coups depuis la dernière photo : on demande les pièces que la photo ne dit pas, puis les prises. */
  function lost(seen) {
    const before = squaresOf(fen());
    const now = Uint8Array.from(seen);
    const fresh = [...now.keys()].filter((s) => now[s] && (!before[s] || before[s] >> 3 !== now[s] >> 3));
    const next = (open) => {
      // Pièces du camp qui ne sont pas encore retrouvées, et qui ont pu venir sur la case.
      const choices = (s) => {
        const side = now[s] >> 3;
        const free = [];
        for (let piece = 8 * side + 1; piece < 8 * side + 7; piece++) {
          const from = [...before.keys()].filter((x) => before[x] === piece);
          const placed = [...now.keys()].filter((x) => now[x] === piece && !open.includes(x)).length;
          if (placed < from.length && from.some((x) => canReach(piece, x, s)) && !((piece & 7) === 1 && [0, 7].includes(s >> 3))) free.push(piece);
        }
        return free;
      };
      const waiting = open.map((s) => [s, choices(s)]).sort((a, b) => a[1].length - b[1].length);
      if (!waiting.length) return check(now);
      const [s, free] = waiting[0];
      const rest = open.filter((x) => x !== s);
      const set = (piece) => {
        now[s] = piece;
        next(rest);
      };
      if (free.length === 1) return set(free[0]);
      compare();
      show({ b: now.map((p, x) => (open.includes(x) ? 0 : p)), hl: [[s & 7, s >> 3, "#e89b3c"], ...rest.map((x) => [x & 7, x >> 3, "#7fb3e5"])] });
      say(`<p><b>Quelle pièce ${now[s] >> 3 ? "noire" : "blanche"} est en ${squareName(s)} ?</b> C'est la case orange.</p>
<div class="palette">${free.reverse().map((p) => pieceKey(p)).join("")}</div>
<p class="muted">Il s'est joué beaucoup de coups depuis la position précédente : tes réponses m'aident à les retrouver.</p>
<details><summary class="muted">La photo est mal lue, ou autre chose</summary><div class="row"><button class="btn" id="fix">Corriger la position</button><button class="btn" id="corners">Replacer les coins</button><button class="btn" id="hand">Jouer les coups manquants</button><button class="btn" id="restart">Repartir de cette photo</button><button class="btn" id="skip">Passer cette photo</button></div>
<p class="muted">« Repartir de cette photo » garde les coups déjà trouvés et ouvre une nouvelle partie qui commence ici.</p></details>`);
      for (const button of panel.querySelectorAll("[data-piece]")) button.onclick = () => set(+button.dataset.piece);
      on("restart", () => attempt(() => restart(seen)));
      on("fix", () => edit(now));
      on("hand", () => byHand({ hint: "Joue les coups manquants, puis je relis ta photo.", end: "Relire la photo", then: read }));
      on("corners", () => frame());
      on("skip", nextPhoto);
    };
    next(fresh);
  }

  /** Une seule case fausse, et aucune suite ne mène à la position : le joueur la vérifie avant la longue recherche. */
  function check(b) {
    compare();
    show({ b, hl: doubtful(b, [squaresOf(fen())]) });
    say(`<p><b>Est-ce bien la position de ta photo ?</b> En orange, ce qui a changé. Compte les pions : une case mal lue suffit à me tromper.</p>
<div class="row"><button class="btn main" id="yes">Oui, cherche les coups</button><button class="btn" id="fix">Corriger</button></div>`);
    on("yes", () => attempt(() => settle(b)));
    on("fix", () => edit(b));
  }

  /** Les coups d'avant sont perdus : la photo devient le début d'une nouvelle partie, contre le même adversaire. */
  async function restart(seen) {
    const next = newPhotoGame({ color: game.color, opponent: game.opponent, ongoing: true });
    next.photo.corners = game.photo.corners;
    await db.put("imported", next);
    game = next;
    ({ startFen, moves } = movesOf(game));
    history.replaceState(null, "", `#/photos/${game.url}`);
    edit(seen, { start: true });
  }

  /** Avis de Stockfish sur la position actuelle : qui est mieux, et le meilleur coup. */
  async function advise() {
    const box = $("#advice");
    box.innerHTML = '<p class="muted">Stockfish regarde la position…</p>';
    const board = boardAt(startFen, moves);
    const result = await engine.evaluate(board.fen(), 14);
    if (!alive() || !box.isConnected) return;
    const white = (result.mate ?? result.cp) > 0;
    const side = white === (game.color === "white") ? "Tu es mieux" : "Ton adversaire est mieux";
    const verdict = result.mate !== null
      ? `Mat en ${Math.abs(result.mate)} pour les ${white ? "blancs" : "noirs"}.`
      : Math.abs(result.cp) < 50 ? "La position est à peu près égale." : `${side} : ${pawns(Math.abs(result.cp))} pions d'avance selon Stockfish.`;
    const [from, to] = [result.best.slice(0, 2), result.best.slice(2, 4)].map(uciSq);
    $("#bsq").innerHTML = renderBoard(board.fen(), { arrows: [[...from, ...to, "#3ca63c", "green"]] });
    box.innerHTML = `<p><b>${verdict}</b> Meilleur coup ${board.turn() === "w" ? "blanc" : "noir"} : <b class="ok">${esc(fr(board.move(result.best).san))}</b>.</p>`;
  }

  const pieceKey = (code, on = false) => `<button class="piece" data-piece="${code}" aria-pressed="${on}" aria-label="${code ? `${NAMES[code & 7]} ${code >> 3 ? "noir" : "blanc"}${she(code) ? (code >> 3 ? "e" : "he") : ""}` : "Vider la case"}">${code ? `<svg viewBox="0 0 45 45"><use href="#${code >> 3 ? "b" : "w"}${" pnbrqk"[code & 7]}" width="45" height="45"/></svg>` : "✕"}</button>`;

  /** Correction case par case : on choisit une pièce, puis on touche les cases. */
  function edit(b, { start = false } = {}) {
    compare();
    const now = Uint8Array.from(b);
    let piece = 0;
    const paint = () => {
      show({ b: now });
      const key = (code) => pieceKey(code, code === piece);
      say(`<p><b>${start ? "Position de départ." : "Corrige la position."}</b> Choisis une pièce, puis touche ses cases.${start ? " Vérifie le type des pièces : je vois mal lequel c'est." : ""}</p>
<div class="palette">${[6, 5, 4, 3, 2, 1, 0, 14, 13, 12, 11, 10, 9].map(key).join("")}</div>
${start ? '<label>C\'est aux<select id="turn"><option value="w">blancs de jouer</option><option value="b">noirs de jouer</option></select></label>' : ""}
<div class="row"><button class="btn main" id="ok">Valider la position</button><button class="btn" id="corners">Replacer les coins</button></div><div id="err"></div>`);
      if (start) {
        $("#turn").value = turn;
        $("#turn").onchange = () => (turn = $("#turn").value);
      }
      for (const button of panel.querySelectorAll("[data-piece]")) {
        button.onclick = () => {
          piece = +button.dataset.piece;
          paint();
        };
      }
      on("corners", () => frame());
      on("ok", start ? begin : () => attempt(() => settle(now), () => edit(now)));
    };
    let turn = "w";
    const begin = async () => {
      try {
        startFen = startFrom(now, turn);
      } catch (error) {
        $("#err").innerHTML = errorCard(`Cette position n'est pas possible : ${error.message}.`);
        return;
      }
      await attempt(async () => {
        await save({ photo: { ...game.photo, setup: false } });
        if (queue.length) nextPhoto();
        else home('<p class="ok">Position de départ enregistrée.</p>');
      });
    };
    paint();
    mode({
      tap(s) {
        now[s] = now[s] === piece ? 0 : piece;
        show({ b: now });
      },
    });
  }

  // --- questions sur les coups ------------------------------------------------------------------------------------

  /** Suites de coups jusqu'à `target`, avec une barre d'avancement. */
  async function search(target, facts = [], from = fen()) {
    say('<p class="muted">Recherche des coups jusqu\'à cette position…</p><div class="bar"><i id="done" style="width:4%"></i></div>');
    const onProgress = (part) => {
      const bar = document.getElementById("done");
      if (bar) bar.style.width = `${Math.max(4, 100 * part)}%`;
    };
    const lines = await solve(target, from, { facts, alive, onProgress, book: await known(from) });
    return alive() ? lines : null;
  }

  /** Nom de l'ouverture ou du gambit, si cette suite est connue. */
  const named = async (line) => (await known()).find((k) => line.moves.every((m, i) => k.moves[i] === m))?.name;

  /** Position confirmée : peu de suites, on demande les coups ; sinon on cherche ce qui les départage le mieux. */
  async function follow(lines, target) {
    const few = lines.length <= FEW;
    if (few && lines[0].moves.length <= 6) return ask(lines, target);
    for (const line of lines) if (await named(line)) return propose(lines, line, target);
    return few ? ask(lines, target) : settle(target);
  }

  /**
   * La position est sûre, pas les coups. On demande d'abord où les pièces perdues ont été prises : une réponse suffit
   * souvent à écarter presque tout. `asked` : pièces déjà demandées. `doubt` : le joueur a refusé la suite proposée.
   */
  async function settle(target, { facts = [], asked = [], doubt = false } = {}) {
    if (!reachable(target, fen())) return towards(target, "Il s'est joué trop de coups depuis la position précédente, ou une pièce est mal placée.");
    const lines = await search(target, facts);
    if (!lines) return;
    if (!doubt) for (const line of lines) if (line.moves.length > 2 && (await named(line))) return propose(lines, line, target, { facts, asked });
    const question = decisive(lines, losses(squaresOf(fen()), target), asked, doubt);
    if (question) return where(question, target, { facts, asked, doubt });
    if (!lines.length) return towards(target, "Je ne trouve pas de suite de coups légaux jusqu'à cette position.");
    if (lines.length <= FEW || doubt) return ask(lines, target, [], [], facts);
    return propose(lines, lines[0], target, { facts, asked });
  }

  /** « Sur quelle case as-tu perdu ton fou ? » : par un bouton, ou en touchant l'échiquier. */
  function where({ piece, count, options }, target, { facts, asked, doubt }) {
    full();
    $("#shot").hidden = true;
    $("#play").hidden = false;
    const mine = piece >> 3 === (game.color === "black" ? 1 : 0);
    const what = count > 1 ? `${count} ${NAMES[piece & 7]}s` : `${she(piece) ? "une" : "un"} ${NAMES[piece & 7]}`;
    const own = (piece & 7) === 5 && count === 1 ? (mine ? "ta dame" : "sa dame") : what;
    const label = (takes) => takes.map((t) => `${squareName(t.at)}, pris${she(piece) ? "e" : ""} par ${{ 4: "la tour", 5: "la dame", 6: "le roi" }[t.by & 7] || `un ${NAMES[t.by & 7]}`}`).join(" ; ");
    const shortlist = options.slice(0, 5);
    const answer = (takes) => attempt(() => settle(target, { facts: [...facts, ...takes.map(({ at, by }) => ({ piece, at, by }))], asked: [...asked, piece], doubt }));
    const touched = [];
    show({ b: target });
    say(`<p><b>Sur quelle${count > 1 ? "s cases" : " case"} ${mine ? "as-tu" : "ton adversaire a-t-il"} perdu ${own} ?</b></p>
${shortlist.length ? `<div class="row">${shortlist.map((o, i) => `<button class="btn" data-take="${i}">${label(o)}</button>`).join("")}</div>` : ""}
<div class="row"><button class="btn" id="guess">Je ne sais plus</button></div>
<p class="muted">${shortlist.length ? "Si c'était ailleurs, touche" : "Touche"} ${count > 1 ? `les ${count} cases` : "la case"} sur l'échiquier. Cette réponse écarte beaucoup de suites de coups.</p>`);
    for (const button of panel.querySelectorAll("[data-take]")) button.onclick = () => answer(shortlist[+button.dataset.take]);
    on("guess", () => answer([]));
    mode({
      tap(s) {
        touched.push({ at: s });
        show({ b: target, hl: touched.map(({ at }) => [at & 7, at >> 3, "#e89b3c"]) });
        if (touched.length === count) answer(touched);
      },
    });
  }

  /** La suite la plus vraisemblable, à accepter d'un coup. */
  async function propose(lines, line, target, state = {}) {
    const name = await named(line);
    if (!alive()) return;
    full();
    mode();
    $("#shot").hidden = true;
    $("#play").hidden = false;
    show({ b: target });
    say(`<p><b>${name ? `Je reconnais une suite connue : ${esc(name)}.` : "Voici la suite la plus logique."}</b> Est-ce bien ce qui s'est joué ?</p>
<p>${esc(text(startFen, [...moves, ...line.moves], moves.length))}</p>
<div class="row"><button class="btn main" id="yes">Oui, c'est ça</button><button class="btn" id="no">Non, pose-moi des questions</button><button class="btn" id="guess">Je ne sais plus</button></div>
<p class="muted">« Je ne sais plus » garde ces coups, et le bilan te rappellera lesquels sont devinés.</p>`);
    on("yes", () => attempt(() => ask([line], target)));
    on("no", () => attempt(() => settle(target, { ...state, doubt: true })));
    on("guess", () =>
      attempt(() => {
        const unsure = line.moves.map((_, i) => i).filter((i) => certain(following(lines, line.moves.slice(0, i))).moves.length <= i);
        return ask([line], target, [], unsure);
      }),
    );
  }

  /** La position est sûre ; reste l'ordre des coups. `known` : début de la suite, `unsure` : coups devinés. */
  async function ask(lines, target, known = [], unsure = [], facts = null) {
    let left = following(lines, known);
    // Peu de suites restent parmi celles qui ont été gardées : d'ici, la recherche peut maintenant les trouver toutes.
    if (facts && known.length && left.length < SAMPLE / 5 && left[0].moves.length - known.length > 2) {
      const made = left[0].takes.filter((t) => t.ply <= known.length);
      const todo = facts.filter((f) => !made.some((t) => t.piece === f.piece && t.at === f.at));
      const more = await search(target, todo, boardAt(startFen, [...moves, ...known]).fen());
      if (!more) return;
      if (more.length) lines = left = more.map((l) => ({ ...l, moves: [...known, ...l.moves] }));
      facts = more.length < SAMPLE ? null : todo;
    }
    const { moves: sure, options } = certain(left);
    if (!options.length) {
      await add(sure, unsure);
      if (!alive()) return;
      const got = sure.length ? `<p class="ok">Coups ajoutés : ${esc(text(startFen, moves, moves.length - sure.length))}</p>` : '<p class="muted">Aucun coup joué depuis la photo précédente.</p>';
      if (!queue.length) return home(got);
      return nextPhoto();
    }
    const here = boardAt(startFen, [...moves, ...sure]);
    const ranked = await rank(here.fen(), options);
    if (!alive()) return;
    full();
    mode();
    $("#shot").hidden = true; // la photo ne dit rien de l'ordre des coups
    $("#play").hidden = false;
    show({ b: squaresOf(here.fen()) });
    const mine = (here.turn() === "w") === (game.color === "white");
    const label = (uci) => esc(fr(here.move(uci).san)) + (here.undo(), "");
    $("#moves").textContent = text(startFen, [...moves, ...sure]);
    say(`<p><b>Coup ${here.moveNumber()}, ${here.turn() === "w" ? "blancs" : "noirs"} :</b> ${mine ? "qu'as-tu joué" : "qu'a joué ton adversaire"} dans cette position ?</p>
<div class="row">${ranked.map((uci) => `<button class="btn" data-uci="${uci}">${label(uci)}</button>`).join("")}</div>
<div class="row"><button class="btn" id="other">Un autre coup</button><button class="btn" id="guess">Je ne sais plus</button></div>
<p class="muted">Plusieurs ordres de coups mènent à la même photo. « Je ne sais plus » garde les coups les plus logiques et le bilan te le rappellera.</p>`);
    for (const button of panel.querySelectorAll("[data-uci]")) {
      button.onclick = () => attempt(() => ask(lines, target, [...sure, button.dataset.uci], unsure, facts));
    }
    on("other", () =>
      attempt(async () => {
        await add(sure, unsure);
        towards(target);
      }),
    );
    on("guess", () =>
      attempt(async () => {
        say('<p class="muted">Je choisis les coups les plus logiques…</p>');
        const guessed = [...unsure];
        let path = sure;
        for (let step = certain(following(lines, path)); step.options.length; step = certain(following(lines, path))) {
          const [first] = await rank(boardAt(startFen, [...moves, ...step.moves]).fen(), step.options);
          if (!alive()) return;
          guessed.push(step.moves.length);
          path = [...step.moves, first];
        }
        await ask(lines, target, path, guessed);
      }),
    );
  }

  /** Coups possibles, le plus logique d'abord selon Stockfish. */
  async function rank(position, options) {
    const scores = new Map((await engine.scores(position, 6)).map((s) => [s.move, s.cp]));
    return [...options].sort((a, b) => (scores.get(b) ?? -1e6) - (scores.get(a) ?? -1e6));
  }

  /** Quelques coups joués à la main, puis la recherche reprend jusqu'à la position `target`. */
  function towards(target, problem = "") {
    const then = async () => {
      const lines = await search(target);
      if (!lines) return;
      if (lines.length) await follow(lines, target);
      else towards(target, "Toujours pas de suite jusqu'à ta photo. Joue encore un coup.");
    };
    byHand({ hint: "Joue le coup suivant, puis je cherche la suite jusqu'à ta photo.", end: "Chercher la suite", then, problem });
  }

  /** Le joueur joue lui-même les coups, sur l'échiquier de l'appli. */
  function byHand({ hint = "Joue les coups sur l'échiquier.", end = "Terminé", then = null, problem = "" } = {}) {
    full();
    $("#shot").hidden = !image;
    $("#play").hidden = false;
    const paint = (alert = "") => {
      const board = boardAt(startFen, moves);
      show();
      say(`${alert && errorCard(alert)}<p><b>${board.isGameOver() ? "La partie est finie." : `Aux ${board.turn() === "w" ? "blancs" : "noirs"} de jouer.`}</b> ${hint}</p>
<div class="row"><button class="btn main" id="end">${end}</button><button class="btn" id="undo" ${moves.length ? "" : "disabled"}>Annuler le coup</button>${then ? '<button class="btn" id="skip">Passer cette photo</button>' : ""}</div>`);
      on("undo", () => change(moves.slice(0, -1)));
      on("skip", nextPhoto);
      on("end", () => (then ? attempt(then) : nextPhoto()));
    };
    const change = (next) =>
      attempt(async () => {
        moves = next;
        await save({ result: null, photo: { ...game.photo, doubts: game.photo.doubts.filter((p) => p <= moves.length) } });
        if (alive()) paint();
      });
    mode({ play: (uci) => change([...moves, uci]) });
    paint(problem);
  }

  home();
}

/** « 5. Cf3 Cc6 » : coups à partir du demi-coup `from`. */
function text(startFen, moves, from = 0) {
  return boardAt(startFen, moves)
    .history({ verbose: true })
    .slice(from)
    .map((m, i) => {
      const [, turn, , , , number] = m.before.split(" ");
      return `${turn === "w" ? `${number}. ` : i === 0 ? `${number}… ` : ""}${fr(m.san)}`;
    })
    .join(" ");
}
