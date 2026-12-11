// Two-player variants page: play Fairy-Stockfish and review games.
// This file is part of the 4pchess.net variants page, offered under GPL-3.0.

import { BoardView, parseFen, fenSize, parseUci, pieceHtml, opposite } from './board.js';
import { Engine } from './engine.js';

const FFISH_BASE = 'https://cdn.jsdelivr.net/npm/ffish@0.7.10/';
const SITE_URL = 'https://4pchess.net/variants/';
const PREFS_KEY = 'variants-page-prefs';
const ANALYSIS_MS = 1000;

const CHESS_SIDES = ['White', 'Black'];
const VARIANTS = [
  { id: 'chess', name: 'Standard chess', uci: 'chess', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: null,
    about: 'Normal chess.' },
  { id: 'chess960', name: 'Chess960', uci: 'chess', is960: true, sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'Chess960',
    about: 'Normal chess, but the back-rank pieces start in a random order. To castle, move your king onto your own rook.' },
  { id: 'crazyhouse', name: 'Crazyhouse', uci: 'crazyhouse', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'Crazyhouse',
    pocket: ['p', 'n', 'b', 'r', 'q'],
    about: 'Pieces you capture go to your hand. Instead of moving, you can drop a piece from your hand onto an empty square: click or drag it from the row beside the board.' },
  { id: 'atomic', name: 'Atomic', uci: 'atomic', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'Atomic',
    about: 'Every capture is an explosion: the capturing piece and all pieces except pawns on the squares around it are removed. Blow up the enemy king to win.' },
  { id: 'kingofthehill', name: 'King of the hill', uci: 'kingofthehill', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'King of the Hill',
    about: 'Normal chess, but you also win by bringing your king safely to one of the four centre squares (d4, e4, d5, e5).' },
  { id: '3check', name: 'Three-check', uci: '3check', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'Three-check',
    about: 'Normal chess, but you also win by giving check three times.' },
  { id: 'antichess', name: 'Antichess', uci: 'antichess', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'Antichess',
    about: 'If you can capture, you must. The king is an ordinary piece and pawns can promote to a king. You win by losing all your pieces or by having no legal move.' },
  { id: 'horde', name: 'Horde', uci: 'horde', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'Horde',
    about: 'White has 36 pawns and no king. Black wins by capturing all of them; White wins by checkmating Black.' },
  { id: 'racingkings', name: 'Racing kings', uci: 'racingkings', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'Racing Kings',
    about: 'The first king to reach the 8th rank wins. Giving check is not allowed. If Black reaches the 8th rank right after White does, the game is a draw.' },
  { id: 'xiangqi', name: 'Xiangqi (Chinese chess)', uci: 'xiangqi', sides: ['Red', 'Black'], style: 'xiangqi', look: 'xiangqi', pgn: 'Xiangqi',
    about: 'Chinese chess. Pieces stand on the points where lines cross. Checkmate or stalemate the enemy general to win. The two generals may not face each other on an open file.',
    key: '帥/將 general · 仕/士 advisor · 相/象 elephant · 傌/馬 horse · 俥/車 chariot · 炮/砲 cannon · 兵/卒 soldier' },
  { id: 'shogi', name: 'Shogi (Japanese chess)', uci: 'shogi', sides: ['Sente', 'Gote'], style: 'shogi', look: 'grid', pgn: 'Shogi',
    pocket: ['r', 'b', 'g', 's', 'n', 'l', 'p'],
    about: 'Japanese chess. Pieces point towards the opponent. Captured pieces go to your hand and can be dropped back onto the board. Pieces can promote when they move into, within or out of the last three ranks. Sente moves first.',
    key: '玉/王 king · 飛 rook · 角 bishop · 金 gold · 銀 silver · 桂 knight · 香 lance · 歩 pawn · promoted (red): 龍 dragon, 馬 horse, 全 圭 杏 と (move like gold)' },
  { id: 'makruk', name: 'Makruk (Thai chess)', uci: 'makruk', sides: CHESS_SIDES, style: 'makruk', look: 'grid', pgn: 'Makruk',
    about: 'Thai chess. Pawns start on the third rank and become a met when they reach the sixth rank. Counting rules can end long endgames in a draw.',
    key: '♛ met: one step diagonally · ♝ khon: one step diagonally or straight forward · ♜ rua: like a rook · ♞ ma: like a knight · ♟ bia: pawn' },
  { id: 'janggi', name: 'Janggi (Korean chess)', uci: 'janggi', sides: ['Blue', 'Red'], style: 'janggi', look: 'janggi', pgn: 'Janggi',
    about: 'Korean chess. Pieces stand on the points where lines cross. You may pass instead of moving. Blue moves first.',
    key: '楚/漢 general · 士 guard · 象 elephant · 馬 horse · 車 chariot · 包 cannon · 卒/兵 soldier' },
  { id: 'capablanca', name: 'Capablanca chess', uci: 'capablanca', sides: CHESS_SIDES, style: 'chess', look: 'checker', pgn: 'Capablanca',
    about: 'Chess on a 10×8 board with two extra pieces each.',
    key: '♝♞ archbishop: moves like a bishop or a knight · ♜♞ chancellor: moves like a rook or a knight' },
];
const VMAP = Object.fromEntries(VARIANTS.map(v => [v.id, v]));

const LEVELS = [
  { name: '1 (easiest)', skill: -10, ms: 100 },
  { name: '2', skill: -3, ms: 200 },
  { name: '3', skill: 4, ms: 400 },
  { name: '4', skill: 12, ms: 800 },
  { name: '5 (strongest)', skill: 20, ms: 1500 },
];

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let ff = null;          // ffish module
let engine = null;      // Engine
let engineError = null; // message when the engine cannot start
let board = null;       // BoardView
let tab = 'play';
let play = null;        // current game against the engine
let review = null;      // loaded game in review
let searchOwner = null; // 'play' | 'review'

