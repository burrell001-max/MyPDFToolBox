/* MyPDFToolBox — navbar dropdowns and mobile menu.
   Built from one place so every page keeps the same navigation. */
(function () {
  "use strict";

  var header = document.querySelector(".site-header");
  var nav = document.querySelector(".nav");
  var list = nav && nav.querySelector(".nav-list");
  var headerInner = header && header.querySelector(".header-inner");

  if (!header || !nav || !list || !headerInner) {
    return;
  }

  header.setAttribute("data-js-nav", "true");
  nav.id = "site-nav";

  /* ---------- Icons (original, drawn for this site) ---------- */
  function svg(paths) {
    return (
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      paths +
      "</svg>"
    );
  }

  var ICONS = {
    image: svg(
      '<rect x="3" y="4" width="18" height="16" rx="2.5"></rect>' +
        '<circle cx="8.2" cy="9.2" r="1.5"></circle>' +
        '<path d="m3.6 17.6 4.8-4.8 3.4 3.4 2.4-2.4 4.6 4.4"></path>'
    ),
    doc: svg(
      '<path d="M6 2.8h7.2L18.6 8v13.2H6z"></path><path d="M13 2.9V8.2h5.2"></path>' +
        '<path d="M8.8 12.2h6.4M8.8 15.8h4.4"></path>'
    ),
    slides: svg(
      '<rect x="2.8" y="3.8" width="18.4" height="12.6" rx="2"></rect>' +
        '<path d="M12 16.4v3.2M8.4 19.6h7.2"></path><path d="m10.4 8 3.6 2.1-3.6 2.1z"></path>'
    ),
    table: svg(
      '<rect x="3" y="4" width="18" height="16" rx="2"></rect>' +
        '<path d="M3 9.4h18M3 14.6h18M9.2 9.4V20M15 9.4V20"></path>'
    ),
    code: svg(
      '<path d="m8.4 8.2-4 3.8 4 3.8"></path><path d="m15.6 8.2 4 3.8-4 3.8"></path>' +
        '<path d="m13.4 5-2.8 14"></path>'
    ),
    fileCheck: svg(
      '<path d="M6 2.8h7.2L18.6 8v13.2H6z"></path><path d="M13 2.9V8.2h5.2"></path>' +
        '<path d="m8.8 15.4 2 2 4-4.4"></path>'
    ),
    merge: svg(
      '<rect x="3" y="3" width="8" height="8" rx="2.2"></rect>' +
        '<rect x="13" y="13" width="8" height="8" rx="2.2"></rect>' +
        '<path d="M11 7h4.2A1.8 1.8 0 0 1 17 8.8V11"></path>' +
        '<path d="M13 17H8.8A1.8 1.8 0 0 1 7 15.2V13"></path>'
    ),
    split: svg(
      '<rect x="3" y="3" width="18" height="18" rx="2.5"></rect>' +
        '<path d="M12 3.5v17" stroke-dasharray="2.4 2.8"></path>' +
        '<path d="m7.6 9.2 1.8 2.8-1.8 2.8"></path><path d="m16.4 9.2-1.8 2.8 1.8 2.8"></path>'
    ),
    grid: svg(
      '<rect x="3" y="3" width="7" height="7" rx="1.8"></rect>' +
        '<rect x="14" y="3" width="7" height="7" rx="1.8"></rect>' +
        '<rect x="3" y="14" width="7" height="7" rx="1.8"></rect>' +
        '<rect x="14" y="14" width="7" height="7" rx="1.8"></rect>'
    ),
    trash: svg(
      '<path d="M4 6.6h16"></path><path d="M9.2 6.6V4.4h5.6v2.2"></path>' +
        '<path d="M6.4 6.6 7.3 19a2.4 2.4 0 0 0 2.4 2.2h4.6a2.4 2.4 0 0 0 2.4-2.2l.9-12.4"></path>' +
        '<path d="M10.4 10.6v6.2M13.6 10.6v6.2"></path>'
    ),
    rotate: svg(
      '<path d="M20.2 12a8.2 8.2 0 1 1-2.4-5.8"></path><path d="M20.4 4.2v4.6h-4.6"></path>' +
        '<rect x="9" y="9" width="6" height="6" rx="1.4"></rect>'
    ),
    compress: svg(
      '<rect x="4" y="2.8" width="16" height="18.4" rx="2.6"></rect>' +
        '<path d="M8 8.5h8M8 15.5h8"></path><path d="M12 5.4v1.4M12 17.2v1.4"></path>' +
        '<path d="m9.8 11 2.2 2.2L14.2 11"></path>'
    ),
    repair: svg(
      '<g transform="rotate(-45 12 12)"><rect x="8.4" y="2.6" width="7.2" height="18.8" rx="3.6"></rect>' +
        '<path d="M12 8v8"></path></g>'
    ),
    scan: svg(
      '<path d="M4 8.4V6a2 2 0 0 1 2-2h2.4M15.6 4H18a2 2 0 0 1 2 2v2.4"></path>' +
        '<path d="M20 15.6V18a2 2 0 0 1-2 2h-2.4M8.4 20H6a2 2 0 0 1-2-2v-2.4"></path>' +
        '<path d="M8 9.6h8M8 14.4h5"></path>'
    ),
    numbers: svg(
      '<rect x="4" y="2.9" width="16" height="18.2" rx="2.6"></rect>' +
        '<path d="M8 7.6h5.5M8 11.4h8"></path><path d="M14.2 14.8h2.6v4.4"></path>'
    ),
    watermark: svg(
      '<path d="M12 3.4c3.1 3.9 5.4 6.6 5.4 9.5a5.4 5.4 0 1 1-10.8 0c0-2.9 2.3-5.6 5.4-9.5Z"></path>' +
        '<path d="M9.4 13.8a2.8 2.8 0 0 0 2.8 2.8"></path>'
    ),
    crop: svg(
      '<path d="M6.2 2.8v13.4a2 2 0 0 0 2 2h13"></path>' +
        '<path d="M2.8 6.2h13.4a2 2 0 0 1 2 2v13"></path>'
    ),
    pencil: svg(
      '<path d="m4 20 1.2-4.6L16.4 4.2a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8Z"></path>' +
        '<path d="m14.6 6 3.4 3.4"></path>'
    ),
    shield: svg(
      '<path d="M12 2.8 19.4 6v6.2c0 4.4-3.1 7.6-7.4 9-4.3-1.4-7.4-4.6-7.4-9V6z"></path>' +
        '<path d="m8.8 11.8 2.2 2.2 4.2-4.4"></path>'
    ),
    unlock: svg(
      '<rect x="4.4" y="10.6" width="15.2" height="10.2" rx="2.4"></rect>' +
        '<path d="M7.8 10.6V7.8a4.2 4.2 0 0 1 8-1.8"></path><circle cx="12" cy="15.6" r="1.3"></circle>'
    ),
    signature: svg(
      '<path d="M3.4 16.6c2.8 0 3.4-8.6 5.6-8.6 1.8 0 .6 6.6 3 6.6 1.6 0 2-3.2 3.6-3.2 1.2 0 1.2 2.2 2.6 2.2 1 0 1.6-.8 2.4-1.6"></path>' +
        '<path d="M3.4 20.4h17.2"></path>'
    ),
    redact: svg(
      '<path d="M6 2.8h7.2L18.6 8v13.2H6z"></path><path d="M13 2.9V8.2h5.2"></path>' +
        '<rect x="8.4" y="12" width="7.2" height="2.8" rx="1"></rect>'
    )
  };

  /* ---------- Menu data ---------- */
  /* The conversions that work. Formats that are not built yet are parked in the
     comments below: to bring one back, uncomment its line, add a matching card to
     index.html and a URL to sitemap.xml. */
  var CONVERT = {
    id: "nav-dd-convert",
    label: "Convert PDF",
    panelLabel: "Convert PDF tools",
    groups: [
      {
        title: "Convert to PDF",
        items: [
          { title: "JPG to PDF", icon: "image", href: "jpg-to-pdf.html" },
          { title: "Word to PDF", icon: "doc", href: "word-to-pdf.html" },
          { title: "Excel to PDF", icon: "table", href: "excel-to-pdf.html" },
          { title: "HTML to PDF", icon: "code", href: "html-to-pdf.html" }
          /*
          { title: "PowerPoint to PDF", icon: "slides", soon: true }
          */
        ]
      },
      {
        title: "Convert from PDF",
        items: [
          { title: "PDF to JPG", icon: "image", href: "pdf-to-jpg.html" },
          { title: "PDF to PowerPoint", icon: "slides", href: "pdf-to-powerpoint.html" },
          { title: "PDF to Word", icon: "doc", href: "pdf-to-word.html" }
          /*
          { title: "PDF to Excel", icon: "table", soon: true },
          { title: "PDF to PDF/A", icon: "fileCheck", soon: true }
          */
        ]
      }
    ]
  };

  var ALL_TOOLS = {
    id: "nav-dd-all",
    label: "All PDF Tools",
    panelLabel: "All PDF tools",
    mega: true,
    groups: [
      {
        title: "Organize",
        items: [
          { title: "Merge PDF", icon: "merge", href: "merge-pdf.html" },
          { title: "Split PDF", icon: "split", href: "split-pdf.html" },
          { title: "Organize PDF", icon: "grid", href: "organize-pdf.html" },
          { title: "Delete Pages", icon: "trash", href: "delete-pages.html" },
          { title: "Rotate PDF", icon: "rotate", href: "rotate-pdf.html" }
        ]
      },
      {
        title: "Optimize",
        items: [
          { title: "Compress PDF", icon: "compress", href: "compress-pdf.html" },
          { title: "Repair PDF", icon: "repair", href: "repair-pdf.html" },
          { title: "OCR PDF", icon: "scan", href: "ocr-pdf.html" }
        ]
      },
      {
        title: "Edit",
        items: [
          { title: "Page Numbers", icon: "numbers", href: "page-numbers.html" },
          { title: "Watermark", icon: "watermark", href: "watermark.html" },
          { title: "Crop PDF", icon: "crop", href: "crop-pdf.html" },
          { title: "Edit PDF", icon: "pencil", href: "edit-pdf.html" }
        ]
      }
      ,
      {
        title: "Security",
        items: [
          { title: "Protect PDF", icon: "shield", href: "protect-pdf.html" },
          { title: "Unlock PDF", icon: "unlock", href: "unlock-pdf.html" },
          { title: "Sign PDF", icon: "signature", href: "sign-pdf.html" },
          { title: "Redact PDF", icon: "redact", href: "redact-pdf.html" }
        ]
      }
    ]
  };

  var CHEVRON =
    '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="m6 9.5 6 6 6-6"></path></svg>';

  function itemMarkup(item) {
    var icon = ICONS[item.icon] || ICONS.doc;
    var label = '<span class="dd-label">' + item.title + "</span>";
    if (item.soon) {
      return (
        "<li><span class=\"dd-item is-soon\">" +
        '<span class="dd-icon">' + icon + "</span>" +
        label +
        '<span class="soon-badge">Soon</span>' +
        '<span class="sr-only">(not available yet)</span>' +
        "</span></li>"
      );
    }
    return (
      "<li><a class=\"dd-item\" href=\"" + item.href + "\">" +
      '<span class="dd-icon">' + icon + "</span>" +
      label +
      "</a></li>"
    );
  }

  function groupMarkup(group) {
    var items = "";
    for (var i = 0; i < group.items.length; i++) {
      items += itemMarkup(group.items[i]);
    }
    return (
      '<div class="dd-col">' +
      '<p class="dd-col-title">' + group.title + "</p>" +
      '<ul class="dd-list">' + items + "</ul>" +
      "</div>"
    );
  }

  function dropdownMarkup(menu) {
    var columns = "";
    for (var i = 0; i < menu.groups.length; i++) {
      columns += groupMarkup(menu.groups[i]);
    }
    return (
      '<li class="nav-dd" data-nav-dd>' +
      '<button class="nav-dd-trigger" type="button" aria-expanded="false" aria-haspopup="true" aria-controls="' +
      menu.id + '">' +
      "<span>" + menu.label + "</span>" + CHEVRON +
      "</button>" +
      '<div class="nav-dd-panel' +
      (menu.mega ? " nav-dd-panel--mega" : "") +
      (menu.compact ? " nav-dd-panel--compact" : "") +
      '" id="' + menu.id + '"' +
      ' role="group" aria-label="' + menu.panelLabel + '" tabindex="-1">' +
      '<div class="' +
      (menu.mega ? "dd-mega" : menu.compact ? "dd-compact" : "dd-columns") +
      '">' +
      columns +
      "</div>" +
      "</div></li>"
    );
  }

  /* Replace the old "All PDF Tools" link with the two dropdowns. */
  var allToolsItem = null;
  var items = list.children;
  for (var i = 0; i < items.length; i++) {
    var link = items[i].querySelector("a");
    if (link && /#tools$/.test(link.getAttribute("href") || "")) {
      allToolsItem = items[i];
      break;
    }
  }
  if (!allToolsItem) {
    return;
  }
  allToolsItem.insertAdjacentHTML(
    "beforebegin",
    dropdownMarkup(CONVERT) + dropdownMarkup(ALL_TOOLS)
  );
  allToolsItem.parentNode.removeChild(allToolsItem);

  /* ---------- Language selector ---------- */
  /* Only languages with a complete file in i18n/ are listed. To add one:
     translate i18n/<code>.json, run tools/i18n-build.mjs, then add it here
     and in the LANGUAGES list inside the build script. */
  var LANGUAGES = [
    { code: "en", name: "English" },
    { code: "es", name: "Español" },
    { code: "fr", name: "Français" },
    { code: "de", name: "Deutsch" },
    { code: "pt", name: "Português" },
    { code: "it", name: "Italiano" },
    { code: "ru", name: "Русский" },
    { code: "id", name: "Bahasa Indonesia" }
  ];

  var currentLang = document.documentElement.getAttribute("lang") || "en";
  var langBase = document.documentElement.getAttribute("data-lang-base") || "";
  var thisPage = (window.location.pathname.split("/").pop() || "index.html").split("?")[0] || "index.html";

  function pageFor(code) {
    return langBase + (code === "en" ? "" : code + "/") + thisPage;
  }

  var GLOBE =
    '<svg class="icon lang-globe" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<circle cx="12" cy="12" r="8.6"></circle>' +
    '<path d="M3.6 12h16.8"></path>' +
    '<path d="M12 3.4c2.4 2.6 3.6 5.5 3.6 8.6s-1.2 6-3.6 8.6c-2.4-2.6-3.6-5.5-3.6-8.6s1.2-6 3.6-8.6Z"></path>' +
    "</svg>";

  var TICK =
    '<svg class="lang-tick" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="m5 12.6 4.4 4.4 9.6-9.8"></path></svg>';

  if (document.querySelector(".nav-lang")) {
    return;
  }

  var langItem = document.createElement("li");
  langItem.className = "nav-lang";
  langItem.innerHTML =
    '<button class="lang-btn" type="button" aria-expanded="false" aria-haspopup="true" aria-controls="lang-panel">' +
    GLOBE +
    '<span class="lang-name">' +
    (LANGUAGES.filter(function (l) { return l.code === currentLang; })[0] || LANGUAGES[0]).name +
    "</span>" +
    '<span class="chevron" aria-hidden="true">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9.5 6 6 6-6"></path></svg>' +
    "</span></button>" +
    '<div class="lang-panel" id="lang-panel" role="group" aria-label="Choose a language">' +
    LANGUAGES.map(function (language) {
      var active = language.code === currentLang;
      return (
        '<a class="lang-opt' + (active ? " is-active" : "") + '" href="' + pageFor(language.code) + '"' +
        ' hreflang="' + language.code + '" lang="' + language.code + '"' +
        (active ? ' aria-current="true"' : "") + ">" +
        '<span class="lang-opt-name">' + language.name + "</span>" +
        (active ? TICK : "") +
        "</a>"
      );
    }).join("") +
    "</div>";

  list.appendChild(langItem);

  var langButton = langItem.querySelector(".lang-btn");
  var langPanel = langItem.querySelector(".lang-panel");

  function openLang(open) {
    langItem.setAttribute("data-open", String(open));
    langButton.setAttribute("aria-expanded", String(open));
    if (open) {
      var current = langPanel.querySelector(".is-active") || langPanel.querySelector("a");
      if (current) current.focus({ preventScroll: true });
    }
  }

  langButton.addEventListener("click", function () {
    openLang(langItem.getAttribute("data-open") !== "true");
  });

  function focusOption(step) {
    var options = Array.prototype.slice.call(langPanel.querySelectorAll("a"));
    var at = options.indexOf(document.activeElement);
    var next = at === -1 ? (step > 0 ? 0 : options.length - 1) : (at + step + options.length) % options.length;
    if (options[next]) options[next].focus({ preventScroll: true });
  }

  langButton.addEventListener("keydown", function (event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (langItem.getAttribute("data-open") === "true") {
        focusOption(event.key === "ArrowDown" ? 1 : -1);
      } else {
        openLang(true);
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openLang(langItem.getAttribute("data-open") !== "true");
    } else if (event.key === "Escape") {
      openLang(false);
    }
  });

  langPanel.addEventListener("keydown", function (event) {
    var options = Array.prototype.slice.call(langPanel.querySelectorAll("a"));
    var at = options.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      options[(at + 1) % options.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      options[(at - 1 + options.length) % options.length].focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      options[0].focus();
    } else if (event.key === "End") {
      event.preventDefault();
      options[options.length - 1].focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      openLang(false);
      langButton.focus();
    } else if (event.key === "Tab") {
      openLang(false);
    }
  });

  langPanel.addEventListener("click", function (event) {
    var link = event.target.closest ? event.target.closest("a[hreflang]") : null;
    if (!link) return;
    try {
      localStorage.setItem("mypdftoolbox-lang", link.getAttribute("hreflang"));
    } catch (e) {
      /* Storage can be blocked; the link still works. */
    }
  });

  document.addEventListener("click", function (event) {
    if (!langItem.contains(event.target)) {
      openLang(false);
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && langItem.getAttribute("data-open") === "true") {
      openLang(false);
      langButton.focus();
    }
  });

  /* ---------- Suggest the browser language, once ---------- */
  (function suggestLanguage() {
    var stored = null;
    try {
      stored = localStorage.getItem("mypdftoolbox-lang") || localStorage.getItem("mypdftoolbox-lang-hint");
    } catch (e) {
      return;
    }
    if (stored || currentLang !== "en") {
      return;
    }

    var wanted = String(navigator.language || "").slice(0, 2).toLowerCase();
    var match = LANGUAGES.filter(function (l) { return l.code === wanted && l.code !== "en"; })[0];
    if (!match) {
      return;
    }

    var bar = document.createElement("div");
    bar.className = "lang-hint";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Language suggestion");
    bar.innerHTML =
      '<p class="lang-hint-text"><span class="lang-hint-globe">' + GLOBE + "</span>" +
      "This site is also available in <strong>" + match.name + "</strong>.</p>" +
      '<div class="lang-hint-actions">' +
      '<a class="btn btn-primary btn-small" href="' + pageFor(match.code) + '" hreflang="' + match.code + '">' +
      "View in " + match.name + "</a>" +
      '<button class="btn btn-ghost btn-small" type="button" data-lang-hint-close>Not now</button>' +
      "</div>";
    document.body.appendChild(bar);

    bar.querySelector("a").addEventListener("click", function () {
      try {
        localStorage.setItem("mypdftoolbox-lang", match.code);
      } catch (e) {}
    });
    bar.querySelector("[data-lang-hint-close]").addEventListener("click", function () {
      try {
        localStorage.setItem("mypdftoolbox-lang-hint", "off");
      } catch (e) {}
      bar.remove();
    });
  })();

  /* ---------- Mobile toggle ---------- */
  var MENU_ICON = svg('<path d="M4 7h16M4 12h16M4 17h16"></path>');
  var CLOSE_ICON = svg('<path d="M18 6 6 18M6 6l12 12"></path>');

  var navToggle = document.createElement("button");
  navToggle.type = "button";
  navToggle.className = "nav-toggle";
  navToggle.setAttribute("aria-expanded", "false");
  navToggle.setAttribute("aria-controls", "site-nav");
  navToggle.setAttribute("aria-label", "Open menu");
  navToggle.innerHTML = MENU_ICON;
  headerInner.appendChild(navToggle);

  function setNavOpen(open) {
    nav.setAttribute("data-open", String(open));
    openLang(false);
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    navToggle.innerHTML = open ? CLOSE_ICON : MENU_ICON;
    if (!open) {
      closeAllDropdowns(false);
    }
  }

  navToggle.addEventListener("click", function (event) {
    /* The icon is replaced in this click, so the document handler below would
       see a detached target and close the panel again. */
    event.stopPropagation();
    setNavOpen(nav.getAttribute("data-open") !== "true");
  });

  /* ---------- Dropdown behaviour ---------- */
  var dropdowns = Array.prototype.slice.call(list.querySelectorAll("[data-nav-dd]"));
  var openItem = null;
  var hoverTimer = null;

  function isDesktop() {
    return window.matchMedia("(min-width: 900px)").matches;
  }

  function triggerOf(item) {
    return item.querySelector(".nav-dd-trigger");
  }

  function panelOf(item) {
    return item.querySelector(".nav-dd-panel");
  }

  function focusableItems(item) {
    return Array.prototype.slice.call(
      panelOf(item).querySelectorAll("a[href], button:not([disabled])")
    );
  }

  function positionPanel(item) {
    var panel = panelOf(item);
    panel.style.left = "";
    if (!isDesktop() || item.classList.contains("nav-dd--mega") || panel.classList.contains("nav-dd-panel--mega")) {
      return;
    }
    var host = headerInner.getBoundingClientRect();
    var trigger = triggerOf(item).getBoundingClientRect();
    var width = panel.offsetWidth;
    var left = trigger.left - host.left;
    var maxLeft = host.width - width - 4;

    /* If it would run off the right edge, line it up with the trigger's right edge. */
    if (left > maxLeft) {
      left = trigger.right - host.left - width;
    }
    left = Math.max(4, Math.min(left, maxLeft));
    panel.style.left = Math.round(left) + "px";
  }

  function openDropdown(item) {
    if (openItem && openItem !== item) {
      closeDropdown(openItem, false);
    }
    item.setAttribute("data-open", "true");
    triggerOf(item).setAttribute("aria-expanded", "true");
    openItem = item;
    positionPanel(item);
  }

  function closeDropdown(item, refocus) {
    item.setAttribute("data-open", "false");
    triggerOf(item).setAttribute("aria-expanded", "false");
    if (openItem === item) {
      openItem = null;
    }
    if (refocus) {
      triggerOf(item).focus();
    }
  }

  function closeAllDropdowns(refocus) {
    for (var d = 0; d < dropdowns.length; d++) {
      if (dropdowns[d].getAttribute("data-open") === "true") {
        closeDropdown(dropdowns[d], false);
      }
    }
    openItem = null;
  }

  for (var d = 0; d < dropdowns.length; d++) {
    (function (item) {
      var trigger = triggerOf(item);
      var panel = panelOf(item);

      trigger.addEventListener("click", function () {
        if (item.getAttribute("data-open") === "true") {
          closeDropdown(item, false);
        } else {
          openDropdown(item);
        }
      });

      trigger.addEventListener("keydown", function (event) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          openDropdown(item);
          var targets = focusableItems(item);
          if (targets.length) {
            targets[event.key === "ArrowDown" ? 0 : targets.length - 1].focus();
          } else {
            panel.focus();
          }
        } else if (event.key === "Escape") {
          closeDropdown(item, true);
        }
      });

      panel.addEventListener("keydown", function (event) {
        var targets = focusableItems(item);
        if (!targets.length) {
          if (event.key === "Escape") {
            event.preventDefault();
            closeDropdown(item, true);
          }
          return;
        }
        var index = targets.indexOf(document.activeElement);
        if (event.key === "ArrowDown") {
          event.preventDefault();
          targets[(index + 1) % targets.length].focus();
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          targets[(index - 1 + targets.length) % targets.length].focus();
        } else if (event.key === "Home") {
          event.preventDefault();
          targets[0].focus();
        } else if (event.key === "End") {
          event.preventDefault();
          targets[targets.length - 1].focus();
        } else if (event.key === "Escape") {
          event.preventDefault();
          closeDropdown(item, true);
        }
      });

      item.addEventListener("mouseenter", function () {
        if (!isDesktop()) {
          return;
        }
        clearTimeout(hoverTimer);
        openDropdown(item);
      });

      item.addEventListener("mouseleave", function () {
        if (!isDesktop()) {
          return;
        }
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () {
          if (openItem === item && !item.matches(":hover")) {
            closeDropdown(item, false);
          }
        }, 130);
      });

      item.addEventListener("focusout", function (event) {
        if (!item.contains(event.relatedTarget)) {
          closeDropdown(item, false);
        }
      });
    })(dropdowns[d]);
  }

  /* Clicking outside closes everything. */
  document.addEventListener("click", function (event) {
    if (!nav.contains(event.target) && !navToggle.contains(event.target)) {
      closeAllDropdowns(false);
      if (nav.getAttribute("data-open") === "true") {
        setNavOpen(false);
      }
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") {
      return;
    }
    if (openItem) {
      closeDropdown(openItem, true);
    }
    if (nav.getAttribute("data-open") === "true") {
      setNavOpen(false);
      navToggle.focus();
    }
  });

  /* Following a link should not leave the mobile panel open. */
  nav.addEventListener("click", function (event) {
    var link = event.target.closest ? event.target.closest("a[href]") : null;
    if (link && !isDesktop()) {
      setNavOpen(false);
    }
  });

  window.addEventListener("resize", function () {
    closeAllDropdowns(false);
    if (window.innerWidth >= 900 && nav.getAttribute("data-open") === "true") {
      setNavOpen(false);
    }
  });
})();
