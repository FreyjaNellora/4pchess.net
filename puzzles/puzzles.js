/* 4pchess.net chess puzzles.
 *
 * Puzzles come from the Lichess.org puzzle database (CC0). The visitor's
 * browser fetches each one from Lichess's public API: one request per
 * puzzle, at most one puzzle fetched ahead, one request at a time, and a
 * one-minute wait after an HTTP 429 answer, as the API documentation asks.
 *
 * Privacy: no cookies (requests are sent without credentials), no
 * analytics. The only stored data are the stats and the picker settings,
 * kept in this browser's localStorage.
 *
 * Board: chessground (GPL-3.0-or-later). Rules: chess.js (BSD-2-Clause).
 * This file is offered under the GNU General Public License, version 3
 * (GPL-3.0). Source: https://github.com/FreyjaNellora/4pchess.net
 */
import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js";
import { Chessground } from "https://cdn.jsdelivr.net/npm/chessground@9.2.1/dist/chessground.min.js";

window.puzzlesStarted = true;

const API_URL = "https://lichess.org/api/puzzle/next";
const TRAINING_URL = "https://lichess.org/training/";
const STATS_KEY = "puzzles.stats";
const SETTINGS_KEY = "puzzles.settings";
const MIN_GAP_MS = 1500;          // never start two requests closer together than this
const PREFETCH_DELAY_MS = 3000;   // fetch the next puzzle this long after one starts
const INTRO_DELAY_MS = 700;       // pause before the opponent's last move is shown
const REPLY_DELAY_MS = 550;       // pause before the opponent answers a correct move
const WRONG_SHOW_MS = 900;        // how long a wrong move stays on the board
const SOLUTION_STEP_MS = 900;     // pace of "Show solution"
const AUTO_NEXT_MS = 2000;        // pause before the next puzzle after a solve
const DIFFICULTIES = ["easier", "normal", "harder"];

/* Readable names for Lichess theme keys. Unknown keys are split into words. */
const THEME_NAMES = {
  mix: "Mix", mate: "Checkmate", mateIn1: "Mate in 1", mateIn2: "Mate in 2",
  mateIn3: "Mate in 3", mateIn4: "Mate in 4", mateIn5: "Mate in 5 or more",
  backRankMate: "Back-rank mate", smotheredMate: "Smothered mate",
  oneMove: "One move", short: "Short", long: "Long", veryLong: "Very long",
  advantage: "Advantage", crushing: "Crushing", equality: "Equality",
  opening: "Opening", middlegame: "Middlegame", endgame: "Endgame",
  rookEndgame: "Rook endgame", pawnEndgame: "Pawn endgame", queenEndgame: "Queen endgame",
  bishopEndgame: "Bishop endgame", knightEndgame: "Knight endgame",
  queenRookEndgame: "Queen and rook endgame",
  fork: "Fork", pin: "Pin", skewer: "Skewer", sacrifice: "Sacrifice",
  discoveredAttack: "Discovered attack", discoveredCheck: "Discovered check",
  doubleCheck: "Double check", hangingPiece: "Hanging piece", trappedPiece: "Trapped piece",
  deflection: "Deflection", attraction: "Attraction", clearance: "Clearance",
  interference: "Interference", intermezzo: "In-between move", quietMove: "Quiet move",
  defensiveMove: "Defensive move", zugzwang: "Zugzwang", promotion: "Promotion",
  underPromotion: "Underpromotion", advancedPawn: "Advanced pawn", enPassant: "En passant",
  castling: "Castling", capturingDefender: "Capture the defender", exposedKing: "Exposed king",
  kingsideAttack: "Kingside attack", queensideAttack: "Queenside attack",
  attackingF2F7: "Attack on f2 or f7", xRayAttack: "X-ray attack",
  master: "From a master's game", masterVsMaster: "From a game between masters",
  superGM: "From a top-level game",
};

const PROMOTION_PIECES = [
  ["q", "queen", "Queen"], ["n", "knight", "Knight"], ["r", "rook", "Rook"], ["b", "bishop", "Bishop"],
];