// ---- preferences (localStorage, optional) --------------------------------

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch { return {}; }
}
function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      variant: $('p-variant').value, side: $('p-side').value, level: $('p-level').value, analyse: $('r-analyse').checked,
    }));
  } catch { /* storage may be blocked; nothing to do */ }
}

// ---- ffish -----------------------------------------------------------------

function loadFfish() {
  return new Promise((resolve, reject) => {
    window.Module = {
      locateFile: f => FFISH_BASE + f,
      onRuntimeInitialized() { resolve(window.Module); },
      onAbort: what => reject(new Error('the rules library stopped (' + what + ')')),
    };
    const s = document.createElement('script');
    s.src = FFISH_BASE + 'ffish.js';
    s.crossOrigin = 'anonymous';
    s.onerror = () => reject(new Error('could not load ' + s.src));
    document.head.appendChild(s);
  });
}

function notation(name) {
  return ff && ff.Notation && ff.Notation[name] !== undefined ? ff.Notation[name] : undefined;
}

function sanOf(b, uci, nt = notation('SAN')) {
  try { return nt === undefined ? b.sanMove(uci) : b.sanMove(uci, nt); } catch { return uci; }
}

// Normal starting position of a variant. (ffish's startingFen() can return an empty
// string before any board has been created, so ask a fresh board instead.)
const startCache = new Map();
function startFen(uci) {
  if (!startCache.has(uci)) {
    const b = new ff.Board(uci);
    startCache.set(uci, b.fen());
    b.delete();
  }
  return startCache.get(uci);
}

const sizeCache = new Map();
function variantSize(v) {
  if (!sizeCache.has(v.uci)) sizeCache.set(v.uci, fenSize(startFen(v.uci)));
  return sizeCache.get(v.uci);
}

function random960() {
  const rnd = n => {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] % n;
  };
  const r = new Array(8).fill(null);
  r[[0, 2, 4, 6][rnd(4)]] = 'b';
  r[[1, 3, 5, 7][rnd(4)]] = 'b';
  const empty = () => r.map((x, i) => (x ? -1 : i)).filter(i => i >= 0);
  for (const p of ['q', 'n', 'n']) { const e = empty(); r[e[rnd(e.length)]] = p; }
  const e = empty();
  r[e[0]] = 'r'; r[e[1]] = 'k'; r[e[2]] = 'r';
  const back = r.join('');
  const files = 'abcdefgh';
  const castle = files[e[2]].toUpperCase() + files[e[0]].toUpperCase() + files[e[2]] + files[e[0]];
  const fen = `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()} w ${castle} - 0 1`;
  if (ff.validateFen(fen, 'chess', true) === 1) return fen;
  return `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()} w KQkq - 0 1`;
}

class Game {
  constructor(v, startFen) {
    this.v = v;
    this.startFen = startFen;
    this.board = new ff.Board(v.uci, startFen, !!v.is960);
    this.startTurn = this.board.turn() ? 'w' : 'b';
    this.startMoveNo = this.board.fullmoveNumber() || 1;
    this.moves = [];
    this.sans = [];
    this.fens = [this.board.fen()];
  }
  legal() { const s = this.board.legalMoves().trim(); return s ? s.split(/\s+/) : []; }
  turn() { return this.board.turn() ? 'w' : 'b'; }
  turnAt(ply) { return ply % 2 === 0 ? this.startTurn : opposite(this.startTurn); }
  push(uci) {
    const u = parseUci(uci);
    const san = u && !u.drop && u.from === u.to ? 'pass' : sanOf(this.board, uci);
    this.board.push(uci);
    this.moves.push(uci);
    this.sans.push(san);
    this.fens.push(this.board.fen());
  }
  truncate(n) {
    const keep = this.moves.slice(0, n);
    this.board.delete();
    this.board = new ff.Board(this.v.uci, this.startFen, !!this.v.is960);
    this.moves = []; this.sans = []; this.fens = [this.board.fen()];
    for (const m of keep) this.push(m);
  }
  copy() {
    const g = new Game(this.v, this.startFen);
    for (const m of this.moves) g.push(m);
    return g;
  }
  delete() { this.board.delete(); }
}

// ---- game end --------------------------------------------------------------

function kingSquares(fen, v) {
  const { width, height } = variantSize(v);
  const { pieces } = parseFen(fen, width, height);
  const out = { w: [], b: [] };
  for (const [sq, pc] of pieces) if (pc.role === 'k') out[pc.color].push(sq);
  return { out, pieces };
}

/** Describe how the game ended (board is at the final position). Null if it has not ended. */
function gameEnd(game) {
  const b = game.board;
  if (!b.isGameOver(true)) return null;
  const result = b.result(true);
  const v = game.v;
  const fen = b.fen();
  const n = b.numberLegalMoves();
  const check = b.isCheck();
  const { out: kings, pieces } = kingSquares(fen, v);
  let reason = null;
  if (v.id === 'kingofthehill' && ['w', 'b'].some(c => kings[c].some(s => ['d4', 'e4', 'd5', 'e5'].includes(s)))) reason = 'King reached the centre';
  else if (v.id === '3check' && /\s0\+\d|\d\+0\s/.test(' ' + fen + ' ')) reason = 'Third check';
  else if (v.id === 'atomic' && (!kings.w.length || !kings.b.length)) reason = 'King exploded';
  else if (v.id === 'racingkings' && ['w', 'b'].some(c => kings[c].some(s => s.endsWith('8')))) reason = result === '1/2-1/2' ? 'Both kings reached the 8th rank' : 'King reached the 8th rank';
  else if (v.id === 'horde' && ![...pieces.values()].some(p => p.color === 'w')) reason = 'All White pieces captured';
  else if (v.id === 'antichess' && n === 0) reason = 'No pieces or no legal moves left';
  else if (n === 0) reason = check ? 'Checkmate' : 'Stalemate';
  else if (v.id === 'janggi' && typeof b.isBikjang === 'function' && b.isBikjang()) reason = 'Bikjang (the generals face each other)';
  else if (b.isInsufficientMaterial()) reason = 'Draw by insufficient material';
  else if (!b.isGameOver(false)) reason = b.halfmoveClock() >= 100 ? 'Draw by the 50-move rule' : (result === '1/2-1/2' ? 'Draw by repetition' : 'Repetition');
  else if (v.id === 'makruk' || v.id === 'janggi') reason = result === '1/2-1/2' ? 'Draw by the counting rule' : 'Counting rule';
  else reason = 'Game over';
  return { result, reason };
}

