// Hornet2 table page. It renders only what the server's referee engine reports, and every action is a
// request the server may refuse. Nothing here moves a piece on its own: a human move is sent with the
// snapshot number it was made on and appears only after the referee accepts it.
// The main board shows what was decided. The expert windows below show, for the move being viewed, what
// each expert weighed for that player: its own board and a menu of its candidate lines.
'use strict';
const $ = id => document.getElementById(id);
const SEATS = ['R', 'B', 'Y', 'G'];
const NAME = { R: 'Red', B: 'Blue', Y: 'Yellow', G: 'Green' };
const COLOR = { r: 'var(--red)', b: 'var(--blue)', y: 'var(--yellow)', g: 'var(--green)' };
const HEX = { R: '#d94b57', B: '#4a86e8', Y: '#e0ad2a', G: '#3fae69' };
const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const PIECE = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
const SVGNS = 'http://www.w3.org/2000/svg';

let snap = null;          // latest server snapshot
let viewPly = null;       // null = live; otherwise the number of plies shown
let selected = null;      // selected square while choosing a move
let pending = false;      // a move request is in flight; no second one until the snapshot changes
let lastRejectionAt = 0;
let tab = 'moves';
let seatDraft = null;     // seat form edits not yet applied
let xview = null;         // expert analysis on screen: {key, data}
let xwant = null;         // the analysis the page wants: {key, game_id, ply, nodes}
let xtimer = null;
const xcache = new Map(); // key -> server reply
const xsel = {};          // expert key -> {row, steps, i, timer}
const xrequests = {};     // one preview generation per expert; stale row replies cannot replace it
let focusSq = null;       // linked piece focus: a square of the mover's piece; every window shows ITS candidates for it
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable: keep the default */ } },
};
let viewFrom = store.get('hornet2-table-view', 'R');

async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Table-Token': window.TABLE_TOKEN },
                               body: JSON.stringify(body || {}) });
  return r.json();
}

