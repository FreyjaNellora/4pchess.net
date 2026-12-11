/* 4pchess.net chess puzzles: the page and its modes.
 *
 * Modes: Puzzles (by theme or opening, with a local rating estimate),
 * Daily, Rush (3 minutes, 5 minutes, Survival), Streak, and My stats.
 * Every puzzle comes from the Lichess.org puzzle database (CC0) through
 * Lichess's public API (see api.js for how requests are kept gentle).
 *
 * Privacy: no cookies, no analytics. Stats, best scores and choices are
 * kept in this browser's localStorage only (see store.js).
 *
 * This file is offered under the GNU General Public License, version 3
 * (GPL-3.0). Source: https://github.com/FreyjaNellora/4pchess.net
 */
import { THEME_GROUPS, THEMES, OPENINGS } from "./data.js";
import * as api from "./api.js";
import * as store from "./store.js";
import { createPlayer, colorName } from "./player.js";

window.puzzlesStarted = true;

const TRAINING_URL = "https://lichess.org/training/";
const DIFFICULTIES = ["easiest", "easier", "normal", "harder", "hardest"];
const MODES = ["classic", "daily", "rush", "streak", "stats"];
const OPENING_NAME = new Map(OPENINGS.map((o) => [o[0], o[1]]));
const PREFETCH_DELAY_MS = 3000;
const AUTO_NEXT_MS = 2000;

/* Rush clocks, and the difficulty ladder shared by Rush and Streak:
 * one batch request per step, sorted by rating, the last step repeating. */
const RUSH = {
  rush3: { label: "3 minutes", ms: 3 * 60 * 1000 },
  rush5: { label: "5 minutes", ms: 5 * 60 * 1000 },
  survival: { label: "Survival", ms: 0 },
};
const LADDER = [["easiest", 8], ["easier", 8], ["normal", 10], ["harder", 12], ["hardest", 15]];