function endSentence(end, v) {
  if (end.result === '1/2-1/2' && /^Draw/.test(end.reason)) return `${end.reason} (${end.result})`;
  return `${end.reason}. ${resultWords(end.result, v)} (${end.result})`;
}

function resultWords(result, v) {
  if (result === '1-0') return `${v.sides[0]} wins`;
  if (result === '0-1') return `${v.sides[1]} wins`;
  if (result === '1/2-1/2') return 'Draw';
  return 'Game over';
}

function checkSquares(fen, v, turn) {
  try {
    const tb = new ff.Board(v.uci, fen, !!v.is960);
    const inCheck = tb.isCheck();
    let sqs = [];
    if (inCheck) {
      const s = typeof tb.checkedPieces === 'function' ? tb.checkedPieces().trim() : '';
      sqs = s ? s.split(/\s+/) : kingSquares(fen, v).out[turn];
    }
    tb.delete();
    return sqs;
  } catch { return []; }
}

function lastMoveSquares(uci) {
  const u = parseUci(uci);
  if (!u) return null;
  return u.from ? [u.from, u.to] : [u.to];
}

// ---- move list and PGN ------------------------------------------------------

function renderMoves(el, game, current, clickable, endText) {
  const parts = [];
  let no = game.startMoveNo;
  const cell = i => {
    const cls = 'mv' + (i + 1 === current ? ' cur' : '');
    const san = esc(game.sans[i]);
    return clickable ? `<button type="button" class="${cls}" data-ply="${i + 1}">${san}</button>` : `<span class="${cls}">${san}</span>`;
  };
  let i = 0;
  if (game.startTurn === 'b' && game.sans.length) {
    parts.push(`<span class="no">${no}.</span><span class="mv gap">…</span>${cell(0)}`);
    i = 1; no++;
  }
  for (; i < game.sans.length; i += 2) {
    parts.push(`<span class="no">${no}.</span>${cell(i)}${i + 1 < game.sans.length ? cell(i + 1) : '<span class="mv gap"></span>'}`);
    no++;
  }
  let html = parts.join('');
  if (!game.sans.length) html = '<p class="muted empty">No moves yet.</p>';
  if (endText) html += `<p class="result">${esc(endText)}</p>`;
  el.innerHTML = html;
  const cur = el.querySelector('.cur');
  if (cur) {
    const top = cur.offsetTop - el.offsetTop;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - cur.offsetHeight) el.scrollTop = top - el.clientHeight / 2;
  } else if (clickable && current === 0) {
    el.scrollTop = 0;
  } else {
    el.scrollTop = el.scrollHeight;
  }
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function pgnText(game, headers, result) {
  const lines = headers.map(([k, v]) => `[${k} "${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`);
  const toks = [];
  let no = game.startMoveNo;
  game.sans.forEach((san, i) => {
    const color = game.turnAt(i);
    if (color === 'w') toks.push(`${no}.`);
    else if (i === 0) toks.push(`${no}...`);
    toks.push(san);
    if (color === 'b') no++;
  });
  toks.push(result || '*');
  const body = [];
  let line = '';
  for (const t of toks) {
    if (line && line.length + 1 + t.length > 79) { body.push(line); line = t; } else line = line ? line + ' ' + t : t;
  }
  if (line) body.push(line);
  return lines.join('\n') + '\n\n' + body.join('\n') + '\n';
}

function standardHeaders(game, white, black, result) {
  const v = game.v;
  const h = [['Event', 'Casual game'], ['Site', SITE_URL], ['Date', today()], ['Round', '-'], ['White', white], ['Black', black], ['Result', result || '*']];
  if (v.pgn) h.push(['Variant', v.pgn]);
  if (v.id !== 'chess' || game.startFen !== startFen('chess')) { h.push(['SetUp', '1']); h.push(['FEN', game.startFen]); }
  return h;
}

function parsePgn(text) {
  const headers = [];
  const re = /\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]/g;
  let m;
  while ((m = re.exec(text))) headers.push([m[1], m[2].replace(/\\(.)/g, '$1')]);
  let body = text.replace(re, ' ');
  body = body.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let prev;
  do { prev = body; body = body.replace(/\([^()]*\)/g, ' '); } while (body !== prev);
  body = body.replace(/\$\d+/g, ' ');
  const tokens = [];
  for (let t of body.split(/\s+/)) {
    if (!t) continue;
    t = t.replace(/^\d+\.+/, '').replace(/^\.+/, '');
    if (!t) continue;
    if (/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(t)) continue;
    if (/^\d+\.*$/.test(t)) continue;
    tokens.push(t);
  }
  return { headers, tokens };
}

