/* MyPDFToolBox — PDF to PowerPoint: one slide per page, built in the browser */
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
  var qualitySelect = el("slide-quality");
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

  /* A very large page would otherwise produce an enormous canvas. */
  var MAX_PIXELS = 16000000;
  var JPEG_QUALITY = 0.9;

  /* ---------- UI helpers ---------- */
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
    releaseUrls();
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
    label.textContent = "Slide " + pageNumber;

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

  /* ---------- Convert ---------- */
  async function pageToJpeg(page, dpi) {
    var base = page.getViewport({ scale: 1 });
    var scale = dpi / 72;
    var pixels = base.width * scale * base.height * scale;
    if (pixels > MAX_PIXELS) {
      scale *= Math.sqrt(MAX_PIXELS / pixels);
    }
    var viewport = page.getViewport({ scale: scale });

    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    var context = canvas.getContext("2d");
    /* JPEG has no transparency, so start from white instead of black. */
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: context, viewport: viewport, intent: "print" }).promise;
    var dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);

    canvas.width = 1;
    canvas.height = 1;
    return { data: dataUrl, width: base.width, height: base.height };
  }

  async function run() {
    if (!state.pdf || state.busy) {
      return;
    }
    setError("");
    state.busy = true;
    updateButtons();
    resetResult();
    showProgress(true);
    setProgress(3, "Preparing the slides…");

    try {
      if (typeof PptxGenJS === "undefined") {
        throw new Error("pptx-library-missing");
      }

      var dpi = Number(qualitySelect.value) || 150;
      var pptx = new PptxGenJS();
      pptx.author = "MyPDFToolBox";
      pptx.title = (state.file.name || "document").replace(/\.pdf$/i, "");
      pptx.subject = "Converted from a PDF in the browser";

      var total = state.pageCount;
      var deckWidth = 0;
      var deckHeight = 0;
      var mixedSizes = false;

      for (var n = 1; n <= total; n++) {
        setProgress(5 + Math.round(((n - 1) / total) * 85), "Rendering page " + n + " of " + total + "…");
        await nextFrame();

        var page = await state.pdf.getPage(n);
        var rendered = await pageToJpeg(page, dpi);
        page.cleanup();

        var widthIn = rendered.width / 72;
        var heightIn = rendered.height / 72;

        /* PowerPoint stores one slide size for the whole deck, so the first page
           sets it. Pages of another size are scaled to fit inside it, centred, so
           nothing is cropped or stretched out of shape. */
        if (n === 1) {
          deckWidth = widthIn;
          deckHeight = heightIn;
          pptx.defineLayout({ name: "PDF_FIRST_PAGE", width: deckWidth, height: deckHeight });
          pptx.layout = "PDF_FIRST_PAGE";
        } else if (
          Math.abs(widthIn - deckWidth) > 0.01 ||
          Math.abs(heightIn - deckHeight) > 0.01
        ) {
          mixedSizes = true;
        }

        var fit = Math.min(deckWidth / widthIn, deckHeight / heightIn);
        var drawWidth = widthIn * fit;
        var drawHeight = heightIn * fit;

        var slide = pptx.addSlide();
        slide.background = { color: "FFFFFF" };
        slide.addImage({
          data: rendered.data,
          x: (deckWidth - drawWidth) / 2,
          y: (deckHeight - drawHeight) / 2,
          w: drawWidth,
          h: drawHeight
        });
      }

      setProgress(94, "Building the .pptx…");
      var blob = await pptx.write({ outputType: "blob" });
      if (!blob || !blob.size) {
        blob = await pptx.write({ outputType: "blob" });
      }

      var url = URL.createObjectURL(blob);
      urls.push(url);

      downloadBtn.href = url;
      downloadBtn.download = (state.file.name || "document").replace(/\.pdf$/i, "") + ".pptx";
      downloadBtn.hidden = false;
      if (resultTitle) {
        resultTitle.textContent = "Your slides are ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          T.plural(total, "slide") +
          " from " +
          T.plural(total, "page") +
          " · " +
          T.formatBytes(blob.size) +
          " · one page image per slide at " +
          dpi +
          " DPI" +
          (mixedSizes ? " · later pages fitted to the first page's size" : "");
      }
      setProgress(100, "Done");
      result.hidden = false;
    } catch (err) {
      if (err && err.message === "pptx-library-missing") {
        setError("The PowerPoint library could not be loaded. Check your connection, reload the page, then try again.");
      } else {
        setError("This PDF could not be converted to slides. It may use features pdf.js cannot render. Try another file.");
      }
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
