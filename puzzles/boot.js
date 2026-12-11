/* 4pchess.net chess puzzles: runs before first paint.
 * Offered under the GNU General Public License, version 3 (GPL-3.0).
 * Source: https://github.com/FreyjaNellora/4pchess.net
 *
 * Uses the light or dark choice saved on the home page, if there is one;
 * otherwise the page follows the system setting (prefers-color-scheme).
 */
"use strict";
(function () {
  var saved = null;
  try { saved = localStorage.getItem("hornet.theme"); } catch (e) { /* storage unavailable */ }
  if (saved === "dark" || saved === "light") document.documentElement.dataset.theme = saved;

  /* If the board libraries never arrive (blocked or offline), say so. */
  window.setTimeout(function () {
    if (window.puzzlesStarted) return;
    var status = document.getElementById("status");
    if (status) {
      status.textContent = "The puzzle board could not load. Check your internet connection, then reload the page.";
      status.setAttribute("data-tone", "bad");
    }
  }, 20000);
})();
