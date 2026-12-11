/* 4pchess.net chess puzzles: the page and its modes.
 *
 * Modes: Puzzles (by theme or opening, around your rating estimate, and
 * lesson practice), Learn (lessons with worked examples), Daily (with the
 * archive), Rush (3 minutes, 5 minutes, Survival), Streak, and Stats.
 * Every puzzle comes from the Lichess.org puzzle database (CC0), stored on
 * this site in lib/ and loaded in small pieces (see lib.js). Nothing is
 * fetched from Lichess.
 *
 * Privacy: no cookies, no analytics. Stats, best scores, choices and the
 * list of recently seen puzzles are kept in this browser's localStorage
 * only (see store.js).
 *
 * This file is offered under the GNU General Public License, version 3
 * (GPL-3.0). Source: https://github.com/FreyjaNellora/4pchess.net
 */
import { THEME_GROUPS, THEMES, openingName } from "./data.js";
import { LESSONS, LEVELS } from "./lessons.js";
import * as lib from "./lib.js";
import * as store from "./store.js";
import { createPlayer, colorName, lineSteps } from "./player.js";
import { commentLine } from "./commentary.js";

window.puzzlesStarted = true;

const TRAINING_URL = "https://lichess.org/training/";
const DIFFICULTIES = ["easiest", "easier", "normal", "harder", "hardest"];
const OFFSET = { easiest: -600, easier: -300, normal: 0, harder: 300, hardest: 600 };
const MODES = ["classic", "learn", "daily", "rush", "streak", "stats"];
const PHASES = ["opening", "middlegame", "endgame"];   // together they cover every puzzle
const AUTO_NEXT_MS = 2000;
const RUSH = {
  rush3: { label: "3 minutes", ms: 3 * 60 * 1000 },
  rush5: { label: "5 minutes", ms: 5 * 60 * 1000 },
  survival: { label: "Survival", ms: 0 },
};
/* Rating of the n-th puzzle in a run (n from 0): runs climb through the bands. */
const RUN_START = { rush: 600, streak: 700 };
const RUN_STEP = { rush: 50, streak: 40 };