const VARIANT_ALIASES = {
  standard: 'chess', chess: 'chess', normal: 'chess', fromposition: 'chess',
  chess960: 'chess960', fischerandom: 'chess960', fischerrandom: 'chess960', '960': 'chess960',
  crazyhouse: 'crazyhouse', atomic: 'atomic', kingofthehill: 'kingofthehill', koth: 'kingofthehill',
  threecheck: '3check', '3check': '3check', antichess: 'antichess', horde: 'horde', racingkings: 'racingkings',
  xiangqi: 'xiangqi', shogi: 'shogi', makruk: 'makruk', janggi: 'janggi', capablanca: 'capablanca',
};
function variantFromName(name) {
  return VARIANT_ALIASES[String(name).toLowerCase().replace(/[^a-z0-9]/g, '')] || null;
}

/** Find the legal move a PGN token stands for (SAN in several notations, or UCI). */
function findMove(game, token) {
  const legal = game.legal();
  if (legal.includes(token)) return token;
  if (/^(pass|@@@@|0000|--|Z0)$/i.test(token)) {
    return legal.find(m => { const u = parseUci(m); return u && !u.drop && u.from === u.to; }) || null;
  }
  const b = game.board;
  const strip = s => s.replace(/[!?]+$/, '');
  const bare = s => strip(s).replace(/[+#]+$/, '').replace(/=/g, '');
  const names = ['SAN', 'DEFAULT', 'LAN', 'SHOGI_HODGES', 'SHOGI_HOSKING', 'SHOGI_HODGES_NUMBER', 'XIANGQI_WXF', 'JANGGI', 'THAI_SAN', 'THAI_LAN'];
  const seen = new Set();
  for (const name of names) {
    const nt = notation(name);
    if (nt === undefined || seen.has(nt)) continue;
    seen.add(nt);
    const sans = legal.map(u => sanOf(b, u, nt));
    let i = sans.indexOf(token);
    if (i >= 0) return legal[i];
    i = sans.indexOf(strip(token));
    if (i >= 0) return legal[i];
    const t = bare(token);
    const hits = [];
    sans.forEach((s, k) => { if (bare(s) === t) hits.push(k); });
    if (hits.length === 1) return legal[hits[0]];
  }
  if (/^0-0/.test(token)) return findMove(game, token.replace(/0/g, 'O'));
  return null;
}

async function copyText(text, btn) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  const label = btn.dataset.label || btn.textContent;
  btn.dataset.label = label;
  btn.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => { btn.textContent = label; }, 1500);
  if (!ok) {
    const box = $('copy-fallback');
    box.hidden = false;
    box.querySelector('textarea').value = text;
    box.querySelector('textarea').select();
  }
}

// ---- notices ---------------------------------------------------------------

function notice(text, kind) {
  const el = $('notice');
  if (!text) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  el.className = 'notice' + (kind ? ' ' + kind : '');
  el.textContent = text;
}

// ---- board setup -------------------------------------------------------------

function configureBoard(v, orientation) {
  const { width, height } = variantSize(v);
  board.configure({ width, height, style: v.style, look: v.look, orientation, pocketRoles: v.pocket || null });
  const key = $('piece-key');
  key.hidden = !v.key;
  key.textContent = v.key ? 'Pieces: ' + v.key : '';
}

function showPosition(game, fen, opts) {
  const v = game.v;
  const { width, height } = variantSize(v);
  const { pieces, pockets } = parseFen(fen, width, height);
  board.set({
    pieces, pockets: v.pocket ? pockets || { w: {}, b: {} } : null,
    lastMove: opts.lastMove || null,
    check: opts.check || [],
    movable: opts.movable || null,
    legal: opts.legal || [],
    arrow: opts.arrow || null,
  });
}

function extraInfo(game, fen) {
  if (game.v.id === '3check') {
    const m = /\s(\d+)\+(\d+)\s/.exec(' ' + fen + ' ');
    if (m) return `Checks still needed to win: White ${m[1]}, Black ${m[2]}.`;
  }
  return '';
}

// ---- play ------------------------------------------------------------------

function fillSelects() {
  const opts = VARIANTS.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('');
  $('p-variant').innerHTML = opts;
  $('r-variant').innerHTML = '<option value="">From the PGN header (or standard chess)</option>' + opts;
  $('p-level').innerHTML = LEVELS.map((l, i) => `<option value="${i}">${esc(l.name)}</option>`).join('');
}

function updateSideLabels() {
  const v = VMAP[$('p-variant').value] || VARIANTS[0];
  const sel = $('p-side');
  sel.options[0].textContent = `${v.sides[0]} (moves first)`;
  sel.options[1].textContent = v.sides[1];
  sel.options[2].textContent = 'Random';
  $('p-about').textContent = v.about;
}

function startNewGame() {
  if (!ff) return;
  const v = VMAP[$('p-variant').value] || VARIANTS[0];
  let side = $('p-side').value;
  if (side === 'r') side = Math.random() < 0.5 ? 'w' : 'b';
  const level = +$('p-level').value || 0;
  if (play && searchOwner === 'play' && engine) engine.cancel();
  if (play) play.game.delete();
  const fen = v.is960 ? random960() : startFen(v.uci);
  play = { game: new Game(v, fen), user: side, level, end: null, thinking: false, seq: 0, orientation: side, error: null };
  $('pending-settings').hidden = true;
  if (tab === 'play') configureBoard(v, side);
  renderPlay();
  savePrefs();
  maybeEngineMove();
}

function settingsChanged() {
  updateSideLabels();
  savePrefs();
  if (!play) return;
  if (!play.game.moves.length || play.end) startNewGame();
  else $('pending-settings').hidden = false;
}