// ---- long-poll: the page always shows the newest snapshot, and reconnects if the server restarts ----
async function poll() {
  let rev = -1, failures = 0;
  for (;;) {
    try {
      const r = await fetch(`/api/state?rev=${rev}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const s = await r.json();
      failures = 0;
      rev = s.rev;
      apply(s);
    } catch (e) {
      failures++;
      showBanner('Lost contact with the table server. Retrying… (start it again with server.py if you closed it)', 'warn');
      await new Promise(res => setTimeout(res, Math.min(5000, 500 * failures)));
    }
  }
}

function apply(s) {
  const positionChanged = !snap || s.seq !== snap.seq || s.game_id !== snap.game_id;
  if (snap && s.game_id !== snap.game_id) { viewPly = null; xcache.clear(); }
  if (positionChanged) { selected = null; pending = false; $('promo').hidden = true; }
  if (s.rejection && s.rejection.at !== lastRejectionAt) { lastRejectionAt = s.rejection.at; pending = false; }
  if (viewPly !== null && viewPly > s.plies.length) viewPly = null;
  if (positionChanged && snap && s.game_id === snap.game_id && s.plies.length < snap.plies.length) xcache.clear();  // takeback
  snap = s;
  if (!seatDraft) seatDraft = JSON.parse(JSON.stringify(s.seats));
  render();
}

// ---- board geometry: each seat can sit at the bottom ----
function toXY(f, r) {
  switch (viewFrom) {
    case 'B': return [13 - r, 13 - f];
    case 'Y': return [13 - f, r];
    case 'G': return [r, f];
    default: return [f, 13 - r];
  }
}
function fromXY(x, y) {
  for (let f = 0; f < 14; f++) for (let r = 0; r < 14; r++) { const [a, b] = toXY(f, r); if (a === x && b === y) return [f, r]; }
}
const valid = (f, r) => !((f < 3 || f > 10) && (r < 3 || r > 10));
const sqName = (f, r) => String.fromCharCode(97 + f) + (r + 1);
const parseSq = s => [s.charCodeAt(0) - 97, parseInt(s.slice(1), 10) - 1];
function boardFrom(fen4x) {
  const rows = fen4x.split('-').pop().split('/');
  return rows.map(row => row.split(',').flatMap(c => /^\d+$/.test(c) ? Array(+c).fill(null) : [c]));
}
function el(name, attrs, parent, text) {
  const e = document.createElementNS(SVGNS, name);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Draw squares, coordinates and pieces; returns the board array. Shared by the main board and every expert window.
function paintBoard(svg, fen4x, status, last, selectedSq) {
  svg.replaceChildren();
  const board = boardFrom(fen4x);
  const dead = status ? status.dead : [false, false, false, false];
  for (let f = 0; f < 14; f++) for (let r = 0; r < 14; r++) {
    if (!valid(f, r)) continue;
    const [x, y] = toXY(f, r), name = sqName(f, r);
    el('rect', { x, y, width: 1, height: 1, class: 'sq ' + ((f + r) % 2 ? 'light' : 'dark') }, svg);
    if (last && (name === last.frm || name === last.to)) el('rect', { x, y, width: 1, height: 1, class: 'hl-last' }, svg);
    if (name === selectedSq) el('rect', { x, y, width: 1, height: 1, class: 'hl-sel' }, svg);
  }
  for (let i = 0; i < 14; i++) {
    const [fb, rb] = fromXY(i, 13), [fb2] = fromXY(i, 12);
    el('text', { x: i + 0.5, y: 14.45, 'text-anchor': 'middle', class: 'coord' }, svg, fb === fb2 ? String.fromCharCode(97 + fb) : String(rb + 1));
    const [fl, rl] = fromXY(0, i), [fl2] = fromXY(1, i);
    el('text', { x: -0.35, y: i + 0.62, 'text-anchor': 'middle', class: 'coord' }, svg, fl === fl2 ? String.fromCharCode(97 + fl) : String(rl + 1));
  }
  for (let f = 0; f < 14; f++) for (let r = 0; r < 14; r++) {
    const code = valid(f, r) && board[13 - r][f];
    if (!code) continue;
    const [x, y] = toXY(f, r), owner = code[0], type = code.slice(1).replace(/^~/, '');
    const seatDead = SEATS.includes(owner.toUpperCase()) && dead[SEATS.indexOf(owner.toUpperCase())];
    const g = el('g', { class: 'piece' }, svg);
    if (window.HORNET_PIECES && window.HORNET_PIECES.has(type[0])) {      // pieces.js: the drawn set, in the seat's colour
      el('use', { href: `#pc-${seatDead || !COLOR[owner] ? 'x' : owner}${type[0]}`, x: x + 0.01, y: y + 0.01, width: 0.98, height: 0.98 }, g);
    } else {
      el('circle', { cx: x + 0.5, cy: y + 0.5, r: 0.4, fill: seatDead ? 'var(--grey)' : (COLOR[owner] || 'var(--grey)'), stroke: '#0b1321', 'stroke-width': 0.05 }, g);
      el('text', { x: x + 0.5, y: y + 0.72, 'text-anchor': 'middle', fill: '#0b1321' }, g, GLYPH[type[0]] || '?');
    }
    el('title', {}, g, `${NAME[owner.toUpperCase()] || owner} ${PIECE[type[0]] || type} on ${sqName(f, r)}`);
  }
  return board;
}

// Numbered arrows for the steps of a line after step `from`, in the colour of the seat that would move.
function drawArrows(svg, steps, from, idPrefix) {
  const defs = el('defs', {}, svg);
  for (const [seat, c] of Object.entries(HEX)) {
    const m = el('marker', { id: idPrefix + seat, viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 3.2, markerHeight: 3.2, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0,0 L10,5 L0,10 z', fill: c }, m);
  }
  const center = sq => { const [f, r] = parseSq(sq); const [x, y] = toXY(f, r); return [x + 0.5, y + 0.5]; };
  for (let j = from + 1; j < steps.length; j++) {
    const st = steps[j];
    if (!st.frm || !st.to) continue;
    const [x1, y1] = center(st.frm), [x2, y2] = center(st.to);
    const len = Math.hypot(x2 - x1, y2 - y1), sx = x1 + (x2 - x1) * 0.28 / len, sy = y1 + (y2 - y1) * 0.28 / len;
    const ex = x2 - (x2 - x1) * 0.3 / len, ey = y2 - (y2 - y1) * 0.3 / len;
    const a = el('path', { d: `M${sx},${sy} L${ex},${ey}`, class: 'arrow draw', stroke: HEX[st.mover], 'marker-end': `url(#${idPrefix}${st.mover})`,
                           style: `animation-delay:${(j - from - 1) * 0.25}s; opacity:${Math.max(0.35, 0.9 - (j - from - 1) * 0.08)}` }, svg);
    el('title', {}, a, `${j}. ${NAME[st.mover]} ${st.tok} (expected, not played)`);
    el('text', { x: sx + (ex - sx) * 0.35, y: sy + (ey - sy) * 0.35 + 0.12, 'text-anchor': 'middle', class: 'arrownum', fill: HEX[st.mover] }, svg, String(j));
  }
}

function shownState() {
  if (viewPly === null || viewPly === snap.plies.length) return { fen4x: snap.fen4x, status: snap.status, last: snap.plies[snap.plies.length - 1], live: true };
  if (viewPly === 0) return { fen4x: snap.start_fen4x, status: null, last: null, live: false };
  const p = snap.plies[viewPly - 1];
  return { fen4x: p.fen4x, status: p.status, last: p, live: false };
}

function humanTurn() {
  return snap && snap.waiting_for === 'human' && !snap.error && viewPly === null;
}

function renderBoard() {
  const svg = $('board');
  const view = shownState();
  if (!view.fen4x) { svg.replaceChildren(); return; }
  const myTurn = humanTurn();
  const board = paintBoard(svg, view.fen4x, view.status, view.last, myTurn ? selected : null);
  if (!myTurn || pending) return;
  const side = snap.status.side.toLowerCase();
  const targets = new Map();
  if (selected) for (const m of snap.legal) if (m.frm === selected) {
    if (!targets.has(m.to)) targets.set(m.to, []);
    targets.get(m.to).push(m.tok);
  }
  for (let f = 0; f < 14; f++) for (let r = 0; r < 14; r++) {
    if (!valid(f, r)) continue;
    const code = board[13 - r][f], [x, y] = toXY(f, r), name = sqName(f, r);
    const tg = targets.get(name);
    if (tg) el('circle', code ? { cx: x + 0.5, cy: y + 0.5, r: 0.45, class: 'target-cap' } : { cx: x + 0.5, cy: y + 0.5, r: 0.15, class: 'target' }, svg);
    const ownPiece = code && code[0] === side && snap.legal.some(m => m.frm === name);
    if (ownPiece || tg) {
      const hit = el('rect', { x, y, width: 1, height: 1, fill: 'transparent', class: 'clickable', role: 'button', tabindex: 0,
                               'aria-label': (tg ? 'Move to ' : 'Select ') + name }, svg);
      const act = () => clickSquare(name, tg);
      hit.addEventListener('click', act);
      hit.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
    }
  }
}

function clickSquare(name, tokens) {
  if (tokens && selected) {
    if (tokens.length === 1) return sendMove(tokens[0]);
    // Several tokens for one square (a promotion choice): pick below the board, never over it.
    const box = $('promo');
    box.replaceChildren(document.createTextNode('Promote to: '));
    for (const t of tokens) {
      const b = document.createElement('button');
      b.textContent = t;
      b.onclick = () => { box.hidden = true; sendMove(t); };
      box.appendChild(b);
    }
    box.hidden = false;
    return;
  }
  selected = selected === name ? null : name;
  renderBoard();
}

async function sendMove(token) {
  if (pending) return;
  pending = true;
  selected = null;
  render();
  await post('/api/move', { token, seq: snap.seq });
  // The board changes only when the referee's snapshot arrives; a refusal shows in the banner.
}

function seatLabel(i) {
  const s = snap.seats[i];
  if (s.controller === 'human') return 'Human';
  if (s.controller === 'agent') return 'AI agent: ' + s.agent_cmd;
  return 'Engine: ' + (snap.presets[s.preset] || s.preset);
}

// A rotation is one turn for every seat still playing: Red, Blue, Yellow, Green. Move N = rotation N (chess.com style).
function rotations() {
  const rows = [];
  let cur = null, prev = 4;
  for (const p of snap.plies) {
    const idx = SEATS.indexOf(p.mover);
    if (!cur || idx <= prev) { cur = { n: rows.length + 1, cells: [null, null, null, null] }; rows.push(cur); }
    cur.cells[idx] = p;
    prev = idx;
  }
  return rows;
}
// The rotation number of every ply ("Yellow's move 2" = Yellow's cell in rotation 2).
function seatMoveNumbers() {
  const out = [];
  let n = 0, prev = 4;
  for (const p of snap.plies) {
    const idx = SEATS.indexOf(p.mover);
    if (n === 0 || idx <= prev) n++;
    out.push(n);
    prev = idx;
  }
  return out;
}

function renderScore() {
  const box = $('score');
  box.replaceChildren();
  const st = snap.status, last = snap.plies[snap.plies.length - 1];
  SEATS.forEach((seat, i) => {
    const row = document.createElement('div');
    const out = st.dead[i] || st.dkw[i];
    const toMove = st.side === seat && st.state === 'ongoing';
    row.className = 'seat' + (toMove ? ' tomove' : '') + (out ? ' out' : '');
    let status = st.dead[i] ? 'eliminated' : st.dkw[i] ? 'resigned, king walks' : toMove ? 'to move' : '';
    if (snap.thinking && snap.thinking.seat === seat) status = '<span class="thinking">thinking…</span>';
    const d = last ? last.delta[i] : 0;
    row.innerHTML = `<div class="swatch" style="background:${COLOR[seat.toLowerCase()]}"></div>
      <div><div class="name">${NAME[seat]}</div><div class="who"><span class="lbl" title="${esc(seatLabel(i))}">${esc(seatLabel(i))}</span><span class="st">${status}</span></div></div>
      <div><div class="pts">${st.points[i]}</div><div class="delta">${d ? (d > 0 ? '+' : '') + d + ' last move' : ''}</div></div>`;
    box.appendChild(row);
  });
}

function describe(p) {
  if (p.token === '—') return p.notes.join('; ');
  let t = p.token === 'R' ? 'resigns' : p.token;
  if (p.capture) t += ` takes ${NAME[p.capture.owner]} ${PIECE[p.capture.piece[0]] || p.capture.piece}`;
  return t;
}

function renderMoves() {
  const box = $('moves');
  const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
  if (!snap.plies.length) { box.innerHTML = '<p class="hint">No moves yet.</p>'; return; }
  const shown = viewPly === null ? snap.plies.length : viewPly;
  const t = document.createElement('table');
  t.className = 'movetable';
  t.innerHTML = `<thead><tr><th>#</th>${SEATS.map(s => `<th style="color:${HEX[s]}">${NAME[s]}</th>`).join('')}</tr></thead>`;
  const tb = document.createElement('tbody');
  for (const row of rotations()) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="n">${row.n}</td>`;
    row.cells.forEach((p, i) => {
      const td = document.createElement('td');
      if (!p) { td.className = 'empty'; td.textContent = '·'; tr.appendChild(td); return; }
      const gain = p.delta[i];
      td.className = 'mv' + (p.n === shown ? ' viewed' : '');
      const text = p.token === '—' ? 'retired' : p.token === 'R' ? 'resigns' : p.token;
      td.innerHTML = esc(text) + (p.capture ? `<span class="cap">×${GLYPH[p.capture.piece[0]] || ''}</span>` : '') +
        (gain ? `<sup class="${gain > 0 ? 'gain' : 'loss'}">${gain > 0 ? '+' : ''}${gain}</sup>` : '');
      td.title = `${NAME[p.mover]} move ${row.n}: ${describe(p)} (${p.by})${gain ? `, ${gain > 0 ? '+' : ''}${gain} points` : ''}. Click to see the position and what the experts weighed.`;
      td.tabIndex = 0;
      td.setAttribute('role', 'button');
      const act = () => { viewPly = p.n === snap.plies.length ? null : p.n; render(); };
      td.onclick = act;
      td.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } };
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
  t.appendChild(tb);
  box.replaceChildren(t);
  if (atBottom && viewPly === null) box.scrollTop = box.scrollHeight;
}

function renderPoints() {
  const box = $('pointslog');
  box.replaceChildren();
  let any = false;
  for (const p of snap.plies) {
    const changed = p.delta.some(d => d) || p.notes.length;
    if (!changed) continue;
    any = true;
    const parts = [];
    p.delta.forEach((d, i) => {
      if (!d) return;
      let why = 'rule points';
      if (SEATS[i] === p.mover && p.capture) why = `took ${NAME[p.capture.owner]}'s ${PIECE[p.capture.piece[0]] || p.capture.piece}`;
      parts.push(`<span class="${d > 0 ? 'gain' : 'loss'}">${NAME[SEATS[i]]} ${d > 0 ? '+' : ''}${d}</span> (${esc(why)})`);
    });
    const row = document.createElement('div');
    row.className = 'prow';
    // A retired seat has no move to show: say why it is out instead of leaving "Red :" with nothing after it.
    const what = p.token === '—' ? '(out: no legal move)' : esc(p.token);
    row.innerHTML = `<b>${p.n}.</b> ${NAME[p.mover]} ${what}: ${parts.join(', ')}${p.notes.length ? ' · ' + esc(p.notes.join('; ')) : ''}
      <span class="small">totals ${p.points.join(' / ')}</span>`;
    box.appendChild(row);
  }
  if (!any) box.innerHTML = '<p class="hint">No points scored yet.</p>';
}

