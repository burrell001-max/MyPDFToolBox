/* MyPDFToolBox — runtime translation for messages the scripts write later.
   The page text is already translated when the page is built. This script
   covers text that arrives after load: errors, progress labels, warnings and
   the browser's own dialogs. It does nothing on the English pages. */
(function () {
  "use strict";

  var lang = document.documentElement.getAttribute("lang");
  if (!lang || lang === "en") {
    return;
  }

  var base = document.documentElement.getAttribute("data-lang-base") || "";
  var exact = Object.create(null);
  var loose = Object.create(null);

  function shape(text) {
    return text.replace(/\d+(?:[.,]\d+)?/g, "#");
  }

  function translate(text) {
    if (!text) return text;
    var trimmed = text.trim();
    if (!trimmed) return text;
    var hit = exact[trimmed];
    if (hit) return text.replace(trimmed, hit);
    var frame = loose[shape(trimmed)];
    if (!frame) return text;
    var numbers = trimmed.match(/\d+(?:[.,]\d+)?/g) || [];
    var index = 0;
    return text.replace(trimmed, frame.replace(/#/g, function () {
      return numbers[index++] != null ? numbers[index - 1] : "#";
    }));
  }

  function translateAttributes(node) {
    if (!node.getAttribute) return;
    var names = ["title", "aria-label", "placeholder"];
    for (var i = 0; i < names.length; i++) {
      var value = node.getAttribute(names[i]);
      if (value) {
        var next = translate(value);
        if (next !== value) node.setAttribute(names[i], next);
      }
    }
  }

  function translateNode(node) {
    if (node.nodeType === 3) {
      var next = translate(node.nodeValue);
      if (next !== node.nodeValue) node.nodeValue = next;
      return;
    }
    if (node.nodeType !== 1) return;
    if (/^(SCRIPT|STYLE)$/.test(node.tagName)) return;
    translateAttributes(node);
    for (var child = node.firstChild; child; child = child.nextSibling) {
      translateNode(child);
    }
  }

  function start(map) {
    for (var key in map) {
      if (map[key] && map[key] !== key) {
        exact[key] = map[key];
        if (!(shape(key) in loose)) loose[shape(key)] = map[key];
      }
    }

    translateNode(document.body);

    var observer = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var record = records[i];
        if (record.type === "characterData") {
          var value = translate(record.target.nodeValue);
          if (value !== record.target.nodeValue) record.target.nodeValue = value;
        } else {
          for (var j = 0; j < record.addedNodes.length; j++) {
            translateNode(record.addedNodes[j]);
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  fetch(base + "i18n/" + lang + ".json")
    .then(function (response) {
      return response.ok ? response.json() : {};
    })
    .then(start)
    .catch(function () {
      /* Without the file the page keeps the text it was built with. */
    });
})();
