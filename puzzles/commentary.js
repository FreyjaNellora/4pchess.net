/* 4pchess.net chess puzzles: plain-language comments on a puzzle line.
 * Offered under the GNU General Public License, version 3 (GPL-3.0).
 * Source: https://github.com/FreyjaNellora/4pchess.net
 *
 * commentLine(fen, moves) returns one short comment per move, written
 * from the moves themselves: what each move takes, whether it checks,
 * forks, pins, skewers or uncovers an attack, whether a piece is given up
 * and why (read from the solver's next move), why a mate is mate (which
 * escape squares are blocked or covered), and what the line wins.
 * moves[0] is the opponent's last move before the puzzle; the solver's
 * and the opponent's moves then alternate.
 */
import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js";

const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NM = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const PL = { p: "pawns", n: "knights", b: "bishops", r: "rooks", q: "queens", k: "kings" };
const WORD = ["", "a", "two", "three", "four", "five", "six", "seven", "eight"];
const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];

const side = (c) => (c === "w" ? "White" : "Black");
const other = (c) => (c === "w" ? "b" : "w");
const xy = (s) => [s.charCodeAt(0) - 97, +s[1] - 1];
const sq = (x, y) => String.fromCharCode(97 + x) + (y + 1);
const val = (t) => (t.type === "k" ? 100 : V[t.type]);
const the = (t) => `the ${NM[t.type]} on ${t.square}`;
const list = (a) => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const cap = (s) => s.replace(/^(\S+: )(\w)/, (m, a, b) => a + b.toUpperCase());

function play(ch, uci) {
  const from = uci.slice(0, 2), to = uci.slice(2, 4), promotion = uci[4];
  try { return ch.move({ from, to, promotion }); } catch (e) {
    const p = ch.get(from);
    if (p && p.type === "k" && from[1] === to[1]) {
      const alt = to[0] === "h" ? "g" + to[1] : to[0] === "a" ? "c" + to[1] : null;
      if (alt) return ch.move({ from, to: alt });
    }
    throw e;
  }
}
function pieces(ch, color) {
  const out = [];
  for (const row of ch.board()) for (const t of row) if (t && (!color || t.color === color)) out.push(t);
  return out;
}
const material = (ch, c) => pieces(ch, c).reduce((s, t) => s + V[t.type], 0);
const kingSq = (ch, c) => ch.findPiece({ type: "k", color: c })[0];
/* Opposing pieces attacked by the piece on a square. */
function attackedBy(ch, from) {
  const p = ch.get(from);
  if (!p) return [];
  return pieces(ch, other(p.color)).filter((t) => ch.attackers(t.square, p.color).includes(from));
}
/* For a long-range piece: the first two pieces along each line. */
function rays(ch, from) {
  const p = ch.get(from);
  const dirs = p && DIRS[p.type];
  if (!dirs) return [];
  const out = [];
  for (const [dx, dy] of dirs) {
    let [x, y] = xy(from);
    const hits = [];
    for (;;) {
      x += dx; y += dy;
      if (x < 0 || x > 7 || y < 0 || y > 7) break;
      const t = ch.get(sq(x, y));
      if (t) { hits.push({ ...t, square: sq(x, y) }); if (hits.length === 2) break; }
    }
    if (hits.length === 2) out.push(hits);
  }
  return out;
}
function summ(types) {
  const out = [];
  for (const t of ["q", "r", "b", "n", "p"]) {
    const n = types.filter((x) => x === t).length;
    if (n) out.push(n === 1 ? `a ${NM[t]}` : `${WORD[n] || n} ${PL[t]}`);
  }
  return list(out);
}

/* What a move does, read from the positions before and after it. */
function facts(before, mv, after) {
  const me = mv.color, them = other(me), f = {};
  f.capture = mv.captured || null;
  f.ep = mv.flags.includes("e");
  f.castle = mv.flags.includes("k") ? "kingside" : mv.flags.includes("q") ? "queenside" : null;
  f.promotion = mv.promotion || null;
  f.check = after.inCheck();
  f.mate = after.isCheckmate();
  if (f.capture && !f.ep) f.unguarded = before.attackers(mv.to, them).length === 0;
  if (f.check) {
    const checkers = after.attackers(kingSq(after, them), me);
    f.double = checkers.length > 1;
    f.discovered = !checkers.includes(mv.to);
    f.checker = checkers.length ? { ...after.get(checkers[0]), square: checkers[0] } : null;
  }
  const moved = f.promotion || mv.piece;
  if (!f.mate) {
    const targets = attackedBy(after, mv.to).filter((t) => t.type === "k" ||
      (val(t) >= 3 && (val(t) > V[moved] || after.attackers(t.square, them).length === 0)));
    if (targets.length >= 2) f.fork = targets;
    for (const [a, b] of rays(after, mv.to)) {
      if (a.color !== them || b.color !== them || a.type === "p" || b.type === "p") continue;
      if (val(b) > val(a) && a.type !== "k") f.pin = [a, b];
      else if (val(a) > val(b) && b.type !== "k" && (a.type === "k" || val(a) >= 5)) f.skewer = [a, b];
    }
    if (!f.check) {
      for (const p of pieces(after, me)) {
        if (p.square === mv.to || !DIRS[p.type]) continue;
        const was = new Set(attackedBy(before, p.square).map((t) => t.square));
        const hit = attackedBy(after, p.square).find((t) => t.type !== "k" && val(t) >= 3 && !was.has(t.square));
        if (hit) { f.uncovered = [p, hit]; break; }
      }
    }
    const atk = after.attackers(mv.to, them);
    const def = after.attackers(mv.to, me).filter((s) => s !== mv.to);
    const cheapest = atk.length ? Math.min(...atk.map((s) => val(after.get(s)))) : 99;
    if (atk.length && (def.length === 0 || cheapest < V[moved]) && V[moved] > (f.capture ? V[f.capture] : 0)) f.offer = moved;
  }
  f.quiet = !f.capture && !f.check && !f.promotion && !f.castle;
  f.nearPromo = mv.piece === "p" && !f.promotion && !f.mate &&
    ((mv.to[1] === "7" && me === "w") || (mv.to[1] === "2" && me === "b"));
  return f;
}