// ---- expert windows: what each expert weighed for the decision at the viewed move ----
function wantedExperts() {
  const ply = viewPly === null ? snap.plies.length : viewPly;
  const nodes = Number($('xnodes').value);
  const history = snap.plies.slice(0, ply).map(p => p.token).join(' ');
  return { key: `pv-events-v1:${snap.game_id}:${ply}:${nodes}:${history}`, game_id: snap.game_id, ply, nodes };
}

function scheduleExperts() {
  const w = wantedExperts();
  if (xwant && xwant.key === w.key) return;
  xwant = w;
  clearTimeout(xtimer);
  for (const k of Object.keys(xsel)) { stopX(k); delete xsel[k]; }
  focusSq = null;
  if (w.ply === 0) { xview = null; renderExperts(); return; }
  if (xcache.has(w.key)) { xview = { key: w.key, data: xcache.get(w.key) }; renderExperts(); return; }
  renderExperts(true);
  // While the game runs live, wait for the latest move to settle before analysing it.
  const live = viewPly === null && !snap.paused && snap.waiting_for !== 'human';
  xtimer = setTimeout(() => fetchExperts(w), live ? 1500 : 150);
}

async function fetchExperts(w) {
  if (!xwant || xwant.key !== w.key) return;
  let data;
  try { data = await post('/api/experts', { ply: w.ply, nodes: w.nodes }); }
  catch { data = { error: 'The table server did not answer.' }; }
  if (!data.error) xcache.set(w.key, data);
  if (!xwant || xwant.key !== w.key) return;   // the user moved on: a stale reply is dropped, never shown
  xview = { key: w.key, data };
  renderExperts();
}

