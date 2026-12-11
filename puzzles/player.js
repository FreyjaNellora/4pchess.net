/* 4pchess.net chess puzzles: the board and the play of one puzzle.
 * Offered under the GNU General Public License, version 3 (GPL-3.0).
 * Source: https://github.com/FreyjaNellora/4pchess.net
 *
 * Board: chessground (GPL-3.0-or-later). Rules: chess.js (BSD-2-Clause).
 *
 * A puzzle starts one move before the solver's turn: the opponent's last
 * move is played on the board first. Events go to opts.onEvent(type, detail):
 *   ready   the solver is to move for the first time
 *   wrong   a wrong move was made ({ san, first })
 *   failed  (no-retry modes) the wrong move ended the puzzle
 *   solved  the last move was found ({ failed, hinted })
 *   shown   "Show solution" finished playing the line
 */
import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js";
import { Chessground } from "https://cdn.jsdelivr.net/npm/chessground@9.2.1/dist/chessground.min.js";

const PROMOTION_PIECES = [
  ["q", "queen", "Queen"], ["n", "knight", "Knight"], ["r", "rook", "Rook"], ["b", "bishop", "Bishop"],
];
const PIECE_NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

export const colorName = (c) => (c === "white" ? "White" : "Black");

/* SAN moves from a PGN movetext. */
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

