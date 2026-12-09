/* MyPDFToolBox — Compress PDF: re-render pages as JPEG and rebuild the file.
   Only offers a download when the result is genuinely smaller. */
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
  var qualitySelect = el("quality");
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
  var resultTitle = el("result-title");
  var resultMeta = el("result-meta");
  var downloadBtn = el("download-btn");
  var resetBtn = el("reset-btn");
  var noGain = el("no-gain");

  var state = { file: null, bytes: null, pdf: null, pageCount: 0, busy: false };
  var cards = {};
  var renderToken = 0;
  var urls = [];

  /* Rendering above this many pixels per page would risk a huge canvas. */
  var MAX_PIXELS = 16000000;

  var PRESETS = {
    high: { dpi: 150, quality: 0.85 },
    balanced: { dpi: 120, quality: 0.75 },
    smallest: { dpi: 96, quality: 0.62 }
  };

  /* ---------- UI helpers ---------- */
  function setError(message) {
    if (!errorBox) {
      return;
    }
    errorBox.hidden = !message;
    errorBox.textContent = message || "";
  }

  function setNoGain(message) {
    if (!noGain) {
      return;
    }
    noGain.hidden = !message;
    noGain.textContent = message || "";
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
    setNoGain("");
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
    state.bytes = null;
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
        /* Leave the page blank rather than stopping the preview. */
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
      state.bytes = opened.bytes;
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

  /* ---------- Compress ---------- */
  function canvasToJpeg(canvas, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(
        function (blob) {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("encode"));
          }
        },
        "image/jpeg",
        quality
      );
    });
  }

  async function run() {
    if (!state.pdf || state.busy) {
      return;
    }
    setError("");
    setNoGain("");
    state.busy = true;
    updateButtons();
    resetResult();
    showProgress(true);
    setProgress(3, "Preparing the pages…");

    try {
      var preset = PRESETS[qualitySelect.value] || PRESETS.balanced;
      var doc = await PDFLib.PDFDocument.create();
      var total = state.pageCount;

      for (var n = 1; n <= total; n++) {
        setProgress(5 + Math.round(((n - 1) / total) * 84), "Re-rendering page " + n + " of " + total + "…");
        await nextFrame();

        var page = await state.pdf.getPage(n);
        var base = page.getViewport({ scale: 1 });
        var scale = preset.dpi / 72;
        var pixels = base.width * scale * base.height * scale;
        if (pixels > MAX_PIXELS) {
          scale *= Math.sqrt(MAX_PIXELS / pixels);
        }
        var viewport = page.getViewport({ scale: scale });

        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        var context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: context, viewport: viewport, intent: "print" }).promise;
        var blob = await canvasToJpeg(canvas, preset.quality);
        var bytes = new Uint8Array(await blob.arrayBuffer());

        var embedded = await doc.embedJpg(bytes);
        var newPage = doc.addPage([base.width, base.height]);
        newPage.drawImage(embedded, { x: 0, y: 0, width: base.width, height: base.height });

        page.cleanup();
        canvas.width = 1;
        canvas.height = 1;
      }

      setProgress(92, "Building the PDF…");
      var out = await doc.save();
      var compressed = new Blob([out], { type: "application/pdf" });
      var original = state.file.size;

      setProgress(100, "Done");

      if (compressed.size >= original) {
        /* Never hand over something bigger than what the user already has. */
        setNoGain(
          "This PDF did not get smaller, so nothing was downloaded. Original " +
            T.formatBytes(original) +
            ", result " +
            T.formatBytes(compressed.size) +
            ". This usually means the file is mostly text or was already optimised. Try the “Smallest” setting, or keep the original."
        );
        return;
      }

      var saved = Math.round((1 - compressed.size / original) * 100);
      var url = URL.createObjectURL(compressed);
      urls.push(url);

      downloadBtn.href = url;
      downloadBtn.download = (state.file.name || "document").replace(/\.pdf$/i, "") + "-compressed.pdf";
      downloadBtn.hidden = false;
      if (resultTitle) {
        resultTitle.textContent = "Your compressed PDF is ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          T.formatBytes(original) +
          " → " +
          T.formatBytes(compressed.size) +
          " · " +
          saved +
          "% smaller · " +
          T.plural(total, "page") +
          " at " +
          preset.dpi +
          " DPI";
      }
      result.hidden = false;
    } catch (err) {
      setError("This PDF could not be compressed. It may use features pdf.js cannot render. Try another file.");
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
    applyBtn.addEventListener("click", run);
  }
  if (qualitySelect) {
    qualitySelect.addEventListener("change", function () {
      setNoGain("");
    });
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