function renderExperts(loading) {
  const box = $('experts');
  if (!snap || !snap.plies.length || (xwant && xwant.ply === 0)) {
    $('expertstitle').textContent = 'Expert windows';
    $('expertsnote').textContent = 'Click any move in the Moves table to see what each expert weighed for that player\'s decision.';
    box.replaceChildren();
    return;
  }
  const ply = xwant ? xwant.ply : snap.plies.length;
  const p = snap.plies[ply - 1];
  const num = seatMoveNumbers()[ply - 1];
  $('expertstitle').innerHTML = `What the experts weighed for <span style="color:${HEX[p.mover]}">${NAME[p.mover]}</span>'s move ${num} <span class="hint">(${esc(p.token === '—' ? 'retired' : p.token)} was played)</span>`;
  if (loading || !xview || xview.key !== (xwant && xwant.key)) {
    $('expertsnote').textContent = `Analysing the position ${NAME[p.mover]} faced… (each expert searches it on its own)`;
    return;
  }
  const d = xview.data;
  if (d.error) { $('expertsnote').textContent = d.error; box.replaceChildren(); return; }
  if (d.note) { $('expertsnote').textContent = d.note; box.replaceChildren(); return; }
  $('expertsnote').innerHTML = `The main board shows what was decided: <b>${esc(d.played === 'R' ? 'resign' : d.played)}</b>, chosen by ${esc(d.by)}. ` +
    `Each window below is one expert's own search of the position ${NAME[p.mover]} faced before that move. ` +
    (focusSq ? `<b>Piece focus: ${esc(focusSq)}</b> <button id="clearfocus">Clear piece focus</button>`
             : `Click one of ${NAME[p.mover]}'s pieces on any expert board to see what every expert considered for that piece.`);
  if ($('clearfocus')) $('clearfocus').onclick = () => { focusSq = null; renderExperts(); };
  box.replaceChildren();
  const base = ply === 1 ? snap.start_fen4x : snap.plies[ply - 2].fen4x;
  const baseStatus = ply === 1 ? null : snap.plies[ply - 2].status;
  for (const x of d.experts) {
    const win = document.createElement('div');
    win.className = 'xwin';
    win.style.borderTop = `3px solid ${HEX[p.mover]}`;
    if (x.error) {
      win.innerHTML = `<h3>${esc(x.label)}</h3><div class="meta">${esc(x.error)}</div>`;
      box.appendChild(win);
      continue;
    }
    const inf = x.info || {};
    const rows = [...x.rows].sort((a, b) => b.score - a.score);
    let verdict = x.pick === d.played
      ? `<span class="same">Its pick ${esc(x.pick)} is the move that was played.</span>`
      : `<span class="diff">Its pick ${esc(x.pick)} differs from the move played (${esc(d.played)}).</span>`;
    if (focusSq) {
      const mine = rows.map((r, k) => [r, k]).filter(([r]) => r.frm === focusSq);
      verdict += mine.length
        ? `<br><span class="focusnote">Moves of the ${esc(focusSq)} piece it considered: ${mine.map(([r, k]) => `${esc(r.tok)} (#${k + 1})`).join(', ')}.</span>`
        : `<br><span class="focusnote">None of its candidates move the ${esc(focusSq)} piece; its own choice stands.</span>`;
    }
    if (rows.length && rows[0].tok !== x.pick) {
      const at = rows.findIndex(r => r.tok === x.pick);
      verdict += `<br><span class="muted">Why its pick is ${at >= 0 ? 'number ' + (at + 1) : 'not'} in the menu: the menu is its last finished depth${inf.depth ? ' (' + esc(inf.depth) + ')' : ''}. ` +
        `The engine can keep a move it found in a deeper search it started but did not finish, and rows after the first can be bounds rather than exact scores.</span>`;
    }
    if (x.raised) {                                   // 24 Dec 2026: Paranoid experts get more positions so that every player still in has a move in their line
      const fmt = n => Number(n).toLocaleString('en-US'), short = inf.depth && parseInt(inf.depth, 10) < x.raised.live;
      verdict += `<br><span class="muted">Given ${fmt(x.raised.to)} positions instead of ${fmt(x.raised.from)}: this expert's search branches much more, so it searched again ` +
        (short ? `but even then it did not reach every player still in.</span>` : `until every player still in had a move in its line.</span>`);
    }
    win.innerHTML = `<h3>${esc(x.label)}</h3>
      <div class="meta">${inf.depth ? `completed depth <b>${esc(inf.depth)}</b> of 12 · ` : ''}${inf.nodes ? esc(inf.nodes) + ' nodes · ' : ''}${esc(inf.ms ?? '?')} ms${inf.adversary ? ' · main opponent ' + (NAME[inf.adversary] || (inf.adversary.startsWith('all') ? 'all opponents together' : esc(inf.adversary))) : ''}</div>
      <div class="verdict">${verdict}</div>
      <svg class="xboard" viewBox="-0.7 -0.2 14.9 14.9" role="img" aria-label="${esc(x.label)} board"></svg>
      <div class="xsteps"><button data-a="prev" aria-label="Previous step">◀</button><button data-a="play">Play line</button><button data-a="next" aria-label="Next step">▶</button><span data-a="label"></span></div>
      <div class="xmenu" role="listbox" aria-label="${esc(x.label)} candidate moves"></div>
      <div class="xtrace"><button data-a="trace">Open its search tree in the Observer</button> <span class="small" data-a="tracemsg"></span></div>`;
    const menu = win.querySelector('.xmenu');
    rows.forEach((r, k) => {
      const b = document.createElement('button');
      b.className = 'xrow' + (focusSq && r.frm === focusSq ? ' focus' : '');
      b.dataset.tok = r.tok;
      b.setAttribute('role', 'option');
      b.innerHTML = `<span class="rank">${k + 1}</span><span class="mv">${esc(r.tok)}${r.tok === x.pick ? '<span class="badge pick">pick</span>' : ''}${r.tok === d.played ? '<span class="badge played">played</span>' : ''}</span>
        <span class="sc">${r.score.toFixed(2)}</span><span class="ln" title="${esc(r.line.join(' '))}">${esc(r.line.slice(1).map(t => t === 'retire' ? '[retirement]' : t).join(' ') || '—')}${r.replay?.status === 'invalid' ? ' · replay stops' : r.replay?.status !== 'complete' ? ' · replay unverified' : ''}</span>`;
      b.onclick = () => selectRow(x.key, win, r, ply, base, baseStatus, false, d.root_key, d.game_id);
      menu.appendChild(b);
    });
    if (!rows.length) menu.innerHTML = '<p class="hint" style="padding:6px 8px">No completed search depth, so no candidate table.</p>';
    const tb = win.querySelector('[data-a=trace]');
    if (tb) tb.onclick = async () => {
      const msg = win.querySelector('[data-a=tracemsg]');
      tb.disabled = true; msg.textContent = 'Recording this search…';
      const r = await post('/api/trace', { ply, expert: x.key, nodes: Number($('xnodes').value) });
      tb.disabled = false;
      if (r.error) { msg.textContent = r.error; return; }
      msg.textContent = `Recorded depth ${r.depth}${r.matches_window ? '' : ` (note: the recording differs from this window in ${r.differs.join(', ')})`}.`;
      window.open(r.url, '_blank', 'noopener');
    };
    win.querySelectorAll('.xsteps [data-a]').forEach(btn => {
      if (btn.dataset.a === 'prev') btn.onclick = () => { stopX(x.key); stepX(x.key, win, -1); };
      if (btn.dataset.a === 'next') btn.onclick = () => { stopX(x.key); stepX(x.key, win, 1); };
      if (btn.dataset.a === 'play') btn.onclick = () => playX(x.key, win);
    });
    box.appendChild(win);
    win.dataset.mover = p.mover;
    win._rows = rows;
    paintBoard(win.querySelector('.xboard'), base, baseStatus, null, null);
    const first = rows.find(r => r.tok === x.pick) || rows[0];
    if (first) selectRow(x.key, win, first, ply, base, baseStatus, true, d.root_key, d.game_id);
  }
}

async function selectRow(key, win, row, ply, base, baseStatus, quiet, rootKey, gameId) {
  stopX(key);
  const request = xrequests[key] = (xrequests[key] || 0) + 1;
  win.querySelectorAll('.xrow').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tok === row.tok)));
  const want = xwant && xwant.key;
  let r;
  try { r = await post('/api/preview', { ply, pv: row.line, root_key: rootKey, game_id: gameId }); }
  catch { r = { error: 'The line preview did not answer. Select the candidate to try again.' }; }
  if (!xwant || xwant.key !== want || xrequests[key] !== request || !win.isConnected) return;
  if (!r.error && r.root_key !== rootKey) r = { error: 'This preview belongs to a different position. Select the candidate again.' };
  const steps = r.steps && r.steps.length ? r.steps : [{ fen4x: base, status: baseStatus }];
  const warnings = [];
  if (r.error) warnings.push(r.error);
  if (r.stopped) warnings.push(r.stopped);
  if (row.replay?.status === 'invalid') {
    const f = row.replay.failure;
    warnings.push(`Recorded move ${f.source_move_index}${f.token ? ` (${f.token})` : ''}: ${f.reason}`);
  } else if (row.replay?.status !== 'complete') warnings.push('The saved continuation has not been verified for replay.');
  if (r.preview_truncated) warnings.push(`Showing the first ${r.preview_limit} of ${r.requested_events} recorded steps.`);
  xsel[key] = { row, steps, i: 0, stopped: warnings.join(' · '), timer: null };
  drawX(key, win);
  if (!quiet && !r.error) playX(key, win);
}

