/* MyPDFToolBox — Crop PDF: trim margins from every page (runs in the browser) */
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
  var topInput = el("crop-top");
  var rightInput = el("crop-right");
  var bottomInput = el("crop-bottom");
  var leftInput = el("crop-left");
  var cropSummary = el("crop-summary");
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

  var state = { file: null, bytes: null, pdf: null, pageCount: 0, dims: [], busy: false };
  var cards = {};
  var frames = {};
  var renderToken = 0;
  var urls = [];

  var MM_PER_PT = 25.4 / 72;
  var PT_PER_MM = 72 / 25.4;
  var MIN_LEFT_MM = 15;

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

  /* ---------- Margins ---------- */
  function readMargins() {
    function read(inputEl) {
      var value = parseFloat(inputEl && inputEl.value);
      if (isNaN(value) || value < 0) {
        return 0;
      }
      return Math.min(value, 500);
    }
    return {
      top: read(topInput),
      right: read(rightInput),
      bottom: read(bottomInput),
      left: read(leftInput)
    };
  }

  function isUntouched(margins) {
    return !margins.top && !margins.right && !margins.bottom && !margins.left;
  }

  function validate(margins) {
    if (isUntouched(margins)) {
      return "Set at least one margin above 0 mm.";
    }
    for (var i = 0; i < state.dims.length; i++) {
      var dim = state.dims[i];
      if (dim.w - margins.left - margins.right < MIN_LEFT_MM) {
        return "Page " + (i + 1) + " would be narrower than " + MIN_LEFT_MM + " mm. Reduce the left or right trim.";
      }
      if (dim.h - margins.top - margins.bottom < MIN_LEFT_MM) {
        return "Page " + (i + 1) + " would be shorter than " + MIN_LEFT_MM + " mm. Reduce the top or bottom trim.";
      }
    }
    return null;
  }

  function paintFrames() {
    var margins = readMargins();
    for (var n = 1; n <= state.pageCount; n++) {
      var frame = frames[n];
      var dim = state.dims[n - 1];
      if (!frame || !dim) {
        continue;
      }
      var left = Math.min(48, (margins.left / dim.w) * 100);
      var right = Math.min(48, (margins.right / dim.w) * 100);
      var top = Math.min(48, (margins.top / dim.h) * 100);
      var bottom = Math.min(48, (margins.bottom / dim.h) * 100);
      frame.style.left = left + "%";
      frame.style.right = right + "%";
      frame.style.top = top + "%";
      frame.style.bottom = bottom + "%";
    }

    if (cropSummary && state.dims.length) {
      var first = state.dims[0];
      var keptW = Math.max(0, first.w - margins.left - margins.right);
      var keptH = Math.max(0, first.h - margins.top - margins.bottom);
      cropSummary.textContent =
        "Page 1: " +
        Math.round(first.w) +
        " × " +
        Math.round(first.h) +
        " mm becomes " +
        Math.round(keptW) +
        " × " +
        Math.round(keptH) +
        " mm. The dashed box shows what stays.";
    }
  }

  function updateButtons() {
    if (applyBtn) {
      applyBtn.disabled = state.busy || state.pageCount === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
  }

  /* ---------- Turning visual margins into PDF box margins ---------- */
  /* /Rotate turns the page when it is displayed, so a visual "top" trim can be
     an edge that sits on the left of the page box. */
  function pdfMarginsFor(rotation, margins) {
    switch (rotation) {
      case 90:
        return { left: margins.top, right: margins.bottom, top: margins.right, bottom: margins.left };
      case 180:
        return { left: margins.right, right: margins.left, top: margins.bottom, bottom: margins.top };
      case 270:
        return { left: margins.bottom, right: margins.top, top: margins.left, bottom: margins.right };
      default:
        return { left: margins.left, right: margins.right, top: margins.top, bottom: margins.bottom };
    }
  }

  /* ---------- Document ---------- */
  function resetDocumentUi() {
    state.file = null;
    state.bytes = null;
    state.pdf = null;
    state.pageCount = 0;
    state.dims = [];
    state.busy = false;
    cards = {};
    frames = {};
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

    var stage = document.createElement("span");
    stage.className = "crop-stage";

    var canvas = document.createElement("canvas");

    var frame = document.createElement("span");
    frame.className = "crop-frame";
    frame.setAttribute("aria-hidden", "true");

    stage.appendChild(canvas);
    stage.appendChild(frame);

    var label = document.createElement("span");
    label.className = "page-num";
    label.textContent = "Page " + pageNumber;

    card.appendChild(stage);
    card.appendChild(label);
    frames[pageNumber] = frame;
    return card;
  }

  async function measurePages() {
    var dims = [];
    for (var n = 1; n <= state.pageCount; n++) {
      var page = await state.pdf.getPage(n);
      var viewport = page.getViewport({ scale: 1 });
      dims.push({ w: viewport.width * MM_PER_PT, h: viewport.height * MM_PER_PT });
    }
    state.dims = dims;
  }

  async function renderThumbs() {
    var token = ++renderToken;
    thumbGrid.textContent = "";
    cards = {};
    frames = {};

    for (var n = 1; n <= state.pageCount; n++) {
      var card = buildCard(n);
      cards[n] = card;
      thumbGrid.appendChild(card);
    }
    paintFrames();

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

      await measurePages();
      await renderThumbs();
      paintFrames();
    } catch (err) {
      resetDocumentUi();
      setError(readableOpenError(err));
      return;
    } finally {
      state.busy = false;
      updateButtons();
    }
  }

  /* ---------- Crop ---------- */
  async function run() {
    if (!state.bytes || state.busy) {
      return;
    }
    setError("");
    var margins = readMargins();
    var problem = validate(margins);
    if (problem) {
      setOptionsError(problem);
      return;
    }
    setOptionsError("");

    state.busy = true;
    updateButtons();
    resetResult();
    showProgress(true);
    setProgress(5, "Reading your PDF…");

    try {
      var doc = await PDFLib.PDFDocument.load(state.bytes);
      var pages = doc.getPages();
      var total = pages.length;

      for (var i = 0; i < total; i++) {
        var page = pages[i];
        var box = page.getMediaBox();
        var rotation = ((page.getRotation().angle % 360) + 360) % 360;
        var turned = rotation === 90 || rotation === 270;

        var visualWidth = turned ? box.height : box.width;
        var visualHeight = turned ? box.width : box.height;
        var left = Math.min(margins.left * PT_PER_MM, Math.max(0, visualWidth - MIN_LEFT_MM * PT_PER_MM));
        var right = Math.min(margins.right * PT_PER_MM, Math.max(0, visualWidth - left - MIN_LEFT_MM * PT_PER_MM));
        var top = Math.min(margins.top * PT_PER_MM, Math.max(0, visualHeight - MIN_LEFT_MM * PT_PER_MM));
        var bottom = Math.min(
          margins.bottom * PT_PER_MM,
          Math.max(0, visualHeight - top - MIN_LEFT_MM * PT_PER_MM)
        );

        var pdfMargins = pdfMarginsFor(rotation, { left: left, right: right, top: top, bottom: bottom });
        var x = box.x + pdfMargins.left;
        var y = box.y + pdfMargins.bottom;
        var width = box.width - pdfMargins.left - pdfMargins.right;
        var height = box.height - pdfMargins.top - pdfMargins.bottom;

        if (width > 1 && height > 1) {
          page.setMediaBox(x, y, width, height);
          page.setCropBox(x, y, width, height);
        }

        setProgress(10 + Math.round(((i + 1) / total) * 80), "Cropping page " + (i + 1) + " of " + total + "…");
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
      downloadBtn.download = T.fileName("cropped");
      downloadBtn.hidden = false;
      if (resultTitle) {
        resultTitle.textContent = "Your cropped PDF is ready";
      }
      if (resultMeta) {
        var first = state.dims[0];
        var keptW = Math.round(first.w - margins.left - margins.right);
        var keptH = Math.round(first.h - margins.top - margins.bottom);
        resultMeta.textContent =
          T.plural(total, "page") +
          " cropped to " +
          keptW +
          " × " +
          keptH +
          " mm · " +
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

  [topInput, rightInput, bottomInput, leftInput].forEach(function (field) {
    if (!field) {
      return;
    }
    field.addEventListener("input", function () {
      setOptionsError("");
      paintFrames();
    });
    field.addEventListener("change", function () {
      setOptionsError("");
      paintFrames();
    });
  });

  if (applyBtn) {
    applyBtn.addEventListener("click", run);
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

  updateButtons();
})();
