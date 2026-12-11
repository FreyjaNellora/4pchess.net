// Board drawing and move input for the two-player variants page.
// This file is part of the 4pchess.net variants page, offered under GPL-3.0.

export const FILES = 'abcdefghijklmnop';
const SQ = '[a-p](?:1[0-6]|[1-9])';
const UCI_RE = new RegExp('^(?:([A-Za-z+]{1,2})@|(' + SQ + '))(' + SQ + ')(.*)$');

/** Split a UCI move into its parts: drop letter or from-square, to-square, suffix. */
export function parseUci(m) {
  const x = UCI_RE.exec(m || '');
  if (!x) return null;
  return { drop: x[1] || null, from: x[2] || null, to: x[3], suffix: x[4] || '' };
}

export function sqName(f, r) { return FILES[f] + (r + 1); }
export function sqXY(sq) { return [FILES.indexOf(sq[0]), parseInt(sq.slice(1), 10) - 1]; }
export function opposite(c) { return c === 'w' ? 'b' : 'w'; }

/** Read the piece placement and pockets of a FEN. Returns { pieces: Map(square -> piece), pockets }. */
export function parseFen(fen, width, height) {
  const field = String(fen).trim().split(/\s+/)[0];
  let placement = field;
  let pocketStr = null;
  const br = /^([^[]*)\[([^\]]*)\]$/.exec(field);
  if (br) { placement = br[1]; pocketStr = br[2] === '-' ? '' : br[2]; }
  let rows = placement.split('/');
  if (rows.length > height) {
    pocketStr = (pocketStr || '') + rows.slice(height).join('');
    rows = rows.slice(0, height);
  }
  const pieces = new Map();
  rows.forEach((row, i) => {
    const r = height - 1 - i;
    let f = 0;
    let promoted = false;
    for (let j = 0; j < row.length; j++) {
      const ch = row[j];
      if (ch >= '0' && ch <= '9') {
        let n = ch;
        while (j + 1 < row.length && row[j + 1] >= '0' && row[j + 1] <= '9') n += row[++j];
        f += parseInt(n, 10);
        promoted = false;
        continue;
      }
      if (ch === '+') { promoted = true; continue; }
      if (ch === '~') {
        const last = pieces.get(sqName(f - 1, r));
        if (last) last.promoted = true;
        continue;
      }
      if (!/[A-Za-z]/.test(ch)) continue;
      const color = ch === ch.toUpperCase() ? 'w' : 'b';
      pieces.set(sqName(f, r), { role: ch.toLowerCase(), color, promoted });
      promoted = false;
      f++;
    }
  });
  let pockets = null;
  if (pocketStr !== null) {
    pockets = { w: {}, b: {} };
    for (const ch of pocketStr) {
      if (!/[A-Za-z]/.test(ch)) continue;
      const c = ch === ch.toUpperCase() ? 'w' : 'b';
      const k = ch.toLowerCase();
      pockets[c][k] = (pockets[c][k] || 0) + 1;
    }
  }
  return { pieces, pockets };
}

/** Board size (files, ranks) of a FEN. */
export function fenSize(fen) {
  const field = String(fen).trim().split(/\s+/)[0].replace(/\[.*\]$/, '');
  const rows = field.split('/');
  let width = 0;
  for (const row of rows) {
    let f = 0;
    for (let j = 0; j < row.length; j++) {
      const ch = row[j];
      if (ch >= '0' && ch <= '9') {
        let n = ch;
        while (j + 1 < row.length && row[j + 1] >= '0' && row[j + 1] <= '9') n += row[++j];
        f += parseInt(n, 10);
      } else if (/[A-Za-z]/.test(ch)) f++;
    }
    width = Math.max(width, f);
  }
  return { width, height: rows.length };
}

// ---- Piece glyphs -------------------------------------------------------

const VS = '︎'; // ask for the text (not emoji) form of the glyph
const SOLID = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const HOLLOW = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' };
// Capablanca's archbishop (a) and chancellor (c) are drawn as two small glyphs.
const COMPOUND = { a: ['b', 'n'], c: ['r', 'n'] };
// Makruk: met (m) drawn as a queen shape, khon (s) as a bishop shape; see the piece key.
const MAKRUK = { k: 'k', m: 'q', s: 'b', n: 'n', r: 'r', p: 'p' };