const $ = (id) => document.getElementById(id);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const fold = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const pad = (n) => String(n).padStart(2, "0");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (d) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const dayMonth = (d) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]}`;

function themeLabel(key) {
  const t = THEMES.get(key);
  if (t) return t.name;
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
  practiceBanner: $("practice-banner"), practiceText: $("practice-text"), practiceStop: $("btn-practice-stop"),
  dailyNote: $("daily-note"), dailyDate: $("daily-date"),
  dailyPrev: $("daily-prev"), dailyToday: $("daily-today"), dailyNext: $("daily-next"),
  rushStart: $("rush-start"), rushSummary: $("rush-summary"),
  streakStart: $("streak-start"), streakStartBtn: $("btn-streak-start"), streakSummary: $("streak-summary"),
  reset: $("btn-reset"), resetNote: $("reset-note"), themeRows: $("theme-rows"),
  lessonIndex: $("lesson-index"), lessonList: $("lesson-list"), lessonView: $("lesson-view"),
  lessonBack: $("lesson-back"), lessonLevel: $("lesson-level"), lessonTitle: $("lesson-title"),
  lessonBody: $("lesson-body"), exampleTitle: $("example-title"), exampleComment: $("example-comment"),
  stepBack: $("step-back"), stepNext: $("step-next"), stepCount: $("step-count"),
  examplePrev: $("example-prev"), exampleNext: $("example-next"), practiceButtons: $("practice-buttons"),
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

/* ---------------------------------------------------------------- settings */

const savedSettings = store.loadSettings();
const settings = {
  source: savedSettings.source === "opening" ? "opening" : "theme",
  theme: typeof savedSettings.theme === "string" ? savedSettings.theme : "mix",
  opening: typeof savedSettings.opening === "string" ? savedSettings.opening : "",
  difficulty: DIFFICULTIES.includes(savedSettings.difficulty) ? savedSettings.difficulty : "normal",
  autoNext: savedSettings.autoNext !== false,
};
function saveSettings() {
  store.saveSettings({ source: settings.source, theme: settings.theme, opening: settings.opening,
    difficulty: settings.difficulty, autoNext: settings.autoNext });
}

/* ---------------------------------------------------------------- picking puzzles */

const bandOf = (rating) => clamp(Math.floor(rating / lib.BAND) * lib.BAND, 300, 2900);

/* Opening, middlegame or endgame, in proportion to what the band holds. */
function mixTheme(band) {
  const weights = PHASES.map((t) => lib.countAt(t, band) || 0);
  const total = weights.reduce((a, b) => a + b, 0);
  if (!total) return "middlegame";
  let r = Math.random() * total;
  for (let i = 0; i < PHASES.length; i++) { r -= weights[i]; if (r < 0) return PHASES[i]; }
  return PHASES[PHASES.length - 1];
}

/* An unseen puzzle from the theme's bands nearest the target rating. */
async function pickFromTheme(theme, target, exclude) {
  const bands = lib.bandsFor(theme);
  if (!bands.length) return null;
  const order = bands.slice().sort((a, b) => Math.abs(a + 50 - target) - Math.abs(b + 50 - target) || a - b);
  for (const band of order.slice(0, 6)) {
    const rows = await lib.themeBand(theme, band);
    const fresh = rows.filter((r) => !exclude.has(r[0]));
    if (fresh.length) return nearRandom(fresh, target);
  }
  const rows = await lib.themeBand(theme, order[0]);
  return rows.length ? rows[Math.floor(Math.random() * rows.length)] : null;
}
async function pickFromOpening(family, target, exclude) {
  const rows = await lib.openingList(family);
  if (!rows.length) return null;
  const fresh = rows.filter((r) => !exclude.has(r[0]));
  return nearRandom(fresh.length ? fresh : rows, target);
}
/* One of the puzzles rated closest to the target, at random. */
function nearRandom(rows, target) {
  const sorted = rows.slice().sort((x, y) => Math.abs(x[3] - target) - Math.abs(y[3] - target));
  const pool = sorted.slice(0, Math.min(20, sorted.length));
  return pool[Math.floor(Math.random() * pool.length)];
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
  const dailyAgain = mode === "daily" && !!daily.puzzle && ph === "done";
  ui.again.hidden = !(runAgain || dailyAgain);
  ui.copy.disabled = !player.puzzle;
  ui.rushStart.hidden = mode === "rush" && inRun;
  ui.streakStart.hidden = mode === "streak" && inRun;
  const idleRunTab = (mode === "rush" || mode === "streak") && !(run && run.kind === mode);
  ui.playCard.hidden = mode === "stats" || mode === "learn" || idleRunTab;
  ui.infoCard.hidden = mode === "stats" || mode === "learn" || idleRunTab;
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

function loadFailed(where) {
  say(`Could not load ${where} from this site. Check your connection, then try again.`, "bad");
  updateButtons();
}

/* ---------------------------------------------------------------- Puzzles (classic and practice) */

const classic = {
  current: null, finished: false, loading: false, token: 0, counted: new Set(), broken: 0,
  practice: null,   // { theme, band } while practising a lesson theme
};

function classicDescribe() {
  if (classic.practice) return `${themeLabel(classic.practice.theme)} practice, around ${classic.practice.band}–${classic.practice.band + 99}`;
  const what = settings.source === "opening" ? `${openingName(settings.opening)} puzzles`
    : settings.theme === "mix" ? "a healthy mix" : `${themeLabel(settings.theme).toLowerCase()} puzzles`;
  return `${what}, ${settings.difficulty}`;
}

async function classicPick() {
  const exclude = store.seenSet();
  if (classic.practice) return pickFromTheme(classic.practice.theme, classic.practice.band + 50, exclude);
  const target = store.loadStats().rating + OFFSET[settings.difficulty];
  if (settings.source === "opening") return pickFromOpening(settings.opening, target, exclude);
  const theme = settings.theme === "mix" ? mixTheme(bandOf(target)) : settings.theme;
  return pickFromTheme(theme, target, exclude);
}

async function classicNext() {
  if (classic.loading) return;
  const token = ++classic.token;
  classic.loading = true;
  player.stop();
  say("Finding a puzzle…");
  updateButtons();
  let row = null, failed = false;
  try { row = await classicPick(); } catch (e) { failed = true; }
  classic.loading = false;
  if (token !== classic.token) return;
  if (!row) {
    if (mode === "classic") {
      if (failed) loadFailed("puzzles");
      else { say("No puzzle found for this choice. Try another theme, opening or difficulty.", "bad"); updateButtons(); }
    }
    return;
  }
  classic.current = lib.toPuzzle(row);
  classic.current.opening = !classic.practice && settings.source === "opening" ? settings.opening : "";
  classic.finished = false;
  if (mode === "classic") startClassic(classic.current); else updateButtons();
}

function startClassic(puzzle) {
  if (!player.load(puzzle, { retry: true, onEvent: classicEvent })) {
    classic.current = null;
    classic.broken += 1;
    if (classic.broken >= 3) {
      classic.broken = 0;
      say("Several puzzles in a row could not be set up. Press Next puzzle to try again.", "bad");
    } else {
      say("That puzzle could not be set up. Finding another…", "bad");
      const token = classic.token;
      setTimeout(() => { if (mode === "classic" && token === classic.token) classicNext(); }, 800);
    }
    updateButtons();
    return;
  }
  classic.broken = 0;
  store.addSeen(puzzle.id);
  renderInfo(puzzle.opening ? `opening: ${openingName(puzzle.opening)}` : classic.practice ? "practice" : "");
  renderPractice();
  updateButtons();
}

function countClassic(win) {
  const p = player.puzzle;
  if (!p || classic.counted.has(p.id)) return;
  classic.counted.add(p.id);
  store.recordRated(p.rating, win);
  store.recordThemes(p.themes, win);
  if (classic.practice) stepPractice(win);
}

function classicEvent(type, d) {
  const p = player.puzzle;
  if (type === "wrong") { if (d.first) countClassic(false); }
  else if (type === "solved") {
    classic.finished = true;
    let msg;
    if (d.failed) msg = "Solved, after a wrong move. This one counts as a miss.";
    else if (d.hinted) { classic.counted.add(p.id); msg = "Solved with a hint. A hint keeps the puzzle off your record."; }
    else { countClassic(true); msg = "Solved! Well done."; }
    if (settings.autoNext) {
      msg += " The next puzzle comes in a moment.";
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
  if (classic.loading) { say("Finding a puzzle…"); return; }
  if (classic.current && !classic.finished) startClassic(classic.current);
  else classicNext();
}

/* ---- practice: starts at the theme's easiest band, one band up per clean solve, one down per miss ---- */

function startBand(theme) {
  const bands = lib.bandsFor(theme);
  return bands.find((b) => lib.countAt(theme, b) >= 10) ?? bands[0] ?? 800;
}

function startPractice(theme) {
  if (!lib.hasTheme(theme)) return;
  const saved = store.loadPracticeBand(theme);
  const bands = lib.bandsFor(theme);
  classic.practice = { theme, band: bands.includes(saved) ? saved : startBand(theme) };
  settings.source = "theme";
  settings.theme = theme;
  saveSettings();
  syncPickers();
  classic.current = null;
  classic.finished = true;
  ui.pickNote.textContent = "";
  if (mode !== "classic") setMode("classic"); else classicNext();
}

function stepPractice(win) {
  const pr = classic.practice;
  const bands = lib.bandsFor(pr.theme);
  const i = bands.indexOf(pr.band);
  const floor = startBand(pr.theme);
  if (win && i >= 0 && i + 1 < bands.length) pr.band = bands[i + 1];
  if (!win && i > 0 && bands[i - 1] >= floor) pr.band = bands[i - 1];
  store.savePracticeBand(pr.theme, pr.band);
  renderPractice();
}

function renderPractice() {
  const pr = classic.practice;
  ui.practiceBanner.hidden = !pr;
  if (pr) {
    ui.practiceText.textContent = `Practising ${themeLabel(pr.theme).toLowerCase()}, with puzzles rated ` +
      `${pr.band} to ${pr.band + 99}. Each clean solve moves you up a band; a miss moves you back down.`;
  }
}

ui.practiceStop.addEventListener("click", () => {
  classic.practice = null;
  renderPractice();
  ui.pickNote.textContent = `Practice stopped. Your next puzzle: ${classicDescribe()}.`;
});

/* ---- pickers ---- */

function buildPickers() {
  ui.pickTheme.textContent = "";
  for (const group of THEME_GROUPS) {
    const og = document.createElement("optgroup");
    og.label = group.name;
    for (const [key, name] of group.themes) {
      if (key !== "mix" && !lib.hasTheme(key)) continue;
      const o = document.createElement("option");
      o.value = key;
      o.textContent = name;
      og.append(o);
    }
    if (og.children.length) ui.pickTheme.append(og);
  }
  const families = lib.openingFamilies().sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  ui.openingList.textContent = "";
  for (const [key, count] of families) {
    const label = document.createElement("label");
    const name = openingName(key);
    label.dataset.search = fold(name + " " + key.replace(/_/g, " "));
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "opening";
    input.value = key;
    const text = document.createElement("span");
    text.textContent = name;
    const c = document.createElement("span");
    c.className = "count";
    c.textContent = `${count} puzzles`;
    label.append(input, text, c);
    ui.openingList.append(label);
  }
  if (settings.theme !== "mix" && !lib.hasTheme(settings.theme)) settings.theme = "mix";
  if (!families.some((f) => f[0] === settings.opening)) settings.opening = families.length ? families[0][0] : "";
  syncPickers();
}

function syncPickers() {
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
  ui.openingCount.textContent = `${shown} of ${ui.openingList.children.length} opening families shown. ` +
    `Chosen: ${openingName(settings.opening)}.`;
}

function onPickerChange() {
  settings.theme = ui.pickTheme.value === "mix" || lib.hasTheme(ui.pickTheme.value) ? ui.pickTheme.value : "mix";
  settings.difficulty = DIFFICULTIES.includes(ui.pickDifficulty.value) ? ui.pickDifficulty.value : "normal";
  settings.source = ui.sourceOpening.checked ? "opening" : "theme";
  const picked = ui.openingList.querySelector("input:checked");
  if (picked) settings.opening = picked.value;
  saveSettings();
  classic.practice = null;
  renderPractice();
  renderPickers();
  ui.pickNote.textContent = `Saved. Your next puzzle: ${classicDescribe()}. Press Next puzzle to get it now.`;
}

ui.pickTheme.addEventListener("change", () => { ui.sourceTheme.checked = true; onPickerChange(); });
ui.pickDifficulty.addEventListener("change", onPickerChange);
ui.sourceTheme.addEventListener("change", onPickerChange);
ui.sourceOpening.addEventListener("change", onPickerChange);
ui.openingList.addEventListener("change", () => { ui.sourceOpening.checked = true; onPickerChange(); });
ui.openingSearch.addEventListener("input", filterOpenings);
ui.autoNext.addEventListener("change", () => { settings.autoNext = ui.autoNext.checked; saveSettings(); });

/* ---------------------------------------------------------------- Daily (and the archive) */

const daily = { puzzle: null, date: "", today: false, nav: 0 };

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function dailyRows(year) { return lib.dailyYear(year); }

/* Today's puzzle: today's date if the archive has it, otherwise the same
 * day and month in the latest year that has it. */
async function dailyForToday() {
  const today = localToday();
  const exact = (await dailyRows(today.slice(0, 4))).find((r) => r[0] === today);
  if (exact) return exact;
  const md = today.slice(5);
  for (const y of lib.dailyYears().reverse()) {
    const hit = (await dailyRows(y)).find((r) => r[0].slice(5) === md);
    if (hit) return hit;
  }
  // A day missing from every year: a fixed pick from the whole archive.
  const all = [];
  for (const y of lib.dailyYears()) all.push(...await dailyRows(y));
  if (!all.length) return null;
  const n = Math.floor(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) / 86400000);
  return all[n % all.length];
}

/* The archive entry on a date, or the nearest one before it (or after it, if dir > 0). */
async function dailyNear(date, dir) {
  const years = lib.dailyYears();
  const order = dir > 0 ? years.filter((y) => y >= date.slice(0, 4)) : years.filter((y) => y <= date.slice(0, 4)).reverse();
  for (const y of order) {
    const rows = await dailyRows(y);
    const hits = dir > 0 ? rows.filter((r) => r[0] >= date) : rows.filter((r) => r[0] <= date);
    if (hits.length) return dir > 0 ? hits[0] : hits[hits.length - 1];
  }
  return null;
}

async function setDailyBounds() {
  const years = lib.dailyYears();
  if (!years.length) return;
  const first = await dailyRows(years[0]);
  const last = await dailyRows(years[years.length - 1]);
  if (first.length) ui.dailyDate.min = first[0][0];
  if (last.length) ui.dailyDate.max = last[last.length - 1][0];
}

async function dailyShow(row, today, note) {
  if (!row) { say("No daily puzzle was found for that date.", "bad"); return; }
  daily.puzzle = lib.dailyToPuzzle(row);
  daily.date = daily.puzzle.date;
  daily.today = today;
  ui.dailyDate.value = daily.date;
  if (mode !== "daily") return;
  startDaily(note);
}

function startDaily(note) {
  if (!player.load(daily.puzzle, { retry: true, onEvent: dailyEvent })) {
    say("This daily puzzle could not be set up. Try another date.", "bad");
    updateButtons();
    return;
  }
  const label = daily.today
    ? `puzzle of the day for ${dayMonth(localToday())} (Lichess daily, ${longDate(daily.date)})`
    : `Lichess daily puzzle of ${longDate(daily.date)}`;
  renderInfo(label);
  const done = store.dailyCounted(daily.puzzle.id);
  ui.dailyNote.textContent = (note ? note + " " : "") + (daily.today
    ? `Today's puzzle is the one Lichess chose on ${longDate(daily.date)}. `
    : `This is the daily puzzle of ${longDate(daily.date)}. `) +
    (done ? "You have played it before, so it will not count again." : "Your first try counts in your stats.");
  updateButtons();
}