function drawX(key, win) {
  const st = xsel[key];
  if (!st) return;
  const svg = win.querySelector('.xboard');
  const cur = st.steps[st.i];
  paintBoard(svg, cur.fen4x, cur.status, st.i ? cur : null, st.i === 0 ? focusSq : null);
  if (st.i === 0 && focusSq) {
    // Linked piece focus: this expert's own candidate first moves for the focused piece, as numbered dashed arrows.
    const steps = [{}].concat((win._rows || []).filter(r => r.frm === focusSq).map(r => ({ frm: r.frm, to: r.to, tok: r.tok, mover: win.dataset.mover })));
    drawArrows(svg, steps, 0, 'xf' + key.replace(/[^a-z]/g, '') + '-');
  } else {
    drawArrows(svg, st.steps, st.i, 'xa' + key.replace(/[^a-z]/g, '') + '-');
  }
  if (st.i === 0) addFocusTargets(svg, cur.fen4x, win.dataset.mover);
  const n = st.steps.length - 1;
  const retirements = st.steps.slice(1).filter(step => step.kind === 'retire').length;
  const action = cur.kind === 'retire' ? `${NAME[cur.mover]} retired — no legal moves` : `${NAME[cur.mover]} ${cur.tok}`;
  win.querySelector('[data-a=label]').textContent = st.i === 0
    ? `${st.row.tok}: ${n - retirements} recorded move${n - retirements === 1 ? '' : 's'}${retirements ? ` + ${retirements} retirement${retirements === 1 ? '' : 's'}` : ''}; replay under current board rules${st.stopped ? ' · ' + st.stopped : ''}`
    : `step ${st.i} of ${n}: ${action} (reported, not played)${st.stopped ? ' · ' + st.stopped : ''}`;
  win.querySelector('[data-a=play]').textContent = st.timer ? 'Stop' : 'Play line';
}
// Clicking one of the mover's pieces on any expert board focuses that piece in every expert window.
function addFocusTargets(svg, fen4x, mover) {
  const board = boardFrom(fen4x);
  for (let f = 0; f < 14; f++) for (let r = 0; r < 14; r++) {
    const code = valid(f, r) && board[13 - r][f];
    if (!code || code[0] !== mover.toLowerCase()) continue;
    const [x, y] = toXY(f, r), name = sqName(f, r);
    const hit = el('rect', { x, y, width: 1, height: 1, fill: 'transparent', class: 'clickable', role: 'button', tabindex: 0,
                             'aria-label': `Focus the piece on ${name} in every expert window` }, svg);
    const act = () => { focusSq = focusSq === name ? null : name; renderExperts(); };
    hit.addEventListener('click', act);
    hit.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
  }
}
function stepX(key, win, d) {
  const st = xsel[key];
  if (!st) return;
  st.i = Math.max(0, Math.min(st.steps.length - 1, st.i + d));
  drawX(key, win);
}
function stopX(key) { const st = xsel[key]; if (st && st.timer) { clearInterval(st.timer); st.timer = null; } }
function playX(key, win) {
  const st = xsel[key];
  if (!st) return;
  if (st.timer) { stopX(key); drawX(key, win); return; }
  if (st.i >= st.steps.length - 1) st.i = 0;
  st.timer = setInterval(() => {
    if (st.i >= st.steps.length - 1) { stopX(key); drawX(key, win); return; }
    stepX(key, win, 1);
  }, 1100);
  drawX(key, win);
}

