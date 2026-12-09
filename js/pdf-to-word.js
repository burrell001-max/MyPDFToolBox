/* MyPDFToolBox — PDF to Word: read the text layer with pdf.js and write a .docx.
   Everything runs in the browser; the file never leaves the device. */
(function () {
  "use strict";

  var T = window.PDFTools;
  if (!T) {
    return;
  }

  function el(id) {
    return document.getElementById(id);
  }

  var dropzone = el("dropzone");
  var input = el("file-input");
  var docRow = el("doc-row");
  var docName = el("doc-name");
  var docMeta = el("doc-meta");
  var docEmpty = el("doc-empty");
  var removeBtn = el("remove-btn");
  var summary = el("file-summary");
  var controls = el("tool-controls");
  var thumbGrid = el("thumb-grid");
  var pagesStatus = el("pages-status");
  var applyBtn = el("apply-btn");
  var clearBtn = el("clear-btn");
  var errorBox = el("tool-error");
  var progressWrap = el("progress-wrap");
  var progressTrack = el("progress-track");
  var progressBar = el("progress-bar");
  var progressLabel = el("progress-label");
  var progressPct = el("progress-pct");
  var result = el("result");
  var resultMeta = el("result-meta");
  var downloadBtn = el("download-btn");
  var resetBtn = el("reset-btn");

  var state = { file: null, pdf: null, pageCount: 0, busy: false };
  var cards = {};
  var renderToken = 0;
  var urls = [];

  /* A heading must be this much larger than the body text to count as one. */
  var HEADING_RATIO = 1.35;

  function setError(message) {
    if (!errorBox) {
      return;
    }
    errorBox.hidden = !message;
    errorBox.textContent = message || "";
  }

  function setProgress(percent, label) {
    var value = Math.max(0, Math.min(100, Math.round(percent)));
    if (progressBar) {
      progressBar.style.width = value + "%";
    }
    if (progressPct) {
      progressPct.textContent = value + "%";
    }
    if (progressLabel && label) {
      progressLabel.textContent = label;
    }
    if (progressTrack) {
      progressTrack.setAttribute("aria-valuenow", String(value));
      progressTrack.setAttribute("aria-valuetext", value + "% — " + (label || ""));
    }
  }

  function showProgress(show) {
    if (!progressWrap) {
      return;
    }
    progressWrap.hidden = !show;
    if (show) {
      setProgress(0, "Preparing…");
    }
  }

  function nextFrame() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 16);
    });
  }

  function releaseUrls() {
    for (var i = 0; i < urls.length; i++) {
      URL.revokeObjectURL(urls[i]);
    }
    urls = [];
  }

  function resetResult() {
    if (result) {
      result.hidden = true;
    }
    if (downloadBtn) {
      downloadBtn.hidden = true;
      downloadBtn.removeAttribute("href");
    }
  }

  function readableOpenError(error) {
    var name = error && error.name;
    var message = (error && error.message) || "";
    if (name === "PasswordException" || /password/i.test(message)) {
      return "This PDF is password-protected. Remove the password, then try again.";
    }
    return "This PDF could not be opened. It may be damaged or saved in an unusual format.";
  }

  function updateButtons() {
    if (applyBtn) {
      applyBtn.disabled = state.busy || state.pageCount === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
  }

  /* ---------- Document ---------- */
  function resetDocumentUi() {
    state.file = null;
    state.pdf = null;
    state.pageCount = 0;
    state.busy = false;
    cards = {};
    renderToken++;
    if (thumbGrid) {
      thumbGrid.textContent = "";
    }
    if (docRow) {
      docRow.hidden = true;
    }
    if (docEmpty) {
      docEmpty.hidden = false;
    }
    if (controls) {
      controls.hidden = true;
    }
    if (pagesStatus) {
      pagesStatus.textContent = "Waiting for a file…";
    }
    if (input) {
      input.value = "";
    }
    if (summary) {
      summary.textContent = "No file yet";
    }
    showProgress(false);
    resetResult();
    updateButtons();
  }

  function buildCard(pageNumber) {
    var card = document.createElement("div");
    card.className = "page-card is-static";

    var canvas = document.createElement("canvas");

    var label = document.createElement("span");
    label.className = "page-num";
    label.textContent = "Page " + pageNumber;

    card.appendChild(canvas);
    card.appendChild(label);
    return card;
  }

  async function renderThumbs() {
    var token = ++renderToken;
    thumbGrid.textContent = "";
    cards = {};

    for (var n = 1; n <= state.pageCount; n++) {
      var card = buildCard(n);
      cards[n] = card;
      thumbGrid.appendChild(card);
    }

    for (var p = 1; p <= state.pageCount; p++) {
      if (token !== renderToken) {
        return;
      }
      if (pagesStatus) {
        pagesStatus.textContent = "Rendering page " + p + " of " + state.pageCount + "…";
      }
      try {
        await T.renderPage(state.pdf, p, cards[p].querySelector("canvas"), 0, 150);
      } catch (err) {
        /* A blank preview should not stop the tool. */
      }
    }

    if (token === renderToken && pagesStatus) {
      pagesStatus.textContent = T.plural(state.pageCount, "page") + " previewed";
    }
  }

  async function loadFile(file) {
    if (!file || state.busy) {
      return;
    }
    setError("");
    var limit = T.checkFileSize(file);
    if (limit.blocked) {
      setError(limit.blocked);
      return;
    }
    T.showSizeWarning(limit.warning);
    if (!T.isPdf(file)) {
      setError("That file is not a PDF. Choose a file ending in .pdf.");
      resetDocumentUi();
      return;
    }

    state.busy = true;
    updateButtons();
    resetResult();
    releaseUrls();

    try {
      var opened = await T.openDocument(file);
      state.file = file;
      state.pdf = opened.pdf;
      state.pageCount = opened.pageCount;

      docName.textContent = file.name;
      docMeta.textContent = T.plural(opened.pageCount, "page") + " · " + T.formatBytes(file.size);
      docRow.hidden = false;
      docEmpty.hidden = true;
      controls.hidden = false;
      if (summary) {
        summary.textContent = T.plural(opened.pageCount, "page") + " · " + T.formatBytes(file.size);
      }

      await renderThumbs();
    } catch (err) {
      resetDocumentUi();
      setError(readableOpenError(err));
      return;
    } finally {
      state.busy = false;
      updateButtons();
    }
  }

  /* ---------- Text extraction ---------- */
  function median(values) {
    if (!values.length) {
      return 0;
    }
    var sorted = values.slice().sort(function (a, b) {
      return a - b;
    });
    var middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  /* Font size in user units, read from the text item's transform matrix. */
  function fontSizeOf(item) {
    var transform = item.transform || [];
    var size = Math.hypot(transform[2] || 0, transform[3] || 0);
    if (!size) {
      size = item.height || 0;
    }
    return size || 0;
  }

  /* Groups pdf.js text items into lines, top-down, and records each line's size. */
  function linesOf(textContent) {
    var items = (textContent.items || []).filter(function (item) {
      return item && typeof item.str === "string" && item.str.trim();
    });

    items.sort(function (a, b) {
      return b.transform[5] - a.transform[5];
    });

    var lines = [];
    var current = null;

    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var y = item.transform[5];
      var size = fontSizeOf(item);
      var tolerance = Math.max(1.2, size * 0.4);

      if (!current || Math.abs(current.y - y) > tolerance) {
        current = { y: y, size: size, items: [] };
        lines.push(current);
      }
      current.items.push(item);
      current.size = Math.max(current.size, size);
    }

    for (var l = 0; l < lines.length; l++) {
      lines[l].items.sort(function (a, b) {
        return a.transform[4] - b.transform[4];
      });
      var parts = [];
      for (var k = 0; k < lines[l].items.length; k++) {
        var text = lines[l].items[k].str;
        if (text.trim()) {
          parts.push(text.trim());
        }
      }
      lines[l].text = parts.join(" ").replace(/\s+/g, " ").trim();
    }

    return lines.filter(function (line) {
      return line.text;
    });
  }

  /* ---------- Convert ---------- */
  async function convert() {
    if (!state.pdf || state.busy) {
      return;
    }
    if (!window.docx) {
      setError("The Word library could not be loaded. Check your connection, reload the page, then try again.");
      return;
    }

    setError("");
    state.busy = true;
    updateButtons();
    resetResult();
    showProgress(true);
    setProgress(3, "Reading the text…");

    try {
      var pages = [];
      var sizes = [];
      var emptyPages = [];

      for (var n = 1; n <= state.pageCount; n++) {
        setProgress(5 + Math.round(((n - 1) / state.pageCount) * 70), "Reading page " + n + " of " + state.pageCount + "…");
        await nextFrame();

        var page = await state.pdf.getPage(n);
        var content = await page.getTextContent();
        var lines = linesOf(content);

        if (!lines.length) {
          emptyPages.push(n);
          page.cleanup();
          continue;
        }

        for (var s = 0; s < lines.length; s++) {
          sizes.push(lines[s].size);
        }
        pages.push(lines);
        page.cleanup();
      }

      if (!pages.length) {
        if (resultMeta) {
          resultMeta.textContent =
            "No text layer found in " + T.plural(state.pageCount, "page") +
            ". A scanned PDF is images only — this tool cannot read it, so nothing was created.";
        }
        if (result) {
          result.hidden = false;
        }
        if (downloadBtn) {
          downloadBtn.hidden = true;
        }
        return;
      }

      setProgress(82, "Building the .docx…");
      await nextFrame();

      var bodySize = median(sizes);
      var largest = 0;
      for (var q = 0; q < sizes.length; q++) {
        largest = Math.max(largest, sizes[q]);
      }

      var children = [];
      var paragraphCount = 0;
      var headingCount = 0;

      for (var p = 0; p < pages.length; p++) {
        if (p > 0) {
          children.push(new docx.Paragraph({ children: [new docx.PageBreak()] }));
        }

        for (var i = 0; i < pages[p].length; i++) {
          var line = pages[p][i];
          var heading = null;

          if (bodySize > 0 && line.size >= bodySize * HEADING_RATIO) {
            heading = line.size >= largest - 0.5 ? docx.HeadingLevel.HEADING_1 : docx.HeadingLevel.HEADING_2;
            headingCount++;
          }

          children.push(
            heading ? new docx.Paragraph({ text: line.text, heading: heading }) : new docx.Paragraph({ text: line.text })
          );
          paragraphCount++;
        }
      }

      var doc = new docx.Document({ sections: [{ properties: {}, children: children }] });
      var blob = await docx.Packer.toBlob(doc);

      setProgress(100, "Done");

      var stamp = new Date().toISOString().slice(0, 10);
      var base = (state.file.name || "document").replace(/\.pdf$/i, "");
      downloadBtn.href = URL.createObjectURL(blob);
      urls.push(downloadBtn.href);
      downloadBtn.download = base + "-" + stamp + ".docx";
      downloadBtn.hidden = false;

      if (resultMeta) {
        resultMeta.textContent =
          T.formatBytes(blob.size) +
          " · " +
          T.plural(paragraphCount, "paragraph") +
          " · " +
          T.plural(headingCount, "heading") +
          " · " +
          T.plural(state.pageCount, "page") +
          (emptyPages.length
            ? " · " + T.plural(emptyPages.length, "page") + " had no text layer (pages " + emptyPages.join(", ") + ")"
            : "");
      }
      if (result) {
        result.hidden = false;
      }
    } catch (err) {
      setError("This PDF could not be converted. It may use features pdf.js cannot read. Try another file.");
    } finally {
      state.busy = false;
      showProgress(false);
      updateButtons();
    }
  }

  /* ---------- Wiring ---------- */
  if (input) {
    input.addEventListener("change", function () {
      if (input.files && input.files.length) {
        loadFile(input.files[0]);
      }
    });
  }

  if (dropzone) {
    dropzone.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        event.preventDefault();
        input.click();
      }
    });
    ["dragenter", "dragover"].forEach(function (type) {
      dropzone.addEventListener(type, function (event) {
        event.preventDefault();
        dropzone.classList.add("is-dragover");
      });
    });
    dropzone.addEventListener("dragleave", function () {
      dropzone.classList.remove("is-dragover");
    });
    dropzone.addEventListener("drop", function (event) {
      event.preventDefault();
      dropzone.classList.remove("is-dragover");
      var files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) {
        loadFile(files[0]);
      }
    });
  }

  window.addEventListener("dragover", function (event) {
    if (event.dataTransfer && event.dataTransfer.types.indexOf("Files") !== -1) {
      event.preventDefault();
    }
  });
  window.addEventListener("drop", function (event) {
    if (event.target.closest && event.target.closest(".dropzone")) {
      return;
    }
    event.preventDefault();
    var files = event.dataTransfer && event.dataTransfer.files;
    if (files && files.length) {
      loadFile(files[0]);
    }
  });

  if (applyBtn) {
    applyBtn.addEventListener("click", convert);
  }

  function clearAll() {
    renderToken++;
    resetDocumentUi();
    setError("");
    if (dropzone) {
      dropzone.focus();
    }
  }

  if (removeBtn) {
    removeBtn.addEventListener("click", clearAll);
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", clearAll);
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      clearAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  updateButtons();
})();
