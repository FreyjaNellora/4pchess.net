// Fairy-Stockfish (WebAssembly) wrapper: loads the engine from jsDelivr and talks UCI to it.
// This file is part of the 4pchess.net variants page, offered under GPL-3.0.

export const ENGINE_BASE = 'https://cdn.jsdelivr.net/npm/fairy-stockfish-nnue.wasm@1.1.12/';

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.crossOrigin = 'anonymous';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('could not load ' + src));
    document.head.appendChild(s);
  });
}

/** Parse a UCI "info" line. Returns null for lines without a depth (e.g. "info string"). */
export function parseInfo(line) {
  const t = line.trim().split(/\s+/);
  const o = {};
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth': o.depth = +t[++i]; break;
      case 'seldepth': o.seldepth = +t[++i]; break;
      case 'multipv': o.multipv = +t[++i]; break;
      case 'nodes': o.nodes = +t[++i]; break;
      case 'nps': o.nps = +t[++i]; break;
      case 'time': o.time = +t[++i]; break;
      case 'hashfull': case 'tbhits': case 'currmovenumber': i++; break;
      case 'currmove': i++; break;
      case 'score': {
        const kind = t[++i];
        const v = +t[++i];
        if (kind === 'cp') o.cp = v; else if (kind === 'mate') o.mate = v;
        if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') o.bound = t[++i];
        break;
      }
      case 'pv': o.pv = t.slice(i + 1); i = t.length; break;
      case 'string': return null;
      default: break;
    }
  }
  return o.depth !== undefined ? o : null;
}

export class Engine {
  constructor(sf) {
    this.sf = sf;
    this.waiters = [];
    this.cur = null;
    this.token = 0;
    this.chain = Promise.resolve();
    this.variant = null;
    this.is960 = null;
    this.opts = {};
    this.uciLines = [];
    this.debug = false;
    sf.addMessageListener(line => this._line(String(line)));
  }

  /** Load the engine. Needs a cross-origin isolated page (SharedArrayBuffer). */
  static async load() {
    if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
      throw new Error('this page is not cross-origin isolated, so the engine cannot use threads');
    }
    await loadScript(ENGINE_BASE + 'stockfish.js');
    if (typeof window.Stockfish !== 'function') throw new Error('the engine script did not load');
    // Workers must come from our own origin, so start each one from a small blob
    // that imports the published worker script from jsDelivr.
    const blob = new Blob([`importScripts(${JSON.stringify(ENGINE_BASE + 'stockfish.worker.js')});`], { type: 'text/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const sf = await window.Stockfish({
      locateFile: f => (f.endsWith('.worker.js') ? workerUrl : ENGINE_BASE + f),
      mainScriptUrlOrBlob: ENGINE_BASE + 'stockfish.js',
    });
    const engine = new Engine(sf);
    await engine.init();
    return engine;
  }

  send(cmd) {
    if (this.debug) console.log('>', cmd);
    this.sf.postMessage(cmd);
  }

  _line(line) {
    if (this.debug) console.log('<', line);
    for (let i = 0; i < this.waiters.length; i++) {
      if (this.waiters[i].test(line)) {
        const w = this.waiters.splice(i, 1)[0];
        w.resolve(line);
        break;
      }
    }
    if (this.collectUci) this.uciLines.push(line);
    const c = this.cur;
    if (!c) return;
    if (line.startsWith('info ')) {
      const info = parseInfo(line);
      if (info && (info.multipv === undefined || info.multipv === 1)) {
        if (info.pv) c.info = info;
        if (c.onInfo && c.token === this.token) c.onInfo(info);
      }
    } else if (line.startsWith('bestmove')) {
      const parts = line.trim().split(/\s+/);
      this.cur = null;
      c.resolve({ bestmove: parts[1], ponder: parts[3] || null, info: c.info });
    }
  }

  wait(test, timeoutMs) {
    return new Promise((resolve, reject) => {
      const w = { test, resolve };
      this.waiters.push(w);
      if (timeoutMs) {
        setTimeout(() => {
          const i = this.waiters.indexOf(w);
          if (i >= 0) { this.waiters.splice(i, 1); reject(new Error('the engine did not answer in time')); }
        }, timeoutMs);
      }
    });
  }

  async init() {
    this.collectUci = true;
    const ok = this.wait(l => l.trim() === 'uciok', 30000);
    this.send('uci');
    await ok;
    this.collectUci = false;
    const has = name => this.uciLines.some(l => l.startsWith('option name ' + name + ' type'));
    // No NNUE network files are fetched, so use the classical evaluation.
    if (has('Use NNUE')) this.setOption('Use NNUE', 'false');
    const cores = navigator.hardwareConcurrency || 2;
    this.threads = cores >= 4 ? 2 : 1;
    if (has('Threads')) this.setOption('Threads', this.threads);
    if (has('Hash')) this.setOption('Hash', 32);
    await this.ready();
    // A short first search starts the search threads, so the first real reply is not cut short.
    const warm = this.wait(l => l.startsWith('bestmove'), 30000);
    this.send('position startpos');
    this.send('go depth 4');
    await warm;
    await this.ready();
  }

  setOption(name, value) {
    const v = String(value);
    if (this.opts[name] === v) return;
    this.opts[name] = v;
    this.send(`setoption name ${name} value ${v}`);
  }

  async ready() {
    const p = this.wait(l => l.trim() === 'readyok', 30000);
    this.send('isready');
    await p;
  }

  /**
   * Search a position for a fixed time. Resolves to { bestmove, ponder, info },
   * or to null when a newer search or cancel() replaced it.
   * p: { variant, is960, fen, moves, movetime, skill, onInfo }
   */
  search(p) {
    const token = ++this.token;
    if (this.cur) this.send('stop');
    const run = this.chain.then(async () => {
      if (token !== this.token) return null;
      let fresh = false;
      if (this.is960 !== !!p.is960) { this.send(`setoption name UCI_Chess960 value ${!!p.is960}`); this.is960 = !!p.is960; fresh = true; }
      if (this.variant !== p.variant) { this.send(`setoption name UCI_Variant value ${p.variant}`); this.variant = p.variant; fresh = true; }
      this.setOption('Skill Level', p.skill ?? 20);
      if (fresh) this.send('ucinewgame');
      await this.ready();
      if (token !== this.token) return null;
      const res = await new Promise(resolve => {
        this.cur = { resolve, onInfo: p.onInfo, info: null, token };
        const moves = p.moves && p.moves.length ? ' moves ' + p.moves.join(' ') : '';
        this.send(`position fen ${p.fen}${moves}`);
        this.send(`go movetime ${Math.max(10, Math.round(p.movetime))}`);
      });
      return token === this.token ? res : null;
    });
    this.chain = run.catch(() => null);
    return run;
  }

  /** Stop any running search; its result is dropped. */
  cancel() {
    this.token++;
    if (this.cur) this.send('stop');
  }

  get busy() { return !!this.cur; }
}