const $ = (id) => document.getElementById(id);
const fold = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function themeLabel(key) {
  const t = THEMES.get(key);
  if (t) return t.name;
  if (OPENING_NAME.has(key)) return OPENING_NAME.get(key);
  const words = String(key).replace(/_/g, " ").replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/* ---------------------------------------------------------------- elements */

const ui = {
  board: $("board"), promo: $("promo"),
  tabs: Array.from(document.querySelectorAll(".tab")),
  playCard: $("play-card"), infoCard: $("info-card"),
  turn: $("turn-text"), swatch: $("turn-swatch"),
  hud: $("hud"), hudTimeBox: $("hud-time-box"), hudClock: $("hud-clock"),
  hudScoreLabel: $("hud-score-label"), hudScore: $("hud-score"),
  hudThirdLabel: $("hud-third-label"), hudThird: $("hud-third"),
  status: $("status"), net: $("net-note"),
  hint: $("btn-hint"), solution: $("btn-solution"), next: $("btn-next"),
  skip: $("btn-skip"), end: $("btn-end"), again: $("btn-again"), flip: $("btn-flip"),
  moveForm: $("move-form"), moveInput: $("move-input"),
  meta: $("meta"), themesBox: $("themes-box"), themeList: $("theme-list"),
  line: $("solution-line"), lichess: $("lichess-link"),
  copy: $("btn-copy"), fenOut: $("fen-out"), copyNote: $("copy-note"),
  sourceTheme: $("source-theme"), sourceOpening: $("source-opening"),
  themePicker: $("theme-picker"), openingPicker: $("opening-picker"),
  pickTheme: $("pick-theme"), themeDesc: $("theme-desc"),
  openingSearch: $("opening-search"), openingList: $("opening-list"), openingCount: $("opening-count"),
  pickDifficulty: $("pick-difficulty"), autoNext: $("auto-next"), pickNote: $("pick-note"),
  dailyNote: $("daily-note"),
  rushStart: $("rush-start"), rushSummary: $("rush-summary"),
  streakStart: $("streak-start"), streakStartBtn: $("btn-streak-start"), streakSummary: $("streak-summary"),
  reset: $("btn-reset"), resetNote: $("reset-note"), themeRows: $("theme-rows"),
};
const panels = Object.fromEntries(MODES.map((m) => [m, $("panel-" + m)]));

function say(text, tone) {
  ui.status.textContent = text;
  if (tone) ui.status.dataset.tone = tone; else delete ui.status.dataset.tone;
}

const player = createPlayer(ui.board, ui.promo, {
  say,
  onBoardChange(fen) {
    if (!ui.fenOut.hidden && ui.fenOut.value !== fen) { ui.fenOut.hidden = true; ui.copyNote.textContent = ""; }
  },
});
api.onNetNote((text) => { ui.net.textContent = text; });

/* ---------------------------------------------------------------- settings */

const savedSettings = store.loadSettings();
const settings = {
  source: savedSettings.source === "opening" ? "opening" : "theme",
  theme: THEMES.has(savedSettings.theme) ? savedSettings.theme : "mix",
  opening: OPENING_NAME.has(savedSettings.opening) ? savedSettings.opening : OPENINGS[0][0],
  difficulty: DIFFICULTIES.includes(savedSettings.difficulty) ? savedSettings.difficulty : "normal",
  autoNext: savedSettings.autoNext !== false,
};
const currentAngle = () => (settings.source === "opening" ? settings.opening : settings.theme);
const choiceKey = () => currentAngle() + "|" + settings.difficulty;
function describeChoice() {
  const what = settings.source === "opening"
    ? `${OPENING_NAME.get(settings.opening)} puzzles`
    : themeLabel(settings.theme).toLowerCase() + (settings.theme === "mix" ? "" : " puzzles");
  return `${what}, ${settings.difficulty}`;
}

/* ---------------------------------------------------------------- shared rendering */

let mode = "classic";
let run = null;           // the Rush or Streak run in progress (or just ended)
let enterToken = 0;       // bumps on every tab change; async work checks it

function updateButtons() {
  const ph = player.phase;
  const solving = ph === "solve";
  const inRun = !!(run && run.active && run.kind === mode);
  const plain = mode === "classic" || mode === "daily";
  ui.hint.hidden = !plain;
  ui.solution.hidden = !plain;
  ui.hint.disabled = !solving;
  ui.solution.disabled = !solving;
  ui.next.hidden = mode !== "classic";
  ui.next.disabled = classic.loading;
  ui.skip.hidden = !(mode === "streak" && inRun);
  ui.skip.disabled = !solving || !run || run.skipUsed;
  ui.end.hidden = !((mode === "rush" || mode === "streak") && inRun);
  const runAgain = (mode === "rush" || mode === "streak") && !!run && !run.active && run.kind === mode;
  const dailyAgain = mode === "daily" && !!daily.data && ph === "done";
  ui.again.hidden = !(runAgain || dailyAgain);
  ui.copy.disabled = !player.puzzle;
  ui.rushStart.hidden = mode === "rush" && inRun;
  ui.streakStart.hidden = mode === "streak" && inRun;
  // Rush and Streak show the board controls only once a run exists.
  const idleRunTab = (mode === "rush" || mode === "streak") && !(run && run.kind === mode);
  ui.playCard.hidden = mode === "stats" || idleRunTab;
  ui.infoCard.hidden = mode === "stats" || idleRunTab;
  const active = document.activeElement;
  if (active && (active.disabled || active.hidden) && (ph === "done" || ph === "idle")) {
    const target = !ui.next.hidden ? ui.next : !ui.again.hidden ? ui.again : null;
    if (target) target.focus({ preventScroll: true });
  }
}

function renderInfo(extra) {
  const p = player.puzzle;
  if (!p) { ui.meta.textContent = "No puzzle loaded yet."; return; }
  const parts = [`Puzzle ${p.id}`];
  if (Number.isFinite(p.rating)) parts.push(`rating ${p.rating}`);
  parts.push(`you play ${colorName(player.solverColor)}`);
  if (extra) parts.push(extra);
  ui.meta.textContent = parts.join(" · ");
  ui.themeList.textContent = "";
  for (const key of p.themes) {
    const li = document.createElement("li");
    li.textContent = themeLabel(key);
    const t = THEMES.get(key);
    if (t) li.title = t.description;
    ui.themeList.append(li);
  }
  ui.themesBox.open = false;
  ui.line.textContent = "";
  ui.line.hidden = true;
  ui.lichess.href = TRAINING_URL + encodeURIComponent(p.id);
  ui.turn.textContent = `You play ${colorName(player.solverColor)}`;
  ui.swatch.className = "swatch " + player.solverColor;
  ui.swatch.hidden = false;
}

function revealLine() {
  ui.line.textContent = "Solution: " + player.line;
  ui.line.hidden = false;
  ui.themesBox.open = true;
}

function setTurnTitle(text) {
  ui.turn.textContent = text;
  ui.swatch.hidden = true;
}

/* ---------------------------------------------------------------- Puzzles (classic) */

const classic = {
  current: null, finished: false, loading: false, token: 0,
  counted: new Set(), prefetched: null, seen: [], broken: 0,
};

function fetchClassic(angle, difficulty, wanted) {
  return api.getNext(angle, difficulty, wanted).then((data) => { data.angleUsed = angle; return data; });
}

async function classicGet(wanted) {
  let data = null;
  const entry = classic.prefetched;
  if (entry && entry.key === choiceKey()) {
    entry.taken = true;
    classic.prefetched = null;
    try { data = await entry.promise; } catch (e) { data = null; }
  }
  classic.prefetched = null;
  if (!data) data = await fetchClassic(currentAngle(), settings.difficulty, wanted);
  if (classic.seen.includes(data.puzzle.id)) data = await fetchClassic(currentAngle(), settings.difficulty, wanted);
  return data;
}

async function classicNext() {
  if (classic.loading) return;
  const token = ++classic.token;
  classic.loading = true;
  player.stop();
  say("Loading a puzzle from Lichess…");
  ui.pickNote.textContent = "";
  updateButtons();
  let data;
  try {
    data = await classicGet(() => token === classic.token);
  } catch (e) {
    classic.loading = false;
    if (token !== classic.token || (e && e.cancelled)) return;
    if (mode === "classic") {
      say((e && e.status ? `Lichess did not send a puzzle (error ${e.status}). ` : "Could not load a puzzle. ") +
        "Try another theme or opening, or press Next puzzle to try again.", "bad");
      updateButtons();
    }
    return;
  }
  classic.loading = false;
  if (token !== classic.token) return;
  classic.current = data;
  classic.finished = false;
  if (mode === "classic") startClassic(data); else updateButtons();
}

function startClassic(data) {
  if (!player.load(data, { retry: true, onEvent: classicEvent })) {
    classic.current = null;
    classic.broken += 1;
    if (classic.broken >= 3) {
      classic.broken = 0;
      say("Several puzzles in a row could not be set up. Press Next puzzle to try again.", "bad");
    } else {
      say("That puzzle could not be set up. Loading another…", "bad");
      const token = classic.token;
      setTimeout(() => { if (mode === "classic" && token === classic.token) classicNext(); }, 1500);
    }
    updateButtons();
    return;
  }
  classic.broken = 0;
  classic.seen.push(data.puzzle.id);
  if (classic.seen.length > 50) classic.seen.shift();
  renderInfo(data.angleUsed && OPENING_NAME.has(data.angleUsed) ? `opening: ${OPENING_NAME.get(data.angleUsed)}` : "");
  updateButtons();
}

function countClassic(win) {
  const p = player.puzzle;
  if (!p || classic.counted.has(p.id)) return;
  classic.counted.add(p.id);
  store.recordRated(p.rating, win);
  store.recordThemes(p.themes, win);
}

function schedulePrefetch() {
  const id = player.puzzle && player.puzzle.id;
  setTimeout(() => {
    if (mode !== "classic" || classic.prefetched || !player.puzzle || player.puzzle.id !== id) return;
    // Dropped if the picker changes before it is sent.
    const entry = { key: choiceKey(), promise: null, taken: false };
    entry.promise = fetchClassic(currentAngle(), settings.difficulty, () => entry.taken || classic.prefetched === entry);
    entry.promise.catch(() => {});   // a failure here is handled when the puzzle is wanted
    classic.prefetched = entry;
  }, PREFETCH_DELAY_MS);
}

function classicEvent(type, d) {
  const p = player.puzzle;
  if (type === "ready") schedulePrefetch();
  else if (type === "wrong") { if (d.first) countClassic(false); }
  else if (type === "solved") {
    classic.finished = true;
    let msg;
    if (d.failed) msg = "Solved, after a wrong move. This one counts as a miss.";
    else if (d.hinted) { classic.counted.add(p.id); msg = "Solved with a hint. A hint keeps the puzzle off your record."; }
    else { countClassic(true); msg = "Solved! Well done."; }
    if (settings.autoNext) {
      msg += " The next puzzle loads in a moment.";
      const id = p.id;
      setTimeout(() => {
        if (mode === "classic" && !classic.loading && player.puzzle && player.puzzle.id === id && player.phase === "done") classicNext();
      }, AUTO_NEXT_MS);
    } else {
      msg += " Press Next puzzle for another.";
    }
    say(msg, "good");
    revealLine();
  } else if (type === "shown") {
    classic.finished = true;
    say("That was the solution. Press Next puzzle when you are ready.");
    revealLine();
  }
  updateButtons();
}

function classicEnter() {
  if (classic.current && !classic.finished && !classic.loading) startClassic(classic.current);
  else if (!classic.loading) classicNext();
  else say("Loading a puzzle from Lichess…");
}

/* ---- pickers ---- */

function buildPickers() {
  for (const group of THEME_GROUPS) {
    const og = document.createElement("optgroup");
    og.label = group.name;
    for (const [key, name] of group.themes) {
      const o = document.createElement("option");
      o.value = key;
      o.textContent = name;
      og.append(o);
    }
    ui.pickTheme.append(og);
  }
  for (const [key, name, count] of OPENINGS) {
    const label = document.createElement("label");
    label.dataset.search = fold(name + " " + key.replace(/_/g, " "));
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "opening";
    input.value = key;
    const text = document.createElement("span");
    text.textContent = name;
    const c = document.createElement("span");
    c.className = "count";
    c.textContent = count.toLocaleString("en");
    label.append(input, text, c);
    ui.openingList.append(label);
  }
  ui.pickTheme.value = settings.theme;
  ui.pickDifficulty.value = settings.difficulty;
  ui.autoNext.checked = settings.autoNext;
  ui.sourceTheme.checked = settings.source === "theme";
  ui.sourceOpening.checked = settings.source === "opening";
  const chosen = ui.openingList.querySelector(`input[value="${CSS.escape(settings.opening)}"]`);
  if (chosen) chosen.checked = true;
  renderPickers();
}

function renderPickers() {
  ui.themePicker.hidden = settings.source !== "theme";
  ui.openingPicker.hidden = settings.source !== "opening";
  const t = THEMES.get(settings.theme);
  ui.themeDesc.textContent = t ? t.description : "";
  for (const label of ui.openingList.children) {
    label.classList.toggle("chosen", label.querySelector("input").value === settings.opening);
  }
  filterOpenings();
}

function filterOpenings() {
  const q = fold(ui.openingSearch.value.trim());
  let shown = 0;
  for (const label of ui.openingList.children) {
    const hit = !q || label.dataset.search.includes(q);
    label.hidden = !hit;
    if (hit) shown += 1;
  }
  const name = OPENING_NAME.get(settings.opening);
  ui.openingCount.textContent = `${shown} of ${OPENINGS.length} opening families shown. Chosen: ${name}. ` +
    "The numbers are how many puzzles Lichess has for each.";
}

function onPickerChange() {
  settings.theme = THEMES.has(ui.pickTheme.value) ? ui.pickTheme.value : "mix";
  settings.difficulty = DIFFICULTIES.includes(ui.pickDifficulty.value) ? ui.pickDifficulty.value : "normal";
  settings.source = ui.sourceOpening.checked ? "opening" : "theme";
  const picked = ui.openingList.querySelector("input:checked");
  if (picked && OPENING_NAME.has(picked.value)) settings.opening = picked.value;
  store.saveSettings(settings);
  classic.prefetched = null;   // a puzzle fetched ahead with the old choice is dropped
  renderPickers();
  ui.pickNote.textContent = `Saved. Your next puzzle: ${describeChoice()}. Press Next puzzle to get it now.`;
}

ui.pickTheme.addEventListener("change", () => { ui.sourceTheme.checked = true; onPickerChange(); });
ui.pickDifficulty.addEventListener("change", onPickerChange);
ui.sourceTheme.addEventListener("change", onPickerChange);
ui.sourceOpening.addEventListener("change", onPickerChange);
ui.openingList.addEventListener("change", () => { ui.sourceOpening.checked = true; onPickerChange(); });
ui.openingSearch.addEventListener("input", filterOpenings);
ui.autoNext.addEventListener("change", () => { settings.autoNext = ui.autoNext.checked; store.saveSettings(settings); });

/* ---------------------------------------------------------------- Daily */

const daily = { data: null, loading: false };

async function dailyEnter() {
  const token = enterToken;
  let data = daily.data || store.loadDailyCache();
  if (!data) {
    if (daily.loading) return;
    daily.loading = true;
    say("Loading the daily puzzle from Lichess…");
    updateButtons();
    try {
      data = await api.getDaily();
      store.saveDailyCache(data);
    } catch (e) {
      daily.loading = false;
      if (token === enterToken) say("Could not load the daily puzzle. Try again later.", "bad");
      return;
    }
    daily.loading = false;
  }
  daily.data = data;
  if (token !== enterToken || mode !== "daily") return;
  startDaily();
}

function startDaily() {
  if (!player.load(daily.data, { retry: true, onEvent: dailyEvent })) {
    say("The daily puzzle could not be set up. Try again later.", "bad");
    updateButtons();
    return;
  }
  renderInfo("puzzle of the day");
  const done = store.dailyCounted(player.puzzle.id);
  ui.dailyNote.textContent = done
    ? "You have already played today's puzzle. You can play it again; it will not count twice."
    : "Your first try counts in My stats, like any other puzzle.";
  updateButtons();
}

function countDaily(win, record) {
  const p = player.puzzle;
  if (!p || store.dailyCounted(p.id)) return;
  store.markDailyCounted(p.id);
  if (record) { store.recordRated(p.rating, win); store.recordThemes(p.themes, win); }
}

function dailyEvent(type, d) {
  if (type === "wrong") { if (d.first) countDaily(false, true); }
  else if (type === "solved") {
    let msg;
    if (d.failed) msg = "Solved, after a wrong move.";
    else if (d.hinted) { countDaily(true, false); msg = "Solved with a hint."; }
    else { countDaily(true, true); msg = "Solved! Well done."; }
    say(msg + " That was today's puzzle; a new one comes tomorrow.", "good");
    revealLine();
  } else if (type === "shown") {
    say("That was the solution. A new daily puzzle comes tomorrow.");
    revealLine();
  }
  updateButtons();
}

/* ---------------------------------------------------------------- Rush and Streak */

/* Lichess answers the same batch to the same question for a while, so a
 * second run soon after the first would repeat it. Puzzles seen recently
 * are skipped, and when a batch is mostly seen, the same difficulty is
 * asked once or twice more with a broad theme instead of "mix". */
const BROAD_ANGLES = ["middlegame", "endgame", "opening", "advantage", "crushing", "short", "long", "mate"];

class Ladder {
  constructor(plan) {
    this.plan = plan;
    this.level = 0;
    this.retries = 0;
    this.alt = Math.floor(Math.random() * BROAD_ANGLES.length);
    this.queue = [];
    this.seen = new Set(store.loadSeen());
    this.pending = null;
    this.stopped = false;
    this.empty = 0;
  }
  fill() {
    if (this.pending) return this.pending;
    const [difficulty, nb] = this.plan[Math.min(this.level, this.plan.length - 1)];
    const angle = this.retries === 0 ? "mix" : BROAD_ANGLES[this.alt++ % BROAD_ANGLES.length];
    this.pending = api.getBatch(angle, difficulty, nb, () => !this.stopped).then((list) => {
      const fresh = list.filter((x) => x.puzzle && x.puzzle.id && !this.seen.has(x.puzzle.id));
      for (const x of fresh) this.seen.add(x.puzzle.id);
      this.queue.push(...fresh);
      this.queue.sort((a, b) => (a.puzzle.rating || 0) - (b.puzzle.rating || 0));
      if (fresh.length < Math.ceil(nb / 2) && this.retries < 2) {
        this.retries += 1;          // same difficulty again, another angle
      } else {
        this.level += 1;
        this.retries = 0;
      }
      this.empty = fresh.length ? 0 : this.empty + 1;
    }).finally(() => { this.pending = null; });
    return this.pending;
  }
  async next() {
    while (!this.stopped) {
      if (this.queue.length) {
        const item = this.queue.shift();
        store.addSeen(item.puzzle.id);
        if (this.queue.length < 3 && !this.pending) this.fill().catch(() => {});
        return item;
      }
      if (this.empty >= 4) return null;
      await this.fill();
    }
    return null;
  }
  stop() { this.stopped = true; }
}

function makeClock(total) {
  let remaining = total, since = null;
  return {
    total,
    resume() { if (total && since === null) since = performance.now(); },
    pause() { if (since !== null) { remaining -= performance.now() - since; since = null; } },
    left() { return since === null ? remaining : remaining - (performance.now() - since); },
  };
}

function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function renderHud() {
  const r = run;
  if (!r || r.kind !== mode) { ui.hud.hidden = true; return; }
  ui.hud.hidden = false;
  if (r.kind === "rush") {
    ui.hudTimeBox.hidden = false;
    ui.hudClock.textContent = r.clock.total ? fmtClock(r.clock.left()) : "No clock";
    ui.hudClock.classList.toggle("low", !!r.clock.total && r.clock.left() < 20000);
    ui.hudScoreLabel.textContent = "Score";
    ui.hudThirdLabel.textContent = "Mistakes";
    ui.hudThird.textContent = `${r.strikes} of 3`;
  } else {
    ui.hudTimeBox.hidden = true;
    ui.hudScoreLabel.textContent = "Streak";
    ui.hudThirdLabel.textContent = "Skip";
    ui.hudThird.textContent = r.skipUsed ? "used" : "1 left";
  }
  ui.hudScore.textContent = String(r.score);
}

function renderBests() {
  const b = store.loadBests();
  $("best-rush3").textContent = b.rush3;
  $("best-rush5").textContent = b.rush5;
  $("best-survival").textContent = b.survival;
  $("best-streak").textContent = b.streak;
}

function startRun(kind, key) {
  if (run && run.active) endRun("left");
  player.stop();
  enterToken += 1;
  const r = run = {
    kind, key, active: true, score: 0, strikes: 0, skipUsed: false, log: [], current: null,
    ladder: new Ladder(LADDER), clock: makeClock(kind === "rush" ? RUSH[key].ms : 0), timer: 0, endText: "",
  };
  (kind === "rush" ? ui.rushSummary : ui.streakSummary).hidden = true;
  setTurnTitle(kind === "rush" ? `Puzzle Rush: ${RUSH[key].label}` : "Puzzle Streak");
  say("Getting puzzles from Lichess…");
  if (r.clock.total) r.timer = setInterval(() => tick(r), 200);
  renderHud();
  updateButtons();
  runNext(r);
}

function tick(r) {
  if (r !== run || !r.active) return;
  if (mode === r.kind) {
    ui.hudClock.textContent = fmtClock(r.clock.left());
    ui.hudClock.classList.toggle("low", r.clock.left() < 20000);
  }
  if (r.clock.left() <= 0) endRun("time");
}

async function runNext(r) {
  if (r !== run || !r.active) return;
  r.clock.pause();
  const slow = setTimeout(() => {
    if (r === run && r.active) say(r.log.length ? "Getting more puzzles from Lichess…" : "Getting puzzles from Lichess…");
  }, 400);
  let tries = 0;
  for (;;) {
    let data = null;
    try { data = await r.ladder.next(); } catch (e) { data = null; }
    if (r !== run || !r.active) { clearTimeout(slow); return; }
    if (!data) { clearTimeout(slow); endRun("error"); return; }
    const ok = player.load(data, {
      retry: false, introMs: 350, replyMs: 250, wrongMs: 650, stepMs: 700,
      onEvent: (type, d) => runEvent(r, type, d),
    });
    if (ok) { r.current = data; break; }
    if (++tries > 5) { clearTimeout(slow); endRun("error"); return; }
  }
  clearTimeout(slow);
  r.clock.resume();
  renderInfo(r.kind === "rush" ? `puzzle ${r.log.length + 1} of the run` : `streak puzzle ${r.log.length + 1}`);
  renderHud();
  updateButtons();
}

function runEvent(r, type) {
  if (r !== run) return;
  if (type === "shown") { say(r.endText); revealLine(); updateButtons(); return; }
  if (!r.active) { updateButtons(); return; }
  const p = player.puzzle;
  if (type === "solved") {
    r.score += 1;
    r.log.push({ id: p.id, rating: p.rating, result: "solved" });
    store.recordThemes(p.themes, true);
    say(`Solved! ${r.kind === "rush" ? "Score" : "Streak"}: ${r.score}.`, "good");
    renderHud();
    setTimeout(() => runNext(r), 400);
  } else if (type === "failed") {
    r.log.push({ id: p.id, rating: p.rating, result: "missed" });
    store.recordThemes(p.themes, false);
    if (r.kind === "streak") {
      endRun("mistake");
    } else {
      r.strikes += 1;
      renderHud();
      if (r.strikes >= 3) endRun("strikes");
      else { say(`Mistake ${r.strikes} of 3. Next puzzle…`, "bad"); setTimeout(() => runNext(r), 400); }
    }
  }
  updateButtons();
}

function endRun(reason) {
  const r = run;
  if (!r || !r.active) return;
  r.active = false;
  clearInterval(r.timer);
  r.clock.pause();
  r.ladder.stop();
  const bestKey = r.kind === "streak" ? "streak" : r.key;
  const isBest = store.recordBest(bestKey, r.score);
  const best = store.loadBests()[bestKey];
  const why = {
    time: "Time is up.",
    strikes: "Three mistakes: the run is over.",
    mistake: "A wrong move ends the streak.",
    stopped: "You ended the run.",
    left: "The run ended when you left the tab.",
    error: "Lichess did not send more puzzles, so the run ended.",
  }[reason] || "The run is over.";
  r.endText = `${why} ${r.kind === "rush" ? "Score" : "Streak"}: ${r.score}. ` +
    (isBest ? "A new best!" : `Your best: ${best}.`);
  renderSummary(r, isBest, best);
  renderBests();
  if (reason === "mistake" && mode === r.kind) {
    player.showSolution();   // plays the right line, then shows endText
  } else if (reason !== "left") {
    player.stop();
    say(r.endText, isBest && r.score > 0 ? "good" : undefined);
    if (player.puzzle) revealLine();
  }
  renderHud();
  updateButtons();
}

function renderSummary(r, isBest, best) {
  const box = r.kind === "rush" ? ui.rushSummary : ui.streakSummary;
  box.textContent = "";
  const head = document.createElement("p");
  head.className = "summary-head";
  const name = r.kind === "rush" ? `Puzzle Rush, ${RUSH[r.key].label}` : "Puzzle Streak";
  head.textContent = `Last run (${name}): ${r.score} solved. ` + (isBest ? "A new best!" : `Best: ${best}.`);
  box.append(head);
  if (r.log.length) {
    const ol = document.createElement("ol");
    for (const item of r.log) {
      const li = document.createElement("li");
      const res = document.createElement("span");
      res.className = "result-" + item.result;
      res.textContent = item.result === "solved" ? "Solved" : item.result === "missed" ? "Missed" : "Skipped";
      const a = document.createElement("a");
      a.href = TRAINING_URL + encodeURIComponent(item.id);
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = `puzzle ${item.id}`;
      li.append(res, ` · ${Number.isFinite(item.rating) ? "rating " + item.rating + " · " : ""}`, a);
      ol.append(li);
    }
    box.append(ol);
  }
  box.hidden = false;
}

function runEnter(kind) {
  renderBests();
  if (run && run.kind === kind && !run.active && run.endText) {
    setTurnTitle(kind === "rush" ? "Puzzle Rush" : "Puzzle Streak");
    say(run.endText);
  } else {
    setTurnTitle(kind === "rush" ? "Puzzle Rush" : "Puzzle Streak");
    say(kind === "rush" ? "Choose 3 minutes, 5 minutes or Survival to start." : "Press Start a streak to begin.");
  }
  renderHud();
}

for (const b of ui.rushStart.querySelectorAll("button[data-rush]")) {
  b.addEventListener("click", () => { if (RUSH[b.dataset.rush]) startRun("rush", b.dataset.rush); });
}
ui.streakStartBtn.addEventListener("click", () => startRun("streak", "streak"));
ui.end.addEventListener("click", () => endRun("stopped"));
ui.skip.addEventListener("click", () => {
  const r = run;
  if (!r || !r.active || r.kind !== "streak" || r.skipUsed || player.phase !== "solve") return;
  const p = player.puzzle;
  r.skipUsed = true;
  r.log.push({ id: p.id, rating: p.rating, result: "skipped" });
  player.stop();
  say("Skipped. That was your one skip for this run.");
  renderHud();
  updateButtons();
  runNext(r);
});
ui.again.addEventListener("click", () => {
  if (mode === "daily" && daily.data) { startDaily(); return; }
  if (run && !run.active && (mode === "rush" || mode === "streak")) startRun(run.kind, run.key);
});

/* ---------------------------------------------------------------- My stats */

function renderDashboard() {
  const s = store.loadStats();
  $("stat-rating").textContent = s.played === 0 ? "1500 (starting point)"
    : s.played < 10 ? `about ${Math.round(s.rating)} (early guess)` : `about ${Math.round(s.rating)}`;
  $("stat-solved").textContent = `${s.solved} of ${s.played}`;
  $("stat-rate").textContent = s.played ? `${Math.round((100 * s.solved) / s.played)}%` : "none yet";
  $("stat-streak").textContent = String(s.streak);
  $("stat-best").textContent = String(s.best);
  const b = store.loadBests();
  $("dash-rush3").textContent = b.rush3;
  $("dash-rush5").textContent = b.rush5;
  $("dash-survival").textContent = b.survival;
  $("dash-streak").textContent = b.streak;

  const rows = Object.entries(store.loadThemes())
    .map(([key, [won, lost]]) => ({ key, won, lost, total: won + lost }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || themeLabel(a.key).localeCompare(themeLabel(b.key)));
  ui.themeRows.textContent = "";
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 4;
    td.textContent = "No puzzles counted yet.";
    tr.append(td);
    ui.themeRows.append(tr);
    return;
  }
  for (const r of rows) {
    const tr = document.createElement("tr");
    const cells = [themeLabel(r.key), r.won, r.lost, `${Math.round((100 * r.won) / r.total)}%`];
    cells.forEach((v, i) => {
      const cell = document.createElement(i === 0 ? "th" : "td");
      if (i === 0) {
        cell.scope = "row";
        const t = THEMES.get(r.key);
        if (t) cell.title = t.description;
      }
      cell.textContent = String(v);
      tr.append(cell);
    });
    ui.themeRows.append(tr);
  }
}

let resetTimer = 0;
ui.reset.addEventListener("click", () => {
  if (!resetTimer) {
    ui.reset.textContent = "Press again to reset";
    ui.resetNote.textContent = "This clears your rating estimate, counts, theme table and best scores in this browser.";
    resetTimer = setTimeout(() => {
      resetTimer = 0;
      ui.reset.textContent = "Reset my stats";
      ui.resetNote.textContent = "";
    }, 5000);
    return;
  }
  clearTimeout(resetTimer);
  resetTimer = 0;
  store.resetAll();
  if (player.puzzle) classic.counted.add(player.puzzle.id);   // the puzzle on the board no longer counts
  renderDashboard();
  renderBests();
  ui.reset.textContent = "Reset my stats";
  ui.resetNote.textContent = "Your stats were reset.";
});

/* ---------------------------------------------------------------- common controls */

ui.hint.addEventListener("click", () => { player.hint(); });
ui.solution.addEventListener("click", () => {
  if (player.phase !== "solve") return;
  if (mode === "classic") countClassic(false);
  else if (mode === "daily") countDaily(false, true);
  if (document.activeElement === ui.solution && !ui.next.hidden) ui.next.focus({ preventScroll: true });
  player.showSolution();
  updateButtons();
});
// Skipping an unfinished puzzle does not count either way (a wrong move
// already counted when it was made).
ui.next.addEventListener("click", () => classicNext());
ui.flip.addEventListener("click", () => player.flip());

ui.moveForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const err = player.playTyped(ui.moveInput.value);
  if (err) { say(err, "bad"); return; }
  ui.moveInput.value = "";
});

