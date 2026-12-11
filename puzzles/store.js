/* 4pchess.net chess puzzles: what the page keeps in this browser.
 * Offered under the GNU General Public License, version 3 (GPL-3.0).
 * Source: https://github.com/FreyjaNellora/4pchess.net
 *
 * Everything here lives in localStorage on the visitor's own device:
 * no cookies, nothing sent anywhere.
 */

const KEYS = {
  stats: "puzzles.stats",          // rated puzzles: rating estimate, counts, run of solves
  themes: "puzzles.themes",        // per theme: [solved, missed]
  bests: "puzzles.bests",          // best rush and streak scores
  settings: "puzzles.settings",    // picker choices (kept by Reset)
  dailyDone: "puzzles.dailyDone",  // daily puzzle ids already counted
  seen: "puzzles.seen",            // recently shown puzzle ids, to avoid repeats (kept by Reset)
  oldDaily: "puzzles.daily",       // no longer used; removed on load
};

export function readJson(key) {
  try { const t = localStorage.getItem(key); return t ? JSON.parse(t) : null; } catch (e) { return null; }
}
export function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}
function removeKey(key) {
  try { localStorage.removeItem(key); } catch (e) { /* storage unavailable */ }
}
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const count = (x) => (Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);

/* ---- settings ---- */
export function loadSettings() { return readJson(KEYS.settings) || {}; }
export function saveSettings(s) { writeJson(KEYS.settings, s); }

/* ---- rated puzzles ---- */
function freshStats() { return { rating: 1500, played: 0, solved: 0, streak: 0, best: 0 }; }
export function loadStats() {
  const saved = readJson(KEYS.stats);
  const s = freshStats();
  if (saved && typeof saved === "object") {
    for (const k of Object.keys(s)) if (Number.isFinite(saved[k]) && saved[k] >= 0) s[k] = saved[k];
  }
  return s;
}

/* Simple Elo update against the puzzle's rating; larger steps at first. */
export function recordRated(puzzleRating, win) {
  const s = loadStats();
  if (Number.isFinite(puzzleRating)) {
    const expected = 1 / (1 + Math.pow(10, (puzzleRating - s.rating) / 400));
    const k = s.played < 10 ? 48 : s.played < 30 ? 32 : 20;
    s.rating = clamp(Math.round(s.rating + k * ((win ? 1 : 0) - expected)), 400, 3300);
  }
  s.played += 1;
  if (win) { s.solved += 1; s.streak += 1; s.best = Math.max(s.best, s.streak); } else s.streak = 0;
  writeJson(KEYS.stats, s);
  return s;
}

/* ---- per-theme dashboard ---- */
export function loadThemes() {
  const saved = readJson(KEYS.themes);
  const out = {};
  if (saved && typeof saved === "object") {
    for (const [k, v] of Object.entries(saved)) {
      if (/^[A-Za-z0-9_-]{1,60}$/.test(k) && Array.isArray(v)) out[k] = [count(v[0]), count(v[1])];
    }
  }
  return out;
}
export function recordThemes(themes, win) {
  const t = loadThemes();
  for (const key of themes) {
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(key)) continue;
    const row = t[key] || [0, 0];
    row[win ? 0 : 1] += 1;
    t[key] = row;
  }
  writeJson(KEYS.themes, t);
}

/* ---- best scores: rush3, rush5, survival, streak ---- */
export function loadBests() {
  const saved = readJson(KEYS.bests) || {};
  return { rush3: count(saved.rush3), rush5: count(saved.rush5), survival: count(saved.survival), streak: count(saved.streak) };
}
/* Returns true if score is a new best. */
export function recordBest(kind, score) {
  const b = loadBests();
  if (!(kind in b) || score <= b[kind]) return false;
  b[kind] = score;
  writeJson(KEYS.bests, b);
  return true;
}

/* ---- daily puzzles already counted ---- */
export function dailyCounted(id) {
  const list = readJson(KEYS.dailyDone);
  return Array.isArray(list) && list.includes(id);
}
export function markDailyCounted(id) {
  const list = (readJson(KEYS.dailyDone) || []).filter((x) => typeof x === "string").slice(-30);
  if (!list.includes(id)) list.push(id);
  writeJson(KEYS.dailyDone, list);
}

/* ---- recently shown puzzles, so no mode repeats them soon ---- */
const SEEN_MAX = 3000;
let seenCache = null;
export function seenSet() {
  if (!seenCache) {
    const list = readJson(KEYS.seen);
    seenCache = Array.isArray(list) ? list.filter((x) => typeof x === "string" && x.length < 20) : [];
  }
  return new Set(seenCache);
}
export function addSeen(id) {
  seenSet();
  if (seenCache.includes(id)) return;
  seenCache.push(id);
  if (seenCache.length > SEEN_MAX) seenCache = seenCache.slice(-SEEN_MAX);
  writeJson(KEYS.seen, seenCache);
}
removeKey(KEYS.oldDaily);

/* ---- reset: all stats, theme counts and best scores (not settings) ---- */
export function resetAll() {
  removeKey("puzzles.practice");
  removeKey(KEYS.stats);
  removeKey(KEYS.themes);
  removeKey(KEYS.bests);
  removeKey(KEYS.dailyDone);
}

/* ---- practice band per theme, so "Practice this" resumes where you were ---- */
const PRACTICE_KEY = "puzzles.practice";
export function loadPracticeBand(theme) {
  const p = readJson(PRACTICE_KEY);
  return p && Number.isFinite(p[theme]) ? p[theme] : null;
}
export function savePracticeBand(theme, band) {
  const p = readJson(PRACTICE_KEY) || {};
  if (/^[A-Za-z0-9_-]{1,60}$/.test(theme)) p[theme] = band;
  writeJson(PRACTICE_KEY, p);
}