function renderSeats(force) {
  const form = $('seatform');
  if (!force && form.contains(document.activeElement)) return;   // do not rebuild the form while it is being edited
  form.replaceChildren();
  const presetOpts = Object.entries(snap.presets).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  seatDraft.forEach((s, i) => {
    const d = document.createElement('div');
    d.className = 'seatcfg';
    d.innerHTML = `<b style="color:${COLOR[SEATS[i].toLowerCase()]}">${NAME[SEATS[i]]}</b>
      <select data-k="controller" aria-label="${NAME[SEATS[i]]} is played by"><option value="human">Human</option><option value="engine">Engine</option></select>
      <span></span><select data-k="preset" aria-label="${NAME[SEATS[i]]} engine settings">${presetOpts}</select>
      <span></span><div class="agentrow"><input type="text" data-k="agent_cmd" aria-label="${NAME[SEATS[i]]} agent command"><input type="number" min="5" max="3600" data-k="agent_timeout" aria-label="Agent time limit in seconds" title="Time limit, seconds">
        ${snap.agent_found[i] ? '' : '<span class="small" style="grid-column:1/3;color:var(--warn)">This command is not found on this PC (after applying).</span>'}</div>`;
    for (const inp of d.querySelectorAll('[data-k]')) {
      inp.value = s[inp.dataset.k];
      inp.onchange = () => { s[inp.dataset.k] = inp.type === 'number' ? Number(inp.value) : inp.value; renderSeatsVisibility(d, s); markDraft(); };
    }
    renderSeatsVisibility(d, s);
    form.appendChild(d);
  });
  const presets = document.createElement('div');
  presets.className = 'apply';
  presets.innerHTML = `<button type="button" data-p="R">I play Red</button> <button type="button" data-p="watch">Engines only (watch)</button> <button type="button" data-p="all">Humans everywhere</button>
    <div style="margin-top:8px"><button type="button" class="primary" id="applyseats">Apply seat settings</button> <button type="button" id="resetseats">Discard changes</button></div>`;
  presets.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => {
    seatDraft.forEach((s, i) => { s.controller = b.dataset.p === 'watch' ? 'engine' : b.dataset.p === 'all' ? 'human' : (i === 0 ? 'human' : 'engine'); });
    renderSeats(true);
    await post('/api/seats', { seats: seatDraft });   // a preset is a whole choice, so it applies at once (24 Dec 2026: "Engines only" waited for Apply and the game never started)
  });
  form.appendChild(presets);
  $('applyseats').onclick = async () => { await post('/api/seats', { seats: seatDraft }); };
  $('resetseats').onclick = () => { seatDraft = JSON.parse(JSON.stringify(snap.seats)); renderSeats(true); };
  markDraft();
  $('binaries').textContent = 'Engine binaries: ' + Object.entries(snap.binaries).map(([k, v]) => `${k} ${v.slice(0, 12)}…`).join(', ') +
    ` · position checks passed: ${snap.desync_checks}`;
}
function markDraft() {
  // Unapplied edits are flagged so the form never looks like the live seating when it is not.
  const changed = JSON.stringify(seatDraft) !== JSON.stringify(snap.seats);
  $('applyseats').textContent = changed ? 'Apply seat settings (not applied yet)' : 'Seat settings applied';
  $('applyseats').disabled = !changed;
  $('resetseats').disabled = !changed;
}
function renderSeatsVisibility(d, s) {
  d.querySelector('[data-k=preset]').style.display = s.controller === 'engine' ? '' : 'none';
  d.querySelector('.agentrow').style.display = s.controller === 'agent' ? '' : 'none';
}