/* ---------------------------------------------------------------- helpers */

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const colorName = (c) => (c === "white" ? "White" : "Black");

function readJson(key) {
  try { const t = localStorage.getItem(key); return t ? JSON.parse(t) : null; } catch (e) { return null; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}
function removeKey(key) {
  try { localStorage.removeItem(key); } catch (e) { /* storage unavailable */ }
}

function themeLabel(key) {
  if (Object.prototype.hasOwnProperty.call(THEME_NAMES, key)) return THEME_NAMES[key];
  const words = String(key).replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/* ---------------------------------------------------------------- elements */

const ui = {
  board: $("board"),
  promo: $("promo"),
  turn: $("turn-text"),
  swatch: $("turn-swatch"),
  status: $("status"),
  net: $("net-note"),
  hint: $("btn-hint"),
  solution: $("btn-solution"),
  next: $("btn-next"),
  flip: $("btn-flip"),
  moveForm: $("move-form"),
  moveInput: $("move-input"),
  meta: $("meta"),
  themesBox: $("themes-box"),
  themeList: $("theme-list"),
  line: $("solution-line"),
  lichess: $("lichess-link"),
  copy: $("btn-copy"),
  fenOut: $("fen-out"),
  copyNote: $("copy-note"),
  pickTheme: $("pick-theme"),
  pickDifficulty: $("pick-difficulty"),
  autoNext: $("auto-next"),
  pickNote: $("pick-note"),
  statStreak: $("stat-streak"),
  statBest: $("stat-best"),
  statSolved: $("stat-solved"),
  statRating: $("stat-rating"),
  reset: $("btn-reset"),
  resetNote: $("reset-note"),
};

/* ---------------------------------------------------------------- settings and stats */

const THEME_KEYS = new Set(Array.from(ui.pickTheme.options, (o) => o.value));
const savedSettings = readJson(SETTINGS_KEY) || {};
const settings = {
  theme: THEME_KEYS.has(savedSettings.theme) ? savedSettings.theme : "mix",
  difficulty: DIFFICULTIES.includes(savedSettings.difficulty) ? savedSettings.difficulty : "normal",
  autoNext: savedSettings.autoNext !== false,
};
const settingsKey = () => settings.theme + "|" + settings.difficulty;

function freshStats() { return { rating: 1500, played: 0, solved: 0, streak: 0, best: 0 }; }
function loadStats() {
  const saved = readJson(STATS_KEY);
  const s = freshStats();
  if (saved && typeof saved === "object") {
    for (const k of Object.keys(s)) if (Number.isFinite(saved[k]) && saved[k] >= 0) s[k] = saved[k];
  }
  return s;
}
let stats = loadStats();

function renderStats() {
  ui.statStreak.textContent = String(stats.streak);
  ui.statBest.textContent = String(stats.best);
  ui.statSolved.textContent = `${stats.solved} of ${stats.played}`;
  if (stats.played === 0) ui.statRating.textContent = "1500 (starting point)";
  else if (stats.played < 10) ui.statRating.textContent = `about ${Math.round(stats.rating)} (early guess)`;
  else ui.statRating.textContent = `about ${Math.round(stats.rating)}`;
}

/* Simple Elo update against the puzzle's rating; larger steps at first. */
function recordResult(win) {
  if (S.counted || !S.puzzle) return;
  S.counted = true;
  const pr = S.puzzle.rating;
  if (Number.isFinite(pr)) {
    const expected = 1 / (1 + Math.pow(10, (pr - stats.rating) / 400));
    const k = stats.played < 10 ? 48 : stats.played < 30 ? 32 : 20;
    stats.rating = clamp(Math.round(stats.rating + k * ((win ? 1 : 0) - expected)), 400, 3300);
  }
  stats.played += 1;
  if (win) {
    stats.solved += 1;
    stats.streak += 1;
    stats.best = Math.max(stats.best, stats.streak);
  } else {
    stats.streak = 0;
  }
  writeJson(STATS_KEY, stats);
  renderStats();
}

/* ---------------------------------------------------------------- board */

const cg = Chessground(ui.board, {
  fen: "8/8/8/8/8/8/8/8",
  orientation: "white",
  coordinates: true,
  disableContextMenu: true,
  autoCastle: true,
  highlight: { lastMove: true, check: true },
  animation: { enabled: true, duration: 220 },
  movable: { free: false, color: undefined, showDests: true, events: { after: onBoardMove } },
  premovable: { enabled: false },
  draggable: { enabled: true, showGhost: true },
  drawable: { enabled: true, visible: true },
});

/* ---------------------------------------------------------------- puzzle state */

const S = {
  token: 0,            // bumps on every new puzzle; stale timers check it
  phase: "loading",    // loading | intro | solve | wait | auto | done | error
  puzzle: null,        // { id, rating, themes, solution }
  chess: null,         // chess.js game at the current position
  solverColor: "white",
  step: 0,             // index into puzzle.solution
  lastMove: undefined,
  startFen: "",        // position the solver starts from (after the opponent's move)
  sans: [],            // the solution in SAN
  failed: false,
  hinted: false,
  counted: false,
};

function later(ms, fn) {
  const token = S.token;
  setTimeout(() => { if (token === S.token) fn(); }, ms);
}

function turnColor() { return S.chess && S.chess.turn() === "b" ? "black" : "white"; }

function legalDests(chess) {
  const dests = new Map();
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from);
    if (list) list.push(m.to); else dests.set(m.from, [m.to]);
  }
  return dests;
}

