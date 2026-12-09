/* MyPDFToolBox — Split PDF (runs entirely in the browser) */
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
  var extractControls = el("extract-controls");
  var rangeInput = el("page-range");
  var rangeError = el("range-error");
  var thumbGrid = el("thumb-grid");
  var pagesStatus = el("pages-status");
  var splitBtn = el("split-btn");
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
  var downloadAllBtn = el("download-all-btn");
  var resetBtn = el("reset-btn");
  var resultList = el("result-list");
  var modeInputs = document.querySelectorAll('input[name="split-mode"]');

  var state = { file: null, bytes: null, pdf: null, pageCount: 0, mode: "extract", busy: false };
  var cards = {};
  var renderToken = 0;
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

  /* A plain timer, not requestAnimationFrame: browsers pause animation frames in
     hidden tabs, which would stall the split if the user switched away. */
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
    if (downloadAllBtn) {
      downloadAllBtn.hidden = true;
    }
    if (resultList) {
      resultList.hidden = true;
      resultList.textContent = "";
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

  /* ---------- Document state ---------- */
  function describeDocument() {
    if (!state.file) {
      return "No file yet";
    }
    return T.plural(state.pageCount, "page") + " · " + T.formatBytes(state.file.size);
  }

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
    if (rangeInput) {
      rangeInput.value = "";
    }
    if (rangeError) {
      rangeError.hidden = true;
    }
    if (pagesStatus) {
      pagesStatus.textContent = "Waiting for a file…";
    }
    if (input) {
      input.value = "";
    }
    summary.textContent = "No file yet";
    showProgress(false);
    resetResult();
    updateButtons();
  }

  function updateButtons() {
    var parsed = T.parseRange(rangeInput ? rangeInput.value : "", state.pageCount);
    var hasRange = !!(rangeInput && rangeInput.value.trim()) && !parsed.error;
    if (splitBtn) {
      splitBtn.disabled =
        state.busy || state.pageCount === 0 || (state.mode === "extract" && !hasRange);
      splitBtn.textContent = state.mode === "extract" ? "Extract pages" : "Split every page";
    }
    if (clearBtn) {
      clearBtn.disabled = !state.file || state.busy;
    }
  }

  function syncSelection() {
    var parsed = T.parseRange(rangeInput ? rangeInput.value : "", state.pageCount);
    var pages = [];

    if (state.mode === "extract" && state.pageCount) {
      if (!rangeInput.value.trim()) {
        if (rangeError) {
          rangeError.hidden = true;
        }
      } else if (parsed.error) {
        if (rangeError) {
          rangeError.textContent = parsed.error;
          rangeError.hidden = false;
        }
      } else {
        if (rangeError) {
          rangeError.hidden = true;
        }
        pages = parsed.pages;
      }
    } else if (rangeError) {
      rangeError.hidden = true;
    }

    for (var n = 1; n <= state.pageCount; n++) {
      var card = cards[n];
      if (!card) {
        continue;
      }
      var selected = state.mode === "extract" && pages.indexOf(n) !== -1;
      card.setAttribute("aria-pressed", String(selected));
      card.setAttribute("aria-label", "Page " + n + (selected ? " — selected" : ""));
    }

    if (!state.file) {
      summary.textContent = "No file yet";
    } else if (state.mode === "each") {
      summary.textContent = T.plural(state.pageCount, "file") + " will be created";
    } else if (pages.length) {
      summary.textContent = T.plural(pages.length, "page") + " selected of " + state.pageCount;
    } else {
      summary.textContent = describeDocument();
    }

    updateButtons();
  }

  /* ---------- Previews ---------- */
  async function renderThumbs() {
    var token = ++renderToken;
    thumbGrid.textContent = "";
    cards = {};

    for (var n = 1; n <= state.pageCount; n++) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "page-card";
      card.setAttribute("data-page", String(n));
      card.setAttribute("aria-pressed", "false");
      card.setAttribute("aria-label", "Page " + n);

      var canvas = document.createElement("canvas");
      var label = document.createElement("span");
      label.className = "page-num";
      label.textContent = "Page " + n;

      card.appendChild(canvas);
      card.appendChild(label);
      thumbGrid.appendChild(card);
      cards[n] = card;
    }

    for (var p = 1; p <= state.pageCount; p++) {
      if (token !== renderToken) {
        return;
      }
      pagesStatus.textContent = "Rendering page " + p + " of " + state.pageCount + "…";
      try {
        await T.renderPage(state.pdf, p, cards[p].querySelector("canvas"), 0, 150);
      } catch (err) {
        /* Leave the page blank rather than stopping the whole preview. */
      }
    }

    if (token === renderToken) {
      pagesStatus.textContent = T.plural(state.pageCount, "page") + " previewed";
      syncSelection();
    }
  }

  async function loadFile(file) {
    if (!file) {
      return;
    }
    var limit = T.checkFileSize(file);
    if (limit.blocked) {
      setError(limit.blocked);
      return;
    }
    T.showSizeWarning(limit.warning);
    if (!T.isPdf(file)) {
      setError("That file is not a PDF. Choose a .pdf file.");
      return;
    }

    setError("");
    releaseUrls();
    resetResult();
    showProgress(false);
    pagesStatus.textContent = "Opening the document…";

    try {
      var opened = await T.openDocument(file);
      state.file = file;
      state.bytes = opened.bytes;
      state.pdf = opened.pdf;
      state.pageCount = opened.pageCount;

      docName.textContent = file.name;
      docName.title = file.name;
      docMeta.textContent = T.plural(state.pageCount, "page") + " · " + T.formatBytes(file.size);
      docRow.hidden = false;
      docEmpty.hidden = true;
      controls.hidden = false;
      summary.textContent = describeDocument();
      if (input) {
        input.value = "";
      }

      /* Selection works as soon as the document is open; previews fill in after. */
      updateButtons();
      syncSelection();
      renderThumbs();
    } catch (err) {
      resetDocumentUi();
      setError(readableOpenError(err));
    }
  }

  /* ---------- Selection ---------- */
  function togglePage(pageNumber) {
    if (state.mode !== "extract" || !state.pageCount) {
      return;
    }
    var parsed = T.parseRange(rangeInput.value, state.pageCount);
    var pages = parsed.error ? [] : parsed.pages.slice();
    var index = pages.indexOf(pageNumber);

    if (index === -1) {
      pages.push(pageNumber);
    } else {
      pages.splice(index, 1);
    }

    rangeInput.value = pages.length ? T.formatRange(pages) : "";
    syncSelection();
  }

  function buildResultLink(url, filename, label, size) {
    var li = document.createElement("li");
    var link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    var text = document.createElement("span");
    text.textContent = label;
    var sizeText = document.createElement("span");
    sizeText.className = "result-size";
    sizeText.textContent = size;
    link.appendChild(text);
    link.appendChild(sizeText);
    li.appendChild(link);
    return li;
  }

  /* ---------- Running the split ---------- */
  async function run() {
    if (state.busy || !state.bytes || !state.pageCount) {
      return;
    }
    if (!window.PDFLib || !window.PDFLib.PDFDocument) {
      setError("The PDF engine (pdf-lib) could not be loaded. Check your connection and reload this page.");
      return;
    }

    var pages = null;
    if (state.mode === "extract") {
      var parsed = T.parseRange(rangeInput.value, state.pageCount);
      if (parsed.error) {
        rangeError.textContent = parsed.error;
        rangeError.hidden = false;
        return;
      }
      pages = parsed.pages;
    }

    var PDFDocument = window.PDFLib.PDFDocument;
    state.busy = true;
    updateButtons();
    releaseUrls();
    resetResult();
    setError("");
    showProgress(true);

    try {
      var source = await PDFDocument.load(state.bytes, {
        ignoreEncryption: true,
        updateMetadata: false
      });

      if (state.mode === "extract") {
        setProgress(25, "Copying " + T.plural(pages.length, "page") + "…");
        await nextFrame();

        var output = await PDFDocument.create();
        var copied = await output.copyPages(
          source,
          pages.map(function (pageNumber) {
            return pageNumber - 1;
          })
        );
        for (var c = 0; c < copied.length; c++) {
          output.addPage(copied[c]);
        }

        setProgress(80, "Saving your PDF…");
        await nextFrame();

        var bytes = await output.save();
        var blob = new Blob([bytes], { type: "application/pdf" });
        var url = URL.createObjectURL(blob);
        urls.push(url);

        downloadBtn.href = url;
        downloadBtn.setAttribute("download", T.fileName("extracted"));
        downloadBtn.hidden = false;
        downloadAllBtn.hidden = true;
        resultList.hidden = true;

        resultTitle.textContent = "Your extracted PDF is ready";
        resultMeta.textContent =
          pages.length + " of " + state.pageCount + " pages · " + T.formatBytes(blob.size);
        setProgress(100, "Done");
      } else {
        resultList.textContent = "";
        resultList.hidden = false;
        downloadBtn.hidden = true;
        downloadAllBtn.hidden = false;
        resultTitle.textContent = "One file per page";

        for (var i = 1; i <= state.pageCount; i++) {
          setProgress(((i - 1) / state.pageCount) * 95, "Building file " + i + " of " + state.pageCount + "…");
          await nextFrame();

          var single = await PDFDocument.create();
          var singleCopied = await single.copyPages(source, [i - 1]);
          single.addPage(singleCopied[0]);
          var singleBytes = await single.save();
          var singleBlob = new Blob([singleBytes], { type: "application/pdf" });
          var singleUrl = URL.createObjectURL(singleBlob);
          urls.push(singleUrl);

          resultList.appendChild(
            buildResultLink(
              singleUrl,
              "page-" + i + ".pdf",
              "Page " + i,
              T.formatBytes(singleBlob.size)
            )
          );
        }

        resultMeta.textContent =
          T.plural(state.pageCount, "page") +
          " saved as " +
          T.plural(state.pageCount, "separate file") +
          " — download them below, or use “Download all”.";
        setProgress(100, "Done");
      }

      result.hidden = false;
      if (!downloadBtn.hidden) {
        downloadBtn.focus();
      }
    } catch (err) {
      showProgress(false);
      setError(readableWriteError(err));
    } finally {
      state.busy = false;
      updateButtons();
    }
  }

  function downloadAll() {
    var links = resultList.querySelectorAll("a");
    for (var i = 0; i < links.length; i++) {
      (function (link, index) {
        setTimeout(function () {
          link.click();
        }, index * 250);
      })(links[i], i);
    }
  }

  function clearAll() {
    releaseUrls();
    resetResult();
    setError("");
    resetDocumentUi();
    if (dropzone) {
      dropzone.focus();
    }
  }

  /* ---------- Events ---------- */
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
        event.stopPropagation();
        dropzone.classList.add("is-dragover");
      });
    });

    dropzone.addEventListener("dragleave", function () {
      dropzone.classList.remove("is-dragover");
    });

    dropzone.addEventListener("drop", function (event) {
      event.preventDefault();
      event.stopPropagation();
      dropzone.classList.remove("is-dragover");
      var files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) {
        loadFile(files[0]);
      }
    });
  }

  window.addEventListener("dragover", function (event) {
    event.preventDefault();
  });
  window.addEventListener("drop", function (event) {
    event.preventDefault();
  });

  if (input) {
    input.addEventListener("change", function () {
      if (input.files && input.files.length) {
        loadFile(input.files[0]);
      }
    });
  }

  if (removeBtn) {
    removeBtn.addEventListener("click", clearAll);
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", clearAll);
  }

  if (rangeInput) {
    rangeInput.addEventListener("input", syncSelection);
  }

  for (var m = 0; m < modeInputs.length; m++) {
    modeInputs[m].addEventListener("change", function () {
      state.mode = this.value;
      extractControls.hidden = state.mode !== "extract";
      resetResult();
      releaseUrls();
      syncSelection();
    });
  }

  if (thumbGrid) {
    thumbGrid.addEventListener("click", function (event) {
      var card = event.target.closest ? event.target.closest("button.page-card") : null;
      if (!card) {
        return;
      }
      togglePage(Number(card.getAttribute("data-page")));
    });
  }

  if (splitBtn) {
    splitBtn.addEventListener("click", run);
  }
  if (downloadAllBtn) {
    downloadAllBtn.addEventListener("click", downloadAll);
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      clearAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  updateButtons();
})();