let bannerDismissed = null;   // a floating notice or warning that was tapped away stays away until its text changes
function showBanner(text, kind) {
  const b = $('banner');
  b.hidden = !text || ((kind === 'notice' || kind === 'warn') && text === bannerDismissed);
  b.textContent = text || '';
  b.className = 'banner' + (kind ? ' ' + kind : '');
}

function renderState() {
  const st = snap.status;
  let text;
  const over = st.state !== 'ongoing' || snap.waiting_for === null && !snap.error;
  if (snap.error) text = '<b>Stopped.</b> See the message below.';
  else if (over) text = `<b>Game over</b> (${st.state === 'draw' ? 'draw' : 'one player left or no moves'}). Points: ${SEATS.map((s, i) => NAME[s] + ' ' + st.points[i]).join(', ')}`;
  else if (snap.thinking) text = `<b>${NAME[snap.thinking.seat]}</b> is choosing a move (${esc(snap.thinking.label)})${snap.paused ? ' · <b>pausing after this move</b>' : ''}`;
  else if (snap.waiting_for === 'human') text = `<b>${NAME[st.side]}</b> to move: your turn${humanTurn() ? '' : ' (return to the live game to move)'}`;
  else if (snap.paused) text = `<b>Paused.</b> ${NAME[st.side]} is next.`;
  else text = `${NAME[st.side]} to move`;
  $('state').innerHTML = '<span>' + text + '</span>';   // one flex item, so the text wraps and centres in its two lines
  $('state').title = $('state').textContent;
  const runBtn = $('run');
  runBtn.disabled = over || !!snap.error;
  runBtn.textContent = snap.paused ? (snap.plies.length ? 'Resume' : 'Start') : 'Pause';
  runBtn.className = snap.paused ? 'primary' : '';
  $('step').disabled = over || !!snap.error || !snap.paused || snap.waiting_for === 'human';
  $('newgame').disabled = false;
  if (snap.error) showBanner(snap.error);
  else if (snap.rejection && Date.now() / 1000 - snap.rejection.at < 20) showBanner(snap.rejection.why, 'warn');
  else if (snap.notice) showBanner(snap.notice, 'notice');
  else showBanner('');
}