async function dailyEnter() {
  const token = enterToken;
  say("Loading the daily puzzle…");
  try {
    await setDailyBounds();
    if (daily.puzzle && token === enterToken) { startDaily(); return; }
    const nav = ++daily.nav;
    const row = await dailyForToday();
    if (token !== enterToken || nav !== daily.nav) return;
    await dailyShow(row, true);
  } catch (e) {
    if (token === enterToken) loadFailed("the daily puzzle");
  }
}

async function dailyGo(date, dir, today) {
  const token = enterToken, nav = ++daily.nav;
  try {
    let row = await dailyNear(date, dir || -1);
    let note = "";
    if (row && row[0] !== date) note = `There is no daily puzzle for ${longDate(date)}; here is the nearest one.`;
    if (!row && !dir) { row = await dailyNear(date, 1); note = `There is no daily puzzle for ${longDate(date)}; here is the nearest one.`; }
    if (token !== enterToken || nav !== daily.nav) return;
    if (!row) { say(dir > 0 ? "That is the latest puzzle in the archive." : "That is the earliest puzzle in the archive."); return; }
    await dailyShow(row, !!today, note);
  } catch (e) {
    if (token === enterToken) loadFailed("the daily puzzle");
  }
}

function nextDay(date, step) {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) + step * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

