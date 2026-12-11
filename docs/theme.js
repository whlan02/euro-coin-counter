(function () {
  "use strict";

  var STORAGE_KEY = "euro-coin-theme";
  var mq = window.matchMedia("(prefers-color-scheme: dark)");
  var explicit = null;

  function systemTheme() {
    return mq.matches ? "dark" : "light";
  }

  function readSaved() {
    try {
      var value = localStorage.getItem(STORAGE_KEY);
      if (value === "light" || value === "dark") return value;
    } catch (e) {
      /* private mode / blocked storage */
    }
    return null;
  }

  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function themeColor(theme) {
    return theme === "dark" ? "#141513" : "#f4f1ea";
  }

  function updateToggle() {
    var btn = document.getElementById("theme-toggle");
    if (!btn) return;
    var key = currentTheme() === "dark" ? "themeToLight" : "themeToDark";
    var label = window.EuroCoinI18n ? window.EuroCoinI18n.t(key) : key;
    btn.setAttribute("aria-label", label);
    btn.setAttribute("title", label);
  }

  function apply(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    var cs = document.getElementById("meta-color-scheme");
    if (cs) cs.setAttribute("content", theme);
    var tc = document.getElementById("meta-theme-color");
    if (tc) tc.setAttribute("content", themeColor(theme));
    updateToggle();
  }

  function onSystemChange() {
    if (explicit) return;
    apply(systemTheme());
  }

  function init() {
    explicit = readSaved();
    apply(explicit || systemTheme());
    if (mq.addEventListener) mq.addEventListener("change", onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);

    var btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var next = currentTheme() === "dark" ? "light" : "dark";
        explicit = next;
        try {
          localStorage.setItem(STORAGE_KEY, next);
        } catch (e) {
          /* ignore */
        }
        apply(next);
      });
    }

    window.addEventListener("languagechange", updateToggle);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