const XIANGQI = {
  w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
  b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' },
};
const JANGGI = {
  w: { k: '楚', a: '士', b: '象', n: '馬', r: '車', c: '包', p: '卒' },
  b: { k: '漢', a: '士', b: '象', n: '馬', r: '車', c: '包', p: '兵' },
};
const SHOGI = { k: '玉', r: '飛', b: '角', g: '金', s: '銀', n: '桂', l: '香', p: '歩' };
const SHOGI_PRO = { r: '龍', b: '馬', s: '全', n: '圭', l: '杏', p: 'と' };

function westernGlyph(role, color) {
  if (!SOLID[role]) return `<span class="lt">${role.toUpperCase()}</span>`;
  if (color === 'w') return `<i class="f">${SOLID[role]}${VS}</i><i class="o">${HOLLOW[role]}${VS}</i>`;
  return `<i class="f">${SOLID[role]}${VS}</i>`;
}

/** HTML for one piece. style: chess | makruk | xiangqi | janggi | shogi. */
export function pieceHtml(style, pc, flip) {
  const { role, color, promoted } = pc;
  const data = `data-role="${promoted ? '+' : ''}${role}" data-color="${color}"`;
  if (style === 'xiangqi' || style === 'janggi') {
    const set = style === 'xiangqi' ? XIANGQI : JANGGI;
    const ch = set[color][role] || role.toUpperCase();
    const size = style === 'janggi' ? (role === 'k' ? ' big' : (role === 'p' || role === 'a') ? ' small' : '') : '';
    return `<span class="pc disc ${style} ${color}${size}" ${data}><span>${ch}</span></span>`;
  }
  if (style === 'shogi') {
    let ch;
    if (role === 'k') ch = color === 'w' ? '玉' : '王';
    else if (promoted && SHOGI_PRO[role]) ch = SHOGI_PRO[role];
    else ch = SHOGI[role] || role.toUpperCase();
    return `<span class="pc shogi ${color}${promoted ? ' pro' : ''}${flip ? ' flip' : ''}" ${data}><span>${ch}</span></span>`;
  }
  if (style === 'makruk') {
    const r = MAKRUK[role] || role;
    return `<span class="pc wt ${color}${promoted ? ' pro' : ''}" ${data}>${westernGlyph(r, color)}</span>`;
  }
  if (COMPOUND[role]) {
    const [x, y] = COMPOUND[role];
    return `<span class="pc wt cmp ${color}" ${data}><span>${westernGlyph(x, color)}</span><span>${westernGlyph(y, color)}</span></span>`;
  }
  return `<span class="pc wt ${color}" ${data}>${westernGlyph(role, color)}</span>`;
}

// ---- Board view ---------------------------------------------------------


export class BoardView {
  constructor(el, opts = {}) {
    this.el = el;
    this.onMove = opts.onMove || (() => {});
    el.classList.add('bv');
    el.innerHTML =
      '<div class="pocket top" hidden></div>' +
      '<div class="bframe"><svg class="blines" aria-hidden="true"></svg>' +
      '<div class="bgrid"></div>' +
      '<svg class="barrow" aria-hidden="true"></svg>' +
      '<div class="bmodal" hidden></div></div>' +
      '<div class="pocket bottom" hidden></div>';
    this.frame = el.querySelector('.bframe');
    this.grid = el.querySelector('.bgrid');
    this.lines = el.querySelector('.blines');
    this.arrowSvg = el.querySelector('.barrow');
    this.modal = el.querySelector('.bmodal');
    this.pTop = el.querySelector('.pocket.top');
    this.pBottom = el.querySelector('.pocket.bottom');
    this.cfg = { width: 8, height: 8, style: 'chess', look: 'checker', orientation: 'w', pocketRoles: null };
    this.state = { pieces: new Map(), pockets: null, lastMove: null, check: [], movable: null, legal: [], arrow: null };
    this.dests = new Map();
    this.sel = null;
    this.drag = null;
    this.modalOpen = false;
    this.grid.addEventListener('pointerdown', e => this._down(e, 'board'));
    this.pTop.addEventListener('pointerdown', e => this._down(e, 'pocket'));
    this.pBottom.addEventListener('pointerdown', e => this._down(e, 'pocket'));
    this._mv = e => this._dragMove(e);
    this._up = e => this._dragEnd(e);
    this.grid.addEventListener('contextmenu', e => e.preventDefault());
    if (window.ResizeObserver) new ResizeObserver(() => this._resize()).observe(this.frame);
    window.addEventListener('resize', () => this._resize());
    this._build();
  }