ui.dailyDate.addEventListener("change", () => { if (/^\d{4}-\d{2}-\d{2}$/.test(ui.dailyDate.value)) dailyGo(ui.dailyDate.value, 0); });
ui.dailyPrev.addEventListener("click", () => { if (daily.date) dailyGo(nextDay(daily.date, -1), -1); });
ui.dailyNext.addEventListener("click", () => { if (daily.date) dailyGo(nextDay(daily.date, 1), 1); });
ui.dailyToday.addEventListener("click", async () => {
  const token = enterToken, nav = ++daily.nav;
  try { const row = await dailyForToday(); if (token === enterToken && nav === daily.nav) await dailyShow(row, true); }
  catch (e) { if (token === enterToken) loadFailed("the daily puzzle"); }
});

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
    say(msg + (daily.today ? " A new puzzle comes tomorrow." : " Try another date in the archive."), "good");
    revealLine();
  } else if (type === "shown") {
    say("That was the solution.");
    revealLine();
  }
  updateButtons();
}

/* ---------------------------------------------------------------- Rush and Streak */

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

const runTarget = (r, n) => RUN_START[r.kind] + RUN_STEP[r.kind] * n;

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
    kind, key, active: true, score: 0, strikes: 0, skipUsed: false, log: [], served: 0, ids: new Set(),
    current: null, nextTheme: null, clock: makeClock(kind === "rush" ? RUSH[key].ms : 0), timer: 0, endText: "",
  };
  (kind === "rush" ? ui.rushSummary : ui.streakSummary).hidden = true;
  setTurnTitle(kind === "rush" ? `Puzzle Rush: ${RUSH[key].label}` : "Puzzle Streak");
  say("Getting the first puzzle…");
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