function renderPlay() {
  if (!play) return;
  const p = play;
  const g = p.game;
  const v = g.v;
  const fen = g.fens[g.fens.length - 1];
  const turn = g.turn();
  const userTurn = !p.end && turn === p.user && !p.thinking;
  if (tab === 'play') {
    const legal = userTurn ? g.legal() : [];
    showPosition(g, fen, {
      lastMove: g.moves.length ? lastMoveSquares(g.moves[g.moves.length - 1]) : null,
      check: checkSquares(fen, v, turn),
      movable: userTurn ? p.user : null,
      legal,
    });
    const pass = userTurn && board.passMoves && board.passMoves.length ? board.passMoves[0] : null;
    $('p-pass').hidden = !pass;
    $('p-pass').dataset.move = pass || '';
  }
  let status;
  if (p.end) {
    const who = p.end.result === '1/2-1/2' ? 'Draw' : ((p.end.result === '1-0') === (p.user === 'w') ? 'You win' : 'Fairy-Stockfish wins');
    status = /^Draw/.test(p.end.reason) && who === 'Draw' ? `${p.end.reason} (${p.end.result}).` : `${p.end.reason}. ${who} (${p.end.result}).`;
  } else if (p.error) {
    status = p.error;
  } else if (turn === p.user) {
    status = `Your move (${v.sides[p.user === 'w' ? 0 : 1]}).` + (g.board.isCheck() ? ' You are in check.' : '');
  } else if (engineError) {
    status = 'The engine is not available, so it cannot reply. ' + engineError;
  } else if (!engine) {
    status = 'Waiting for the engine to load…';
  } else {
    status = 'Fairy-Stockfish is thinking…';
  }
  $('p-status').textContent = status;
  $('p-status').classList.toggle('over', !!p.end);
  $('p-extra').textContent = extraInfo(g, fen);
  $('p-undo').disabled = !g.moves.length;
  $('p-copy').disabled = !g.moves.length;
  $('p-review').disabled = !g.moves.length;
  renderMoves($('p-moves'), g, g.moves.length, false, p.end ? endSentence(p.end, v) : '');
}

async function maybeEngineMove() {
  const p = play;
  if (!p || p.end || p.thinking) return;
  if (p.game.turn() === p.user) return;
  if (!engine) { renderPlay(); return; }
  if (tab !== 'play') return; // resumes when the Play tab is shown again
  const seq = ++p.seq;
  p.thinking = true;
  p.error = null;
  renderPlay();
  const lv = LEVELS[p.level] || LEVELS[0];
  const g = p.game;
  searchOwner = 'play';
  let res = null;
  const legal = g.legal();
  try {
    // If the engine comes back without a usable move, try once more with more time.
    for (const ms of [lv.ms, Math.max(500, lv.ms * 2)]) {
      res = await engine.search({ variant: g.v.uci, is960: !!g.v.is960, fen: g.startFen, moves: g.moves.slice(), movetime: ms, skill: lv.skill });
      if (!res || legal.includes(res.bestmove) || play !== p || p.seq !== seq) break;
    }
  } catch (e) {
    if (play === p && p.seq === seq) { p.thinking = false; p.error = 'The engine stopped answering: ' + e.message; renderPlay(); }
    return;
  }
  if (play !== p || p.seq !== seq) return;
  p.thinking = false;
  if (!res) { renderPlay(); return; } // replaced by another search; resume later
  if (!legal.includes(res.bestmove)) {
    p.error = `The engine sent a move this page does not accept (${res.bestmove}).`;
    renderPlay();
    return;
  }
  g.push(res.bestmove);
  p.end = gameEnd(g);
  renderPlay();
}

async function onUserMove(cands) {
  if (tab !== 'play' || !play) return;
  const p = play;
  const g = p.game;
  if (p.end || p.thinking || g.turn() !== p.user) return;
  let uci = cands[0];
  if (cands.length > 1) {
    uci = await choosePromotion(g, cands);
    if (play !== p || !uci) { renderPlay(); return; }
  }
  if (!g.legal().includes(uci)) { renderPlay(); return; }
  g.push(uci);
  p.end = gameEnd(g);
  renderPlay();
  maybeEngineMove();
}

function choosePromotion(g, cands) {
  const v = g.v;
  const color = g.turn();
  const { width, height } = variantSize(v);
  const { pieces } = parseFen(g.fens[g.fens.length - 1], width, height);
  const options = cands.map(m => {
    const u = parseUci(m);
    const mover = u.from ? pieces.get(u.from) : null;
    let pc = null;
    if (/^[a-z]$/i.test(u.suffix)) pc = { role: u.suffix.toLowerCase(), color, promoted: false };
    else if (u.suffix === '+' && mover) pc = { role: mover.role, color, promoted: true };
    else if (mover) pc = { role: mover.role, color, promoted: mover.promoted };
    let label = sanOf(g.board, m);
    if (u.suffix === '+') label = 'Promote (' + label + ')';
    else if (v.id === 'shogi') label = 'Do not promote (' + label + ')';
    return { value: m, label, html: pc ? pieceHtml(v.style, pc, false) : esc(m) };
  });
  // Put the strongest choice first for chess-like promotions.
  const order = 'qcarbnmk';
  options.sort((a, b) => {
    const sa = parseUci(a.value).suffix, sb = parseUci(b.value).suffix;
    if (sa === '+' || sb === '+') return sa === '+' ? -1 : 1;
    return order.indexOf(sa) - order.indexOf(sb);
  });
  return board.choose(v.id === 'shogi' ? 'Promote this piece?' : 'Promote to', options);
}

function undo() {
  const p = play;
  if (!p || !p.game.moves.length) return;
  if (engine && searchOwner === 'play') engine.cancel();
  p.seq++;
  p.thinking = false;
  p.error = null;
  const g = p.game;
  let n = g.moves.length - 1;
  while (n > 0 && g.turnAt(n) !== p.user) n--;
  g.truncate(n);
  p.end = null;
  renderPlay();
  maybeEngineMove();
}

