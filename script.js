/* Hornet site script — local only.
 *
 * This page makes no network requests, sets no cookies and does no
 * tracking. The only stored state is the two choices and the theme
 * preference, kept in this browser's local storage.
 *
 * The #send-stub button stays disabled and unwired until a launch and a
 * privacy review are approved. Do not enable it or attach a handler to it.
 */
"use strict";

function systemPrefersDark() {
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/* Apply the theme before first paint to avoid a flash. */
(function () {
  var root = document.documentElement;
  root.dataset.js = ""; /* enables JS-only UI (the theme toggle) */
  var saved = null;
  try { saved = localStorage.getItem("hornet.theme"); } catch (e) { /* storage unavailable */ }
  var dark = saved ? saved === "dark" : systemPrefersDark();
  root.dataset.theme = dark ? "dark" : "light";
})();

var KEYS = {
  record: "hornet.choice.record",
  training: "hornet.choice.training",
  theme: "hornet.theme",
};

function storeGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function storeSet(key, value) { try { localStorage.setItem(key, value); return true; } catch (e) { return false; } }
function storeRemove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }

document.addEventListener("DOMContentLoaded", function () {
  var status = document.getElementById("page-status");
  var themeToggle = document.getElementById("theme-toggle");
  var systemDark = window.matchMedia("(prefers-color-scheme: dark)");

  function announce(text) { if (status) status.textContent = text; }

  function applyTheme(mode) {
    document.documentElement.dataset.theme = mode;
    if (themeToggle) themeToggle.textContent = mode === "dark" ? "Light mode" : "Dark mode";
  }
  applyTheme(document.documentElement.dataset.theme);

  /* Follow the system theme while no preference has been saved. */
  if (systemDark.addEventListener) {
    systemDark.addEventListener("change", function (e) {
      if (storeGet(KEYS.theme) === null) applyTheme(e.matches ? "dark" : "light");
    });
  }

  themeToggle.addEventListener("click", function () {
    var next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    if (!storeSet(KEYS.theme, next)) announce("This browser would not let the page save the theme.");
    applyTheme(next);
  });

  /* The two choices (A and B). Both default to OFF. */
  var choices = [
    { id: "choice-record", key: KEYS.record },
    { id: "choice-training", key: KEYS.training },
  ];

  choices.forEach(function (c) {
    var input = document.getElementById(c.id);
    if (!input) return; /* pages without the choices box (e.g. rules/) */
    input.addEventListener("change", function () {
      if (storeSet(c.key, input.checked ? "on" : "off")) {
        announce("Saved. This preference stays in this browser only.");
      } else {
        announce("This browser would not let the page save that preference.");
      }
    });
    /* Off unless a previous visit in this browser turned it on. */
    input.checked = storeGet(c.key) === "on";
  });

  var deleteStored = document.getElementById("delete-stored");
  if (deleteStored) deleteStored.addEventListener("click", function () {
    Object.keys(KEYS).forEach(function (name) { storeRemove(KEYS[name]); });
    choices.forEach(function (c) { var el = document.getElementById(c.id); if (el) el.checked = false; });
    applyTheme(systemPrefersDark() ? "dark" : "light");
    announce("Deleted everything this page stored on this device.");
  });

  /* SENDING STUB: see the note at the top of this file. #send-stub stays disabled. */
});