/* Put the board in line with S.chess. Shapes stay unless given. */
function sync(opts = {}) {
  if (!S.chess) return;
  const fen = S.chess.fen();
  if (!ui.fenOut.hidden && ui.fenOut.value !== fen) {
    // The copied FEN no longer matches the board.
    ui.fenOut.hidden = true;
    ui.copyNote.textContent = "";
  }
  const canMove = S.phase === "solve" && turnColor() === S.solverColor;
  cg.set({
    fen,
    turnColor: turnColor(),
    check: S.chess.inCheck(),
    lastMove: S.lastMove,
    movable: { color: canMove ? S.solverColor : undefined, dests: canMove ? legalDests(S.chess) : new Map() },
  });
  if (opts.shapes) cg.setAutoShapes(opts.shapes);
}

/* The move a UCI string stands for in this position, without playing it.
 * Also accepts castling written as king-takes-rook (e1h1). */
function resolveUci(chess, uci) {
  if (typeof uci !== "string" || uci.length < 4) return null;
  const tmp = new Chess(chess.fen());
  const from = uci.slice(0, 2), to = uci.slice(2, 4), promotion = uci[4];
  try { return tmp.move({ from, to, promotion }); } catch (e) { /* try castling below */ }
  const piece = tmp.get(from);
  if (piece && piece.type === "k" && from[0] === "e" && from[1] === to[1]) {
    const alt = to[0] === "h" ? "g" + to[1] : to[0] === "a" ? "c" + to[1] : null;
    if (alt) { try { return tmp.move({ from, to: alt }); } catch (e) { /* not castling */ } }
  }
  return null;
}

function playUci(uci) {
  const m = resolveUci(S.chess, uci);
  if (!m) return null;
  const done = S.chess.move({ from: m.from, to: m.to, promotion: m.promotion });
  S.lastMove = [done.from, done.to];
  return done;
}