function verb(mv, f) {
  if (f.castle) return `castles ${f.castle}`;
  if (f.promotion) {
    return `${mv.captured ? "the pawn takes on " + mv.to : "the pawn reaches " + mv.to} and promotes to a ${NM[f.promotion]}` +
      (f.promotion !== "q" ? " instead of a queen" : "");
  }
  if (f.ep) return `the pawn takes the pawn on ${mv.to[0]}${mv.from[1]} en passant, landing on ${mv.to}`;
  if (mv.captured) return `the ${NM[mv.piece]} takes the ${NM[mv.captured]} on ${mv.to}`;
  if (f.nearPromo) return `the pawn goes to ${mv.to}, one step from promoting`;
  return `the ${NM[mv.piece]} goes to ${mv.to}`;
}

/* Why the king is mated: which squares its own pieces block and which are covered. */
function mateNote(ch, f) {
  const c = ch.turn(), k = kingSq(ch, c), [x, y] = xy(k), own = [], covered = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (!dx && !dy) continue;
    const a = x + dx, b = y + dy;
    if (a < 0 || a > 7 || b < 0 || b > 7) continue;
    const s = sq(a, b), t = ch.get(s);
    if (t && t.color === c) own.push({ ...t, square: s }); else covered.push(s);
  }
  let txt = f.double ? "Double check and checkmate: two pieces give check at once, and the king"
    : f.discovered && f.checker ? `Discovered checkmate: the check comes from ${the(f.checker)}, and the king`
    : "Checkmate: the king";
  txt += ` on ${k} has nowhere to go`;
  if (own.length) {
    const kinds = [...new Set(own.map((t) => t.type))], one = own.length === 1;
    txt += `. Its own ${one ? NM[own[0].type] : kinds.length === 1 ? PL[kinds[0]] : "pieces"} on ` +
      `${list(own.map((t) => t.square))} ${one ? "blocks" : "block"} it`;
    if (covered.length) txt += `, and ${list(covered)} ${covered.length > 1 ? "are" : "is"} covered`;
  } else if (covered.length) {
    txt += `: ${list(covered)} ${covered.length > 1 ? "are all" : "is"} covered`;
  }
  return txt + ".";
}