async function runPick(r) {
  const target = runTarget(r, r.served);
  const theme = r.nextTheme || mixTheme(bandOf(target));
  const exclude = store.seenSet();
  for (const id of r.ids) exclude.add(id);
  const row = await pickFromTheme(theme, target, exclude);
  // Choose the next puzzle's theme now and load its band in the background.
  const nextTarget = runTarget(r, r.served + 1);
  r.nextTheme = mixTheme(bandOf(nextTarget));
  lib.themeBand(r.nextTheme, bandOf(nextTarget)).catch(() => {});
  return row;
}

async function runNext(r) {
  if (r !== run || !r.active) return;
  r.clock.pause();
  const slow = setTimeout(() => { if (r === run && r.active) say("Loading the next puzzle…"); }, 400);
  let tries = 0;
  for (;;) {
    let row = null;
    try { row = await runPick(r); } catch (e) { row = null; }
    if (r !== run || !r.active) { clearTimeout(slow); return; }
    if (!row) { clearTimeout(slow); endRun("error"); return; }
    const puzzle = lib.toPuzzle(row);
    r.ids.add(puzzle.id);
    const ok = player.load(puzzle, {
      retry: false, introMs: 350, replyMs: 250, wrongMs: 650, stepMs: 700,
      onEvent: (type) => runEvent(r, type),
    });
    if (ok) { r.current = puzzle; break; }
    if (++tries > 5) { clearTimeout(slow); endRun("error"); return; }
  }
  clearTimeout(slow);
  r.served += 1;
  store.addSeen(r.current.id);
  r.clock.resume();
  renderInfo(r.kind === "rush" ? `puzzle ${r.served} of the run` : `streak puzzle ${r.served}`);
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
  const bestKey = r.kind === "streak" ? "streak" : r.key;
  const isBest = store.recordBest(bestKey, r.score);
  const best = store.loadBests()[bestKey];
  const why = {
    time: "Time is up.",
    strikes: "Three mistakes: the run is over.",
    mistake: "A wrong move ends the streak.",
    stopped: "You ended the run.",
    left: "The run ended when you left the tab.",
    error: "No more puzzles could be loaded, so the run ended.",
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
  setTurnTitle(kind === "rush" ? "Puzzle Rush" : "Puzzle Streak");
  if (run && run.kind === kind && !run.active && run.endText) say(run.endText);
  else say(kind === "rush" ? "Choose 3 minutes, 5 minutes or Survival to start." : "Press Start a streak to begin.");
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
  if (mode === "daily" && daily.puzzle) { startDaily(); return; }
  if (run && !run.active && (mode === "rush" || mode === "streak")) startRun(run.kind, run.key);
});