  configure(cfg) {
    Object.assign(this.cfg, cfg);
    this.sel = null;
    this._build();
  }

  get orientation() { return this.cfg.orientation; }

  setOrientation(o) {
    if (o === this.cfg.orientation) return;
    this.cfg.orientation = o;
    this._build();
  }

  flip() { this.setOrientation(opposite(this.cfg.orientation)); }

  set(state) {
    Object.assign(this.state, state);
    this._computeDests();
    if (this.sel && !this.dests.has(this.sel)) this.sel = null;
    this._render();
  }

  /** Show a choice (e.g. promotion) over the board. Resolves to the chosen value or null. */
  choose(title, options) {
    return new Promise(resolve => {
      const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      this.modal.innerHTML =
        `<div class="box" role="dialog" aria-modal="true" aria-label="${esc(title)}"><p>${esc(title)}</p><div class="opts">` +
        options.map((o, i) => `<button type="button" data-i="${i}" aria-label="${esc(o.label)}"><span class="g">${o.html}</span><span class="t">${esc(o.label)}</span></button>`).join('') +
        '</div><button type="button" class="cancel">Cancel</button></div>';
      this.modal.hidden = false;
      this.modalOpen = true;
      const done = v => {
        this.modal.hidden = true;
        this.modal.innerHTML = '';
        this.modal.onclick = null;
        this.modal.onkeydown = null;
        this.modalOpen = false;
        resolve(v);
      };
      this.modal.onclick = e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.classList.contains('cancel')) done(null);
        else done(options[+b.dataset.i].value);
      };
      this.modal.onkeydown = e => { if (e.key === 'Escape') done(null); };
      const first = this.modal.querySelector('.opts button');
      if (first) first.focus();
    });
  }

  // ---- internals ----

  _toDisplay(f, r) {
    const { width, height, orientation } = this.cfg;
    return orientation === 'w' ? [f, height - 1 - r] : [width - 1 - f, r];
  }

  _build() {
    const { width, height, look } = this.cfg;
    this.el.style.setProperty('--files', width);
    this.el.style.setProperty('--ranks', height);
    this.el.dataset.look = look;
    this.el.classList.toggle('has-pockets', !!this.cfg.pocketRoles);
    this.el.dataset.style = this.cfg.style;
    this.grid.innerHTML = '';
    this.cells = [];
    const frag = document.createDocumentFragment();
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        let f, r;
        if (this.cfg.orientation === 'w') { f = col; r = height - 1 - row; } else { f = width - 1 - col; r = row; }
        const cell = document.createElement('div');
        const sq = sqName(f, r);
        cell.dataset.sq = sq;
        cell._base = 'sq ' + ((f + r) % 2 === 0 ? 'd' : 'l');
        let coord = '';
        if (row === height - 1) coord += `<span class="cf">${FILES[f]}</span>`;
        if (col === 0) coord += `<span class="cr">${r + 1}</span>`;
        cell._coord = coord;
        cell._html = null;
        frag.appendChild(cell);
        this.cells.push(cell);
      }
    }
    this.grid.appendChild(frag);
    this._drawLines();
    this._resize();
    this._render();
  }

  _drawLines() {
    const { width: W, height: H, look } = this.cfg;
    const svg = this.lines;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    let d = '';
    let extra = '';
    if (look === 'grid') {
      for (let x = 0; x <= W; x++) d += `M${x} 0V${H}`;
      for (let y = 0; y <= H; y++) d += `M0 ${y}H${W}`;
      if (this.cfg.style === 'shogi' && W === 9 && H === 9) {
        for (const [x, y] of [[3, 3], [6, 3], [3, 6], [6, 6]]) extra += `<circle cx="${x}" cy="${y}" r="0.07" class="dot"/>`;
      }
    } else if (look === 'xiangqi' || look === 'janggi') {
      const river = look === 'xiangqi' && H === 10;
      for (let y = 0; y < H; y++) d += `M0.5 ${y + 0.5}H${W - 0.5}`;
      for (let x = 0; x < W; x++) {
        if (river && x > 0 && x < W - 1) d += `M${x + 0.5} 0.5V4.5M${x + 0.5} 5.5V${H - 0.5}`;
        else d += `M${x + 0.5} 0.5V${H - 0.5}`;
      }
      if (W === 9 && H === 10) {
        d += 'M3.5 0.5L5.5 2.5M5.5 0.5L3.5 2.5M3.5 7.5L5.5 9.5M5.5 7.5L3.5 9.5';
      }
      d += `M0.5 0.5H${W - 0.5}V${H - 0.5}H0.5Z`;
    }
    svg.innerHTML = d ? `<path d="${d}" class="ln" vector-effect="non-scaling-stroke"/>${extra}` : '';
  }

  _resize() {
    const w = this.frame.clientWidth;
    if (!w) return;
    this.el.style.setProperty('--cell', (w / this.cfg.width).toFixed(2) + 'px');
  }

  _computeDests() {
    this.dests = new Map();
    this.passMoves = [];
    if (!this.state.movable) return;
    for (const m of this.state.legal) {
      const u = parseUci(m);
      if (!u) continue;
      if (!u.drop && u.from === u.to) { this.passMoves.push(m); continue; }
      const orig = u.drop ? u.drop.toUpperCase() + '@' : u.from;
      if (!this.dests.has(orig)) this.dests.set(orig, new Map());
      const d = this.dests.get(orig);
      if (!d.has(u.to)) d.set(u.to, []);
      d.get(u.to).push(m);
    }
  }

  _render() {
    const { pieces, lastMove, check } = this.state;
    const selDests = this.sel ? this.dests.get(this.sel) : null;
    const orient = this.cfg.orientation;
    for (const cell of this.cells) {
      const sq = cell.dataset.sq;
      const pc = pieces.get(sq);
      let cls = cell._base;
      if (lastMove && lastMove.includes(sq)) cls += ' last';
      if (this.sel === sq) cls += ' sel';
      if (selDests && selDests.has(sq)) cls += pc ? ' dest cap' : ' dest';
      if (check && check.includes(sq)) cls += ' check';
      if (this.dests.has(sq)) cls += ' movable';
      if (this.drag && this.drag.started && this.drag.key === sq) cls += ' lifted';
      if (cell.className !== cls) cell.className = cls;
      const html = (pc ? pieceHtml(this.cfg.style, pc, this.cfg.style === 'shogi' && pc.color !== orient) : '') + cell._coord;
      if (cell._html !== html) { cell.innerHTML = html; cell._html = html; }
    }
    this._renderPockets();
    this._renderArrow();
  }

  _renderPockets() {
    const roles = this.cfg.pocketRoles;
    const orient = this.cfg.orientation;
    const pairs = [[this.pTop, opposite(orient)], [this.pBottom, orient]];
    for (const [el, color] of pairs) {
      if (!roles) { el.hidden = true; el.innerHTML = ''; el._html = ''; continue; }
      el.hidden = false;
      const counts = (this.state.pockets && this.state.pockets[color]) || {};
      const html = roles.map(r => {
        const n = counts[r] || 0;
        const key = r.toUpperCase() + '@';
        const usable = this.state.movable === color && this.dests.has(key);
        const cls = 'pk' + (n ? '' : ' empty') + (usable ? ' movable' : '') + (this.sel === key && this.state.movable === color ? ' sel' : '');
        const flip = this.cfg.style === 'shogi' && color !== orient;
        return `<div class="${cls}" data-key="${key}" data-color="${color}" title="${n} in hand">${pieceHtml(this.cfg.style, { role: r, color, promoted: false }, flip)}<b>${n}</b></div>`;
      }).join('');
      if (el._html !== html) { el.innerHTML = html; el._html = html; }
      el.setAttribute('aria-label', (color === 'w' ? 'First player' : 'Second player') + ' pieces in hand');
    }
  }

  _renderArrow() {
    const a = this.state.arrow;
    const { width: W, height: H } = this.cfg;
    const svg = this.arrowSvg;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (!a) { svg.innerHTML = ''; return; }
    const [tf, tr] = sqXY(a.to);
    const [tx, ty] = this._toDisplay(tf, tr);
    const cx2 = tx + 0.5, cy2 = ty + 0.5;
    if (!a.from || a.from === a.to) {
      svg.innerHTML = `<circle cx="${cx2}" cy="${cy2}" r="0.42" class="ring"/>`;
      return;
    }
    const [ff, fr] = sqXY(a.from);
    const [fx, fy] = this._toDisplay(ff, fr);
    const cx1 = fx + 0.5, cy1 = fy + 0.5;
    const dx = cx2 - cx1, dy = cy2 - cy1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const head = 0.32;
    const ex = cx2 - ux * head, ey = cy2 - uy * head;
    const px = -uy, py = ux;
    const hw = 0.22;
    const tip = `${cx2.toFixed(3)},${cy2.toFixed(3)}`;
    const l = `${(ex + px * hw).toFixed(3)},${(ey + py * hw).toFixed(3)}`;
    const r = `${(ex - px * hw).toFixed(3)},${(ey - py * hw).toFixed(3)}`;
    svg.innerHTML = `<line x1="${cx1}" y1="${cy1}" x2="${ex.toFixed(3)}" y2="${ey.toFixed(3)}" class="shaft"/><polygon points="${tip} ${l} ${r}" class="head"/>`;
  }

  _keyAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const cell = el && el.closest && el.closest('.bgrid .sq');
    return cell && this.grid.contains(cell) ? cell.dataset.sq : null;
  }

  _down(e, where) {
    if (e.button !== undefined && e.button !== 0) return;
    if (this.modalOpen) return;
    let key = null;
    if (where === 'board') {
      const cell = e.target.closest('.sq');
      key = cell ? cell.dataset.sq : null;
    } else {
      const pk = e.target.closest('.pk');
      if (pk && pk.dataset.color === this.state.movable) key = pk.dataset.key;
    }
    if (!key) return;
    // A click on a destination of the selected piece makes the move.
    if (where === 'board' && this.sel && this.dests.get(this.sel)?.has(key)) {
      e.preventDefault();
      const from = this.sel;
      this._finish(from, key);
      return;
    }
    if (this.dests.has(key)) {
      e.preventDefault();
      const wasSelected = this.sel === key;
      this.sel = key;
      this.drag = { key, x0: e.clientX, y0: e.clientY, started: false, wasSelected, ghost: null };
      document.addEventListener('pointermove', this._mv);
      document.addEventListener('pointerup', this._up);
      document.addEventListener('pointercancel', this._up);
      this._render();
      return;
    }
    if (this.sel) { this.sel = null; this._render(); }
  }

  _dragMove(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      d.started = true;
      const g = document.createElement('div');
      g.className = 'bv-ghost';
      g.dataset.style = this.cfg.style;
      g.style.setProperty('--cell', getComputedStyle(this.el).getPropertyValue('--cell'));
      let pc = null;
      if (d.key.endsWith('@')) pc = { role: d.key[0].toLowerCase(), color: this.state.movable, promoted: false };
      else pc = this.state.pieces.get(d.key);
      g.innerHTML = pc ? pieceHtml(this.cfg.style, pc, this.cfg.style === 'shogi' && pc.color !== this.cfg.orientation) : '';
      this.el.appendChild(g);
      d.ghost = g;
      this._render();
    }
    e.preventDefault();
    d.ghost.style.left = e.clientX + 'px';
    d.ghost.style.top = e.clientY + 'px';
    const over = this._keyAt(e.clientX, e.clientY);
    if (over !== d.over) {
      if (d.overEl) d.overEl.classList.remove('hover');
      d.over = over;
      d.overEl = over ? this.grid.querySelector(`[data-sq="${over}"]`) : null;
      if (d.overEl && this.dests.get(d.key)?.has(over)) d.overEl.classList.add('hover');
    }
  }

  _dragEnd(e) {
    const d = this.drag;
    document.removeEventListener('pointermove', this._mv);
    document.removeEventListener('pointerup', this._up);
    document.removeEventListener('pointercancel', this._up);
    this.drag = null;
    if (!d) return;
    if (d.ghost) d.ghost.remove();
    if (d.overEl) d.overEl.classList.remove('hover');
    if (d.started) {
      const target = e.type === 'pointercancel' ? null : this._keyAt(e.clientX, e.clientY);
      if (target && this.dests.get(d.key)?.has(target)) { this._finish(d.key, target); return; }
      if (target !== d.key) this.sel = null;
      this._render();
      return;
    }
    // A plain click on an already selected piece deselects it.
    if (d.wasSelected) { this.sel = null; this._render(); }
  }

  _finish(orig, dest) {
    const moves = (this.dests.get(orig)?.get(dest) || []).slice();
    this.sel = null;
    this._render();
    if (moves.length) this.onMove(moves);
  }
}
