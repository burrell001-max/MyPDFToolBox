/* MyPDFToolBox — Watermark (runs entirely in the browser) */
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
  var textInput = el("watermark-text");
  var positionSelect = el("watermark-position");
  var opacityInput = el("watermark-opacity");
  var opacityValue = el("opacity-value");
  var optionsError = el("options-error");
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

  var state = { file: null, bytes: null, pdf: null, pageCount: 0, busy: false };
  var cards = {};
  var renderToken = 0;
  var urls = [];

  var POSITION_LABELS = {
    diagonal: "diagonal",
    center: "centred",
    top: "top",
    bottom: "bottom"
  };

  /* ---------- UI helpers ---------- */
  function setError(message) {
    if (!errorBox) {
      return;
    }
    errorBox.hidden = !message;
    errorBox.textContent = message || "";
  }

  function setOptionsError(message) {
    if (!optionsError) {
      return;
    }
    optionsError.hidden = !message;
    optionsError.textContent = message || "";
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

  /* Timers, not requestAnimationFrame: frames pause in hidden tabs. */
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

  function readableWriteError(error) {
    var message = (error && error.message) || "";
    if (/encrypt/i.test(message)) {
      return "This PDF is encrypted and cannot be rewritten. Unlock it first, then try again.";
    }
    return "Something went wrong while writing the new PDF. Try another file or reload the page.";
  }

  /* ---------- Options ---------- */
  function readOptions() {
    return {
      text: textInput.value.trim(),
      position: positionSelect.value,
      opacity: Math.max(0.05, Math.min(1, parseFloat(opacityInput.value) || 0.25))
    };
  }

  function validateOptions() {
    var text = textInput.value.trim();
    if (!text) {
      return "Type the text you want to appear on the pages.";
    }
    if (text.length > 60) {
      return "Keep the watermark under 60 characters.";
    }
    return null;
  }

  function syncOpacityLabel() {
    if (!opacityValue || !opacityInput) {
      return;
    }
    opacityValue.textContent = Math.round((parseFloat(opacityInput.value) || 0) * 100) + "%";
  }

  function updateButtons() {
    if (applyBtn) {
      applyBtn.disabled = state.busy || state.pageCount === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
  }

  /* ---------- Drawing ---------- */
  function drawWatermark(page, font, options) {
    var width = page.getWidth();
    var height = page.getHeight();
    var edge = options.position === "top" || options.position === "bottom";
    var size = Math.max(12, Math.round(Math.min(width, height) * (edge ? 0.055 : 0.12)));
    var textWidth = font.widthOfTextAtSize(options.text, size);

    /* Long wording: shrink it until it sits comfortably inside the page. */
    var maxWidth = width * 0.88;
    if (textWidth > maxWidth) {
      size = Math.max(8, size * (maxWidth / textWidth));
      textWidth = font.widthOfTextAtSize(options.text, size);
    }

    var degrees = options.position === "diagonal" ? 45 : 0;
    var radians = (degrees * Math.PI) / 180;
    var cos = Math.cos(radians);
    var sin = Math.sin(radians);
    var x;
    var y;

    if (options.position === "top") {
      x = (width - textWidth) / 2;
      y = height - size - 24;
    } else if (options.position === "bottom") {
      x = (width - textWidth) / 2;
      y = 24;
    } else {
      /* Place the middle of the text on the middle of the page. */
      var centreX = width / 2;
      var centreY = height / 2;
      x = centreX - (textWidth / 2) * cos + (size * 0.35) * sin;
      y = centreY - (textWidth / 2) * sin - (size * 0.35) * cos;
    }

    page.drawText(options.text, {
      x: x,
      y: y,
      size: size,
      font: font,
      color: PDFLib.rgb(0.33, 0.35, 0.45),
      opacity: options.opacity,
      rotate: PDFLib.degrees(degrees)
    });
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
    var limit = T.checkFileSize(file);
    if (limit.blocked) {
      setError(limit.blocked);
      return;
    }
    setError("");
    T.showSizeWarning(limit.warning);
    setOptionsError("");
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

  /* ---------- Run ---------- */
  async function run() {
    if (!state.bytes || state.busy) {
      return;
    }
    setError("");
    var problem = validateOptions();
    if (problem) {
      setOptionsError(problem);
      return;
    }
    setOptionsError("");

    var options = readOptions();
    state.busy = true;
    updateButtons();
    resetResult();
    showProgress(true);
    setProgress(5, "Reading your PDF…");

    try {
      var doc = await PDFLib.PDFDocument.load(state.bytes);
      var font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      var pages = doc.getPages();
      var total = pages.length;

      for (var i = 0; i < total; i++) {
        drawWatermark(pages[i], font, options);
        setProgress(
          10 + Math.round(((i + 1) / total) * 80),
          "Watermarking page " + (i + 1) + " of " + total + "…"
        );
        if (i % 5 === 4) {
          await nextFrame();
        }
      }

      setProgress(94, "Building the download…");
      var bytes = await doc.save();
      var blob = new Blob([bytes], { type: "application/pdf" });
      var url = URL.createObjectURL(blob);
      urls.push(url);

      downloadBtn.href = url;
      downloadBtn.download = T.fileName("watermarked");
      downloadBtn.hidden = false;
      if (resultTitle) {
        resultTitle.textContent = "Your watermarked PDF is ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          T.plural(total, "page") +
          " · “" +
          options.text +
          "” · " +
          Math.round(options.opacity * 100) +
          "% opacity · " +
          (POSITION_LABELS[options.position] || "diagonal") +
          " · " +
          T.formatBytes(blob.size);
      }
      setProgress(100, "Done");
      result.hidden = false;
    } catch (err) {
      setError(readableWriteError(err));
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

  if (opacityInput) {
    opacityInput.addEventListener("input", syncOpacityLabel);
  }
  if (textInput) {
    textInput.addEventListener("input", function () {
      setOptionsError("");
    });
  }
  if (positionSelect) {
    positionSelect.addEventListener("change", function () {
      setOptionsError("");
    });
  }

  function clearAll() {
    renderToken++;
    resetDocumentUi();
    setError("");
    setOptionsError("");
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

  syncOpacityLabel();
  updateButtons();
})();