/* ---------------------------------------------------------------- Learn */

const learn = { lesson: null, examples: [], ex: 0, step: 0, token: 0 };

function renderLessonList() {
  ui.lessonList.textContent = "";
  for (const level of LEVELS) {
    const h = document.createElement("h3");
    h.textContent = level;
    const ol = document.createElement("ol");
    ol.className = "lesson-links";
    for (const lesson of LESSONS.filter((l) => l.level === level)) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "link-button";
      b.textContent = lesson.title;
      b.addEventListener("click", () => openLesson(lesson.id));
      li.append(b);
      ol.append(li);
    }
    ui.lessonList.append(h, ol);
  }
}

function showLessonIndex() {
  learn.lesson = null;
  learn.token += 1;
  ui.lessonView.hidden = true;
  ui.lessonIndex.hidden = false;
  if (location.hash !== "#learn") history.replaceState(null, "", location.pathname + location.search + "#learn");
}

async function openLesson(id) {
  const lesson = LESSONS.find((l) => l.id === id);
  if (!lesson) { showLessonIndex(); return; }
  const token = ++learn.token;
  learn.lesson = lesson;
  learn.examples = [];
  learn.ex = 0;
  learn.step = 0;
  ui.lessonIndex.hidden = true;
  ui.lessonView.hidden = false;
  ui.lessonLevel.textContent = `${lesson.level} lesson ${LESSONS.filter((l) => l.level === lesson.level).indexOf(lesson) + 1} of ${LESSONS.filter((l) => l.level === lesson.level).length}`;
  ui.lessonTitle.textContent = lesson.title;
  ui.lessonBody.textContent = "";
  for (const para of lesson.intro) {
    const p = document.createElement("p");
    p.textContent = para;
    ui.lessonBody.append(p);
  }
  const about = document.createElement("h3");
  about.textContent = "The idea";
  ui.lessonBody.prepend(about);
  const h = document.createElement("h3");
  h.textContent = "How to spot it";
  const ul = document.createElement("ul");
  for (const tip of lesson.spot) {
    const li = document.createElement("li");
    li.textContent = tip;
    ul.append(li);
  }
  ui.lessonBody.append(h, ul);
  ui.practiceButtons.textContent = "";
  for (const [theme, label] of lesson.practice) {
    if (!lib.hasTheme(theme)) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "button primary";
    b.textContent = label;
    b.addEventListener("click", () => startPractice(theme));
    ui.practiceButtons.append(b);
  }
  const hash = "#learn/" + lesson.id;
  if (location.hash !== hash) history.replaceState(null, "", location.pathname + location.search + hash);
  ui.exampleTitle.textContent = "Examples";
  ui.exampleComment.textContent = "Loading the examples…";
  // On a phone the board sits above the lesson: show the board and the stepper together.
  if (window.matchMedia("(max-width: 59.99rem)").matches) ui.board.closest(".board-col").scrollIntoView({ block: "start" });
  else ui.lessonView.scrollIntoView({ block: "nearest" });
  try {
    const loaded = [];
    for (const ref of lesson.examples) {
      const [theme, band, pid] = ref.split("/");
      const rows = await lib.themeBand(theme, Number(band));
      const row = rows.find((r) => r[0] === pid);
      if (!row) continue;
      const puzzle = lib.toPuzzle(row);
      const steps = lineSteps(puzzle.fen, puzzle.moves);
      const notes = commentLine(puzzle.fen, puzzle.moves);
      if (steps && notes) loaded.push({ puzzle, steps, notes });
    }
    if (token !== learn.token) return;
    learn.examples = loaded;
    if (!loaded.length) { ui.exampleComment.textContent = "The examples could not be loaded."; return; }
    showStep();
  } catch (e) {
    if (token === learn.token) ui.exampleComment.textContent = "The examples could not be loaded. Check your connection and open the lesson again.";
  }
}

