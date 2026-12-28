// Stockfish (WebAssembly) dans un Worker, piloté en UCI. Une seule recherche à la fois : les appels font la queue.
import { load } from "./classify.js";

const FILE = "vendor/stockfish/stockfish-19-lite-single.js";
const SILENCE_MS = 60000; // sans une ligne du moteur pendant ce temps, il est considéré comme mort

/** « info … score cp 12 … pv e2e4 … » -> {multipv, cp, mate, pv}, point de vue du joueur au trait. */
export function parseInfo(line) {
  const score = / score (cp|mate) (-?\d+)( lowerbound| upperbound)?/.exec(line);
  const pv = / pv (.+)$/.exec(line);
  if (!score || score[3] || !pv) return null;
  const mate = score[1] === "mate";
  return {
    multipv: +(/ multipv (\d+)/.exec(line)?.[1] ?? 1),
    cp: mate ? null : +score[2],
    mate: mate ? +score[2] : null,
    pv: pv[1].trim().split(" "),
  };
}

export class Engine {
  constructor(spawn = () => new Worker(FILE)) {
    this.spawn = spawn;
    this.worker = null;
    this.queue = Promise.resolve();
  }

  /** Enchaîne `job` après les recherches en cours ; une erreur n'empêche pas la suivante. */
  exclusive(job) {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => {});
    return run;
  }

  async open() {
    if (this.worker) return;
    this.options = {};
    this.worker = this.spawn();
    this.worker.onmessage = (e) => this.onLine?.(String(e.data));
    this.worker.onerror = (e) => {
      e.preventDefault?.();
      this.onFail?.(new Error("Stockfish n'a pas démarré. Ferme l'appli et rouvre-la."));
    };
    await this.talk(["uci"], (line) => line === "uciok");
    await this.talk(["setoption name Hash value 16", "isready"], (line) => line === "readyok");
  }

  drop() {
    this.worker?.terminate();
    this.worker = null;
  }

  /** Envoie des commandes et lit jusqu'à la ligne voulue. */
  talk(commands, done, onLine = () => {}) {
    return new Promise((resolve, reject) => {
      let timer;
      const end = (settle, value) => {
        clearTimeout(timer);
        this.onLine = this.onFail = null;
        settle(value);
      };
      const fail = (error) => {
        this.drop();
        end(reject, error);
      };
      const alive = () => {
        clearTimeout(timer);
        timer = setTimeout(() => fail(new Error("Stockfish ne répond plus. Réessaie.")), SILENCE_MS);
      };
      this.onFail = fail;
      this.onLine = (line) => {
        alive();
        onLine(line);
        if (done(line)) end(resolve, line);
      };
      alive();
      for (const c of commands) this.worker.postMessage(c);
    });
  }

  async search(fen, { depth, movetime, elo = null, multipv = 1 }) {
    await this.open();
    const wanted = { UCI_LimitStrength: elo !== null, MultiPV: multipv, ...(elo !== null && { UCI_Elo: elo }) };
    const commands = Object.entries(wanted)
      .filter(([name, value]) => this.options[name] !== value)
      .map(([name, value]) => `setoption name ${name} value ${value}`);
    Object.assign(this.options, wanted);
    commands.push(`position fen ${fen}`, `go depth ${depth}${movetime ? ` movetime ${movetime}` : ""}`);
    const infos = new Map();
    const last = await this.talk(
      commands,
      (line) => line.startsWith("bestmove"),
      (line) => {
        const info = line.startsWith("info") && parseInfo(line);
        if (info) infos.set(info.multipv, info);
      },
    );
    return { best: last.split(" ")[1], infos: [...infos.values()] };
  }

  /** Coup joué, éventuellement avec le bridage officiel `elo`. */
  play(fen, limits) {
    return this.exclusive(async () => (await this.search(fen, limits)).best);
  }

  /** Tous les coups légaux notés, point de vue du joueur au trait : [{move, cp}]. */
  scores(fen, depth, movetime = undefined) {
    return this.exclusive(async () => {
      const { infos } = await this.search(fen, { depth, movetime, multipv: load(fen).moves().length });
      const cp = (i) => (i.mate === null ? i.cp : i.mate > 0 ? 100000 - i.mate : -100000 - i.mate);
      return infos.map((i) => ({ move: i.pv[0], cp: cp(i) }));
    });
  }

  /** Éval d'une position, point de vue des blancs : {cp, mate, best, winner}. Positions finales gérées. */
  evaluate(fen, depth, movetime = undefined) {
    return this.exclusive(async () => {
      const board = load(fen);
      const white = board.turn() === "w";
      if (board.isCheckmate()) return { cp: null, mate: null, best: null, winner: !white };
      if (board.isStalemate() || board.isInsufficientMaterial()) return { cp: 0, mate: null, best: null, winner: null };
      const { best, infos } = await this.search(fen, { depth, movetime });
      const sign = white ? 1 : -1;
      const { cp, mate } = infos.find((i) => i.multipv === 1);
      return { cp: cp === null ? null : sign * cp, mate: mate === null ? null : sign * mate, best, winner: null };
    });
  }
}