/* "36. Qxf7+ Kh6 37. Qg5+" from a starting FEN and SAN moves. */
function formatLine(fen, sans) {
  const parts = fen.split(" ");
  let white = parts[1] !== "b";
  let num = parseInt(parts[5], 10) || 1;
  const out = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${num}. ${san}`);
    else { out.push(i === 0 ? `${num}... ${san}` : san); num += 1; }
    white = !white;
  });
  return out.join(" ");
}

/* ---------------------------------------------------------------- messages and buttons */

function say(text, tone) {
  ui.status.textContent = text;
  if (tone) ui.status.dataset.tone = tone; else delete ui.status.dataset.tone;
}

function updateButtons() {
  const solving = S.phase === "solve";
  ui.hint.disabled = !solving;
  ui.solution.disabled = !solving;
  ui.next.disabled = S.phase === "loading";
  ui.copy.disabled = !S.chess;
  // When a puzzle ends, move focus off a button that just turned off.
  const active = document.activeElement;
  if (active && active.disabled && (S.phase === "done" || S.phase === "error")) ui.next.focus({ preventScroll: true });
}

function renderInfo() {
  const p = S.puzzle;
  ui.meta.textContent = "";
  if (!p) { ui.meta.textContent = "No puzzle loaded yet."; return; }
  const parts = [`Puzzle ${p.id}`];
  if (Number.isFinite(p.rating)) parts.push(`rating ${p.rating}`);
  parts.push(`you play ${colorName(S.solverColor)}`);
  ui.meta.textContent = parts.join(" · ");
  ui.themeList.textContent = "";
  for (const t of p.themes) {
    const li = document.createElement("li");
    li.textContent = themeLabel(t);
    ui.themeList.append(li);
  }
  ui.themesBox.open = false;
  ui.line.textContent = "";
  ui.line.hidden = true;
  ui.lichess.href = TRAINING_URL + encodeURIComponent(p.id);
  ui.turn.textContent = `You play ${colorName(S.solverColor)}`;
  ui.swatch.className = "swatch " + S.solverColor;
  ui.swatch.hidden = false;
}

function revealLine() {
  ui.line.textContent = "Solution: " + formatLine(S.startFen, S.sans);
  ui.line.hidden = false;
  ui.themesBox.open = true;
}

/* ---------------------------------------------------------------- fetching */

let chain = Promise.resolve();   // one request at a time
let lastStart = 0;
let prefetched = null;           // { key, promise } — at most one puzzle ahead
const seen = [];                 // recent puzzle ids, to skip an immediate repeat

function buildUrl(theme, difficulty) {
  const q = new URLSearchParams();
  if (theme && theme !== "mix") q.set("angle", theme);
  q.set("difficulty", difficulty);
  return API_URL + "?" + q.toString();
}

async function countdown(seconds, prefix) {
  for (let s = seconds; s > 0; s--) {
    ui.net.textContent = `${prefix} ${s} s.`;
    await sleep(1000);
  }
  ui.net.textContent = "";
}

async function fetchWithRetry(url) {
  let busy = 0, failures = 0;
  for (;;) {
    const gap = lastStart + MIN_GAP_MS - Date.now();
    if (gap > 0) await sleep(gap);
    lastStart = Date.now();
    let res = null;
    try {
      res = await fetch(url, {
        headers: { Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
    } catch (e) { res = null; }
    if (res && res.ok) {
      let data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (data && data.puzzle && data.game) { ui.net.textContent = ""; return data; }
      failures += 1;
    } else if (res && res.status === 429) {
      busy += 1;
      await countdown(Math.min(60 * busy, 300), "Lichess is busy, retrying in");
      continue;
    } else if (res && res.status >= 400 && res.status < 500) {
      const err = new Error("Lichess answered with error " + res.status);
      err.status = res.status;
      throw err;
    } else {
      failures += 1;
    }
    await countdown(Math.min(5 * Math.pow(2, failures - 1), 60), "Could not reach Lichess, retrying in");
  }
}

function request(theme, difficulty) {
  const url = buildUrl(theme, difficulty);
  const run = () => fetchWithRetry(url);
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

function schedulePrefetch() {
  later(PREFETCH_DELAY_MS, () => {
    if (prefetched) return;
    const promise = request(settings.theme, settings.difficulty);
    promise.catch(() => {});   // a failure here is handled when the puzzle is wanted
    prefetched = { key: settingsKey(), promise };
  });
}

async function getPuzzle() {
  const key = settingsKey();
  let data = null;
  if (prefetched && prefetched.key === key) {
    const pending = prefetched.promise;
    prefetched = null;
    try { data = await pending; } catch (e) { data = null; }
  }
  prefetched = null;
  if (!data) data = await request(settings.theme, settings.difficulty);
  if (seen.includes(data.puzzle.id)) data = await request(settings.theme, settings.difficulty);
  return data;
}

/* ---------------------------------------------------------------- puzzle flow */

function sanTokens(pgn) {
  return String(pgn || "")
    .replace(/\{[^}]*\}/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.+/, ""))
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) && !/^\$\d+$/.test(t));
}

const samePosition = (a, b) => a.split(" ").slice(0, 2).join(" ") === b.split(" ").slice(0, 2).join(" ");

/* Replays the game's PGN to the position before the opponent's last move.
 * Falls back to the puzzle's own FEN if the PGN does not reach it. */
function buildStart(game, puzzle) {
  const tokens = sanTokens(game.pgn);
  const n = Number.isInteger(puzzle.initialPly) ? Math.min(tokens.length, puzzle.initialPly + 1) : tokens.length;
  if (n >= 1) {
    try {
      const chess = new Chess();
      let prevLast;
      for (let i = 0; i < n - 1; i++) {
        const m = chess.move(tokens[i]);
        prevLast = [m.from, m.to];
      }
      const last = chess.move(tokens[n - 1]);
      const ok = !puzzle.fen || samePosition(chess.fen(), puzzle.fen);
      chess.undo();
      if (ok) return { chess, prevLast, lastSan: last.san };
    } catch (e) { /* fall through to the FEN */ }
  }
  if (puzzle.fen) {
    try {
      const chess = new Chess(puzzle.fen);
      const lm = puzzle.lastMove;
      return { chess, prevLast: lm ? [lm.slice(0, 2), lm.slice(2, 4)] : undefined, lastSan: null };
    } catch (e) { /* unusable */ }
  }
  return null;
}

async function nextPuzzle() {
  if (S.phase === "loading") return;
  S.token += 1;
  S.phase = "loading";
  closePromotion(null);
  cg.set({ movable: { color: undefined, dests: new Map() } });
  cg.setAutoShapes([]);
  say("Loading a puzzle from Lichess…");
  ui.pickNote.textContent = "";
  ui.copyNote.textContent = "";
  ui.fenOut.hidden = true;
  updateButtons();
  const token = S.token;
  let data;
  try {
    data = await getPuzzle();
  } catch (e) {
    if (token !== S.token) return;
    S.phase = "error";
    say((e && e.status ? `Lichess did not send a puzzle (error ${e.status}). ` : "Could not load a puzzle. ") +
      "Try another theme, or press Next puzzle to try again.", "bad");
    updateButtons();
    return;
  }
  if (token !== S.token) return;
  try {
    startPuzzle(data);
  } catch (e) {
    brokenPuzzle();
  }
}

function startPuzzle(data) {
  const p = data.puzzle;
  const built = buildStart(data.game, p);
  const solution = Array.isArray(p.solution) ? p.solution.filter((u) => typeof u === "string") : [];
  if (!built || solution.length === 0) return brokenPuzzle();

  seen.push(p.id);
  if (seen.length > 50) seen.shift();
  S.puzzle = {
    id: String(p.id),
    rating: Number.isFinite(p.rating) ? p.rating : NaN,
    themes: Array.isArray(p.themes) ? p.themes.map(String) : [],
    solution,
  };
  S.chess = built.chess;
  S.lastMove = built.prevLast;
  S.step = 0;
  S.failed = S.hinted = S.counted = false;

  // Who solves: the side to move after the opponent's last move.
  const opponentToMove = built.lastSan !== null;
  const solverTurn = opponentToMove ? (S.chess.turn() === "w" ? "b" : "w") : S.chess.turn();
  S.solverColor = solverTurn === "w" ? "white" : "black";

  // Check the whole solution can be played, and keep it in SAN.
  const check = new Chess(S.chess.fen());
  if (opponentToMove) check.move(built.lastSan);
  S.startFen = check.fen();
  S.sans = [];
  for (const uci of solution) {
    const m = resolveUci(check, uci);
    if (!m) return brokenPuzzle();
    check.move({ from: m.from, to: m.to, promotion: m.promotion });
    S.sans.push(m.san);
  }

  cg.set({ orientation: S.solverColor });
  renderInfo();
  if (opponentToMove) {
    S.phase = "intro";
    sync({ shapes: [] });
    say(`${colorName(S.solverColor === "white" ? "black" : "white")} is about to move…`);
    updateButtons();
    later(INTRO_DELAY_MS, () => {
      const m = S.chess.move(built.lastSan);
      S.lastMove = [m.from, m.to];
      beginSolving(`Your opponent played ${m.san}. Find the best move for ${colorName(S.solverColor)}.`);
    });
  } else {
    beginSolving(`Find the best move for ${colorName(S.solverColor)}.`);
  }
}

function beginSolving(message) {
  brokenInARow = 0;
  S.phase = "solve";
  sync({ shapes: [] });
  say(message);
  updateButtons();
  schedulePrefetch();
}

let brokenInARow = 0;
function brokenPuzzle() {
  brokenInARow += 1;
  S.phase = "error";
  if (brokenInARow >= 3) {
    say("Several puzzles in a row could not be set up. Press Next puzzle to try again.", "bad");
    brokenInARow = 0;
    updateButtons();
    return;
  }
  say("That puzzle could not be set up. Loading another…", "bad");
  updateButtons();
  later(1500, nextPuzzle);
}

/* A move made on the board (click or drag). */
function onBoardMove(orig, dest) {
  if (S.phase !== "solve") { sync(); return; }
  const piece = S.chess.get(orig);
  if (piece && piece.type === "p" && (dest[1] === "8" || dest[1] === "1")) {
    cg.set({ movable: { color: undefined } });
    askPromotion(S.solverColor, (letter) => {
      if (letter) tryMove(orig, dest, letter);
      else sync();
    });
    return;
  }
  tryMove(orig, dest);
}

function tryMove(from, to, promotion) {
  if (S.phase !== "solve") { sync(); return; }
  const expected = resolveUci(S.chess, S.puzzle.solution[S.step]);
  let played;
  try { played = S.chess.move({ from, to, promotion }); } catch (e) { sync(); return; }
  if (!expected) { S.chess.undo(); brokenPuzzle(); return; }

  // Any checkmate counts, as on Lichess; otherwise the move must match.
  const correct = played.san === expected.san || S.chess.isCheckmate();
  if (correct) {
    S.lastMove = [played.from, played.to];
    S.step += 1;
    if (S.chess.isCheckmate() || S.step >= S.puzzle.solution.length) {
      if (played.san !== expected.san) S.sans.splice(S.step - 1, S.sans.length, played.san);
      finish("solved");
      return;
    }
    S.phase = "wait";
    sync({ shapes: [] });
    say("Good move. Keep going.", "good");
    updateButtons();
    later(REPLY_DELAY_MS, opponentReply);
    return;
  }

  // Wrong: show it briefly, mark it, then take it back.
  const before = S.lastMove;
  S.phase = "wait";
  S.lastMove = [played.from, played.to];
  sync({ shapes: [{ orig: played.from, dest: played.to, brush: "red" }, { orig: played.to, brush: "red" }] });
  ui.board.classList.add("wrong-flash");
  S.chess.undo();
  S.lastMove = before;
  if (!S.failed) { S.failed = true; recordResult(false); }
  say(`${played.san} is not the move. Try again, or press Show solution.`, "bad");
  updateButtons();
  later(WRONG_SHOW_MS, () => {
    ui.board.classList.remove("wrong-flash");
    S.phase = "solve";
    sync({ shapes: [] });
    updateButtons();
  });
}

function opponentReply() {
  const m = playUci(S.puzzle.solution[S.step]);
  if (!m) { brokenPuzzle(); return; }
  S.step += 1;
  if (S.step >= S.puzzle.solution.length) { finish("solved"); return; }
  S.phase = "solve";
  sync();
  say(`Your opponent answered ${m.san}. Your move.`);
  updateButtons();
}

function hint() {
  if (S.phase !== "solve") return;
  const m = resolveUci(S.chess, S.puzzle.solution[S.step]);
  if (!m) return;
  S.hinted = true;
  cg.setAutoShapes([{ orig: m.from, brush: "green" }]);
  const names = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
  say(`Hint: move the ${names[m.piece] || "piece"} on ${m.from}.`);
}

function showSolution() {
  if (S.phase !== "solve") return;
  if (!S.failed) { S.failed = true; recordResult(false); }
  if (document.activeElement === ui.solution) ui.next.focus({ preventScroll: true });
  S.phase = "auto";
  cg.setAutoShapes([]);
  say("Here is the solution…");
  updateButtons();
  const stepOnce = () => {
    if (S.step >= S.puzzle.solution.length) { finish("shown"); return; }
    const m = playUci(S.puzzle.solution[S.step]);
    if (!m) { finish("shown"); return; }
    S.step += 1;
    sync({ shapes: [] });
    say(`Solution: ${formatLine(S.startFen, S.sans.slice(0, S.step))}`);
    later(SOLUTION_STEP_MS, stepOnce);
  };
  later(250, stepOnce);
}

function finish(kind) {
  S.phase = "done";
  sync({ shapes: [] });
  revealLine();
  if (kind === "solved") {
    let msg;
    if (S.failed) msg = "Solved, after a wrong move. This one counts as a miss.";
    else if (S.hinted) msg = "Solved with a hint. A hint keeps the puzzle off your streak and rating.";
    else { recordResult(true); msg = "Solved! Well done."; }
    if (settings.autoNext) {
      msg += " The next puzzle loads in a moment.";
      later(AUTO_NEXT_MS, nextPuzzle);
    } else {
      msg += " Press Next puzzle for another.";
    }
    say(msg, "good");
  } else {
    say("That was the solution. Press Next puzzle when you are ready.");
  }
  updateButtons();
}

/* ---------------------------------------------------------------- promotion chooser */

let promoDone = null;
let promoKeyHandler = null;
let promoReturnFocus = null;

function askPromotion(color, done) {
  closePromotion(null);
  promoDone = done;
  promoReturnFocus = document.activeElement;
  const box = ui.promo;
  box.textContent = "";
  const title = document.createElement("p");
  title.className = "promo-title";
  title.textContent = "Promote to:";
  box.append(title);
  for (const [letter, role, label] of PROMOTION_PIECES) {
    const b = document.createElement("button");
    b.type = "button";
    b.title = label;
    b.setAttribute("aria-label", label);
    const pc = document.createElement("piece");
    pc.className = `${role} ${color}`;
    b.append(pc);
    b.addEventListener("click", (e) => { e.stopPropagation(); closePromotion(letter); });
    box.append(b);
  }
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "promo-cancel";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", (e) => { e.stopPropagation(); closePromotion(null); });
  box.append(cancel);
  box.hidden = false;
  promoKeyHandler = (e) => { if (e.key === "Escape") closePromotion(null); };
  document.addEventListener("keydown", promoKeyHandler);
  box.querySelector("button").focus({ preventScroll: true });
}

function closePromotion(letter) {
  if (!promoDone) return;
  const done = promoDone;
  promoDone = null;
  ui.promo.hidden = true;
  ui.promo.textContent = "";
  document.removeEventListener("keydown", promoKeyHandler);
  const back = promoReturnFocus;
  promoReturnFocus = null;
  if (back && back !== document.body && document.contains(back)) back.focus({ preventScroll: true });
  done(letter);
}

ui.promo.addEventListener("click", (e) => { if (e.target === ui.promo) closePromotion(null); });

/* ---------------------------------------------------------------- typed moves */

function parseTyped(text) {
  const t = text.trim();
  if (!t) return null;
  const uci = /^([a-h][1-8])\s*[-x]?\s*([a-h][1-8])\s*=?\s*([qrbnQRBN])?$/.exec(t);
  if (uci) {
    const from = uci[1], to = uci[2];
    let promotion = uci[3] ? uci[3].toLowerCase() : undefined;
    const piece = S.chess.get(from);
    if (!promotion && piece && piece.type === "p" && (to[1] === "8" || to[1] === "1")) promotion = "q";
    return { from, to, promotion };
  }
  try {
    const m = new Chess(S.chess.fen()).move(t);
    return { from: m.from, to: m.to, promotion: m.promotion };
  } catch (e) { return null; }
}

ui.moveForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = ui.moveInput.value;
  if (S.phase !== "solve") {
    if (S.phase === "wait") return;
    say(S.phase === "done" ? "This puzzle is finished. Press Next puzzle for another." : "Wait for the puzzle to start.");
    return;
  }
  const mv = parseTyped(text);
  if (!mv) { say(`"${text.trim()}" is not a legal move here. Try a move like Nf3 or g1f3.`, "bad"); return; }
  let legal = false;
  try { legal = !!new Chess(S.chess.fen()).move(mv); } catch (err) { legal = false; }
  if (!legal) { say(`"${text.trim()}" is not a legal move here. Try a move like Nf3 or g1f3.`, "bad"); return; }
  ui.moveInput.value = "";
  tryMove(mv.from, mv.to, mv.promotion);
});

/* ---------------------------------------------------------------- buttons and pickers */

ui.hint.addEventListener("click", hint);
ui.solution.addEventListener("click", showSolution);
// Skipping an unfinished puzzle does not count either way (a wrong move
// already counted when it was made).
ui.next.addEventListener("click", () => nextPuzzle());
ui.flip.addEventListener("click", () => cg.toggleOrientation());

ui.copy.addEventListener("click", async () => {
  if (!S.chess) return;
  const fen = S.chess.fen();
  ui.fenOut.value = fen;
  ui.fenOut.hidden = false;
  let copied = false;
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(fen); copied = true; }
  } catch (e) { copied = false; }
  if (copied) {
    ui.copyNote.textContent = "Copied the FEN of the position on the board.";
  } else {
    ui.fenOut.focus({ preventScroll: true });
    ui.fenOut.select();
    ui.copyNote.textContent = "Select the text above and copy it (Ctrl+C, or long-press on a phone).";
  }
});

function saveSettings() {
  writeJson(SETTINGS_KEY, settings);
}

function onPickerChange() {
  settings.theme = THEME_KEYS.has(ui.pickTheme.value) ? ui.pickTheme.value : "mix";
  settings.difficulty = DIFFICULTIES.includes(ui.pickDifficulty.value) ? ui.pickDifficulty.value : "normal";
  saveSettings();
  prefetched = null;   // a puzzle fetched ahead with the old choice is dropped
  ui.pickNote.textContent = `Saved. The next puzzle will be ${themeLabel(settings.theme).toLowerCase()}, ${settings.difficulty}. Press Next puzzle to get it now.`;
}

ui.pickTheme.value = settings.theme;
ui.pickDifficulty.value = settings.difficulty;
ui.autoNext.checked = settings.autoNext;
ui.pickTheme.addEventListener("change", onPickerChange);
ui.pickDifficulty.addEventListener("change", onPickerChange);
ui.autoNext.addEventListener("change", () => { settings.autoNext = ui.autoNext.checked; saveSettings(); });

let resetTimer = 0;
ui.reset.addEventListener("click", () => {
  if (!resetTimer) {
    ui.reset.textContent = "Press again to reset";
    ui.resetNote.textContent = "This clears your streak, solved count and rating estimate in this browser.";
    resetTimer = setTimeout(() => {
      resetTimer = 0;
      ui.reset.textContent = "Reset my stats";
      ui.resetNote.textContent = "";
    }, 5000);
    return;
  }
  clearTimeout(resetTimer);
  resetTimer = 0;
  stats = freshStats();
  removeKey(STATS_KEY);
  if (S.puzzle) S.counted = true;   // the puzzle on the board no longer changes the fresh stats
  renderStats();
  ui.reset.textContent = "Reset my stats";
  ui.resetNote.textContent = "Your stats were reset.";
});

/* ---------------------------------------------------------------- start */

renderStats();
renderInfo();
updateButtons();
S.phase = "idle";
nextPuzzle();