/* Step k shows the position after moves[0..k] with the comment on moves[k]. */
function showStep() {
  const ex = learn.examples[learn.ex];
  if (!ex) return;
  const total = ex.puzzle.moves.length - 1;
  const k = clamp(learn.step, 0, total);
  learn.step = k;
  const pos = ex.steps[k + 1];
  const solver = ex.puzzle.fen.split(" ")[1] === "w" ? "black" : "white";
  if (mode === "learn") player.view(pos.fen, pos.lastMove, solver);
  ui.exampleTitle.textContent = `Example ${learn.ex + 1} of ${learn.examples.length} · ${colorName(solver)} to move · rating ${ex.puzzle.rating}`;
  ui.exampleComment.textContent = ex.notes[k];
  ui.stepCount.textContent = k === 0 ? "The puzzle position" : `Move ${k} of ${total}`;
  ui.stepBack.disabled = k === 0;
  ui.stepNext.disabled = k >= total;
  ui.examplePrev.disabled = learn.ex === 0;
  ui.exampleNext.disabled = learn.ex >= learn.examples.length - 1;
}

ui.lessonBack.addEventListener("click", showLessonIndex);
ui.stepBack.addEventListener("click", () => { learn.step -= 1; showStep(); });
ui.stepNext.addEventListener("click", () => { learn.step += 1; showStep(); });
ui.examplePrev.addEventListener("click", () => { learn.ex = Math.max(0, learn.ex - 1); learn.step = 0; showStep(); });
ui.exampleNext.addEventListener("click", () => { learn.ex = Math.min(learn.examples.length - 1, learn.ex + 1); learn.step = 0; showStep(); });

