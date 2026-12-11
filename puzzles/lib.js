/* 4pchess.net chess puzzles: the puzzle library hosted on this site.
 * Offered under the GNU General Public License, version 3 (GPL-3.0).
 * Source: https://github.com/FreyjaNellora/4pchess.net
 *
 * The library (lib/) holds puzzles from the Lichess puzzle database (CC0),
 * split into small JSON files that are loaded only when needed and kept
 * in memory for the visit:
 *   lib/index.json                  themes, counts per rating band, openings, daily years
 *   lib/themes/<theme>/<band>.json  [id, fen, moves, rating, [theme indexes]]
 *   lib/openings/<Family>.json      the same, sorted by rating
 *   lib/daily/<year>.json           [date, id, fen, moves, rating, [theme indexes]]
 * The FEN is the position before the opponent's last move; the first move
 * of "moves" is that move, then the solver's and the opponent's moves alternate.
 */

const BASE = "lib/";
const cache = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(path) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(800 * attempt);
    try {
      const res = await fetch(BASE + path, { credentials: "same-origin" });
      if (res.ok) return await res.json();
      lastError = new Error(`Could not load ${path} (error ${res.status})`);
      if (res.status === 404) break;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error(`Could not load ${path}`);
}

function load(path) {
  if (!cache.has(path)) {
    const p = fetchJson(path);
    cache.set(path, p);
    p.catch(() => cache.delete(path));   // a failed file may be tried again later
  }
  return cache.get(path);
}

let index = null;

/* The library index; everything else is checked against it. */
export async function loadIndex() {
  if (!index) index = await load("index.json");
  return index;
}

export const BAND = 100;

/* Bands (lowest rating of each 100-point band) that hold puzzles for a theme. */
export function bandsFor(theme) {
  const c = index && index.counts[theme];
  return c ? Object.keys(c).map(Number).filter((b) => c[b] > 0).sort((a, b) => a - b) : [];
}
export function countAt(theme, band) {
  const c = index && index.counts[theme];
  return c ? c[band] || 0 : 0;
}
export const hasTheme = (theme) => !!(index && index.counts[theme]);
export const openingFamilies = () => (index ? Object.entries(index.openings) : []);
export const dailyYears = () => (index ? index.daily_years.slice().sort() : []);

export function themeBand(theme, band) {
  if (!hasTheme(theme) || !countAt(theme, band)) return Promise.resolve([]);
  return load(`themes/${encodeURIComponent(theme)}/${band}.json`);
}
export function openingList(family) {
  if (!index || !(family in index.openings)) return Promise.resolve([]);
  return load(`openings/${encodeURIComponent(family)}.json`);
}
export function dailyYear(year) {
  if (!index || !index.daily_years.includes(String(year))) return Promise.resolve([]);
  return load(`daily/${year}.json`);
}

function names(indexes) {
  return Array.isArray(indexes) ? indexes.map((i) => index.themes[i]).filter(Boolean) : [];
}

/* A library row as a puzzle: { id, fen, moves, rating, themes }. */
export function toPuzzle(row) {
  return { id: String(row[0]), fen: row[1], moves: String(row[2]).split(" "), rating: row[3], themes: names(row[4]) };
}
/* A daily row as a puzzle, with its date. */
export function dailyToPuzzle(row) {
  return { date: row[0], id: String(row[1]), fen: row[2], moves: String(row[3]).split(" "), rating: row[4], themes: names(row[5]) };
}