// ---- review ------------------------------------------------------------------

function setReview(game, headers, orientation) {
  stopAnalysis();
  if (review) review.game.delete();
  review = { game, headers, ply: 0, cache: new Map(), orientation: orientation || 'w', end: gameEnd(game) };
  if (tab === 'review') configureBoard(game.v, review.orientation);
  renderReview();
  scheduleAnalysis();
}

function loadFromPlay() {
  if (!play || !play.game.moves.length) { reviewMsg('There is no game to load yet. Play some moves first.', 'error'); return; }
  const p = play;
  const eng = `Fairy-Stockfish (level ${p.level + 1})`;
  const end = p.end ? p.end.result : '*';
  const headers = standardHeaders(p.game, p.user === 'w' ? 'You' : eng, p.user === 'b' ? 'You' : eng, end);
  setReview(p.game.copy(), headers, p.user);
  reviewMsg(`Loaded the game from Play (${p.game.moves.length} moves).`);
}

function loadFromText() {
  const text = $('r-text').value.trim();
  if (!text) { reviewMsg('Paste a PGN or a list of moves first.', 'error'); return; }
  const { headers, tokens } = parsePgn(text);
  const hv = (headers.find(([k]) => k.toLowerCase() === 'variant') || [])[1];
  let vid = $('r-variant').value;
  if (!vid) {
    vid = hv ? variantFromName(hv) : 'chess';
    if (!vid) { reviewMsg(`This page does not support the variant "${hv}". Choose a variant from the list.`, 'error'); return; }
  }
  const v = VMAP[vid];
  let fen = $('r-fen').value.trim() || (headers.find(([k]) => k.toUpperCase() === 'FEN') || [])[1] || '';
  if (!fen) {
    if (v.is960) { reviewMsg('Chess960 needs the starting position. Paste a PGN with a FEN header, or fill in the starting position.', 'error'); return; }
    fen = startFen(v.uci);
  }
  let valid = -1;
  try { valid = ff.validateFen(fen, v.uci, !!v.is960); } catch { valid = -1; }
  if (valid !== 1) { reviewMsg(`The starting position (FEN) is not valid for ${v.name}.`, 'error'); return; }
  let game;
  try { game = new Game(v, fen); } catch (e) { reviewMsg('Could not set up that position: ' + e.message, 'error'); return; }
  let bad = null;
  for (let i = 0; i < tokens.length; i++) {
    const uci = findMove(game, tokens[i]);
    if (!uci) { bad = { i, tok: tokens[i] }; break; }
    game.push(uci);
  }
  setReview(game, headers.length ? headers : standardHeaders(game, '?', '?', '*'), 'w');
  if (bad) {
    const loaded = bad.i === 0 ? 'No moves were loaded.' : bad.i === 1 ? 'Loaded the 1 move before it.' : `Loaded the ${bad.i} moves before it.`;
    reviewMsg(`Stopped at "${bad.tok}" (half-move ${bad.i + 1}): it is not a legal move there in ${v.name}. ${loaded}`, 'error');
  }
  else reviewMsg(`Loaded ${game.moves.length} moves of ${v.name}.`);
}

function reviewMsg(text, kind) {
  const el = $('r-msg');
  el.textContent = text || '';
  el.className = 'msg' + (kind ? ' ' + kind : '');
}

function reviewPgn() {
  const r = review;
  const g = r.game;
  const result = r.end ? r.end.result : ((r.headers.find(([k]) => k === 'Result') || [])[1] || '*');
  const skip = new Set(['Variant', 'FEN', 'SetUp', 'Result']);
  const base = r.headers.filter(([k]) => !skip.has(k));
  if (!base.length) base.push(['Event', '?']);
  const h = base.concat([['Result', result]]);
  if (g.v.pgn) h.push(['Variant', g.v.pgn]);
  if (g.v.id !== 'chess' || g.startFen !== startFen('chess')) { h.push(['SetUp', '1']); h.push(['FEN', g.startFen]); }
  return pgnText(g, h, result);
}

function goTo(ply) {
  if (!review) return;
  const n = review.game.moves.length;
  ply = Math.max(0, Math.min(n, ply));
  if (ply === review.ply) return;
  review.ply = ply;
  renderReview();
  scheduleAnalysis();
}

function plyLabel(g, ply) {
  if (ply === 0) return 'Starting position';
  const i = ply - 1;
  const idx = g.startTurn === 'w' ? i : i + 1;
  const no = g.startMoveNo + Math.floor(idx / 2);
  const dots = g.turnAt(i) === 'w' ? '.' : '...';
  return `After ${no}${dots} ${g.sans[i]}`;
}

function bestArrow() {
  if (!review || !$('r-analyse').checked) return null;
  const e = review.cache.get(review.ply);
  const m = e && e.info && e.info.pv && e.info.pv[0];
  const u = m ? parseUci(m) : null;
  if (!u) return null;
  return { from: u.from, to: u.to };
}

function renderReview() {
  const has = !!review;
  $('r-nav').hidden = !has;
  $('r-copy').disabled = !has;
  if (tab !== 'review') return;
  if (!has) {
    if (ff) {
      const v = VMAP[$('r-variant').value] || VARIANTS[0];
      const g0 = { v };
      showPosition(g0, v.is960 ? startFen('chess') : startFen(v.uci), {});
    }
    $('r-moves').innerHTML = '<p class="muted empty">No game loaded.</p>';
    renderEval();
    return;
  }
  const g = review.game;
  const ply = review.ply;
  const fen = g.fens[ply];
  showPosition(g, fen, {
    lastMove: ply > 0 ? lastMoveSquares(g.moves[ply - 1]) : null,
    check: checkSquares(fen, g.v, g.turnAt(ply)),
    arrow: bestArrow(),
  });
  $('r-pos').textContent = `${plyLabel(g, ply)} · ${ply} of ${g.moves.length}`;
  $('r-first').disabled = $('r-prev').disabled = ply === 0;
  $('r-next').disabled = $('r-last').disabled = ply === g.moves.length;
  $('r-extra').textContent = extraInfo(g, fen);
  const endText = review.end ? endSentence(review.end, g.v) : '';
  renderMoves($('r-moves'), g, ply, true, endText);
  renderEval();
}

