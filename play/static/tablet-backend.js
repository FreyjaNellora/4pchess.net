/* Hornet "Current" in-browser backend.

   A page-side port of the Table's Python server: table_base.py (Table, Proc, Handler, PRESETS) and
   current_table.py (CurrentTable, the CURRENT5S preset, restore). The page files (app.js, review-layout.js)
   are used unchanged; this script answers their /api/... requests locally.

   The rules of the Python server are kept:
   1. The referee engine owns the state. Every snapshot is built from its `status` and `fen4x` replies.
   2. One command in flight per process; nothing is sent while a reply is outstanding.
   3. One controller is the only writer. Page requests set the pause flag or queue an intent; the
      controller applies intents only between moves.
   4. Pause means "start no new move". A move already being chosen finishes and is played.
   5. A human move must name the snapshot it was made on (`seq`) and be in the referee's legal list.
   6. Seat engines are rebuilt from the full move list before every `go`, and the stateless helper replays
      the same list after every ply; its fen4x and status must equal the referee's, or the game stops with
      a visible desync message. A seat with no legal move is retired by the referee's own `go`; the move
      list records that as the pseudo-token `retire`.
   7. Seat settings belong to the user: a new game never resets them.

   Used two ways. In a browser it installs itself (wraps window.fetch for paths starting with /api/).
   Under Node, `require()` gives { createBackend, ... } so tests can inject the process layer, storage
   and timers. Deliberate differences from the Python server are listed in web/README.md. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else if (root && root.document && root.fetch) api.installInBrowser(root);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- constants (table_base.py, current_table.py)
  // Implemented experts the windows show. Each searches the same position on its own; none sees the others.
  const EXPERTS = [['directed', 'Directed'], ['directed-lq1a', 'Directed + in-check repair'], ['paranoid', 'Paranoid'],
                   ['paranoid-lookahead', 'Paranoid + capture look-ahead (experimental)']];
  const SEATS = 'RBYG';
  const NAMES = ['Red', 'Blue', 'Yellow', 'Green'];
  const DEVELOPMENT_BUILD = 'rosnap1-20261113';
  const U64_MAX = '18446744073709551615';   // Python: 2**64 - 1

  // Engine presets: launch flags plus protocol commands, each of which must answer `ok`.
  const COMMON = ['rules rulebook', 'goal ffa', 'lens off', 'setoption review 0'];
  const DIRECTED = COMMON.concat(['hybrid none', 'search directed', 'setoption tilt.beta 0.10', 'setoption gamma 0.98', 'setoption depth 12']);
  const PARANOID = COMMON.concat(['hybrid none', 'search paranoid', 'setoption tilt.beta 0', 'setoption gamma 1', 'setoption depth 12']);
  const CURRENT_LABEL = 'Current development: adaptive targeting + reply review, ';
  const PRESETS = {
    D20: { label: 'Engine 4: Engine 1 without its promotion fix', flags: [], cmds: DIRECTED.concat(['setoption nodes 20000']) },
    D20L: { label: 'Directed, 20k nodes, in-check repair on', flags: ['--q-legal', 'on'], cmds: DIRECTED.concat(['setoption nodes 20000']) },
    D200: { label: 'Directed, 200k nodes', flags: [], cmds: DIRECTED.concat(['setoption nodes 200000']) },
    D2M: { label: 'Directed, 2M nodes (slow)', flags: [], cmds: DIRECTED.concat(['setoption nodes 2000000']) },
    P20: { label: 'Paranoid, 20k nodes', flags: [], cmds: PARANOID.concat(['setoption nodes 20000']) },
    P200: { label: 'Paranoid, 200k nodes', flags: [], cmds: PARANOID.concat(['setoption nodes 200000']) },
    GREEDY: { label: 'Engine 5: takes the best capture at once (easy)', flags: [], cmds: COMMON.concat(['search greedy']) },
    // Equal-clock presets: no node cap, a whole-call time limit instead. Not deterministic: timing varies by run.
    D5S: { label: 'Directed, 5 s per move', flags: [], cmds: DIRECTED.concat(['setoption nodes ' + U64_MAX, 'setoption deadline_ms 5000']) },
    D5SL: { label: 'Directed, 5 s per move, in-check repair on', flags: ['--q-legal', 'on'],
            cmds: DIRECTED.concat(['setoption nodes ' + U64_MAX, 'setoption deadline_ms 5000']) },
    P5S: { label: 'Paranoid, 5 s per move', flags: [], cmds: PARANOID.concat(['setoption nodes ' + U64_MAX, 'setoption deadline_ms 5000']) },
    D30S: { label: 'Directed, 30 s per move (slow)', flags: [], cmds: DIRECTED.concat(['setoption nodes ' + U64_MAX, 'setoption deadline_ms 30000']) },
    P30S: { label: 'Paranoid, 30 s per move (slow)', flags: [], cmds: PARANOID.concat(['setoption nodes ' + U64_MAX, 'setoption deadline_ms 30000']) },
    // current_table.py's development line (seat_ro_probe), plus the two longer clocks of the tablet copy.
    CURRENT5S: { label: CURRENT_LABEL + '5 s', flags: [], cmds: [], probe_ms: 5000 },
    // Directed PF (public beta 3.2, 8 Dec 2026): the 29 Nov engine with the mate fixes and the promotion fix (r4: an enemy pawn run
    // is guarded, blocked or taken two steps out and a new enemy queen is taken; r6c: a chosen move that ends the game with the
    // mover first is kept). The promotion screen alone, no pawn-push bonus. The default opponent.
    DPF: { label: 'Engine 1: single search, quick (the default)', flags: [], cmds: DIRECTED.concat(['setoption promo_screen a4', 'setoption nodes 20000']) },
    CURRENT15S: { label: CURRENT_LABEL + '15 s', flags: [], cmds: [], probe_ms: 15000 },
    CURRENT30S: { label: CURRENT_LABEL + '30 s', flags: [], cmds: [], probe_ms: 30000 },
    // The two models of experts (public beta 3), each with the promotion fix on its final move: the four-expert team (one expert
    // per family under the steering unifier, the Table's "Model of Experts", program 'team') and the teacher (a team of four drawn
    // from all 81 experts for each game as the PC Table's teacher draws it, program 'teacher', 20,000 nodes per member).
    TEAMPF: { label: 'Engine 2: a team of specialist engines (slower, about 15 s a move)', flags: [], cmds: [], team: 'four', team_nodes: 40000 },
    TEACHERPF: { label: 'Engine 3: a teaching panel, four experts drawn each game (about 10 s a move)', flags: [], cmds: [], team: 'teacher', member_nodes: 20000 },
  };
  // The engines the page offers (every preset above stays usable through the API and in saved games).
  const MENU = ['DPF', 'TEAMPF', 'TEACHERPF', 'D20', 'GREEDY'];
  // The teacher: its switches (the PC Table's TEACHER.json) and the 81 experts by family, the draw's pool.
  const TEACHER_ENV = ['HORNET2_WARDRUM_RACE=1', 'HORNET2_WARDRUM_LEAD=1', 'HORNET2_EVAL_MEMO_BITS=17', 'HORNET2_HANDOFF=1', 'HORNET2_MATE_CREDIT=mover',
                       'HORNET2_DANGER_VETO=1', 'HORNET_SITE_GREYKING_PAYS=0'];
  const TEACHER_FAMILIES = {"Alliance":["alliance-detection","brutus-ledger","trust-interval","pincer-pact","bloc-free-rider","jackal","border-truce","human-shield","kingmakers-bargain","setter-spiker","anvil","check-relay","war-drum","spite-bequest","liquidation-pact","mad-standoff","shared-wall","cross-partners","anti-leader-vanguard-c15-v1","denial-pact-c16-v1","underdog-union-c17-v1","cartel-of-the-crowned-c18-v1","carve-up-c19-v1","equalizer-c20-v1","attack-dog-feed-c21-v1","tribute-c22-v1","escort-contract-c23-v1","lifeline-c24-v1","corpse-engineering","first-mover-pact","warden","wedge","bait-split","provocateur","sealed-kill","grudge-model","leash","two-headed-adversary","partner-audit"],"Directed":["directed","directed-clock","directed-fight","directed-gap","directed-clock-banked","directed-fight-win","directed-threat","directed-rank-defense","directed-forcing","directed-nearest","directed-kingmaker-guard","directed-spoiler","directed-elimination-race","directed-bigger-fish","directed-pincer","directed-cash-register","directed-throne"],"Forecasting":["event-horizon","event-horizon-elimination-race","regret-min","softmax-adversary","second-order","rational-coalition","interval-certificate","crown-forecast","prey-prediction","ringside","musical-chairs","carcass-split","promotion-corridor","twin-fronts","kingmaker-gift"],"Paranoid":["paranoid-q","brs-round","brs-q","brs-menu-floor-round","paranoid-q-safety","brs-round-material","brs-q-mobility","brs-menu-throne","brs-k2","paranoid-family-panel"]};
  const TEACHER_TEAM_SIZE = 4;
  // Four teams of four for one game, one per seat, no expert at two seats: teacher_path.draw_team's rule (a random family among
  // those with an expert still free, then one of its free experts), with a generator seeded by the game's number, so a reloaded
  // game keeps its teams.
  function teacherTeams(gameId) {
    let h = 2166136261 >>> 0;
    for (const ch of 'hornet-beta3-teacher-' + gameId) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    let a = h || 1;
    const rand = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const fams = Object.keys(TEACHER_FAMILIES).sort(), taken = new Set(), teams = [];
    for (let seat = 0; seat < 4; seat++) {
      const team = [];
      for (let i = 0; i < TEACHER_TEAM_SIZE; i++) {
        const open = fams.filter(f => TEACHER_FAMILIES[f].some(x => !taken.has(x)));
        const fam = open[Math.floor(rand() * open.length)];
        const left = TEACHER_FAMILIES[fam].filter(x => !taken.has(x));
        const x = left[Math.floor(rand() * left.length)];
        team.push(x);
        taken.add(x);
      }
      teams.push(team);
    }
    return teams;
  }
  const DEV = 'CURRENT5S';
  const DEFAULT_SEATS = [0, 1, 2, 3].map(i => ({ controller: i === 0 ? 'human' : 'engine', preset: 'DPF', agent_cmd: '', agent_timeout: 180 }));   // public beta 3
  const DEFAULT_DELAY = 0.6;                // current_table.py: CurrentTable(0.6)
  /* Python's TOKEN_RE with ONE deliberate difference (asked for by the main thread, 2026-11-13): a promotion may also
     end in "=D". The engines name a promotion that way ("d8-d7=D"), and table_base.py's pattern knows only
     =Q/R/B/N: on the PC a development-line engine that promotes stops the game ("returned no executable move") and
     a line preview stops at a promotion. The tablet copy accepts the token; whether the move is legal is still
     decided by the referee (a played move) or by the preview helper (a previewed line). */
  const TOKEN_SOURCE = '\\b(O-O-O|O-O|[a-n](?:1[0-4]|[1-9])-[a-n](?:1[0-4]|[1-9])(?:=[QRBND])?)\\b';
  const TOKEN_FULL = new RegExp('^(?:' + TOKEN_SOURCE + ')$');     // Python: TOKEN_RE.fullmatch
  const HELPER_ENDS = ['status ', 'error '];
  const SEARCH_ENDS = ['end', 'error '];
  const CURRENT_CONFIGURATION = 'seatro; full focal history; review_share25; main nodes unlimited; verification nodes2000';

  const GAME_KEY = 'hornet2-current-tablet-game-v1';
  const FLAGS_KEY = 'hornet2-current-tablet-flags-v1';
  const ASIDE_KEY = 'hornet2-current-tablet-kept-aside-v1';   // names of the copies kept aside (see _set_aside)
  const WASM_NAME = 'hornet2-current.wasm';
  const MSG_AGENT = 'AI agent seats need a computer; they are not part of the tablet copy';
  const MSG_TRACE = 'Search recording runs on the PC only; it is not part of the tablet copy.';
  const MSG_OBSERVER = 'The Search Observer runs on the PC only; it is not part of the tablet copy.';
  const MSG_SHUTDOWN = 'The tablet copy has no server to stop. Close the app when you are done; the game is saved after every move.';

  class EngineError extends Error {
    constructor(message) { super(message); this.name = 'EngineError'; }
  }
  // An engine process that did not start, did not answer, or crashed (as opposed to an engine that answered "no").
  function processError(message) { const e = new EngineError(message); e.process_failure = true; return e; }
  // A request the Python handler would die on (the browser then sees a failed fetch, not a reply).
  class HandlerCrash extends Error {
    constructor(message) { super(message); this.name = 'HandlerCrash'; }
  }
  class SavedGameProblem extends Error {
    constructor(message) { super(message); this.name = 'SavedGameProblem'; }
  }

  // ---------------------------------------------------------------- small Python-compatible helpers
  const PY_SPACE = '\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
  const PY_SPACE_RUN = new RegExp('[' + PY_SPACE + ']+');
  const PY_SPACE_ENDS = new RegExp('^[' + PY_SPACE + ']+|[' + PY_SPACE + ']+$', 'g');
  const pyStrip = s => s.replace(PY_SPACE_ENDS, '');
  function pySplit(s) {                                   // str.split()
    const t = pyStrip(String(s));
    return t === '' ? [] : t.split(PY_SPACE_RUN);
  }
  const removePrefix = (s, p) => (s.startsWith(p) ? s.slice(p.length) : s);
  const last = a => a[a.length - 1];
  const movesSuffix = tokens => (tokens.length ? ' moves ' + tokens.join(' ') : '');
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const getOr = (o, k, d) => (own(o, k) ? o[k] : d);       // dict.get(k, d)
  const isDict = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const clone = v => JSON.parse(JSON.stringify(v));

  function deepEqual(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => own(b, k) && deepEqual(a[k], b[k]));
  }

  function pyFloatText(x, json) {
    if (Number.isNaN(x)) return json ? 'NaN' : 'nan';
    if (x === Infinity) return json ? 'Infinity' : 'inf';
    if (x === -Infinity) return json ? '-Infinity' : '-inf';
    if (Number.isInteger(x) && Math.abs(x) < 1e16) return String(x);   // held as a whole number here (Python prints its floats as 180.0)
    const parts = x.toExponential().split('e');
    const exp = Number(parts[1]), neg = parts[0].startsWith('-');
    const digits = parts[0].replace('-', '').replace('.', '');
    let s;
    if (exp >= -4 && exp < 16) {
      if (exp < 0) s = '0.' + '0'.repeat(-exp - 1) + digits;
      else if (digits.length <= exp + 1) s = digits + '0'.repeat(exp + 1 - digits.length) + '.0';
      else s = digits.slice(0, exp + 1) + '.' + digits.slice(exp + 1);
    } else {
      s = digits[0] + (digits.length > 1 ? '.' + digits.slice(1) : '') + 'e' + (exp < 0 ? '-' : '+') + String(Math.abs(exp)).padStart(2, '0');
    }
    return (neg ? '-' : '') + s;
  }

  function pyReprStr(s) {
    const q = s.includes("'") && !s.includes('"') ? '"' : "'";
    let out = '';
    for (const ch of s) {
      const c = ch.codePointAt(0);
      if (ch === '\\') out += '\\\\';
      else if (ch === q) out += '\\' + q;
      else if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else if (c < 0x20 || (c >= 0x7f && c <= 0xa0) || c === 0xad) out += '\\x' + c.toString(16).padStart(2, '0');
      else if (c === 0x2028 || c === 0x2029 || (c >= 0xd800 && c <= 0xdfff)) out += '\\u' + c.toString(16).padStart(4, '0');
      else out += ch;
    }
    return q + out + q;
  }
  function pyRepr(v) {                                     // repr() of the values that reach error messages
    if (v === null || v === undefined) return 'None';
    if (v === true) return 'True';
    if (v === false) return 'False';
    if (typeof v === 'number') return pyFloatText(v, false);
    if (typeof v === 'string') return pyReprStr(v);
    if (Array.isArray(v)) return '[' + v.map(pyRepr).join(', ') + ']';
    return '{' + Object.keys(v).map(k => pyReprStr(k) + ': ' + pyRepr(v[k])).join(', ') + '}';
  }
  const pyStr = v => (typeof v === 'string' ? v : pyRepr(v));

  function pyJsonStr(s) {                                  // json.dumps of a str (ensure_ascii=True)
    let out = '"';
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 0x22) out += '\\"';
      else if (c === 0x5c) out += '\\\\';
      else if (c === 0x0a) out += '\\n';
      else if (c === 0x0d) out += '\\r';
      else if (c === 0x09) out += '\\t';
      else if (c === 0x08) out += '\\b';
      else if (c === 0x0c) out += '\\f';
      else if (c < 0x20 || c > 0x7e) out += '\\u' + c.toString(16).padStart(4, '0');
      else out += s[i];
    }
    return out + '"';
  }
  // json.dumps(value) (indent undefined) or json.dumps(value, indent=N): Python's separators and escapes.
  function pyJsonDumps(value, indent) {
    const pretty = indent !== undefined && indent !== null;
    const item = pretty ? ',' : ', ';
    const walk = (v, level) => {
      if (v === null || v === undefined) return 'null';
      if (v === true) return 'true';
      if (v === false) return 'false';
      if (typeof v === 'number') return pyFloatText(v, true);
      if (typeof v === 'string') return pyJsonStr(v);
      const inner = pretty ? '\n' + ' '.repeat(indent * (level + 1)) : '';
      const outer = pretty ? '\n' + ' '.repeat(indent * level) : '';
      if (Array.isArray(v)) {
        if (!v.length) return '[]';
        return '[' + inner + v.map(x => walk(x, level + 1)).join(item + inner) + outer + ']';
      }
      const keys = Object.keys(v).filter(k => v[k] !== undefined);
      if (!keys.length) return '{}';
      return '{' + inner + keys.map(k => pyJsonStr(k) + ': ' + walk(v[k], level + 1)).join(item + inner) + outer + '}';
    };
    return walk(value, 0);
  }

  function pyInt(v) {                                      // int(v) for values that arrive in JSON or a query string
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw new HandlerCrash('cannot convert ' + v + ' to integer');
      return Math.trunc(v);
    }
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') {
      const t = pyStrip(v);
      if (/^[+-]?\d+(?:_\d+)*$/.test(t)) return Number(t.replace(/_/g, ''));
      throw new HandlerCrash('invalid literal for int() with base 10: ' + pyReprStr(v));
    }
    throw new HandlerCrash('int() argument must be a string or a real number');
  }
  function pyFloat(v, Err) {                               // float(v)
    Err = Err || HandlerCrash;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') {
      const t = pyStrip(v);
      if (/^[+-]?(?:\d+(?:_\d+)*\.?(?:\d+(?:_\d+)*)?|\.\d+(?:_\d+)*)(?:[eE][+-]?\d+(?:_\d+)*)?$/.test(t)) return Number(t.replace(/_/g, ''));
      const m = /^([+-]?)(inf|infinity|nan)$/i.exec(t);
      if (m) return m[2].toLowerCase() === 'nan' ? NaN : (m[1] === '-' ? -Infinity : Infinity);
      throw new Err('could not convert string to float: ' + pyReprStr(v));
    }
    throw new Err('float() argument must be a string or a real number');
  }
  function pyIndex(arr, i) {                               // arr[i] with Python's negative indices and IndexError
    const k = i < 0 ? arr.length + i : i;
    if (!Number.isInteger(k) || k < 0 || k >= arr.length) throw new HandlerCrash('list index out of range');
    return arr[k];
  }

  // SHA-256 of a text (UTF-8) or of bytes, as lower-case hex. Synchronous: crypto.subtle is not available everywhere.
  const SHA_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256Hex(input) {
    const data = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
    const n = data.length, total = ((n + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(data);
    buf[n] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(total - 8, Math.floor(n / 0x20000000));
    view.setUint32(total - 4, (n << 3) >>> 0);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], b = w[i - 2];
        const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
        const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (k + S1 + ((e & f) ^ (~e & g)) + SHA_K[i] + w[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
    }
    let hex = '';
    for (let i = 0; i < 8; i++) hex += h[i].toString(16).padStart(8, '0');
    return hex;
  }

  // ---------------------------------------------------------------- parsing (table_base.py)
  function parseStatus(line) {
    const w = typeof line === 'string' ? pySplit(line) : [];
    if (!w.length || w[0] !== 'status') throw new EngineError('not a status line: ' + pyRepr(line));
    const at = k => {
      const i = w.indexOf(k);
      if (i < 0) throw new EngineError('not a status line: ' + pyRepr(line));
      return i + 1;
    };
    const int = s => {
      if (typeof s !== 'string' || !/^[+-]?\d+$/.test(s)) throw new EngineError('not a status line: ' + pyRepr(line));
      return Number(s);
    };
    const i = at('points');
    const side = NAMES.indexOf(w[at('side')]);
    const state = w[at('state')];
    if (side < 0 || state === undefined || w.length < i + 8) throw new EngineError('not a status line: ' + pyRepr(line));
    return { side: SEATS[side], active: int(w[at('active')]),
             points: [int(w[i + 1]), int(w[i + 3]), int(w[i + 5]), int(w[i + 7])],
             dead: [0, 1, 2, 3].map(k => w[at('dead') + k] === '1'), dkw: [0, 1, 2, 3].map(k => w[at('dkw') + k] === '1'),
             state: state };
  }

  // fen4x board field: 14 rows from rank 14 down, comma-separated cells, digits = empty squares.
  function parseBoard(fen4x) {
    const rows = last(fen4x.split('-')).split('/');
    const board = [];
    for (const row of rows) {
      const cells = [];
      for (const c of row.split(',')) {
        if (/^\d+$/.test(c)) { for (let k = Number(c); k > 0; k--) cells.push(null); } else cells.push(c);
      }
      board.push(cells);
    }
    if (board.length !== 14 || board.some(r => r.length !== 14)) throw new EngineError('fen4x board is not 14x14');
    return board;
  }

  // Seats whose pieces check `seat`'s king (the PC Table's checking_seats, 6 Dec; the page's inCheck, the same rules as the
  // engine's rules::in_check): a dead seat threatens nothing, a dead-king walker only by king adjacency, rays stop at corners.
  const PAWN_CAPTURE = { R: [[1, 1], [1, -1]], B: [[1, 1], [-1, 1]], Y: [[-1, 1], [-1, -1]], G: [[1, -1], [-1, -1]] };   // (rank, file)
  function checkingSeats(board, status, seat) {
    const at = (f, r) => (0 <= f && f < 14 && 0 <= r && r < 14 && !((f < 3 || f > 10) && (r < 3 || r > 10))) ? board[13 - r][f] : false;
    const kind = c => { const k = c.slice(1).replace(/^~+/, '')[0]; return k === 'D' ? 'Q' : k; };
    let king = null;
    for (let f = 0; f < 14 && !king; f++) {
      for (let r = 0; r < 14; r++) {
        const c = at(f, r);
        if (c && c[0].toUpperCase() === seat && kind(c) === 'K') { king = [f, r]; break; }
      }
    }
    if (!king) return [];
    const kf = king[0], kr = king[1], by = [];
    SEATS.split('').forEach((opp, i) => {
      if (opp === seat || status.dead[i]) return;
      const hit = (f, r, types) => { const c = at(f, r); return !!c && c[0].toUpperCase() === opp && types.includes(kind(c)); };
      let found = [[1, 1], [1, 0], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, 0], [-1, -1]].some(d => hit(kf + d[1], kr + d[0], ['K']));
      if (!status.dkw[i]) {
        found = found || PAWN_CAPTURE[opp].some(d => hit(kf - d[1], kr - d[0], ['P']));
        found = found || [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]].some(d => hit(kf + d[1], kr + d[0], ['N']));
        for (const [dr, df, slider] of [[1, 1, 'B'], [1, -1, 'B'], [-1, 1, 'B'], [-1, -1, 'B'], [1, 0, 'R'], [-1, 0, 'R'], [0, 1, 'R'], [0, -1, 'R']]) {
          let f = kf + df, r = kr + dr;
          while (at(f, r) === null) { f += df; r += dr; }
          found = found || hit(f, r, ['Q', slider]);
        }
      }
      if (found) by.push(opp);
    });
    return by;
  }

  function pieceAt(board, sq) {
    const f = sq.charCodeAt(0) - 97, r = parseInt(sq.slice(1), 10);
    const row = board[14 - r];
    return row ? row[f] : undefined;
  }

  function parseInfo(line) {
    const w = pySplit(line);
    const out = { kind: w.length > 1 ? w[1] : '', raw: line };
    let i = 2;
    while (i < w.length) {
      if (w[i] === 'pv') { out.pv = w.slice(i + 1); break; }
      if (i + 1 < w.length) out[w[i]] = w[i + 1];
      i += 2;
    }
    return out;
  }

  function parseLegal(line) {                              // "legal tok@frm@to ..." -> [{tok, frm, to}]
    return pySplit(line).slice(1).map(x => {
      const parts = x.split('@'), m = {};
      ['tok', 'frm', 'to'].forEach((k, i) => { if (i < parts.length) m[k] = parts[i]; });
      return m;
    });
  }

  function previewRootKey(game_id, tokens) {
    return sha256Hex(pyJsonDumps([game_id, tokens]).replace(/, /g, ',').replace(/: /g, ':'));   // separators=(',', ':'); tokens hold no spaces
  }

  class RowProblem extends Error {}                        // Python: ValueError / KeyError / TypeError while reading rows
  // Keep replay status separate from the legacy row's token list.
  function parseExpertRows(lines) {
    const rows = [], metadata = new Map();
    for (const line of lines) {
      if (line.startsWith('row ')) {
        const w = pySplit(line);
        if (w.length < 4 || w[3] !== 'pv') throw new EngineError('Malformed candidate line');
        const parts = w[1].split('@');
        if (parts.length !== 3) {
          throw new RowProblem((parts.length < 3 ? 'not enough' : 'too many') + ' values to unpack (expected 3, got ' + parts.length + ')');   // Python 3.14's wording
        }
        rows.push({ tok: parts[0], frm: parts[1], to: parts[2], score: pyFloat(w[2], RowProblem), line: w.slice(4) });
      } else if (line.startsWith('row_replay ')) {
        const a = line.indexOf(' '), b = line.indexOf(' ', a + 1);
        if (b < 0) throw new RowProblem('not enough values to unpack (expected 3, got 2)');
        const text = line.slice(a + 1, b), payload = line.slice(b + 1);
        if (!/^\s*[+-]?\d+(?:_\d+)*\s*$/.test(text)) throw new RowProblem('invalid literal for int() with base 10: ' + pyReprStr(text));
        const index = Number(text.replace(/_/g, ''));
        if (metadata.has(index)) throw new EngineError('Duplicate candidate replay record');
        try { metadata.set(index, JSON.parse(payload)); } catch (e) { throw new RowProblem(String(e && e.message || e)); }
      }
    }
    for (const k of metadata.keys()) if (k < 0 || k >= rows.length) throw new EngineError('Replay record has no matching candidate');
    rows.forEach((row, index) => {
      const m = metadata.get(index);
      if (m === undefined || m === null) {
        row.replay = { status: 'unverified', events: [], failure: null };
        return;
      }
      const isInt = x => typeof x === 'number' && Number.isInteger(x);
      if (!isDict(m) || !(m.schema === 1 || m.schema === true) || !(m.status === 'complete' || m.status === 'invalid')
          || !isInt(m.source_moves) || !isInt(m.consumed_moves)
          || !(0 <= m.consumed_moves && m.consumed_moves <= m.source_moves) || !Array.isArray(m.events)) {
        throw new EngineError('Malformed candidate replay record');
      }
      for (const event of m.events) {
        if (!isDict(event) || !(event.kind === 'move' || event.kind === 'retire')
            || !(typeof event.actor === 'string' && event.actor.length === 1 && SEATS.includes(event.actor)) || typeof event.token !== 'string'
            || (event.kind === 'retire') !== (event.token === 'retire')) {
          throw new EngineError('Malformed candidate replay event');
        }
      }
      if (!deepEqual(m.events.map(e => e.token), row.line) || m.events.filter(e => e.kind === 'move').length !== m.consumed_moves) {
        throw new EngineError('Candidate replay and reported line disagree');
      }
      const failure = m.failure === undefined ? null : m.failure;
      if (m.status === 'complete') {
        if (failure !== null || m.consumed_moves !== m.source_moves) throw new EngineError('Incomplete line marked complete');
      } else if (!isDict(failure) || failure.source_move_index !== m.consumed_moves + 1
                 || m.consumed_moves >= m.source_moves || typeof failure.reason !== 'string') {
        throw new EngineError('Invalid line is missing its failure record');
      }
      row.replay = m;
    });
    return rows;
  }

  // current_table.py: the reply checks of the development line.
  function parseCurrentReply(lines, sourceSha) {
    if (!lines.length || last(lines) !== 'end' || lines.filter(x => x === 'end').length !== 1 || lines.some(x => x.startsWith('error'))) {
      throw new EngineError('current development search failed: ' + lines.slice(-3).join(' | '));
    }
    const picks = lines.filter(x => x.startsWith('pick ')).map(x => pySplit(x).slice(1));
    const infos = lines.filter(x => x.startsWith('info ') && !x.startsWith('info string'));
    const warms = lines.filter(x => x.startsWith('warm '));
    if (picks.length !== 1 || picks[0].length !== 1 || infos.length !== 1 || warms.length !== 1) {
      throw new EngineError('current development reply missing or duplicate pick/info/history evidence');
    }
    const best = picks[0][0];
    if (best !== 'R' && !TOKEN_FULL.test(best)) throw new EngineError('current development search returned no executable move');
    const info = parseInfo(infos[0]);
    if (info.policy_advanced !== '1' || info.review_share !== '25') throw new EngineError('current targeting/review configuration was not active');
    info.warm_history = warms[0];
    info.source_binary_sha256 = sourceSha;
    info.configuration = CURRENT_CONFIGURATION;
    return [best, info];
  }

  const validSeats = seats => Array.isArray(seats) && seats.length === 4 && seats.every(s =>
    isDict(s) && ['human', 'engine', 'agent'].includes(s.controller) && typeof s.preset === 'string' && own(PRESETS, s.preset)
    && typeof s.agent_cmd === 'string' && typeof s.agent_timeout === 'number' && s.agent_timeout > 0 && s.agent_timeout <= 3600);

  // ---------------------------------------------------------------- storage
  /* The Android app offers HornetAndroid.saveText(key, text), which returns only when the text is on disk, and
     HornetAndroid.loadText(key). The browser writes localStorage in delayed batches, so an app that is killed could
     come back a few moves earlier. With the bridge every save goes to BOTH places, and what the bridge holds is
     preferred when it is a non-empty text. A failing bridge never fails a save that localStorage took, and the
     other way round; only when nothing took the text does the save fail. */
  function bridgedStorage(local, bridge) {
    const canSave = !!bridge && typeof bridge.saveText === 'function';
    const canLoad = !!bridge && typeof bridge.loadText === 'function';
    return {
      getItem(key) {
        let answered = false;
        if (canLoad) {
          try {
            const text = bridge.loadText(key);
            answered = true;
            if (typeof text === 'string' && text !== '') return text;
          } catch (e) { /* fall back to localStorage */ }
        }
        try { return local.getItem(key); } catch (e) { if (answered) return null; throw e; }
      },
      setItem(key, value) {
        let kept = false, problem = null;
        try { local.setItem(key, value); kept = true; } catch (e) { problem = e; }
        if (canSave) {
          try { if (bridge.saveText(key, String(value)) !== false) kept = true; } catch (e) { if (problem === null) problem = e; }
        }
        if (!kept) throw problem || new Error('the text could not be stored');
      },
      removeItem(key) {
        try { local.removeItem(key); } catch (e) { /* nothing to remove there */ }
        if (canSave) { try { bridge.saveText(key, ''); } catch (e) { /* an empty text counts as none */ } }
      },
      key(i) { try { return local.key(i); } catch (e) { return null; } },
      get length() { try { return local.length; } catch (e) { return 0; } },
    };
  }

  // ---------------------------------------------------------------- processes
  class Mutex {
    constructor() { this.tail = Promise.resolve(); }
    acquire() {                                            // resolves with the function that releases the lock
      let release;
      const held = new Promise(r => { release = r; });
      const before = this.tail;
      this.tail = before.then(() => held);
      return before.then(() => release);
    }
  }

  /* One line-protocol process (Python: Proc). `request` and `helper` both mean "send one line, get that command's
     reply lines": the process layer (a Web Worker holding one WebAssembly instance, or a test adapter) delimits the
     reply, so there are no fences. A reply that does not come within the time limit, or a crashed process, raises
     EngineError and the process is discarded. */
  class Proc {
    constructor(table, name, argv, canRestart) {
      this.table = table;
      this.name = name;
      this.argv = argv;
      this.canRestart = canRestart || null;                // (cmd) => may a lost process be started afresh for this command?
      this.impl = null;
      this.started = false;
      this.closed = false;
      this.tail = Promise.resolve();
      this.abort = null;
    }

    alive() { return this.impl !== null && !this.closed; }

    _discard() {
      const impl = this.impl;
      this.impl = null;
      if (impl) { try { impl.close(); } catch (e) { /* already gone */ } }
    }

    _exclusive(fn) {                                       // one command in flight per process
      const run = this.tail.then(fn);
      this.tail = run.then(() => undefined, () => undefined);
      return run;
    }

    // Settle with the process layer's answer, or fail (and discard the process) on a time-out, a crash or close().
    _guard(work, seconds, failure) {
      const timers = this.table.timers;
      return new Promise((resolve, reject) => {
        let done = false;
        const finish = (fn, value) => {
          if (done) return;
          done = true;
          timers.clearTimeout(timer);
          this.abort = null;
          fn(value);
        };
        const timer = timers.setTimeout(() => {
          if (done) return;
          this._discard();
          finish(reject, processError(this.name + ': no reply within the time limit'));
        }, seconds * 1000);
        this.abort = () => finish(reject, processError(this.name + ': process was closed'));
        work.then(v => finish(resolve, v), e => {
          if (done) return;
          this._discard();
          finish(reject, processError(this.name + ': ' + failure + ' (' + String(e && e.message !== undefined ? e.message : e) + ')'));
        });
      });
    }

    async _ensure(cmd) {
      if (this.closed) throw processError(this.name + ': process was closed');
      if (this.impl) return this.impl;
      if (this.started && !(this.canRestart && this.canRestart(cmd))) throw processError(this.name + ': process is not running');
      const impl = this.table.createProcess(this.name);
      this.impl = impl;
      this.started = true;
      await this._guard(Promise.resolve().then(() => impl.start(this.argv.slice())), 30, 'could not start');
      return impl;
    }

    start() { return this._exclusive(() => this._ensure(null)).then(() => undefined); }

    // Python request(): every reply line of `cmd`.
    request(cmd, timeout) {
      return this._exclusive(async () => {
        const impl = await this._ensure(cmd);
        const lines = await this._guard(Promise.resolve().then(() => impl.line(cmd)), timeout === undefined ? 30 : timeout, 'process exited');
        if (!Array.isArray(lines) || lines.some(x => typeof x !== 'string')) {
          this._discard();
          throw processError(this.name + ': malformed reply');
        }
        return lines;
      });
    }

    // Python helper(): the reply up to and including its closing line (`status …`/`error …`, or `end`/`error …`).
    async helper(cmd, timeout, ends) {
      ends = ends || HELPER_ENDS;
      const lines = await this.request(cmd, timeout);
      for (let i = 0; i < lines.length; i++) {
        if (ends.some(e => lines[i].startsWith(e)) || ends.includes(lines[i])) return lines.slice(0, i + 1);
      }
      throw processError(this.name + ': reply ended without its closing line');
    }

    close() {
      this.closed = true;
      if (this.abort) this.abort();
      this._discard();
    }
  }

  // ---------------------------------------------------------------- the table (Table + CurrentTable)
  class Table {
    constructor(options) {
      this.createProcess = options.createProcess;
      this.timers = options.timers;
      this.storage = options.storage || null;
      this.resolveBinaries = options.binaries;
      this.intents = [];
      this.rev = 0;                     // any snapshot change (long-poll)
      this.seq = 0;                     // position version: changes only when the game state changes
      this.game_id = 0;
      this.seats = DEFAULT_SEATS.map(s => Object.assign({}, s));
      this.paused = true;
      this.step_once = false;
      this.move_delay = options.delay === undefined ? DEFAULT_DELAY : options.delay;
      this.phase = 'ready';
      this.thinking = null;
      this.error = null;
      this.notice = 'New game. Press Start.';
      this.rejection = null;
      this.tokens = [];
      this.plies = [];
      this.desync_checks = 0;
      this.status = null;
      this.fen4x = null;
      this.start_fen4x = null;
      this.board = null;
      this.legal = [];
      this.binaries = {};
      this.running = true;
      this.waiters = new Set();
      this.persist = false;             // nothing is written to storage until start-up has dealt with a saved game
      this.seat_proc = null;            // at most one seat process exists, and only while its move is being chosen
      this.experts_proc = null;         // exists only while one /api/experts request runs its analyses
      this.experts_cache = new Map();
      this.experts_lock = new Mutex();
      this.preview_lock = new Mutex();
      // The referee owns the game. A lost referee may only be started afresh by a command that defines the whole game.
      this.referee = new Proc(this, 'current-referee', ['hornet2', '--search', 'greedy', '--rules', 'rulebook', '--site', 'chesscom'],
                              cmd => cmd === 'newgame' || (typeof cmd === 'string' && cmd.startsWith('position ')));
      this.helper = new Proc(this, 'current-helper', ['ui_legal'], () => true);
      // A second stateless helper answers page previews of an engine's expected line; it never touches the game.
      this.preview_helper = new Proc(this, 'current-preview', ['ui_legal'], () => true);
    }

    // Start-up: Python's Table.__init__, then CurrentTable.restore when this tablet holds a saved game.
    async init() {
      let raw = null, readProblem = null;
      if (this.storage) {
        try { raw = this.storage.getItem(GAME_KEY); } catch (e) { readProblem = String(e && e.message || e); }
      }
      this.binaries = typeof this.resolveBinaries === 'function' ? await this.resolveBinaries() : Object.assign({}, this.resolveBinaries || {});
      await Promise.all([this.referee.start(), this.helper.start(), this.preview_helper.start()]);
      await this._reset_game();
      if (raw !== null && raw !== undefined) await this._restore_or_set_aside(raw);
      this.persist = true;
      if (readProblem !== null) {
        this.notice = 'This device does not let the app read its saved game (' + readProblem + '). A new game was started.';
        this._bump();
      }
      this._save();
      this._run();
    }

    // ---- state shared with page requests ----
    _bump(position) {
      this.rev += 1;
      if (position) {
        this.seq += 1;
        this._save();
      }
      const waiting = Array.from(this.waiters);
      this.waiters.clear();
      for (const wake of waiting) wake();
    }

    // Resolves at the next _bump, or after `seconds` when given.
    _wait(seconds) {
      return new Promise(resolve => {
        let timer = null;
        const wake = () => {
          if (timer !== null) this.timers.clearTimeout(timer);
          this.waiters.delete(wake);
          resolve();
        };
        this.waiters.add(wake);
        if (seconds !== undefined) timer = this.timers.setTimeout(wake, Math.max(0, seconds * 1000));
      });
    }

    // GET /api/state: answer when `rev` differs from the page's, else after 20 s.
    async wait_for_change(since) {
      const end = this.timers.monotonic() + 20;
      while (this.rev === since && this.running) {
        const left = end - this.timers.monotonic();
        if (left <= 0) break;
        await this._wait(left);
      }
    }

    snapshot() {
      const presets = {};
      for (const k of MENU) presets[k] = PRESETS[k].label;   // public beta 3: the short engine menu
      return { rev: this.rev, seq: this.seq, game_id: this.game_id, paused: this.paused, phase: this.phase,
               thinking: this.thinking, error: this.error, notice: this.notice, rejection: this.rejection,
               seats: this.seats, presets: presets, move_delay: this.move_delay,
               status: this.status, fen4x: this.fen4x, start_fen4x: this.start_fen4x, board: this.board, legal: this.legal, plies: this.plies,
               desync_checks: this.desync_checks, binaries: this.binaries,
               waiting_for: this._waiting_for(), agent_found: this.seats.map(() => false),
               development_build: DEVELOPMENT_BUILD };
    }

    _waiting_for() {
      const st = this.status;
      if (this.error || st.state !== 'ongoing' || this._live_count() <= 1) return null;
      const seat = SEATS.indexOf(st.side);
      if (st.dkw[seat]) return 'walker';
      // The PC Table's fix of 6 Dec: a seat with no legal move is the referee's, whoever controls it,
      // so a checkmated human seat is retired and paid instead of the game waiting for ever.
      if (!this.legal.length) return 'referee';
      return this.seats[seat].controller;
    }

    // What restarts a paused game: the human's own move when a human seat is to move, otherwise Start or Resume.
    _play_on_hint() {
      if (this._waiting_for() === 'human') return 'Make your move; the engines answer it.';
      return this.plies.length ? 'Press Resume.' : 'Press Start.';
    }

    _live_count() {
      const st = this.status;
      return [0, 1, 2, 3].filter(i => !st.dead[i] && !st.dkw[i]).length;
    }

    // ---- page intents ----
    set_pause(paused, step) {
      this.paused = paused;
      this.step_once = !!step;
      if (!paused) this.notice = null;
      this._bump();
    }

    queue_intent(kind, fields) {
      this.intents.push(Object.assign({ kind: kind }, fields || {}));
      this._bump();
    }

    set_notice(text) {
      this.notice = text;
      this._bump();
    }

    // ---- the controller: the only code that talks to the referee, the helper and the seat engines ----
    async _run() {
      while (this.running) {
        while (!this.intents.length && !this._should_act()) {
          await this._wait();
          if (!this.running) return;
        }
        const intent = this.intents.length ? this.intents.shift() : null;
        try {
          if (intent) await this._apply_intent(intent);
          else if (this._should_act()) await this._play_turn();
        } catch (e) {
          if (!this.running) return;
          // Python stops the game on EngineError only (any other exception would end its controller thread without a
          // message); here every failure stops the game with its message, because nothing could restart the controller.
          const why = e instanceof EngineError ? e.message : 'internal error: ' + String(e && e.message || e);
          this.error = 'Stopped: ' + why + '. The game is paused; start a new game or go back a move.';
          this.paused = true;
          this.phase = 'error';
          this.thinking = null;
          this._bump();
        }
      }
    }

    _should_act() {
      const w = this._waiting_for();
      if (w === null || w === 'human') return false;
      return !this.paused;
    }

    async _apply_intent(it) {
      const k = it.kind;
      if (k === 'newgame') {
        await this._reset_game();
      } else if (k === 'seats') {
        this.seats = it.seats;
        this.notice = 'Seat settings changed; they apply from the next move.';
        this._bump();
        this._save();
      } else if (k === 'delay') {
        this.move_delay = it.seconds;
        this._bump();
        this._save();
      } else if (k === 'move') {
        await this._human_move(it.token, it.seq);
      } else if (k === 'takeback') {
        await this._takeback(it.ply, it.seq);
      }
    }

    _reject(why) {
      this.rejection = { at: this.timers.now(), why: why };
      this._bump();
    }

    async _reset_game() {
      const st = parseStatus(last(await this.referee.request('newgame')));
      this.tokens = [];
      this.plies = [];
      await this._sync_check(st);
      this.game_id += 1;
      this.error = null;
      this.rejection = null;
      this.thinking = null;
      this.paused = true;
      this.phase = 'ready';
      this.notice = 'New game. Seats keep your settings. ' + this._play_on_hint();
      this._bump(true);
    }

    // Referee fen4x + status must equal the helper's replay of the accepted move list.
    async _sync_check(ref_status) {
      const ref_fen = pyStrip(removePrefix(String(last(await this.referee.request('fen4x'))), 'fen4x '));
      const lines = await this.helper.helper('position startpos' + movesSuffix(this.tokens));
      if (last(lines).startsWith('error ')) throw new EngineError('helper refused the move list: ' + last(lines));
      if (lines.length < 3) throw new EngineError('helper gave an incomplete reply: ' + pyRepr(lines));
      const legal = parseLegal(lines[0]);
      const h_fen = pyStrip(removePrefix(lines[1], 'fen4x '));
      const h_status = parseStatus(lines[2]);
      if (h_fen !== ref_fen || !deepEqual(h_status, ref_status)) {
        throw new EngineError('DESYNC after ' + this.tokens.length + ' moves: referee and replay disagree '
                              + '(referee ' + ref_fen + ' ' + pyRepr(ref_status) + '; replay ' + h_fen + ' ' + pyRepr(h_status) + ')');
      }
      this.status = ref_status;
      this.fen4x = ref_fen;
      this.board = parseBoard(ref_fen);
      this.legal = legal;
      if (!this.tokens.length) this.start_fen4x = ref_fen;
      this.desync_checks += 1;
    }

    // Append one ply: the referee already accepted `token`; capture and point changes come from the boards.
    _record(mover, token, by, info, before) {
      const st_before = before[0], board_before = before[1], legal_before = before[2];
      const mv = legal_before.find(m => m.tok === token) || null;
      let capture = null;
      if (mv && token !== 'R' && token !== 'S') {
        const target = pieceAt(board_before, mv.to);
        if (target && target[0] !== mover.toLowerCase()) capture = { owner: target[0].toUpperCase(), piece: target.slice(1) };
      }
      const delta = this.status.points.map((a, i) => a - st_before.points[i]);
      const notes = [];
      for (let i = 0; i < 4; i++) {
        if (this.status.dead[i] && !st_before.dead[i]) notes.push(NAMES[i] + ' eliminated');
        if (this.status.dkw[i] && !st_before.dkw[i]) notes.push(NAMES[i] + ' resigned (king walks)');
      }
      if (this.status.state === 'draw' && st_before.state !== 'draw') notes.push('draw claimed');
      this.plies.push({ n: this.plies.length + 1, mover: mover, token: token, frm: mv ? mv.frm : null, to: mv ? mv.to : null,
                        by: by, capture: capture, delta: delta, points: this.status.points, notes: notes,
                        info: info, fen4x: this.fen4x, status: this.status,
                        engine_build: Object.assign({}, this.binaries) });      // CurrentTable._record
      this.rejection = null;
      this.notice = null;
      this._bump(true);
    }

    _before() { return [this.status, this.board, this.legal]; }

    async _referee_move(token) {
      const lines = await this.referee.request('move ' + token);
      if (!lines.length || !lines[0].startsWith('moved ')) return [null, lines];
      const canon = lines[0].replace(/^\s*\S+\s+/, '');
      if (canon === '' || canon === lines[0]) throw new EngineError('the referee accepted ' + token + ' without naming the move: ' + pyRepr(lines));
      return [canon, lines];
    }

    async _human_move(token, seq) {
      const seat = SEATS.indexOf(this.status.side);
      const stale = seq !== this.seq;
      const ok_seat = this._waiting_for() === 'human';
      const legal = this.legal.some(m => m.tok === token);
      if (stale) return this._reject('That move was made on an older position; the board has changed. Try again.');
      if (!ok_seat) return this._reject("It is not a human seat's turn (" + NAMES[seat] + ' is not set to Human).');
      if (!legal) return this._reject(token + ' is not legal here.');
      const before = this._before();
      const moved = await this._referee_move(token), canon = moved[0], lines = moved[1];
      if (canon === null) return this._reject('The engine refused ' + token + ': ' + lines.join(' | '));
      this.tokens.push(canon);
      await this._sync_check(parseStatus(last(lines)));
      // A human move means play on. A new game, a takeback and a reopened game come up paused, and without this the
      // engine seats never answered the human's move until Start or Resume was pressed (fixed 11 Dec).
      this.paused = false;
      this._record(SEATS[seat], canon, 'human', null, before);
    }

    async _takeback(ply, seq) {
      const stale = seq !== this.seq, paused = this.paused;
      if (stale) return this._reject('The game moved on before the takeback arrived; nothing was changed.');
      if (!paused && !['human', null].includes(this._waiting_for())) return this._reject('Pause first, then go back.');
      if (!(0 <= ply && ply < this.tokens.length)) return this._reject('Nothing to take back.');
      const tokens = this.tokens.slice(0, ply);
      const status_line = await this._rebuild(this.referee, tokens);
      this.tokens = tokens;
      this.plies.splice(ply);
      this.error = null;
      this.rejection = null;
      this.paused = true;
      await this._sync_check(parseStatus(status_line));
      this.notice = 'Went back to move ' + ply + '. ' + this._play_on_hint();
      this.phase = 'ready';
      this._bump(true);
    }

    /* Rebuild an engine process from the move list: `position` for the first stretch, then the engine's own `go`
       for each `retire` (it must retire, never move) and `move` for the rest. */
    async _rebuild(proc, tokens, timeout) {
      timeout = timeout === undefined ? 60 : timeout;
      const segs = [[]];
      for (const t of tokens) {
        if (t === 'retire') segs.push([]);
        else last(segs).push(t);
      }
      const r = await proc.request('position startpos' + movesSuffix(segs[0]), timeout);
      if (!r.length || !r[0].startsWith('ok ')) throw new EngineError(proc.name + ' could not rebuild the game: ' + pyRepr(r));
      let lastLine = last(r);
      for (const seg of segs.slice(1)) {
        const g = await proc.request('go', timeout);
        if (!g.some(l => l.endsWith(' removed')) || g.some(l => l.startsWith('bestmove'))) {
          throw new EngineError(proc.name + ' did not retire the stuck seat while rebuilding: ' + pyRepr(g));
        }
        lastLine = last(g);
        for (const t of seg) {
          const m = await proc.request('move ' + t, timeout);
          if (!m.length || !m[0].startsWith('moved ')) throw new EngineError(proc.name + ' refused ' + t + ' while rebuilding: ' + pyRepr(m));
          lastLine = last(m);
        }
      }
      return lastLine;
    }

    /* Tablet memory rule: a WebAssembly instance that has searched keeps its caches for as long as it lives, so a seat
       process is created for one move and closed as soon as that move has been read. (Python keeps one per seat; both
       rebuild the engine from the whole move list before every search, so nothing is lost.) */
    async _with_seat_proc(seat, argv, work) {
      if (this.seat_proc) this.seat_proc.close();
      const proc = new Proc(this, 'current-seat-' + SEATS[seat], argv, null);
      this.seat_proc = proc;
      try {
        return await work(proc);
      } finally {
        proc.close();
        if (this.seat_proc === proc) this.seat_proc = null;
      }
    }

    async _play_turn() {
      const st = this.status;
      const seat = SEATS.indexOf(st.side);
      const cfg = Object.assign({}, this.seats[seat]);
      const walker = st.dkw[seat];
      const stuck = !this.legal.length;
      const preset = PRESETS[cfg.preset];
      if (cfg.controller === 'engine' && preset.probe_ms !== undefined && !walker && !stuck) return this._play_current(seat, cfg, preset);
      const kind = stuck || walker ? 'referee' : cfg.controller;
      this.thinking = { seat: SEATS[seat], kind: kind, started: this.timers.now(),
                        label: walker ? 'walker move' : stuck ? 'retiring a stuck seat' : kind === 'engine' ? preset.label : 'agent: ' + cfg.agent_cmd };
      this.phase = 'thinking';
      if (this.step_once) { this.paused = true; this.step_once = false; }
      this._bump();
      const before = this._before();
      const t0 = this.timers.monotonic();
      if (stuck || walker) {
        // The referee plays walker moves (greedy) and retires a seat with no legal move; no seat engine is asked.
        const lines = await this.referee.request('go', 60);
        const bestLine = lines.find(l => l.startsWith('bestmove '));
        const best = bestLine === undefined ? null : pySplit(bestLine)[1];
        const moved = !!best && best !== 'none';
        if (moved) this.tokens.push(best);
        else if (lines.some(l => l.endsWith(' removed'))) this.tokens.push('retire');
        else throw new EngineError('the referee neither moved nor retired ' + NAMES[seat] + ': ' + pyRepr(lines));
        await this._sync_check(parseStatus(last(lines)));
        if (moved) {
          this._record(SEATS[seat], best, 'walker (referee, greedy)', null, before);
        } else {
          // The PC Table (6 Dec): the move list names the checkmate or stalemate and the points it gave.
          const stBefore = before[0], boardBefore = before[1];
          const delta = this.status.points.map((p, i) => p - stBefore.points[i]);
          const by = checkingSeats(boardBefore, stBefore, SEATS[seat]);
          const note = by.length ? NAMES[seat] + ' is checkmated by ' + by.map(x => NAMES[SEATS.indexOf(x)]).join(' and ')
                                 : NAMES[seat] + ' is stalemated (no legal move, not in check)';
          const gains = delta.map((d, i) => d ? NAMES[i] + ' ' + (d > 0 ? '+' : '') + d : null).filter(Boolean).join(', ');
          this.plies.push({ n: this.plies.length + 1, mover: SEATS[seat], token: '\u2014', by: 'referee', capture: null,
                            delta: delta, points: this.status.points,
                            notes: [note + (gains ? ' (' + gains + ')' : '')], info: null,
                            fen4x: this.fen4x, status: this.status });
          this._bump(true);
        }
      } else if (kind === 'engine' && preset.team) {
        // A model of experts (public beta 3): one run of the team program on the game so far, in a process for this move only.
        const position = 'startpos moves ' + this.tokens.join(' ');
        const teacher = preset.team === 'teacher';
        const team = teacher ? teacherTeams(this.game_id)[seat] : null;
        const argv = teacher ? TEACHER_ENV.map(kv => 'env:' + kv).concat(['teacher']) : ['team'];
        const line = teacher ? 'pick ' + team.join('+') + ' ' + preset.member_nodes + ' a4 ' + position : 'pick ' + preset.team_nodes + ' a4 ' + position;   // beta 3.1: the A4 screen
        const lines = await this._with_seat_proc(seat, argv, proc => proc.request(line, 1800));
        const out = {};
        for (const l of lines) { const i = l.indexOf(' '); if (i > 0 && !(l.slice(0, i) in out)) out[l.slice(0, i)] = l.slice(i + 1); }
        if (!out.PICK) throw new EngineError(NAMES[seat] + ' team gave no move: ' + (out.ERR || pyRepr(lines.slice(-2))));
        const info = parseInfo(out.INFO && out.INFO.startsWith('info ') ? out.INFO : 'info team');
        info.ms_wall = Math.round((this.timers.monotonic() - t0) * 1000);
        if (teacher) { info.team = team.join('+'); info.source = out.SOURCE; }
        await this._submit(seat, out.PICK, 'engine ' + cfg.preset, info, before);
      } else if (kind === 'engine') {
        const argv = ['hornet2', '--rules', 'rulebook', '--site', 'chesscom'].concat(preset.flags);
        const lines = await this._with_seat_proc(seat, argv, async proc => {
          for (const c of preset.cmds) {
            const r = await proc.request(c);
            if (!(r.length === 1 && r[0] === 'ok')) throw new EngineError(NAMES[seat] + ' engine refused "' + c + '": ' + pyRepr(r));
          }
          await this._rebuild(proc, this.tokens);
          return proc.request('go', 900);
        });
        const infoLine = lines.find(l => l.startsWith('info ') && !l.startsWith('info string'));
        const info = infoLine === undefined ? null : parseInfo(infoLine);
        const bestLine = lines.find(l => l.startsWith('bestmove '));
        const best = bestLine === undefined ? null : pySplit(bestLine)[1];
        if (info !== null) info.ms_wall = Math.round((this.timers.monotonic() - t0) * 1000);
        if (best === null || best === undefined || best === 'none') {
          throw new EngineError(NAMES[seat] + ' engine gave no move although the referee has legal moves: ' + pyRepr(lines));
        }
        await this._submit(seat, best, 'engine ' + cfg.preset, info, before);
      } else if (kind === 'agent') {
        throw new EngineError(MSG_AGENT);
      }
      this.thinking = null;
      this.phase = 'ready';
      this._bump();
      await this._pace();
    }

    // current_table.py: one move of the development line through the seat_ro_probe program.
    async _play_current(seat, cfg, preset) {
      this.thinking = { seat: SEATS[seat], kind: 'engine', started: this.timers.now(), label: preset.label };
      this.phase = 'thinking';
      if (this.step_once) { this.paused = true; this.step_once = false; }
      this._bump();
      const before = this._before();
      const started = this.timers.monotonic();
      const position = 'position startpos' + movesSuffix(this.tokens);
      // The probe rebuilds both the board and the focal targeting memory before choosing, then returns a proposal
      // for the game's referee. Python allows 60 s for its 5 s search; the same 55 s of slack is kept for 15 and 30 s.
      const lines = await this._with_seat_proc(seat, ['seat_ro_probe'], proc =>
        proc.helper('probe seatro ' + preset.probe_ms + ' ' + position, 55 + preset.probe_ms / 1000, SEARCH_ENDS));
      const reply = parseCurrentReply(lines, getOr(this.binaries, WASM_NAME, null)), best = reply[0], info = reply[1];
      info.ms_wall = Math.round((this.timers.monotonic() - started) * 1000);
      await this._submit(seat, best, 'engine ' + cfg.preset, info, before);
      this.thinking = null;
      this.phase = 'ready';
      this._bump();
      await this._pace();
    }

    async _submit(seat, token, by, info, before) {
      const moved = await this._referee_move(token), canon = moved[0], lines = moved[1];
      if (canon === null) throw new EngineError('the referee refused ' + NAMES[seat] + "'s move " + token + ': ' + lines.join(' | '));
      this.tokens.push(canon);
      await this._sync_check(parseStatus(last(lines)));
      this._record(SEATS[seat], canon, by, info, before);
    }

    // Optional delay between automatic moves so a person can follow the game; intents cut it short.
    async _pace() {
      const end = this.timers.monotonic() + this.move_delay;
      while (this.timers.monotonic() < end && !this.intents.length && this.running) {
        await this._wait(Math.max(0, end - this.timers.monotonic()));
      }
    }

    /* Boards along an engine's expected line, from the position before move `ply` was played.
       Read-only: replayed on the preview helper, never sent to the referee or a seat engine. */
    async preview(ply, pv, game_id, root_key) {
      if (!(1 <= ply && ply <= this.plies.length)) return { error: 'no such move' };
      const base = this.tokens.slice(0, ply - 1);
      const actual_key = previewRootKey(this.game_id, base);
      if (game_id !== this.game_id || root_key !== actual_key) {
        return { error: 'This position has changed. Select the candidate again.', root_key: actual_key };
      }
      const line = pv.slice(0, 24);
      const result = { root_key: actual_key, requested_events: pv.length, preview_limit: 24, replayed_events: 0, preview_truncated: pv.length > 24 };
      const steps = [];
      let prev_legal = null, prev_side = null;
      const stop = (text, i) => Object.assign({}, result, { steps: steps, stopped: text, failed_event_index: i });
      const release = await this.preview_lock.acquire();
      try {
        for (let i = 0; i <= line.length; i++) {
          const tok = i ? line[i - 1] : null;
          if (i && !(['R', 'S', 'retire'].includes(tok) || TOKEN_FULL.test(tok))) return stop('Unrecognized event at step ' + i + ': ' + pyRepr(tok), i);
          if (i && last(steps).status.state !== 'ongoing') return stop('The position has ended before step ' + i + '.', i);
          const toks = base.concat(line.slice(0, i));
          const out = await this.preview_helper.helper('position startpos' + movesSuffix(toks));
          if (last(out).startsWith('error ')) return stop('Cannot replay step ' + i + ' under the current board rules: ' + last(out).slice(6), i);
          if (out.length < 3) throw processError(this.preview_helper.name + ': incomplete reply');
          const st = parseStatus(out[2]);
          const step = { fen4x: pyStrip(removePrefix(out[1], 'fen4x ')), status: st };
          if (i) {
            const mv = prev_legal.find(m => m.tok === tok) || null;
            step.tok = tok;
            step.kind = tok === 'retire' ? 'retire' : 'move';
            step.mover = prev_side;
            step.frm = mv ? mv.frm : null;
            step.to = mv ? mv.to : null;
            result.replayed_events = i;
          }
          steps.push(step);
          prev_legal = parseLegal(out[0]);
          prev_side = st.side;
        }
      } finally {
        release();
      }
      return Object.assign({}, result, { steps: steps, stopped: null });
    }

    /* What each implemented expert thought for the decision at move `ply`: the same position the mover faced,
       searched independently by each expert. Read-only; nothing here reaches the referee or a seat engine.
       Tablet memory rule: the expert process exists only while one request runs its uncached analyses. */
    async experts_view(ply, nodes) {
      if (!(1 <= ply && ply <= this.plies.length)) return { error: 'no such move' };
      const p = this.plies[ply - 1], game_id = this.game_id;
      const base = this.tokens.slice(0, ply - 1);
      const out = { game_id: game_id, ply: ply, root_key: previewRootKey(game_id, base),
                    mover: p.mover, played: p.token, by: p.by, nodes: nodes, experts: [] };
      if (p.token === '\u2014') {
        out.note = 'No decision at this move: the referee retired a seat that had no legal move.';
        return out;
      }
      const position = 'position startpos' + movesSuffix(base);
      const st0 = ply >= 2 ? this.plies[ply - 2].status : null;        // the players still in when this move was decided
      const live = st0 ? [0, 1, 2, 3].filter(i => !st0.dead[i] && !st0.dkw[i]).length : 4;
      let release = null, proc = null;
      try {
        for (const pair of EXPERTS) {
          const key = pair[0], label = pair[1];
          const ck = JSON.stringify(['pv-events-v1', base.join(' '), key, nodes]);
          let res = this.experts_cache.get(ck);
          if (res === undefined && release === null) {
            release = await this.experts_lock.acquire();
            res = this.experts_cache.get(ck);              // an earlier request may have answered it while this one waited
          }
          if (res === undefined) {
            if (proc === null) {
              proc = new Proc(this, 'current-experts', ['ui_experts'], null);
              this.experts_proc = proc;
            }
            // 24 Dec 2026 (Nell saw Yellow's arrows missing): a Paranoid expert treats every opponent as playing against the mover, so its
            // search branches far more and, at the window's budget, can stop before every player still in has a move in its line. It searches
            // again with four times the positions until its finished depth covers one full round, or the page's 2,000,000 limit is reached.
            let budget = nodes;
            for (;;) {
              const lines = await proc.helper('analyze ' + key + ' ' + budget + ' ' + position, 600, SEARCH_ENDS);
              if (last(lines).startsWith('error ')) {
                res = { error: last(lines).slice(6) };
              } else {
                let rows = null;
                try {
                  rows = parseExpertRows(lines);
                } catch (err) {
                  if (!(err instanceof EngineError || err instanceof RowProblem)) throw err;
                  res = { error: 'Candidate replay information could not be read: ' + err.message };
                }
                if (rows !== null) {
                  const pickLine = lines.find(l => l.startsWith('pick '));
                  if (pickLine === undefined) throw new HandlerCrash('the expert reply has no pick');
                  const infoLine = lines.find(l => l.startsWith('info '));
                  res = { pick: pySplit(pickLine)[1], info: infoLine === undefined ? null : parseInfo(infoLine), rows: rows };
                }
              }
              const depth = res && res.info ? parseInt(res.info.depth, 10) : NaN;
              if (!key.startsWith('paranoid') || res.error || !(depth < live) || budget >= 2000000) break;
              budget = Math.min(2000000, budget * 4);
            }
            if (budget !== nodes && !res.error) res.raised = { from: nodes, to: budget, live: live };
            this.experts_cache.set(ck, res);
          }
          out.experts.push(Object.assign({ key: key, label: label }, res));
        }
      } finally {
        if (proc !== null) {
          proc.close();
          if (this.experts_proc === proc) this.experts_proc = null;
        }
        if (release !== null) release();
      }
      return out;
    }

    // ---- the report and the flags ----
    _iso(seconds) { return new Date(seconds * 1000).toISOString(); }

    report() {
      const s = this.snapshot();
      const obj = { made: this._iso(this.timers.now()).slice(0, 19) + '+00:00',
                    moves: this.tokens, fen4x: s.fen4x, status: s.status, seats: s.seats,
                    paused: s.paused, error: s.error, desync_checks: s.desync_checks,
                    binaries: s.binaries, last_plies: s.plies.slice(-8),
                    flags: this._read_flags().flags, platform: 'tablet-wasm' };
      const aside = this._unreadable_keys();
      if (aside.length) obj.unreadable_saved_games = aside;
      return pyJsonDumps(obj, 1);
    }

    _read_flags() {
      if (!this.storage) return { flags: [], raw: null };
      const raw = this.storage.getItem(FLAGS_KEY);
      if (raw === null || raw === undefined) return { flags: [], raw: null };
      try {
        const flags = JSON.parse(raw);
        if (Array.isArray(flags)) return { flags: flags, raw: raw };
      } catch (e) { /* handled below */ }
      return { flags: [], raw: raw, unreadable: true };
    }

    // The names of the copies kept aside: found by looking through the storage, and from the list _set_aside keeps
    // (the Android file bridge cannot be looked through).
    _aside_index() {
      try {
        const list = JSON.parse(this.storage.getItem(ASIDE_KEY));
        return Array.isArray(list) ? list.filter(k => typeof k === 'string') : [];
      } catch (e) { return []; }
    }

    _unreadable_keys() {
      const st = this.storage, found = [];
      if (!st) return found;
      const names = new Set(this._aside_index());
      try {
        if (typeof st.length === 'number' && typeof st.key === 'function') {
          for (let i = 0; i < st.length; i++) {
            const k = st.key(i);
            if (typeof k === 'string' && (k.startsWith(GAME_KEY + '-unreadable-') || k.startsWith(FLAGS_KEY + '-unreadable-'))) names.add(k);
          }
        }
      } catch (e) { /* storage cannot be looked through: the list has to do */ }
      for (const k of Array.from(names).sort()) {
        try {
          const text = st.getItem(k);
          if (typeof text === 'string') found.push({ key: k, characters: text.length });
        } catch (e) { /* not readable now */ }
      }
      return found;
    }

    _stamp() { return this._iso(this.timers.now()).slice(0, 19).replace(/[-:]/g, '') + 'Z'; }   // %Y%m%dT%H%M%SZ

    // Keep text that could not be used under a new key instead of overwriting it. Returns the key.
    _set_aside(key, raw) {
      const stem = key + '-unreadable-' + this._stamp();
      let name = stem;
      for (let n = 2; this.storage.getItem(name) !== null && this.storage.getItem(name) !== undefined; n++) name = stem + '-' + n;
      this.storage.setItem(name, raw);
      if (this.storage.getItem(name) !== raw) throw new Error('the copy could not be read back');
      try {
        this.storage.setItem(ASIDE_KEY, JSON.stringify(this._aside_index().concat([name])));
      } catch (e) { /* the copy itself is safe; only its entry in the list is missing */ }
      return name;
    }

    // POST /api/flag: the record Python writes to table/flags/, kept in this tablet's storage instead.
    flag(data) {
      const s = clone(this.snapshot());
      const ply = own(data, 'ply') ? pyInt(data.ply) : s.plies.length;
      const at = ply ? pyIndex(s.plies, ply - 1) : null;
      const moves = this.tokens.slice(0, ply);
      const presets = {};
      for (const k of MENU) presets[k] = clone(PRESETS[k]);   // public beta 3: the short engine menu
      const rec = { name: 'flag-' + this._stamp() + '-g' + s.game_id + '-ply' + ply + '.json',
                    note: Array.from(pyStr(getOr(data, 'note', ''))).slice(0, 4000).join(''), flagged_ply: ply, moves: moves,
                    position_after_flagged_ply: at ? at.fen4x : null,
                    status_after_flagged_ply: at ? at.status : null,
                    flagged_move: at, live_game_moves: this.tokens.slice(),
                    seats: s.seats, presets: presets, binaries: s.binaries,
                    replay: pyStrip('position startpos moves ' + moves.join(' ')) };
      if (!this.storage) return { error: 'This copy has nowhere to keep flags.' };
      try {
        const have = this._read_flags();
        if (have.unreadable) this._set_aside(FLAGS_KEY, have.raw);   // never overwrite flags that cannot be read
        const flags = have.flags.concat([rec]);
        this.storage.setItem(FLAGS_KEY, JSON.stringify(flags));
        return { saved: 'this tablet (flag ' + flags.length + '; included in Copy report)' };
      } catch (e) {
        return { error: 'this tablet could not store the flag (' + String(e && e.message || e) + ')' };
      }
    }

    // ---- persistence: the game is saved after every position change ----
    _save() {
      if (!this.persist || !this.storage) return;
      try {
        this.storage.setItem(GAME_KEY, JSON.stringify({ v: 1, game_id: this.game_id, tokens: this.tokens, plies: this.plies,
                                                        seats: this.seats, move_delay: this.move_delay }));
      } catch (e) {
        // Said on every failed save, so the message stays for as long as the problem does. No _bump here: every caller bumps.
        this.notice = 'This tablet could not save the game (' + String(e && e.message || e) + '). You can keep playing, but closing the app would lose the game.';
      }
    }

    _check_saved(raw) {
      let saved;
      try { saved = JSON.parse(raw); } catch (e) { throw new SavedGameProblem('it is not readable'); }
      if (!isDict(saved) || saved.v !== 1) throw new SavedGameProblem('it is not a version 1 saved game');
      const tokens = saved.tokens, plies = saved.plies;
      if (!Number.isInteger(saved.game_id) || saved.game_id < 1) throw new SavedGameProblem('it has no game number');
      if (!Array.isArray(tokens) || !tokens.every(t => typeof t === 'string' && /^[!-~]+$/.test(t))) throw new SavedGameProblem('its move list is damaged');
      if (!Array.isArray(plies) || plies.length !== tokens.length) throw new SavedGameProblem('inconsistent saved game; refusing restore');
      const four = (a, type) => Array.isArray(a) && a.length === 4 && a.every(x => typeof x === type && (type !== 'number' || Number.isFinite(x)));
      plies.forEach((p, i) => {
        const bad = what => { throw new SavedGameProblem('move ' + (i + 1) + ' is damaged (' + what + ')'); };
        if (!isDict(p)) bad('not a record');
        if (p.n !== i + 1) bad('number');
        if (typeof p.mover !== 'string' || p.mover.length !== 1 || !SEATS.includes(p.mover)) bad('mover');
        if (!(p.token === tokens[i] || (tokens[i] === 'retire' && p.token === '\u2014'))) bad('token');
        if (typeof p.by !== 'string') bad('by');
        if (!four(p.delta, 'number') || !four(p.points, 'number')) bad('points');
        if (!Array.isArray(p.notes) || !p.notes.every(x => typeof x === 'string')) bad('notes');
        if (!(p.capture === null || (isDict(p.capture) && typeof p.capture.owner === 'string' && typeof p.capture.piece === 'string' && p.capture.piece !== ''))) bad('capture');
        if (!(p.info === null || p.info === undefined || isDict(p.info))) bad('info');
        const st = p.status;
        if (!isDict(st) || typeof st.side !== 'string' || st.side.length !== 1 || !SEATS.includes(st.side) || typeof st.state !== 'string'
            || !four(st.points, 'number') || !four(st.dead, 'boolean') || !four(st.dkw, 'boolean')) bad('status');
        if (typeof p.fen4x !== 'string') bad('position');
        try { parseBoard(p.fen4x); } catch (e) { bad('position'); }
      });
      return saved;
    }

    /* CurrentTable.restore, for the game this tablet saved: rebuild the referee from the tokens, sync-check, require
       the rebuilt position to equal the last saved move's, come up paused. A saved game that cannot be used is kept
       under another key and said so; it is never dropped. An engine that fails to answer is not the saved game's
       fault: that error leaves the saved game where it is and stops the start-up instead. */
    async _restore_or_set_aside(raw) {
      let why = null;
      try {
        const saved = this._check_saved(raw);
        const tokens = saved.tokens.slice();
        const status = parseStatus(await this._rebuild(this.referee, tokens));
        this.tokens = tokens;
        await this._sync_check(status);
        if (saved.plies.length) {
          const end = last(saved.plies);
          if (this.fen4x !== end.fen4x || !deepEqual(this.status, end.status)) {
            throw new SavedGameProblem('current engine replay differs from saved board; refusing restore');
          }
        }
        this.plies = clone(saved.plies);
        this.game_id = saved.game_id;
        let reset = '';
        if (validSeats(saved.seats)) this.seats = clone(saved.seats);
        else reset = ' Its seat settings could not be read, so the usual ones are in use.';
        if (typeof saved.move_delay === 'number' && saved.move_delay >= 0 && saved.move_delay <= 10) this.move_delay = saved.move_delay;
        this.paused = true;
        this.phase = 'ready';
        this.thinking = null;
        this.error = null;
        this.rejection = null;
        // A saved game without moves is a new game: keep the new-game line, and its settings.
        if (tokens.length || reset) this.notice = (tokens.length ? 'Saved game loaded. All ' + tokens.length + ' earlier moves preserved. ' : 'New game. ') + this._play_on_hint() + reset;
        this._bump(true);
        return;
      } catch (e) {
        if (e instanceof EngineError && e.process_failure) throw e;
        if (!(e instanceof EngineError || e instanceof SavedGameProblem)) throw e;
        why = e.message;
      }
      if (why.length > 260) why = why.slice(0, 260) + '\u2026';
      let kept = null, problem = null;
      try { kept = this._set_aside(GAME_KEY, raw); } catch (e) { problem = String(e && e.message || e); }
      await this._reset_game();
      if (kept !== null) {
        this.notice = 'The saved game could not be loaded (' + why + '). It is kept unchanged on this tablet as "' + kept + '", and a new game was started.';
      } else {
        // The old text could not be copied aside, so it stays where it is and this run writes nothing over it.
        this.storage = null;
        this.notice = 'The saved game could not be loaded (' + why + ') and could not be copied aside (' + problem + '). It was left where it is, so nothing is being saved in this session.';
      }
      this._bump();
    }

    close() {
      this.running = false;
      for (const p of [this.seat_proc, this.experts_proc, this.referee, this.helper, this.preview_helper]) if (p) p.close();
      this._bump();
    }
  }

  // ---------------------------------------------------------------- the routes (Handler)
  const json = (obj, status, text) => ({ status: status || 200, statusText: text || 'OK',
                                         headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(obj) });
  // Python writes a non-finite score as Infinity or NaN, which no page can read; keep that outcome instead of a silent null.
  const hasBadScore = view => Array.isArray(view.experts) && view.experts.some(x => Array.isArray(x.rows) && x.rows.some(r => !Number.isFinite(r.score)));

  function defaultTimers() {
    const perf = typeof performance !== 'undefined' && performance && typeof performance.now === 'function' ? performance : null;
    return { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: id => clearTimeout(id),
             now: () => Date.now() / 1000, monotonic: () => (perf ? perf.now() : Date.now()) / 1000 };
  }

  /* createBackend(options) -> { ready, table, handle, fetch, report, restart, close }
     options.createProcess(name) -> { start(argv) -> Promise, line(text) -> Promise<string[]>, close() }   (required)
     options.storage  -> localStorage-like object, or null for no persistence
     options.timers   -> { setTimeout, clearTimeout, now() seconds since 1970, monotonic() seconds }
     options.binaries -> { 'hornet2-current.wasm': sha256 } or an async function giving it
     options.token    -> the X-Table-Token the page sends, or a function giving it
     options.delay    -> seconds between automatic moves (0.6 as current_table.py) */
  function createBackend(options) {
    if (!options || typeof options.createProcess !== 'function') throw new Error('createBackend needs options.createProcess');
    const timers = Object.assign(defaultTimers(), options.timers || {});
    const token = () => (typeof options.token === 'function' ? options.token() : options.token);
    const backend = { table: null, ready: null, start_error: null };

    function boot() {
      const table = new Table({ createProcess: options.createProcess, timers: timers, storage: options.storage || null,
                                binaries: options.binaries, delay: options.delay });
      backend.table = table;
      backend.start_error = null;
      backend.ready = table.init().then(() => table, e => {
        table.close();
        backend.start_error = e;
        throw e;
      });
      backend.ready.catch(() => {});      // each request reports the failure; never an unhandled rejection
      return backend.ready;
    }

    // Start again after a failed start (Python: the server is run again). A working table is left alone.
    backend.restart = () => (backend.start_error ? boot() : backend.ready);

    backend.close = () => { if (backend.table) backend.table.close(); };

    backend.report = () => backend.table.report();

    // One request. Resolves with { status, statusText, headers, body }; rejects where the Python handler would have died.
    backend.handle = async function (method, url, headers, body) {
      const u = new URL(url, 'http://tablet.invalid');
      const path = u.pathname;
      const header = name => {
        if (!headers) return null;
        if (typeof headers.get === 'function') return headers.get(name);
        for (const k of Object.keys(headers)) if (k.toLowerCase() === name.toLowerCase()) return headers[k];
        return null;
      };
      method = String(method || 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'POST') {
        return { status: 501, statusText: 'Unsupported method', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: 'Unsupported method (' + pyRepr(method) + ')' };
      }
      let t;
      try { t = await backend.ready; } catch (e) {
        return json({ error: 'The engine did not start: ' + String(e && e.message || e) }, 503, 'Service Unavailable');
      }
      if (method === 'GET') {
        if (path === '/api/state') {
          const given = u.searchParams.getAll('rev').filter(x => x !== '');
          const since = pyInt(given.length ? given[0] : '-1');
          await t.wait_for_change(since);
          return json(t.snapshot());
        }
        if (path === '/api/report') return { status: 200, statusText: 'OK', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: t.report() };
        return json({ error: 'not found' }, 404, 'Not Found');
      }
      // Only this page may act: the token the page was served with.
      if (header('X-Table-Token') !== token()) return json({ error: 'forbidden' }, 403, 'Forbidden');
      let data;
      try { data = JSON.parse(body === undefined || body === null || body === '' ? '{}' : body); } catch (e) { return json({ error: 'bad json' }, 400, 'Bad Request'); }
      if (!isDict(data)) throw new HandlerCrash('the request body is not an object');
      if (path === '/api/pause') {
        t.set_pause(true);
      } else if (path === '/api/resume') {
        t.set_pause(false);
      } else if (path === '/api/step') {
        t.set_pause(false, true);
      } else if (path === '/api/newgame') {
        t.queue_intent('newgame');
      } else if (path === '/api/move') {
        t.queue_intent('move', { token: pyStr(getOr(data, 'token', '')), seq: pyInt(getOr(data, 'seq', -1)) });
      } else if (path === '/api/takeback') {
        t.queue_intent('takeback', { ply: pyInt(getOr(data, 'ply', -1)), seq: pyInt(getOr(data, 'seq', -1)) });
      } else if (path === '/api/delay') {
        const seconds = pyFloat(getOr(data, 'seconds', 0));
        t.queue_intent('delay', { seconds: Math.max(0, seconds < 10 ? seconds : 10) });     // max(0.0, min(10.0, x))
      } else if (path === '/api/seats') {
        const seats = getOr(data, 'seats', null);
        const ok = Array.isArray(seats) && seats.length === 4 && seats.every(s => {
          if (!(isDict(s) && ['human', 'engine', 'agent'].includes(s.controller) && typeof s.preset === 'string' && own(PRESETS, s.preset)
                && typeof s.agent_cmd === 'string')) return false;
          const limit = pyFloat(getOr(s, 'agent_timeout', 0));
          return 0 < limit && limit <= 3600;
        });
        if (!ok) return json({ error: 'bad seats' }, 400, 'Bad Request');
        t.queue_intent('seats', { seats: seats.map(s => ({ controller: s.controller, preset: s.preset, agent_cmd: s.agent_cmd, agent_timeout: pyFloat(s.agent_timeout) })) });
      } else if (path === '/api/flag') {
        return json(t.flag(data));
      } else if (path === '/api/preview') {
        const pv = getOr(data, 'pv', null);
        if (!Array.isArray(pv) || !pv.every(x => typeof x === 'string')) return json({ error: 'bad pv' }, 400, 'Bad Request');
        return json(await t.preview(pyInt(getOr(data, 'ply', 0)), pv, getOr(data, 'game_id', null), getOr(data, 'root_key', null)));
      } else if (path === '/api/experts') {
        const nodes = Math.max(1000, Math.min(2000000, pyInt(getOr(data, 'nodes', 20000))));
        const view = await t.experts_view(pyInt(getOr(data, 'ply', 0)), nodes);
        if (hasBadScore(view)) return Object.assign(json(null), { body: pyJsonDumps(view) });
        return json(view);
      } else if (path === '/api/trace') {
        return json({ error: MSG_TRACE });
      } else if (path === '/api/shutdown') {
        t.set_notice(MSG_SHUTDOWN);
      } else {
        return json({ error: 'unknown' }, 404, 'Not Found');
      }
      return json({ ok: true });
    };

    // fetch() for an /api/ request: a real Response, or the rejection a browser gives for a dropped connection.
    backend.fetch = async function (input, init) {
      init = init || {};
      const isRequest = input !== null && typeof input === 'object' && typeof input.url === 'string';
      const url = isRequest ? input.url : String(input);
      const method = init.method || (isRequest ? input.method : 'GET');
      const headers = new Headers(init.headers || (isRequest ? input.headers : undefined));
      let body = init.body;
      if (body === undefined && isRequest && method !== 'GET' && method !== 'HEAD') body = await input.clone().text();
      if (body !== undefined && body !== null && typeof body !== 'string') body = await new Response(body).text();
      let r;
      try { r = await backend.handle(method, url, headers, body); } catch (e) {
        if (typeof console !== 'undefined' && !(e instanceof HandlerCrash) && !(e instanceof EngineError)) console.error('tablet-backend:', e);
        throw new TypeError('Failed to fetch');
      }
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers: r.headers });
    };

    boot();
    return backend;
  }

  // ---------------------------------------------------------------- browser installation
  function installInBrowser(win) {
    const doc = win.document;
    const scriptUrl = (doc.currentScript && doc.currentScript.src) || new URL('static/tablet-backend.js', doc.baseURI).href;
    const workerUrl = new URL('engine-worker.js', scriptUrl).href;
    const wasmUrl = new URL(WASM_NAME, scriptUrl).href;
    const serviceWorkerUrl = new URL('../sw.js', scriptUrl).href;
    const build = win.HORNET2_BUILD || {};
    const realFetch = win.fetch.bind(win);
    const realOpen = typeof win.open === 'function' ? win.open.bind(win) : null;

    // The engine file is fetched, checked and compiled once; every worker gets the compiled module.
    let engine = null, modulePostable = true;
    function loadEngine() {
      if (!engine) {
        engine = (async () => {
          let bytes;
          try {
            const r = await realFetch(wasmUrl);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            bytes = await r.arrayBuffer();
          } catch (e) {
            throw new Error('the engine file could not be loaded (' + String(e && e.message || e) + ')');
          }
          const sha = sha256Hex(bytes);
          if (typeof build.wasm_sha256 === 'string' && build.wasm_sha256 !== sha) {
            throw new Error('the engine file is not the one this copy was built with (expected ' + build.wasm_sha256.slice(0, 12) + '\u2026, found ' + sha.slice(0, 12) + '\u2026)');
          }
          return { module: await win.WebAssembly.compile(bytes), bytes: bytes, sha: sha };
        })();
        engine.catch(() => { engine = null; });           // a later try starts over
      }
      return engine;
    }

    // One engine process = one Web Worker holding its own instance of the engine file (CONTRACT.md, worker protocol).
    class WorkerProcess {
      constructor(name) { this.name = name; this.worker = null; this.pending = new Map(); this.seq = 0; this.gone = null; }
      _fail(error) {
        this.gone = error;
        for (const p of this.pending.values()) p.reject(error);
        this.pending.clear();
      }
      _post(message) {
        return new Promise((resolve, reject) => {
          if (this.gone) { reject(this.gone); return; }
          const id = ++this.seq;
          this.pending.set(id, { resolve: resolve, reject: reject });
          try { this.worker.postMessage(Object.assign({ id: id }, message)); } catch (e) { this.pending.delete(id); reject(e); }
        });
      }
      async start(argv) {
        const eng = await loadEngine();
        this.worker = new win.Worker(workerUrl, { name: this.name });
        this.worker.onmessage = ev => {
          const m = ev.data || {}, p = this.pending.get(m.id);
          if (!p) return;
          this.pending.delete(m.id);
          if (m.error !== undefined) p.reject(new Error(String(m.error))); else p.resolve(m);
        };
        this.worker.onerror = ev => { this._fail(new Error('worker error: ' + ((ev && ev.message) || 'the worker script failed'))); };
        this.worker.onmessageerror = () => { this._fail(new Error('worker error: unreadable message')); };
        if (modulePostable) {
          try { await this._post({ op: 'start', argv: argv, module: eng.module }); return; } catch (e) {
            if (!(e && e.name === 'DataCloneError')) throw e;
            modulePostable = false;                        // this browser cannot post a compiled module: send the bytes
          }
        }
        await this._post({ op: 'start', argv: argv, bytes: eng.bytes.slice(0) });
      }
      line(text) { return this._post({ op: 'line', line: text }).then(m => m.lines); }
      close() {
        if (this.worker) { this.worker.terminate(); this.worker = null; }
        this._fail(new Error('closed'));
      }
    }

    function storage() {
      let local = null;
      try { local = win.localStorage || null; } catch (e) { local = null; }
      if (!local) {                                        // localStorage can be missing or forbidden; say so instead of failing the page
        const refuse = () => { throw new Error('storage is switched off for this page'); };
        local = { getItem: refuse, setItem: refuse, removeItem: refuse, key: refuse, length: 0 };
      }
      const bridge = win.HornetAndroid;
      return bridge && typeof bridge.saveText === 'function' ? bridgedStorage(local, bridge) : local;
    }

    const backend = createBackend({
      createProcess: name => new WorkerProcess(name),
      storage: storage(),
      token: () => win.TABLE_TOKEN,
      // The engine build shown on the page: the hash recorded when the bundle was built (the loader has checked the
      // file against it), or the file's own hash when the bundle carries no record.
      binaries: async () => {
        const out = {};
        out[WASM_NAME] = typeof build.wasm_sha256 === 'string' ? build.wasm_sha256 : (await loadEngine()).sha;
        return out;
      },
    });

    const localPath = (url, test) => {
      const u = new URL(String(url), doc.baseURI);
      return u.protocol === win.location.protocol && u.host === win.location.host && test(u.pathname);
    };

    // ---- /api/... is answered here; everything else goes to the real fetch ----
    win.fetch = function (input, init) {
      let local = false;
      try {
        const url = input !== null && typeof input === 'object' && typeof input.url === 'string' ? input.url : input;
        local = localPath(url, p => p.startsWith('/api/'));
      } catch (e) { local = false; }
      return local ? backend.fetch(input, init) : realFetch(input, init);
    };

    // ---- small page furniture: built here, because the page files stay as they are ----
    const el = (tag, style, text) => {
      const e = doc.createElement(tag);
      if (style) e.style.cssText = style;
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const BUTTON = 'font:inherit;font-size:16px;min-height:44px;padding:8px 18px;border-radius:8px;border:1px solid #3a506d;background:#192a40;color:#e8eff8;';
    function overlay(label) {
      const box = el('div', 'position:fixed;inset:0;z-index:1000;background:#0b1321;color:#e8eff8;display:flex;flex-direction:column;gap:12px;'
        + 'padding:calc(16px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px)) calc(16px + env(safe-area-inset-bottom,0px)) calc(16px + env(safe-area-inset-left,0px));'
        + 'font:15px/1.5 system-ui,sans-serif;box-sizing:border-box;');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', label);
      return box;
    }

    async function copyText(text, area) {
      try {
        if (win.HornetAndroid && typeof win.HornetAndroid.copyText === 'function' && win.HornetAndroid.copyText(text) !== false) return true;
      } catch (e) { /* try the next way */ }
      try {
        await win.navigator.clipboard.writeText(text);
        return true;
      } catch (e) { /* try the next way */ }
      try {
        area.focus();
        area.select();
        if (doc.execCommand('copy')) return true;
      } catch (e) { /* no way left */ }
      return false;
    }

    // The page's own fallback for "Copy report" opens /api/report in a new tab. There is no such address here,
    // so the report is shown over the page instead.
    function showReport() {
      const old = doc.getElementById('tablet-report');
      if (old) old.remove();
      const text = backend.table && !backend.start_error ? backend.report() : 'The engine has not started, so there is no report yet.';
      const box = overlay('Game report');
      box.id = 'tablet-report';
      const head = el('div', 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;');
      const title = el('strong', 'font-size:17px;flex:1;min-width:140px;', 'Game report');
      const status = el('span', 'color:#9babbe;', '');
      status.setAttribute('role', 'status');
      const copy = el('button', BUTTON + 'background:#1d5a55;border-color:#2f8a80;', 'Copy');
      const close = el('button', BUTTON, 'Close');
      const area = el('textarea', 'flex:1;min-height:0;width:100%;box-sizing:border-box;resize:none;background:#0e1a2b;color:#e8eff8;border:1px solid #3a506d;'
        + 'border-radius:8px;padding:10px;font:13px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre;');
      area.readOnly = true;
      area.value = text;
      area.setAttribute('aria-label', 'Report text');
      const say = ok => { status.textContent = ok ? 'Copied to the clipboard.' : 'Could not copy by itself. Select the text and copy it.'; };
      copy.onclick = () => { copyText(text, area).then(say); };
      close.onclick = () => { box.remove(); };
      box.addEventListener('keydown', ev => { if (ev.key === 'Escape') box.remove(); });
      head.append(title, status, copy, close);
      box.append(head, area);
      doc.body.appendChild(box);
      close.focus();
      // The Android app's own copy function is tried first, straight away; other ways need the Copy button's tap.
      try {
        if (win.HornetAndroid && typeof win.HornetAndroid.copyText === 'function') say(win.HornetAndroid.copyText(text) !== false);
        else status.textContent = 'Tap Copy, or select the text.';
      } catch (e) { status.textContent = 'Tap Copy, or select the text.'; }
    }

    if (realOpen) {
      win.open = function (url) {
        let report = false;
        try { report = url !== undefined && url !== null && localPath(url, p => p === '/api/report'); } catch (e) { report = false; }
        if (report) { showReport(); return null; }
        return realOpen.apply(win, arguments);
      };
    }

    // The page's help text links to the PC's Search Observer (/observer/...), which this copy does not carry.
    doc.addEventListener('click', ev => {
      const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      let dead = false;
      try { dead = !!a && localPath(a.getAttribute('href'), p => p.startsWith('/observer/')); } catch (e) { dead = false; }
      if (!dead) return;
      ev.preventDefault();
      if (backend.table && !backend.start_error) backend.table.set_notice(MSG_OBSERVER);
    }, true);

    // If the engine cannot start, say so (the page itself would only report a lost server).
    function watchStart() {
      backend.ready.then(() => {
        const old = doc.getElementById('tablet-start-problem');
        if (old) old.remove();
      }, e => {
        const show = () => {
          const old = doc.getElementById('tablet-start-problem');
          if (old) old.remove();
          const box = overlay('The engine did not start');
          box.id = 'tablet-start-problem';
          box.style.justifyContent = 'center';
          box.style.alignItems = 'center';
          box.style.textAlign = 'center';
          const again = el('button', BUTTON + 'background:#1d5a55;border-color:#2f8a80;', 'Try again');
          again.onclick = () => {
            again.disabled = true;
            again.textContent = 'Starting\u2026';
            backend.restart();
            watchStart();
          };
          box.append(el('strong', 'font-size:19px;', 'The engine did not start on this device'),
                     el('div', 'max-width:640px;color:#ffd0d5;overflow-wrap:anywhere;', String(e && e.message || e)),
                     el('div', 'max-width:640px;color:#9babbe;', 'Nothing was changed: a saved game stays saved.'), again);
          doc.body.appendChild(box);
        };
        if (doc.body) show(); else doc.addEventListener('DOMContentLoaded', show);
      });
    }
    watchStart();

    // One small link to the engine self-test page (when the bundle carries it), at the end of the engine line of the
    // Seats & settings tab. The page rewrites that line whenever it draws the tab, so the link is put back each time.
    if (Array.isArray(build.extra_files) && build.extra_files.includes('selftest.html')) {
      const selfTest = () => {
        const line = doc.getElementById('binaries');
        if (!line) return;
        const add = () => {
          if (doc.getElementById('tablet-selftest')) return;
          const a = el('a', '', 'Engine self-test');
          a.id = 'tablet-selftest';
          a.href = 'selftest.html';
          line.append(' \u00b7 ', a);
        };
        new win.MutationObserver(add).observe(line, { childList: true });
        add();
      };
      if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', selfTest); else selfTest();
    }

    // Offline copy: only where a service worker makes sense (a web address over https; the Android app serves its own files).
    function offlineLine() {
      const sw = win.navigator.serviceWorker;
      if (!sw || !sw.controller || doc.getElementById('tablet-offline')) return;
      const brand = doc.querySelector('.brand');
      if (!brand) return;
      const line = el('small', '', 'Offline copy ready');
      line.id = 'tablet-offline';
      brand.appendChild(line);
    }
    if (false) {   // 4pchess.net: no offline copy or service worker on the website
      const sw = win.navigator.serviceWorker;
      const begin = () => {
        sw.register(serviceWorkerUrl).catch(() => { /* no offline copy: the page still works while online */ });
        sw.addEventListener('controllerchange', offlineLine);
        offlineLine();
      };
      if (doc.readyState === 'complete') begin(); else win.addEventListener('load', begin);
    }

    win.HORNET2_TABLET = { backend: backend, showReport: showReport };
    return backend;
  }

  return { createBackend: createBackend, installInBrowser: installInBrowser, EngineError: EngineError,
           PRESETS: PRESETS, DEFAULT_SEATS: DEFAULT_SEATS, EXPERTS: EXPERTS, DEVELOPMENT_BUILD: DEVELOPMENT_BUILD,
           GAME_KEY: GAME_KEY, FLAGS_KEY: FLAGS_KEY, ASIDE_KEY: ASIDE_KEY, WASM_NAME: WASM_NAME, checkingSeats: checkingSeats, bridgedStorage: bridgedStorage,
           internals: { teacherTeams: teacherTeams, pySplit: pySplit, pyRepr: pyRepr, pyJsonDumps: pyJsonDumps, pyInt: pyInt, pyFloat: pyFloat, sha256Hex: sha256Hex,
                        parseStatus: parseStatus, parseBoard: parseBoard, parseInfo: parseInfo, parseLegal: parseLegal,
                        parseExpertRows: parseExpertRows, parseCurrentReply: parseCurrentReply, previewRootKey: previewRootKey,
                        tokenFull: text => TOKEN_FULL.test(text),
                        deepEqual: deepEqual, Proc: Proc, Mutex: Mutex, Table: Table } };
});