/* One comment per move; returns null if the line cannot be played. */
export function commentLine(fen, moves) {
  let ch, setup;
  try { ch = new Chess(fen); setup = play(ch, moves[0]); } catch (e) { return null; }
  const solver = ch.turn();
  const notes = [`${side(setup.color)} has just played ${setup.san}. ${side(solver)} to move.`];
  const mvs = [], fs = [], legalBefore = [], legalAfter = [], checkedBefore = [];
  try {
    for (let i = 1; i < moves.length; i++) {
      const before = new Chess(ch.fen());
      legalBefore.push(before.moves().length);
      checkedBefore.push(before.inCheck());
      const mv = play(ch, moves[i]);
      mvs.push(mv);
      fs.push(facts(before, mv, ch));
      legalAfter.push(ch.moves().length);
      fs[fs.length - 1].mateText = ch.isCheckmate() ? mateNote(ch, fs[fs.length - 1]) : "";
    }
  } catch (e) { return null; }
  const endsInMate = fs.length && fs[fs.length - 1].mate;
  const exchangeAt = new Set();

  mvs.forEach((mv, j) => {
    const f = fs[j];
    let s;
    if (mv.color === solver) {
      s = `${mv.san}: ${verb(mv, f)}`;
      const parts = [];
      if (!f.mate) {
        if (f.double) parts.push(", double check: two pieces give check at once");
        else if (f.discovered && f.checker) parts.push(`, discovered check from ${the(f.checker)}`);
        else if (f.check) parts.push(" with check");
        if (f.pin) parts.push(`, pinning ${the(f.pin[0])} to ${the(f.pin[1])} behind it`);
        if (f.skewer) parts.push(`, skewering ${the(f.skewer[0])} with ${the(f.skewer[1])} behind it`);
        if (f.uncovered) parts.push(`, uncovering an attack by ${the(f.uncovered[0])} on ${the(f.uncovered[1])}`);
        if (f.fork) parts.push(`${parts.length ? ", and" : ","} attacks ${list(f.fork.map(the))} at once: a fork`);
      }
      s += parts.join("") + ".";
      if (j === 0 && f.unguarded && !f.mate && V[f.capture] >= 3) s += ` The ${NM[f.capture]} on ${mv.to} was not guarded.`;

      // Why: read from the solver's next move.
      const reply = mvs[j + 1], next = mvs[j + 2], fn = fs[j + 2];
      const goal = !next ? null : fn.mate ? `mate on ${next.to}` : next.captured ? `win the ${NM[next.captured]} on ${next.to}`
        : fn.promotion ? `promote on ${next.to}` : null;
      const nextPiece = next ? `the ${NM[next.piece]}` : "";
      let why = "";
      if (f.offer && next && reply && reply.captured && reply.to === mv.to && next.captured && next.to === mv.to && !fn.mate &&
          (mv.captured ? V[mv.captured] : 0) + V[reply.piece] - V[mv.promotion || mv.piece] >= 0) {
        why = ` If ${side(reply.color)} takes back, ${next.san} takes back again and comes out ahead.`;
        exchangeAt.add(j);
      } else if (f.offer) {
        why = f.offer === "q" ? " The queen can be taken: it is a queen sacrifice." : ` The ${NM[f.offer]} can be taken: it is offered on purpose.`;
        if (goal) why += ` The ${NM[f.offer]} gives itself up so that ${nextPiece} can ${goal}.`;
      } else if (mv.captured && reply && reply.captured && reply.to === mv.to && next &&
                 ((fn.mate && reply.piece === "k") || next.to === mv.to)) {
        why = ` This draws the ${NM[reply.piece]} to ${mv.to}, and then ${next.san} ${fn.mate ? "is mate" : "wins the " + NM[next.captured]}.`;
      } else if (!mv.captured && !f.promotion && !f.mate && goal && (!endsInMate || fn.mate)) {
        why = ` This prepares ${next.san}, to ${goal}.`;
      }
      if (f.quiet && !f.nearPromo && !f.fork && !f.pin && !f.skewer && !f.uncovered && !f.offer && !f.mate) {
        s += " A quiet move: no check and no capture.";
        if (legalAfter[j] <= 3) s += ` ${side(other(solver))} now has only ${legalAfter[j] === 1 ? "one legal move" : legalAfter[j] + " legal moves"}.`;
      }
      s += why;
      if (f.mate) s += " " + f.mateText;
    } else {
      s = `${mv.san}: `;
      const prev = mvs[j - 1];
      const tookIt = prev && mv.captured && mv.to === prev.to;
      if (legalBefore[j] === 1) s += "the only legal move: ";
      if (tookIt) s += `${side(mv.color)} takes the ${NM[mv.captured]} on ${mv.to}${fs[j - 1].offer && !exchangeAt.has(j - 1) ? ", accepting the offer" : ""}`;
      else if (checkedBefore[j] && mv.piece === "k") s += `the king steps to ${mv.to}`;
      else if (checkedBefore[j] && mv.captured) s += `${side(mv.color)} takes the checking ${NM[mv.captured]}`;
      else if (checkedBefore[j]) s += `${side(mv.color)} blocks the check with the ${NM[mv.piece]} on ${mv.to}`;
      else s += verb(mv, f);
      if (f.check && !f.mate) s += " with check";
      s += ".";
      if (f.mate) s += " " + f.mateText;
    }
    notes.push(cap(s));
  });

  // What the line wins, counting the opponent's capture just before the puzzle.
  const last = mvs[mvs.length - 1], fl = fs[fs.length - 1];
  if (last && last.color === solver && !fl.mate) {
    const i = notes.length - 1;
    if (last.promotion) notes[i] += ` ${side(solver)} now has a new ${NM[last.promotion]}.`;
    else if (!mvs.some((m) => m.color !== solver && m.promotion)) {
      const won = [], lost = setup.captured ? [setup.captured] : [];
      for (const m of mvs) if (m.captured) (m.color === solver ? won : lost).push(m.captured);
      for (const t of lost.slice()) { const k = won.indexOf(t); if (k >= 0) { won.splice(k, 1); lost.splice(lost.indexOf(t), 1); } }
      const net = won.reduce((s, t) => s + V[t], 0) - lost.reduce((s, t) => s + V[t], 0);
      if (net > 0 && won.length) notes[i] += ` ${side(solver)} has won ${summ(won)}${lost.length ? " for " + summ(lost) : ""}.`;
    }
  }
  return notes;
}