function scoreParts(info, turn, v) {
  const sign = turn === 'w' ? 1 : -1;
  if (info.mate !== undefined) {
    const m = info.mate * sign;
    const side = m > 0 ? v.sides[0] : v.sides[1];
    return { text: m > 0 ? `#${m}` : `#-${-m}`, words: `${side} can force mate in ${Math.abs(m)}` };
  }
  if (info.cp === undefined) return { text: '?', words: '' };
  const cp = info.cp * sign;
  const a = Math.abs(cp);
  const side = cp > 0 ? v.sides[0] : v.sides[1];
  let words;
  if (a < 30) words = 'About equal';
  else if (a < 100) words = `${side} is slightly better`;
  else if (a < 300) words = `${side} is better`;
  else words = `${side} is winning`;
  const text = (cp > 0 ? '+' : cp < 0 ? '−' : '') + (a / 100).toFixed(2);
  return { text, words };
}

function pvSan(g, ply, pv) {
  let tb = null;
  try {
    tb = new ff.Board(g.v.uci, g.startFen, !!g.v.is960);
    for (let i = 0; i < ply; i++) tb.push(g.moves[i]);
    const nt = notation('SAN');
    const line = pv.slice(0, 12).join(' ');
    return nt === undefined ? tb.variationSan(line) : tb.variationSan(line, nt, true);
  } catch {
    return pv.slice(0, 12).join(' ');
  } finally {
    if (tb) tb.delete();
  }
}

function renderEval() {
  const el = $('r-eval');
  if (tab !== 'review') return;
  if (!review) { el.innerHTML = '<p class="muted">Load a game to see the evaluation.</p>'; return; }
  const g = review.game;
  const ply = review.ply;
  if (ply === g.moves.length && review.end) {
    el.innerHTML = `<p><strong>Game over.</strong> ${esc(endSentence(review.end, g.v))}.</p>`;
    return;
  }
  if (!$('r-analyse').checked) { el.innerHTML = '<p class="muted">Engine analysis is off.</p>'; return; }
  if (engineError) { el.innerHTML = `<p class="muted">The engine is not available: ${esc(engineError)}</p>`; return; }
  if (!engine) { el.innerHTML = '<p class="muted">Waiting for the engine to load…</p>'; return; }
  const e = review.cache.get(ply);
  if (!e || !e.info) { el.innerHTML = '<p class="muted">Analysing…</p>'; return; }
  const info = e.info;
  const s = scoreParts(info, g.turnAt(ply), g.v);
  const line = info.pv ? pvSan(g, ply, info.pv) : '';
  el.innerHTML =
    `<p class="score"><span class="num">${esc(s.text)}</span> <span>${esc(s.words)}</span></p>` +
    `<p class="muted small">Score from ${esc(g.v.sides[0])}'s side · depth ${info.depth}${e.done ? '' : ' · analysing…'}</p>` +
    (line ? `<p class="line"><span class="muted">Best line:</span> ${esc(line)}</p>` : '');
}

let analysisTimer = null;
let analysisFrame = 0;

function stopAnalysis() {
  clearTimeout(analysisTimer);
  if (engine && searchOwner === 'review' && engine.busy) engine.cancel();
}

function scheduleAnalysis() {
  clearTimeout(analysisTimer);
  if (!review || tab !== 'review' || !$('r-analyse').checked || document.hidden || !engine) {
    stopAnalysis();
    renderEval();
    return;
  }
  analysisTimer = setTimeout(runAnalysis, 150);
}

async function runAnalysis() {
  const r = review;
  if (!engine || !r || tab !== 'review') return;
  const ply = r.ply;
  const g = r.game;
  const cached = r.cache.get(ply);
  if (cached && cached.done) { renderReview(); return; }
  if (ply === g.moves.length && r.end) { renderReview(); return; }
  if (!g.fens[ply]) return;
  const entry = { info: null, done: false };
  r.cache.set(ply, entry);
  searchOwner = 'review';
  let res = null;
  try {
    res = await engine.search({
      variant: g.v.uci, is960: !!g.v.is960, fen: g.startFen, moves: g.moves.slice(0, ply), movetime: ANALYSIS_MS, skill: 20,
      onInfo: info => {
        if (!info.pv || info.bound) return;
        entry.info = info;
        if (review === r && r.ply === ply && !analysisFrame) {
          analysisFrame = requestAnimationFrame(() => {
            analysisFrame = 0;
            if (review === r && r.ply === ply && tab === 'review') {
              renderEval();
              board.set({ arrow: bestArrow() });
            }
          });
        }
      },
    });
  } catch (e) {
    r.cache.delete(ply);
    return;
  }
  if (!res) { if (!entry.done) r.cache.delete(ply); return; }
  entry.done = true;
  if (res.info && res.info.pv) entry.info = res.info;
  if (!entry.info && res.bestmove && res.bestmove !== '(none)') entry.info = { depth: 0, pv: [res.bestmove] };
  if (review === r && r.ply === ply) renderReview();
}

// ---- tabs and wiring -----------------------------------------------------

