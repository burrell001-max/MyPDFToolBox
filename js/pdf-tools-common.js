/* MyPDFToolBox — shared helpers for the page-based PDF tools.
   Load after pdf.js and pdf-lib. Everything runs locally in the browser. */
(function () {
  "use strict";

  /* The worker is served from this site's own vendor/ folder. Resolve it from
     this script's location so the path holds whatever page loads us. */
  function vendorPath(file) {
    var script = document.currentScript;
    var src = script && script.src ? script.src : "";
    var cut = src.lastIndexOf("js/");
    return (cut === -1 ? "" : src.slice(0, cut)) + "vendor/" + file;
  }

  var WORKER_URL = vendorPath("pdf.worker.min.js");

  if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER_URL;
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) {
      return "";
    }
    if (bytes < 1024) {
      return bytes + " B";
    }
    var units = ["KB", "MB", "GB"];
    var value = bytes / 1024;
    var unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    return (value < 10 ? value.toFixed(1) : Math.round(value)) + " " + units[unit];
  }

  function isPdf(file) {
    if (!file) {
      return false;
    }
    return file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
  }

  /* ---------- Size limits ----------
     A browser tab has a memory ceiling, so a very large file is refused before
     it is read, instead of failing halfway through. A large file still runs,
     with a warning that it can be slow. */
  var LIMITS = {
    warnBytes: 25 * 1024 * 1024,
    blockBytes: 100 * 1024 * 1024
  };

  function checkFileSize(file) {
    var size = (file && file.size) || 0;
    if (size > LIMITS.blockBytes) {
      return {
        blocked:
          "This file is " +
          formatBytes(size) +
          ", which is over the 100 MB limit for this tool. A browser cannot hold a file that large safely, so this one was not opened. Split it into smaller parts, then try again.",
        warning: ""
      };
    }
    if (size > LIMITS.warnBytes) {
      return {
        blocked: "",
        warning:
          "This file is " +
          formatBytes(size) +
          ". Files over 25 MB can be slow in the browser and may run out of memory. Keep this tab open while the tool works."
      };
    }
    return { blocked: "", warning: "" };
  }

  /* One warning line per page, made on first use, so every tool shows the same
     message in the same place: just above the error notice. */
  function sizeNotice(text) {
    var node = document.getElementById("file-warning");
    if (!node) {
      node = document.createElement("p");
      node.id = "file-warning";
      node.className = "notice notice-warn";
      node.setAttribute("role", "status");
      /* Merge PDF names its error box differently; both sit above the actions. */
      var anchor = document.getElementById("tool-error") || document.getElementById("merge-error");
      var box = anchor && anchor.parentNode ? anchor.parentNode : document.querySelector(".tool-shell");
      if (!box) {
        return;
      }
      box.insertBefore(node, anchor && anchor.parentNode === box ? anchor : null);
    }
    node.textContent = text || "";
    node.hidden = !text;
  }

  function plural(count, singular, pluralWord) {
    return count + " " + (count === 1 ? singular : pluralWord || singular + "s");
  }

  /* "1-3, 5" -> [1, 2, 3, 5]. Returns a friendly message on bad input. */
  function parseRange(text, max) {
    var source = String(text == null ? "" : text).trim();
    if (!source) {
      return { pages: [], error: "Enter at least one page number." };
    }

    var pages = {};
    var parts = source.split(",");

    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (!part) {
        continue;
      }
      if (/^\d+$/.test(part)) {
        var single = Number(part);
        if (single < 1 || single > max) {
          return { pages: [], error: "Page " + single + " is outside 1–" + max + "." };
        }
        pages[single] = true;
      } else if (/^\d+\s*-\s*\d+$/.test(part)) {
        var bounds = part.split("-");
        var from = Number(bounds[0].trim());
        var to = Number(bounds[1].trim());
        if (from < 1 || to > max || from > to) {
          return {
            pages: [],
            error: "“" + part + "” is not a valid range for a " + max + "-page PDF."
          };
        }
        for (var n = from; n <= to; n++) {
          pages[n] = true;
        }
      } else {
        return {
          pages: [],
          error: "“" + part + "” is not a page number or range. Try 1-3, 5."
        };
      }
    }

    var list = Object.keys(pages)
      .map(Number)
      .sort(function (a, b) {
        return a - b;
      });

    if (!list.length) {
      return { pages: [], error: "Enter at least one page number." };
    }
    return { pages: list, error: null };
  }

  /* [1,2,3,5,8,9] -> "1-3, 5, 8-9" so the field stays readable. */
  function formatRange(pages) {
    var sorted = pages.slice().sort(function (a, b) {
      return a - b;
    });
    var chunks = [];
    var i = 0;

    while (i < sorted.length) {
      var start = sorted[i];
      var end = start;
      while (i + 1 < sorted.length && sorted[i + 1] === end + 1) {
        i++;
        end = sorted[i];
      }
      chunks.push(start === end ? String(start) : start + "-" + end);
      i++;
    }
    return chunks.join(", ");
  }

  /* Reads a File into bytes for pdf-lib and opens a pdf.js preview document. */
  async function openDocument(file) {
    if (!window.pdfjsLib) {
      throw new Error(
        "The page preview engine (pdf.js) could not be loaded. Check your connection, then reload this page."
      );
    }
    var bytes = new Uint8Array(await file.arrayBuffer());
    var loading = window.pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false });
    var pdf = await loading.promise;
    return { bytes: bytes, pdf: pdf, pageCount: pdf.numPages };
  }

  /* Draws one page onto a canvas, honouring any extra rotation in degrees. */
  async function renderPage(pdf, pageNumber, canvas, rotation, maxWidth) {
    var page = await pdf.getPage(pageNumber);
    var turn = ((((page.rotate || 0) + (rotation || 0)) % 360) + 360) % 360;
    var base = page.getViewport({ scale: 1, rotation: turn });
    var scale = Math.min(1.5, (maxWidth || 160) / base.width);
    var viewport = page.getViewport({ scale: scale, rotation: turn });
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
    canvas.height = Math.max(1, Math.floor(viewport.height * dpr));

    var context = canvas.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);

    /* These are static thumbnails, so use the print intent: the display intent
       schedules work on requestAnimationFrame, which browsers pause in hidden
       tabs, leaving previews half-drawn until the tab is focused again. */
    var params = { canvasContext: context, viewport: viewport, intent: "print" };
    if (dpr !== 1) {
      params.transform = [dpr, 0, 0, dpr, 0, 0];
    }

    await page.render(params).promise;
    page.cleanup();
  }

  function normaliseRotation(degrees) {
    return ((degrees % 360) + 360) % 360;
  }

  window.PDFTools = {
    formatBytes: formatBytes,
    isPdf: isPdf,
    plural: plural,
    parseRange: parseRange,
    formatRange: formatRange,
    openDocument: openDocument,
    renderPage: renderPage,
    normaliseRotation: normaliseRotation,
    LIMITS: LIMITS,
    checkFileSize: checkFileSize,
    showSizeWarning: sizeNotice
  };
})();