function renderTimeline() {
  const n = snap.plies.length, shown = viewPly === null ? n : viewPly;
  const s = $('slider');
  s.max = n;
  s.value = shown;
  const v = $('viewing');
  const nums = seatMoveNumbers();
  const label = shown ? `${NAME[snap.plies[shown - 1].mover]}'s move ${nums[shown - 1]}` : 'the start';
  v.textContent = viewPly === null ? `Live game · after ${label}` : `Viewing after ${label} · the live game is unchanged`;
  v.title = v.textContent;
  v.className = viewPly === null ? '' : 'past';
  const canRewind = viewPly !== null && viewPly < n && !snap.thinking && (snap.paused || snap.waiting_for === 'human' || snap.waiting_for === null);
  $('takeback').disabled = !canRewind;
}

function render() {
  if (!snap) return;
  if (document.activeElement !== $('delay')) $('delay').value = String(snap.move_delay);
  renderState();
  renderBoard();
  renderScore();
  renderTimeline();
  scheduleExperts();
  if (tab === 'moves') renderMoves();
  if (tab === 'points') renderPoints();
  if (tab === 'seats') { renderSeats(); if ($('applyseats')) markDraft(); }
}

// ---- controls ----
$('banner').onclick = () => {
  const b = $('banner');
  if (b.classList.contains('notice') || b.classList.contains('warn')) { bannerDismissed = b.textContent; b.hidden = true; }
};
// Seat edits not applied yet go in before the game moves on: Start, one step or a new game after choosing seats means "with these seats".
const seatsPending = () => !!(seatDraft && snap && JSON.stringify(seatDraft) !== JSON.stringify(snap.seats));
const applyPendingSeats = async () => { if (seatsPending()) await post('/api/seats', { seats: seatDraft }); };
$('run').onclick = async () => { const resume = snap.paused; if (resume) await applyPendingSeats(); post(resume ? '/api/resume' : '/api/pause'); };
$('step').onclick = async () => { await applyPendingSeats(); post('/api/step'); };
$('newgame').onclick = async () => {
  if (snap.plies.length && !confirm('Start a new game? The current game ends; seat settings are kept.')) return;
  await applyPendingSeats();
  post('/api/newgame');
};
$('report').onclick = async () => {
  const text = await (await fetch('/api/report', { cache: 'no-store' })).text();
  try { await navigator.clipboard.writeText(text); showBanner('Report copied to the clipboard.', 'notice'); }
  catch { window.open('/api/report', '_blank'); }
};
const go = n => { const max = snap.plies.length; viewPly = n >= max ? null : Math.max(0, n); selected = null; render(); };
$('first').onclick = () => go(0);
$('prev').onclick = () => go((viewPly ?? snap.plies.length) - 1);
$('next').onclick = () => go((viewPly ?? snap.plies.length) + 1);
$('live').onclick = () => go(snap.plies.length);
$('slider').oninput = e => go(Number(e.target.value));
$('xnodes').onchange = () => { xwant = null; scheduleExperts(); };
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
  if (e.key === 'ArrowLeft') $('prev').click();
  if (e.key === 'ArrowRight') $('next').click();
});
$('takeback').onclick = async () => {
  if (!confirm(`Rewind the real game to after move ${viewPly}? Later moves are discarded.`)) return;
  await post('/api/takeback', { ply: viewPly, seq: snap.seq });
  viewPly = null;
};
$('flag').onclick = () => { $('flagbox').hidden = false; $('flagresult').textContent = ''; $('flagnote').focus(); };
$('flagcancel').onclick = () => { $('flagbox').hidden = true; };
$('flagsave').onclick = async () => {
  const r = await post('/api/flag', { ply: viewPly ?? snap.plies.length, note: $('flagnote').value });
  $('flagresult').textContent = r.saved ? 'Saved: ' + r.saved : 'Not saved: ' + (r.error || 'unknown error');
  if (r.saved) $('flagnote').value = '';
};
document.querySelectorAll('.tabs [data-tab]').forEach(b => b.onclick = () => {
  tab = b.dataset.tab;
  document.querySelectorAll('.tabs [data-tab]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
  for (const t of ['moves', 'points', 'seats']) $('tab-' + t).hidden = t !== tab;
  if (tab === 'seats' && snap) seatDraft = JSON.parse(JSON.stringify(snap.seats));
  render();
});
$('viewfrom').value = viewFrom;
$('viewfrom').onchange = e => { viewFrom = e.target.value; store.set('hornet2-table-view', viewFrom); renderBoard(); xwant = null; scheduleExperts(); };
$('delay').onchange = e => post('/api/delay', { seconds: Number(e.target.value) });
$('quit').onclick = async () => {
  if (!confirm('Stop the table server? The engines are closed and this page stops updating.')) return;
  await post('/api/shutdown');
};
setInterval(() => { if (snap && snap.thinking) renderState(); }, 1000);
poll();