/* "36. Qxf7+ Kh6 37. Qg5+" from a starting FEN and SAN moves. */
export function formatLine(fen, sans) {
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

/* hooks: say(text, tone), onBoardChange(fen) */
export function createPlayer(boardEl, promoEl, hooks) {
  const say = hooks.say;
  const P = {
    token: 0,
    phase: "idle",      // idle | intro | solve | wait | over | auto | done
    data: null,
    puzzle: null,       // { id, rating, themes, solution }
    chess: null,
    solverColor: "white",
    step: 0,
    lastMove: undefined,
    startFen: "",
    sans: [],
    failed: false,
    hinted: false,
  };
  let opts = {};

  const cg = Chessground(boardEl, {
    fen: "8/8/8/8/8/8/8/8",
    orientation: "white",
    coordinates: true,
    disableContextMenu: true,
    autoCastle: true,
    highlight: { lastMove: true, check: true },
    animation: { enabled: true, duration: 200 },
    movable: { free: false, color: undefined, showDests: true, events: { after: onBoardMove } },
    premovable: { enabled: false },
    draggable: { enabled: true, showGhost: true },
    drawable: { enabled: true, visible: true },
  });

  const emit = (type, detail) => { if (opts.onEvent) opts.onEvent(type, detail || {}); };
  function later(ms, fn) {
    const token = P.token;
    setTimeout(() => { if (token === P.token) fn(); }, ms);
  }
  const turnColor = () => (P.chess && P.chess.turn() === "b" ? "black" : "white");

  function legalDests(chess) {
    const dests = new Map();
    for (const m of chess.moves({ verbose: true })) {
      const list = dests.get(m.from);
      if (list) list.push(m.to); else dests.set(m.from, [m.to]);
    }
    return dests;
  }

  /* Put the board in line with P.chess. Shapes stay unless given. */
  function sync(o = {}) {
    if (!P.chess) return;
    const fen = P.chess.fen();
    const canMove = P.phase === "solve" && turnColor() === P.solverColor;
    cg.set({
      fen,
      turnColor: turnColor(),
      check: P.chess.inCheck(),
      lastMove: P.lastMove,
      movable: { color: canMove ? P.solverColor : undefined, dests: canMove ? legalDests(P.chess) : new Map() },
    });
    if (o.shapes) cg.setAutoShapes(o.shapes);
    if (hooks.onBoardChange) hooks.onBoardChange(fen);
  }

  function playUci(uci) {
    const m = resolveUci(P.chess, uci);
    if (!m) return null;
    const done = P.chess.move({ from: m.from, to: m.to, promotion: m.promotion });
    P.lastMove = [done.from, done.to];
    return done;
  }

  /* Stops any puzzle in play and freezes the board. */
  function stop() {
    P.token += 1;
    P.phase = "idle";
    closePromotion(null);
    boardEl.classList.remove("wrong-flash");
    cg.set({ movable: { color: undefined, dests: new Map() } });
    cg.setAutoShapes([]);
  }

  /* Sets up a puzzle from an API answer. Returns false if it cannot be used.
   * o: { retry, introMs, replyMs, wrongMs, stepMs, onEvent } */
  function load(data, o) {
    stop();
    opts = Object.assign({ retry: true, introMs: 700, replyMs: 550, wrongMs: 900, stepMs: 900 }, o || {});
    try {
      const p = data && data.puzzle;
      if (!p || !data.game) return false;
      const built = buildStart(data.game, p);
      const solution = Array.isArray(p.solution) ? p.solution.filter((u) => typeof u === "string") : [];
      if (!built || solution.length === 0) return false;

      const opponentToMove = built.lastSan !== null;
      const solverTurn = opponentToMove ? (built.chess.turn() === "w" ? "b" : "w") : built.chess.turn();

      // Check that the whole solution can be played, and keep it in SAN.
      const check = new Chess(built.chess.fen());
      if (opponentToMove) check.move(built.lastSan);
      const startFen = check.fen();
      const sans = [];
      for (const uci of solution) {
        const m = resolveUci(check, uci);
        if (!m) return false;
        check.move({ from: m.from, to: m.to, promotion: m.promotion });
        sans.push(m.san);
      }

      P.data = data;
      P.puzzle = {
        id: String(p.id),
        rating: Number.isFinite(p.rating) ? p.rating : NaN,
        themes: Array.isArray(p.themes) ? p.themes.map(String) : [],
        solution,
      };
      P.chess = built.chess;
      P.lastMove = built.prevLast;
      P.solverColor = solverTurn === "w" ? "white" : "black";
      P.step = 0;
      P.startFen = startFen;
      P.sans = sans;
      P.failed = false;
      P.hinted = false;

      cg.set({ orientation: P.solverColor });
      if (opponentToMove) {
        P.phase = "intro";
        sync({ shapes: [] });
        say(`${colorName(P.solverColor === "white" ? "black" : "white")} is about to move…`);
        later(opts.introMs, () => {
          const m = P.chess.move(built.lastSan);
          P.lastMove = [m.from, m.to];
          begin(`Your opponent played ${m.san}. Find the best move for ${colorName(P.solverColor)}.`);
        });
      } else {
        begin(`Find the best move for ${colorName(P.solverColor)}.`);
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function begin(message) {
    P.phase = "solve";
    sync({ shapes: [] });
    say(message);
    emit("ready");
  }

  /* A move made on the board (click or drag). */
  function onBoardMove(orig, dest) {
    if (P.phase !== "solve") { sync(); return; }
    const piece = P.chess.get(orig);
    if (piece && piece.type === "p" && (dest[1] === "8" || dest[1] === "1")) {
      cg.set({ movable: { color: undefined } });
      askPromotion(P.solverColor, (letter) => {
        if (letter) tryMove(orig, dest, letter);
        else sync();
      });
      return;
    }
    tryMove(orig, dest);
  }

  function tryMove(from, to, promotion) {
    if (P.phase !== "solve") { sync(); return; }
    const expected = resolveUci(P.chess, P.puzzle.solution[P.step]);
    let played;
    try { played = P.chess.move({ from, to, promotion }); } catch (e) { sync(); return; }
    if (!expected) { P.chess.undo(); sync(); return; }

    // Any checkmate counts, as on Lichess; otherwise the move must match.
    const correct = played.san === expected.san || P.chess.isCheckmate();
    if (correct) {
      P.lastMove = [played.from, played.to];
      P.step += 1;
      if (P.chess.isCheckmate() || P.step >= P.puzzle.solution.length) {
        if (played.san !== expected.san) P.sans.splice(P.step - 1, P.sans.length, played.san);
        P.phase = "done";
        sync({ shapes: [] });
        emit("solved", { failed: P.failed, hinted: P.hinted });
        return;
      }
      P.phase = "wait";
      sync({ shapes: [] });
      say("Good move. Keep going.", "good");
      later(opts.replyMs, opponentReply);
      return;
    }

    // Wrong: show it briefly, mark it, then take it back.
    const before = P.lastMove;
    const first = !P.failed;
    P.failed = true;
    P.phase = "wait";
    P.lastMove = [played.from, played.to];
    sync({ shapes: [{ orig: played.from, dest: played.to, brush: "red" }, { orig: played.to, brush: "red" }] });
    boardEl.classList.add("wrong-flash");
    P.chess.undo();
    P.lastMove = before;
    if (opts.retry) say(`${played.san} is not the move. Try again, or press Show solution.`, "bad");
    else say(`${played.san} is not the move.`, "bad");
    emit("wrong", { san: played.san, first });
    later(opts.wrongMs, () => {
      boardEl.classList.remove("wrong-flash");
      P.phase = opts.retry ? "solve" : "over";
      sync({ shapes: [] });
      if (!opts.retry) emit("failed", { san: played.san });
      else emit("retry");
    });
  }

  function opponentReply() {
    const m = playUci(P.puzzle.solution[P.step]);
    if (!m) { P.phase = "done"; sync(); emit("solved", { failed: P.failed, hinted: P.hinted }); return; }
    P.step += 1;
    if (P.step >= P.puzzle.solution.length) {
      P.phase = "done"; sync(); emit("solved", { failed: P.failed, hinted: P.hinted }); return;
    }
    P.phase = "solve";
    sync();
    say(`Your opponent answered ${m.san}. Your move.`);
    emit("turn");
  }

  function hint() {
    if (P.phase !== "solve") return false;
    const m = resolveUci(P.chess, P.puzzle.solution[P.step]);
    if (!m) return false;
    P.hinted = true;
    cg.setAutoShapes([{ orig: m.from, brush: "green" }]);
    say(`Hint: move the ${PIECE_NAMES[m.piece] || "piece"} on ${m.from}.`);
    return true;
  }

  /* Plays the rest of the solution on the board. */
  function showSolution() {
    if (P.phase !== "solve" && P.phase !== "over") return false;
    P.failed = true;
    P.phase = "auto";
    cg.setAutoShapes([]);
    say("Here is the solution…");
    const stepOnce = () => {
      if (P.step >= P.puzzle.solution.length) { P.phase = "done"; sync(); emit("shown"); return; }
      const m = playUci(P.puzzle.solution[P.step]);
      if (!m) { P.phase = "done"; sync(); emit("shown"); return; }
      P.step += 1;
      sync({ shapes: [] });
      say(`Solution: ${formatLine(P.startFen, P.sans.slice(0, P.step))}`);
      later(opts.stepMs, stepOnce);
    };
    later(250, stepOnce);
    return true;
  }

  /* A move typed as SAN (Nf3) or UCI (g1f3). Returns an error message or "". */
  function playTyped(text) {
    if (P.phase !== "solve") {
      return P.phase === "done" ? "This puzzle is finished." : "Wait for your turn.";
    }
    const t = String(text).trim();
    const bad = `"${t}" is not a legal move here. Try a move like Nf3 or g1f3.`;
    if (!t) return bad;
    let mv = null;
    const uci = /^([a-h][1-8])\s*[-x]?\s*([a-h][1-8])\s*=?\s*([qrbnQRBN])?$/.exec(t);
    if (uci) {
      let promotion = uci[3] ? uci[3].toLowerCase() : undefined;
      const piece = P.chess.get(uci[1]);
      if (!promotion && piece && piece.type === "p" && (uci[2][1] === "8" || uci[2][1] === "1")) promotion = "q";
      mv = { from: uci[1], to: uci[2], promotion };
    } else {
      try { const m = new Chess(P.chess.fen()).move(t); mv = { from: m.from, to: m.to, promotion: m.promotion }; } catch (e) { mv = null; }
    }
    if (!mv) return bad;
    try { new Chess(P.chess.fen()).move(mv); } catch (e) { return bad; }
    tryMove(mv.from, mv.to, mv.promotion);
    return "";
  }

  /* ---- promotion chooser ---- */
  let promoDone = null;
  let promoKeyHandler = null;
  let promoReturnFocus = null;

  function askPromotion(color, done) {
    closePromotion(null);
    promoDone = done;
    promoReturnFocus = document.activeElement;
    promoEl.textContent = "";
    const title = document.createElement("p");
    title.className = "promo-title";
    title.textContent = "Promote to:";
    promoEl.append(title);
    for (const [letter, role, label] of PROMOTION_PIECES) {
      const b = document.createElement("button");
      b.type = "button";
      b.title = label;
      b.setAttribute("aria-label", label);
      const pc = document.createElement("piece");
      pc.className = `${role} ${color}`;
      b.append(pc);
      b.addEventListener("click", (e) => { e.stopPropagation(); closePromotion(letter); });
      promoEl.append(b);
    }
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "promo-cancel";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", (e) => { e.stopPropagation(); closePromotion(null); });
    promoEl.append(cancel);
    promoEl.hidden = false;
    promoKeyHandler = (e) => { if (e.key === "Escape") closePromotion(null); };
    document.addEventListener("keydown", promoKeyHandler);
    promoEl.querySelector("button").focus({ preventScroll: true });
  }

  function closePromotion(letter) {
    if (!promoDone) return;
    const done = promoDone;
    promoDone = null;
    promoEl.hidden = true;
    promoEl.textContent = "";
    document.removeEventListener("keydown", promoKeyHandler);
    const back = promoReturnFocus;
    promoReturnFocus = null;
    if (back && back !== document.body && document.contains(back)) back.focus({ preventScroll: true });
    done(letter);
  }
  promoEl.addEventListener("click", (e) => { if (e.target === promoEl) closePromotion(null); });

  return {
    load, stop, hint, showSolution, playTyped,
    flip: () => cg.toggleOrientation(),
    fen: () => (P.chess ? P.chess.fen() : ""),
    get phase() { return P.phase; },
    get puzzle() { return P.puzzle; },
    get data() { return P.data; },
    get solverColor() { return P.solverColor; },
    get line() { return P.puzzle ? formatLine(P.startFen, P.sans) : ""; },
    get failed() { return P.failed; },
    get hinted() { return P.hinted; },
  };
}