ui.copy.addEventListener("click", async () => {
  const fen = player.fen();
  if (!fen) return;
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

/* ---------------------------------------------------------------- tabs */

function setMode(next) {
  if (!MODES.includes(next)) next = "classic";
  if (run && run.active) endRun("left");
  player.stop();
  enterToken += 1;
  mode = next;
  for (const tab of ui.tabs) {
    const on = tab.dataset.mode === mode;
    tab.setAttribute("aria-selected", on ? "true" : "false");
    tab.tabIndex = on ? 0 : -1;
  }
  for (const m of MODES) panels[m].hidden = m !== mode;
  ui.dailyNote.textContent = "";
  ui.copyNote.textContent = "";
  ui.fenOut.hidden = true;
  const hash = mode === "classic" ? "" : "#" + mode;
  if (location.hash !== hash) history.replaceState(null, "", location.pathname + location.search + hash);
  renderHud();
  if (mode === "classic") classicEnter();
  else if (mode === "daily") dailyEnter();
  else if (mode === "rush" || mode === "streak") runEnter(mode);
  else renderDashboard();
  updateButtons();
}

ui.tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => { if (tab.dataset.mode !== mode) setMode(tab.dataset.mode); });
  tab.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const nextTab = ui.tabs[(i + step + ui.tabs.length) % ui.tabs.length];
    nextTab.focus();
    setMode(nextTab.dataset.mode);
  });
});
window.addEventListener("hashchange", () => {
  const want = location.hash.replace("#", "") || "classic";
  if (want !== mode) setMode(want);
});

/* ---------------------------------------------------------------- start */

buildPickers();
setMode(location.hash.replace("#", "") || "classic");
