/* MyPDFToolBox — shared behaviour: theme toggle + tool filtering */
(function () {
  "use strict";

  var THEME_KEY = "mypdftoolbox-theme";
  var root = document.documentElement;

  /* ---------- Theme ---------- */
  function prefersDark() {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function readTheme() {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch (err) {
      return null;
    }
  }

  function storeTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (err) {
      /* Storage can be blocked; the toggle still works for this page view. */
    }
  }

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    var isDark = theme === "dark";
    var toggles = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < toggles.length; i++) {
      toggles[i].setAttribute("aria-pressed", String(isDark));
      toggles[i].setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
      toggles[i].setAttribute("title", isDark ? "Switch to light mode" : "Switch to dark mode");
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", isDark ? "#12131b" : "#f6f6fb");
    }
  }

  function initTheme() {
    var stored = readTheme();
    applyTheme(stored === "dark" || stored === "light" ? stored : prefersDark() ? "dark" : "light");

    var toggles = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < toggles.length; i++) {
      toggles[i].addEventListener("click", function () {
        applyTheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark");
        storeTheme(root.getAttribute("data-theme"));
      });
    }

    if (window.matchMedia) {
      var query = window.matchMedia("(prefers-color-scheme: dark)");
      var onChange = function (event) {
        if (!readTheme()) {
          applyTheme(event.matches ? "dark" : "light");
        }
      };
      if (query.addEventListener) {
        query.addEventListener("change", onChange);
      } else if (query.addListener) {
        query.addListener(onChange);
      }
    }
  }

  /* ---------- Tool filter ---------- */
  function initFilters() {
    var pills = document.querySelectorAll("[data-filter]");
    var cards = document.querySelectorAll("[data-category]");
    var empty = document.getElementById("grid-empty");
    var count = document.getElementById("tools-count");
    var total = cards.length;
    var readyTotal = document.querySelectorAll(".tool-grid a.tool-card").length;

    if (!pills.length || !cards.length) {
      return;
    }

    function apply(category) {
      var shown = 0;
      var shownReady = 0;
      for (var i = 0; i < pills.length; i++) {
        pills[i].setAttribute("aria-pressed", String(pills[i].getAttribute("data-filter") === category));
      }
      for (var j = 0; j < cards.length; j++) {
        var matches = category === "all" || cards[j].getAttribute("data-category") === category;
        if (matches) {
          cards[j].removeAttribute("hidden");
          shown++;
          if (cards[j].querySelector("a.tool-card")) {
            shownReady++;
          }
        } else {
          cards[j].setAttribute("hidden", "");
        }
      }
      if (empty) {
        empty.hidden = shown !== 0;
      }
      if (count) {
        count.textContent =
          (category === "all" ? total + " tools" : shown + (shown === 1 ? " tool" : " tools")) +
          " · " +
          (category === "all" ? readyTotal : shownReady) +
          " ready now";
      }
    }

    for (var i = 0; i < pills.length; i++) {
      pills[i].addEventListener("click", function () {
        apply(this.getAttribute("data-filter"));
      });
    }

    apply("all");
  }

  function init() {
    initTheme();
    initFilters();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
