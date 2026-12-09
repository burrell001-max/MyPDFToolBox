/* MyPDFToolBox — OCR PDF (runs entirely in the browser)
   Each page is drawn by pdf.js, read by Tesseract, and the words are written
   back over the same page as invisible text with pdf-lib. The picture stays. */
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
  var languageSelect = el("ocr-language");
  var applyBtn = el("apply-btn");
  var cancelBtn = el("cancel-btn");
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

  /* Two pixels of drawing per PDF point: enough detail for 8 pt print. */
  var SCALE = 2;
  var MIN_CONFIDENCE = 35;

  var LANGUAGES = { eng: "English", deu: "German", fra: "French", spa: "Spanish", ita: "Italian", por: "Portuguese" };

  var state = {
    file: null,
    bytes: null,
    pdf: null,
    pageCount: 0,
    busy: false,
    cancelled: false,
    worker: null,
    pageIndex: 0
  };
  var urls = [];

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

  function updateButtons() {
    if (applyBtn) {
      applyBtn.disabled = state.busy || state.pageCount === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
    if (cancelBtn) {
      cancelBtn.hidden = !state.busy;
      cancelBtn.disabled = !state.busy;
    }
    if (languageSelect) {
      languageSelect.disabled = state.busy;
    }
  }

  function readableOpenError(error) {
    var name = error && error.name;
    var message = (error && error.message) || "";
    if (name === "PasswordException" || /password/i.test(message)) {
      return "This PDF is password-protected. Unlock it first, then add the text layer.";
    }
    return "This PDF could not be opened. It may be damaged or saved in an unusual format.";
  }

  function statusLabel(status) {
    var page = state.pageIndex + 1;
    var total = state.pageCount;
    switch (status) {
      case "loading tesseract core":
        return "Starting the OCR engine…";
      case "initializing tesseract":
      case "initializing api":
        return "Preparing the reader…";
      case "loading language traineddata":
      case "loading language traineddata (from cache)":
        return "Loading the language data…";
      case "recognizing text":
        return "Reading page " + page + " of " + total + "…";
      default:
        return "Preparing page " + page + " of " + total + "…";
    }
  }

  /* ---------- File ---------- */
  function resetDocumentUi() {
    state.file = null;
    state.bytes = null;
    state.pdf = null;
    state.pageCount = 0;
    if (docRow) {
      docRow.hidden = true;
    }
    if (docEmpty) {
      docEmpty.hidden = false;
    }
    if (controls) {
      controls.hidden = true;
    }
    if (summary) {
      summary.textContent = "No file yet";
    }
    if (input) {
      input.value = "";
    }
    resetResult();
  }

  async function loadFile(file) {
    if (!file) {
      return;
    }
    setError("");
    var limit = T.checkFileSize(file);
    T.showSizeWarning(limit.warning);
    if (limit.blocked) {
      setError(limit.blocked);
      resetDocumentUi();
      return;
    }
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
    } catch (err) {
      resetDocumentUi();
      setError(readableOpenError(err));
      return;
    } finally {
      state.busy = false;
      updateButtons();
    }
  }

  /* ---------- Text layer ---------- */
  /* Helvetica covers WinAnsi only, so a stray character is dropped instead of
     throwing away the whole page. */
  function cleanWords(text) {
    return String(text)
      .replace(/[^\x20-\x7E\u00A0-\u00FF\u2018\u2019\u201C\u201D\u2013\u2014\u20AC]/g, "")
      .trim();
  }

  function drawWord(page, word, viewport, font) {
    var text = cleanWords(word.text || "");
    if (!text) {
      return 0;
    }
    if (typeof word.confidence === "number" && word.confidence < MIN_CONFIDENCE) {
      return 0;
    }
    var box = word.bbox || {};
    var height = ((box.y1 || 0) - (box.y0 || 0)) / SCALE;
    if (!(height > 0)) {
      return 0;
    }

    /* The viewport knows about page rotation, so it turns a picture point back
       into a point on the page. y1 is the foot of the word. */
    var point = viewport.convertToPdfPoint(box.x0 || 0, (box.y1 || 0) - height * 0.18 * SCALE);
    if (!point || !isFinite(point[0]) || !isFinite(point[1])) {
      return 0;
    }

    var size = Math.max(3, Math.min(height * 1.22, 72));
    page.drawText(text, {
      x: point[0],
      y: point[1],
      size: size,
      font: font,
      opacity: 0
    });
    return 1;
  }

  /* ---------- Run ---------- */
  async function stopWorker() {
    var worker = state.worker;
    state.worker = null;
    if (worker) {
      try {
        await worker.terminate();
      } catch (err) {
        /* The worker may already have stopped itself. */
      }
    }
  }

  async function run() {
    if (!state.bytes || state.busy) {
      return;
    }
    var language = (languageSelect && languageSelect.value) || "eng";
    setError("");
    state.busy = true;
    state.cancelled = false;
    updateButtons();
    resetResult();
    showProgress(true);
    setProgress(4, "Reading your PDF…");

    var wordsWritten = 0;
    var skippedPages = 0;

    try {
      if (!window.Tesseract || !window.Tesseract.createWorker) {
        throw new Error("engine-missing");
      }

      var doc = await window.PDFLib.PDFDocument.load(state.bytes);
      var font = await doc.embedFont(window.PDFLib.StandardFonts.Helvetica);

      setProgress(8, "Starting the OCR engine…");
      state.worker = await window.Tesseract.createWorker(language, 1, {
        workerPath: "vendor/tesseract/worker.min.js",
        corePath: "vendor/tesseract/",
        langPath: "vendor/tesseract/lang",
        workerBlobURL: false,
        logger: function (message) {
          if (!state.busy || state.cancelled) {
            return;
          }
          var progress = typeof message.progress === "number" ? message.progress : 0;
          var overall = 8 + ((state.pageIndex + progress) / Math.max(1, state.pageCount)) * 86;
          setProgress(overall, statusLabel(message.status));
        }
      });

      if (state.cancelled) {
        setError("OCR stopped. Your file was not changed.");
        return;
      }

      for (var n = 1; n <= state.pageCount; n++) {
        if (state.cancelled) {
          setError("OCR stopped. Your file was not changed.");
          return;
        }
        state.pageIndex = n - 1;

        var pdfPage = await state.pdf.getPage(n);
        var viewport = pdfPage.getViewport({ scale: SCALE });
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));

        await pdfPage.render({
          canvasContext: canvas.getContext("2d"),
          viewport: viewport,
          intent: "print"
        }).promise;
        pdfPage.cleanup();

        var recognised = await state.worker.recognize(canvas);
        if (state.cancelled) {
          setError("OCR stopped. Your file was not changed.");
          return;
        }

        var words = (recognised && recognised.data && recognised.data.words) || [];
        if (!words.length) {
          skippedPages++;
        }
        var page = doc.getPage(n - 1);
        for (var w = 0; w < words.length; w++) {
          wordsWritten += drawWord(page, words[w], viewport, font);
        }

        canvas.width = 1;
        canvas.height = 1;
        setProgress(8 + (n / state.pageCount) * 86, "Read page " + n + " of " + state.pageCount + "…");
        await nextFrame();
      }

      if (!wordsWritten) {
        setError(
          "No readable text was found. The pages may be too faint, or the language may not match the print. Try a single page from the middle of the file."
        );
        return;
      }

      setProgress(96, "Building the download…");
      var out = await doc.save();
      var blob = new Blob([out], { type: "application/pdf" });
      var url = URL.createObjectURL(blob);
      urls.push(url);

      downloadBtn.href = url;
      downloadBtn.download = T.fileName("searchable");
      downloadBtn.hidden = false;
      if (resultMeta) {
        resultMeta.textContent =
          T.plural(state.pageCount, "page") +
          " with " +
          T.plural(wordsWritten, "word") +
          " of text · " +
          (LANGUAGES[language] || language) +
          (skippedPages ? " · " + T.plural(skippedPages, "page") + " had no words" : "") +
          " · " +
          T.formatBytes(blob.size);
      }
      setProgress(100, "Done");
      result.hidden = false;
    } catch (err) {
      if (state.cancelled) {
        setError("OCR stopped. Your file was not changed.");
      } else if (err && err.message === "engine-missing") {
        setError("The OCR engine did not load. Reload the page, then try again.");
      } else {
        setError(
          "The text layer could not be written. The pages may be protected, or the browser ran out of memory. Try a smaller file."
        );
      }
    } finally {
      await stopWorker();
      state.busy = false;
      showProgress(false);
      updateButtons();
    }
  }

  function cancelRun() {
    if (!state.busy) {
      return;
    }
    state.cancelled = true;
    setProgress(0, "Stopping…");
    stopWorker();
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
  if (cancelBtn) {
    cancelBtn.addEventListener("click", cancelRun);
  }
  if (languageSelect) {
    languageSelect.addEventListener("change", function () {
      setError("");
      resetResult();
    });
  }

  function clearAll() {
    resetDocumentUi();
    setError("");
    T.showSizeWarning("");
    state.cancelled = false;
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
