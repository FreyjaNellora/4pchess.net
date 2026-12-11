/* 4pchess.net chess puzzles: requests to Lichess's public puzzle API.
 * Offered under the GNU General Public License, version 3 (GPL-3.0).
 * Source: https://github.com/FreyjaNellora/4pchess.net
 *
 * Gentle by design, as the API documentation asks: one request at a time,
 * at least MIN_GAP_MS between request starts, no cookies, and after an
 * HTTP 429 answer no request at all for a full minute (longer if it
 * repeats). That pause holds for every request, survives a page reload
 * for the rest of the browser session, and a request nobody needs any
 * more (for example after a run ends) is dropped instead of retried.
 */

const BASE = "https://lichess.org/api/puzzle";
const MIN_GAP_MS = 1500;
const PAUSE_KEY = "puzzles.notBefore";

let chain = Promise.resolve();
let lastStart = 0;
let busyStreak = 0;
let notBefore = readPause();
let note = () => {};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readPause() {
  try {
    const t = Number(sessionStorage.getItem(PAUSE_KEY));
    return Number.isFinite(t) && t > Date.now() && t < Date.now() + 10 * 60 * 1000 ? t : 0;
  } catch (e) { return 0; }
}
function setPause(t) {
  notBefore = t;
  try { sessionStorage.setItem(PAUSE_KEY, String(t)); } catch (e) { /* storage unavailable */ }
}

/* fn(text) shows or clears ("") the short network note on the page. */
export function onNetNote(fn) { note = fn; }

function cancelled() {
  const err = new Error("No longer needed");
  err.cancelled = true;
  return err;
}

/* Waits until a request may start; counts down out loud when it is long. */
async function waitTurn(prefix, wanted) {
  for (;;) {
    const wait = Math.max(lastStart + MIN_GAP_MS, notBefore) - Date.now();
    if (wait <= 0) { note(""); return; }
    if (!wanted()) { note(""); throw cancelled(); }
    if (wait > MIN_GAP_MS) note(`${prefix} ${Math.ceil(wait / 1000)} s.`);
    await sleep(Math.min(wait, 1000));
  }
}

async function fetchJson(url, valid, wanted) {
  let failures = 0;
  let prefix = "Lichess is busy, retrying in";
  for (;;) {
    await waitTurn(prefix, wanted);
    if (!wanted()) throw cancelled();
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
      if (data && valid(data)) { busyStreak = 0; note(""); return data; }
      failures += 1;
    } else if (res && res.status === 429) {
      busyStreak += 1;
      setPause(Date.now() + Math.min(60 * busyStreak, 300) * 1000);
      prefix = "Lichess is busy, retrying in";
      continue;
    } else if (res && res.status >= 400 && res.status < 500) {
      const err = new Error("Lichess answered with error " + res.status);
      err.status = res.status;
      throw err;
    } else {
      failures += 1;
    }
    prefix = "Could not reach Lichess, retrying in";
    lastStart = Date.now() + Math.min(5 * Math.pow(2, failures - 1), 60) * 1000 - MIN_GAP_MS;
  }
}

function queued(url, valid, wanted) {
  const want = wanted || (() => true);
  const run = () => fetchJson(url, valid, want);
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

const isPuzzle = (d) => !!(d && d.puzzle && d.game);

/* One random puzzle. angle: a theme or opening key ("mix" means any). */
export function getNext(angle, difficulty, wanted) {
  const q = new URLSearchParams();
  if (angle && angle !== "mix") q.set("angle", angle);
  if (difficulty) q.set("difficulty", difficulty);
  return queued(`${BASE}/next?${q}`, isPuzzle, wanted);
}

/* Several puzzles in one request (nb up to 50). Returns an array. */
export async function getBatch(angle, difficulty, nb, wanted) {
  const q = new URLSearchParams();
  q.set("nb", String(Math.max(1, Math.min(50, nb | 0))));
  if (difficulty) q.set("difficulty", difficulty);
  const data = await queued(`${BASE}/batch/${encodeURIComponent(angle || "mix")}?${q}`,
    (d) => !!(d && Array.isArray(d.puzzles)), wanted);
  return data.puzzles.filter(isPuzzle);
}

/* Lichess's puzzle of the day. */
export function getDaily(wanted) {
  return queued(`${BASE}/daily`, isPuzzle, wanted);
}