function showTab(name) {
  if (name === tab) return;
  tab = name;
  for (const t of ['play', 'review']) {
    const on = t === name;
    $('tab-' + t).setAttribute('aria-selected', on ? 'true' : 'false');
    $('tab-' + t).tabIndex = on ? 0 : -1;
    $('panel-' + t).hidden = !on;
  }
  if (!ff) return;
  if (name === 'play') {
    stopAnalysis();
    if (play) { configureBoard(play.game.v, play.orientation); renderPlay(); maybeEngineMove(); }
  } else {
    const v = review ? review.game.v : (VMAP[$('r-variant').value] || VARIANTS[0]);
    configureBoard(v, review ? review.orientation : 'w');
    renderReview();
    scheduleAnalysis();
  }
}

function wire() {
  $('tab-play').addEventListener('click', () => showTab('play'));
  $('tab-review').addEventListener('click', () => showTab('review'));
  $('tabs').addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const next = tab === 'play' ? 'review' : 'play';
      showTab(next);
      $('tab-' + next).focus();
    }
  });
  $('p-variant').addEventListener('change', settingsChanged);
  $('p-side').addEventListener('change', settingsChanged);
  $('p-level').addEventListener('change', () => { savePrefs(); if (play && !play.thinking) play.level = +$('p-level').value; renderPlay(); });
  $('p-new').addEventListener('click', startNewGame);
  $('p-undo').addEventListener('click', undo);
  $('p-flip').addEventListener('click', () => {
    board.flip();
    if (tab === 'play' && play) { play.orientation = board.orientation; renderPlay(); }
    if (tab === 'review' && review) { review.orientation = board.orientation; renderReview(); }
    if (tab === 'review' && !review) renderReview();
  });
  $('p-pass').addEventListener('click', () => { const m = $('p-pass').dataset.move; if (m) onUserMove([m]); });
  $('p-copy').addEventListener('click', e => {
    if (!play) return;
    const p = play;
    const eng = `Fairy-Stockfish (level ${p.level + 1})`;
    const res = p.end ? p.end.result : '*';
    copyText(pgnText(p.game, standardHeaders(p.game, p.user === 'w' ? 'You' : eng, p.user === 'b' ? 'You' : eng, res), res), e.currentTarget);
  });
  $('p-review').addEventListener('click', () => { showTab('review'); loadFromPlay(); });
  $('r-fromplay').addEventListener('click', loadFromPlay);
  $('r-load').addEventListener('click', loadFromText);
  $('r-variant').addEventListener('change', () => { if (!review && tab === 'review') { configureBoard(VMAP[$('r-variant').value] || VARIANTS[0], 'w'); renderReview(); } });
  $('r-first').addEventListener('click', () => goTo(0));
  $('r-prev').addEventListener('click', () => goTo(review ? review.ply - 1 : 0));
  $('r-next').addEventListener('click', () => goTo(review ? review.ply + 1 : 0));
  $('r-last').addEventListener('click', () => goTo(review ? review.game.moves.length : 0));
  $('r-moves').addEventListener('click', e => { const b = e.target.closest('[data-ply]'); if (b) goTo(+b.dataset.ply); });
  $('r-analyse').addEventListener('change', () => { savePrefs(); if (review) renderReview(); scheduleAnalysis(); });
  $('r-copy').addEventListener('click', e => { if (review) copyText(reviewPgn(), e.currentTarget); });
  $('copy-close').addEventListener('click', () => { $('copy-fallback').hidden = true; });
  document.addEventListener('keydown', e => {
    if (tab !== 'review' || !review) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.key === 'ArrowLeft') { goTo(review.ply - 1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { goTo(review.ply + 1); e.preventDefault(); }
    else if (e.key === 'Home') { goTo(0); e.preventDefault(); }
    else if (e.key === 'End') { goTo(review.game.moves.length); e.preventDefault(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAnalysis();
    else if (tab === 'review') scheduleAnalysis();
  });
}

async function startEngine() {
  if (!window.crossOriginIsolated) {
    // The service worker reloads the page once to turn isolation on; give it a moment.
    notice('Preparing the engine…');
    await new Promise(r => setTimeout(r, 4000));
    if (!window.crossOriginIsolated) {
      throw new Error('this browser did not allow the page to be cross-origin isolated (service workers may be blocked, for example in a private window), so Fairy-Stockfish cannot run. Reloading the page may help.');
    }
  }
  notice('Loading Fairy-Stockfish…');
  return Engine.load();
}

async function main() {
  fillSelects();
  const prefs = loadPrefs();
  if (prefs.variant && VMAP[prefs.variant]) $('p-variant').value = prefs.variant;
  if (['w', 'b', 'r'].includes(prefs.side)) $('p-side').value = prefs.side;
  if (prefs.level !== undefined && LEVELS[+prefs.level]) $('p-level').value = String(prefs.level);
  if (prefs.analyse === false) $('r-analyse').checked = false;
  updateSideLabels();
  board = new BoardView($('board'), { onMove: onUserMove });
  wire();
  notice('Loading the rules library…');
  try {
    ff = await loadFfish();
  } catch (e) {
    notice('Could not load the rules library: ' + e.message + '. Check your connection and reload the page.', 'error');
    $('p-status').textContent = 'Not available.';
    return;
  }
  startNewGame();
  try {
    engine = await startEngine();
    notice('');
  } catch (e) {
    engineError = (e && e.message) || String(e);
    notice('Fairy-Stockfish could not start: ' + engineError, 'error');
  }
  if (new URLSearchParams(location.search).has('debug')) {
    window.variantsDebug = { get ff() { return ff; }, get engine() { return engine; }, get play() { return play; }, get review() { return review; }, board };
  }
  renderPlay();
  maybeEngineMove();
  if (tab === 'review') { renderReview(); scheduleAnalysis(); }
}

main();