function learnEnter(lessonId) {
  if (lessonId) openLesson(lessonId);
  else if (learn.lesson) showStep();
  else showLessonIndex();
}

/* ---------------------------------------------------------------- Stats */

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
    ui.resetNote.textContent = "This clears your rating estimate, counts, theme table, practice levels and best scores in this browser.";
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
ui.next.addEventListener("click", () => { classic.finished = true; classicNext(); });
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

function parseHash() {
  const h = location.hash.replace(/^#/, "");
  const [m, sub] = h.split("/");
  return { mode: MODES.includes(m) ? m : "classic", sub: sub || "" };
}

function setMode(next, sub) {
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
  if (mode !== "learn") {
    const hash = mode === "classic" ? "" : "#" + mode;
    if (location.hash !== hash) history.replaceState(null, "", location.pathname + location.search + hash);
  }
  renderHud();
  if (mode === "classic") classicEnter();
  else if (mode === "learn") learnEnter(sub);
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
  const want = parseHash();
  if (want.mode !== mode) setMode(want.mode, want.sub);
  else if (mode === "learn" && want.sub && (!learn.lesson || learn.lesson.id !== want.sub)) openLesson(want.sub);
});

/* ---------------------------------------------------------------- start */

renderLessonList();
lib.loadIndex().then(() => {
  buildPickers();
  const start = parseHash();
  setMode(start.mode, start.sub);
}).catch(() => {
  say("The puzzle library could not be loaded. Check your connection, then reload the page.", "bad");
});
