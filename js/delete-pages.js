/* MyPDFToolBox — Delete Pages (runs entirely in the browser) */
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
  var selectAllBtn = el("select-all");
  var clearSelectionBtn = el("clear-selection");
  var selectionError = el("selection-error");
  var deleteBtn = el("delete-btn");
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

  var state = { file: null, bytes: null, pdf: null, pageCount: 0, busy: false };
  var marked = {};
  var cards = {};
  var renderToken = 0;
  var downloadUrl = null;

  /* ---------- UI helpers ---------- */
  function setError(message) {
    errorBox.hidden = !message;
    errorBox.textContent = message || "";
  }

  function setProgress(percent, label) {
    var value = Math.max(0, Math.min(100, Math.round(percent)));
    progressBar.style.width = value + "%";
    progressPct.textContent = value + "%";
    if (label) {
      progressLabel.textContent = label;
    }
    progressTrack.setAttribute("aria-valuenow", String(value));
    progressTrack.setAttribute("aria-valuetext", value + "% — " + (label || ""));
  }

  function showProgress(show) {
    progressWrap.hidden = !show;
    if (show) {
      setProgress(0, "Preparing…");
    }
  }

  function revokeDownload() {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }
    downloadBtn.hidden = true;
    downloadBtn.removeAttribute("href");
    result.hidden = true;
  }

  function markedCount() {
    return Object.keys(marked).length;
  }

  function updateButtons() {
    var count = markedCount();
    var remaining = state.pageCount - count;

    if (deleteBtn) {
      deleteBtn.disabled = state.busy || count === 0 || remaining === 0;
      deleteBtn.textContent =
        count === 0
          ? "Delete selected pages"
          : "Delete " + T.plural(count, "page");
    }
    if (clearBtn) {
      clearBtn.disabled = !state.file || state.busy;
    }
    if (selectAllBtn) {
      selectAllBtn.disabled = !state.file || state.busy || count === state.pageCount;
    }
    if (clearSelectionBtn) {
      clearSelectionBtn.disabled = state.busy || count === 0;
    }

    if (!state.file) {
      summary.textContent = "No file yet";
      selectionError.hidden = true;
      return;
    }

    summary.textContent = count
      ? T.plural(count, "page") + " marked of " + state.pageCount
      : T.plural(state.pageCount, "page") + " · " + T.formatBytes(state.file.size);

    if (count === state.pageCount && state.pageCount > 0) {
      selectionError.textContent = "You can't delete every page. Unmark at least one.";
      selectionError.hidden = false;
    } else {
      selectionError.hidden = true;
    }
  }

  function syncCard(pageNumber) {
    var card = cards[pageNumber];
    if (!card) {
      return;
    }
    var isMarked = !!marked[pageNumber];
    card.classList.toggle("is-marked", isMarked);
    card.setAttribute("aria-pressed", String(isMarked));
    card.setAttribute(
      "aria-label",
      "Page " + pageNumber + (isMarked ? " — marked for deletion" : " — keep")
    );
    var flag = card.querySelector(".page-flag");
    if (flag) {
      flag.hidden = !isMarked;
    }
  }

  /* ---------- Previews ---------- */
  function buildCard(pageNumber) {
    var card = document.createElement("button");
    card.type = "button";
    card.className = "page-card";
    card.setAttribute("data-page", String(pageNumber));
    card.setAttribute("aria-pressed", "false");
    card.setAttribute("aria-label", "Page " + pageNumber + " — keep");

    var flag = document.createElement("span");
    flag.className = "page-flag";
    flag.setAttribute("aria-hidden", "true");
    flag.textContent = "Delete";
    flag.hidden = true;

    var canvas = document.createElement("canvas");
    var label = document.createElement("span");
    label.className = "page-num";
    label.textContent = "Page " + pageNumber;

    card.appendChild(flag);
    card.appendChild(canvas);
    card.appendChild(label);
    return card;
  }

  async function renderThumbs() {
    var token = ++renderToken;
    thumbGrid.textContent = "";
    cards = {};
    marked = {};

    for (var n = 1; n <= state.pageCount; n++) {
      var card = buildCard(n);
      thumbGrid.appendChild(card);
      cards[n] = card;
      syncCard(n);
    }

    for (var p = 1; p <= state.pageCount; p++) {
      if (token !== renderToken) {
        return;
      }
      pagesStatus.textContent = "Rendering page " + p + " of " + state.pageCount + "…";
      try {
        await T.renderPage(state.pdf, p, cards[p].querySelector("canvas"), 0, 150);
      } catch (err) {
        /* Leave the page blank rather than stopping the preview. */
      }
    }

    if (token === renderToken) {
      pagesStatus.textContent = T.plural(state.pageCount, "page") + " previewed";
      updateButtons();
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
    revokeDownload();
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
      input.value = "";

      updateButtons();
      await renderThumbs();
    } catch (err) {
      clearDocument();
      setError(
        err && err.name === "PasswordException"
          ? "This PDF is password-protected. Remove the password, then try again."
          : "This PDF could not be opened. It may be damaged or saved in an unusual format."
      );
    }
  }

  function clearDocument() {
    renderToken++;
    state.file = null;
    state.bytes = null;
    state.pdf = null;
    state.pageCount = 0;
    state.busy = false;
    marked = {};
    cards = {};
    thumbGrid.textContent = "";
    docRow.hidden = true;
    docEmpty.hidden = false;
    controls.hidden = true;
    pagesStatus.textContent = "Waiting for a file…";
    input.value = "";
    revokeDownload();
    showProgress(false);
    updateButtons();
  }

  /* ---------- Marking ---------- */
  function togglePage(pageNumber) {
    if (state.busy) {
      return;
    }
    if (marked[pageNumber]) {
      delete marked[pageNumber];
    } else {
      marked[pageNumber] = true;
    }
    syncCard(pageNumber);
    updateButtons();
  }

  function markEveryPage() {
    for (var n = 1; n <= state.pageCount; n++) {
      marked[n] = true;
      syncCard(n);
    }
    updateButtons();
  }

  function clearMarked() {
    marked = {};
    for (var n = 1; n <= state.pageCount; n++) {
      syncCard(n);
    }
    updateButtons();
  }

  /* ---------- Running ---------- */
  async function run() {
    var count = markedCount();
    var keep = [];

    if (state.busy || !state.bytes || count === 0) {
      return;
    }
    if (count >= state.pageCount) {
      selectionError.textContent = "You can't delete every page. Unmark at least one.";
      selectionError.hidden = false;
      return;
    }
    if (!window.PDFLib || !window.PDFLib.PDFDocument) {
      setError("The PDF engine (pdf-lib) could not be loaded. Check your connection and reload this page.");
      return;
    }

    for (var n = 1; n <= state.pageCount; n++) {
      if (!marked[n]) {
        keep.push(n - 1);
      }
    }

    var PDFDocument = window.PDFLib.PDFDocument;
    state.busy = true;
    updateButtons();
    revokeDownload();
    setError("");
    showProgress(true);

    try {
      var source = await PDFDocument.load(state.bytes, {
        ignoreEncryption: true,
        updateMetadata: false
      });

      setProgress(30, "Keeping " + T.plural(keep.length, "page") + "…");
      await new Promise(function (resolve) {
        setTimeout(resolve, 16);
      });

      var output = await PDFDocument.create();
      var copied = await output.copyPages(source, keep);
      for (var c = 0; c < copied.length; c++) {
        output.addPage(copied[c]);
      }

      setProgress(80, "Saving your PDF…");
      var bytes = await output.save();
      var blob = new Blob([bytes], { type: "application/pdf" });
      downloadUrl = URL.createObjectURL(blob);

      downloadBtn.href = downloadUrl;
      downloadBtn.setAttribute("download", T.fileName("trimmed"));
      downloadBtn.hidden = false;
      resultMeta.textContent =
        state.pageCount +
        " pages → " +
        keep.length +
        (keep.length === 1 ? " page" : " pages") +
        " · " +
        T.formatBytes(blob.size);
      result.hidden = false;
      setProgress(100, "Done");
      downloadBtn.focus();
    } catch (err) {
      showProgress(false);
      setError(
        /encrypt/i.test((err && err.message) || "")
          ? "This PDF is encrypted, so it cannot be rewritten. Unlock it first and try again."
          : "The new PDF could not be created. Try another file or reload the page."
      );
    } finally {
      state.busy = false;
      updateButtons();
    }
  }

  /* ---------- Events ---------- */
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

  window.addEventListener("dragover", function (event) {
    event.preventDefault();
  });
  window.addEventListener("drop", function (event) {
    event.preventDefault();
  });

  input.addEventListener("change", function () {
    if (input.files && input.files.length) {
      loadFile(input.files[0]);
    }
  });

  thumbGrid.addEventListener("click", function (event) {
    var card = event.target.closest ? event.target.closest("button.page-card") : null;
    if (!card) {
      return;
    }
    togglePage(Number(card.getAttribute("data-page")));
  });

  thumbGrid.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") {
      return;
    }
    var card = event.target.closest ? event.target.closest("button.page-card") : null;
    if (!card) {
      return;
    }
    event.preventDefault();
    togglePage(Number(card.getAttribute("data-page")));
  });

  selectAllBtn.addEventListener("click", markEveryPage);
  clearSelectionBtn.addEventListener("click", clearMarked);
  deleteBtn.addEventListener("click", run);
  removeBtn.addEventListener("click", function () {
    clearDocument();
    setError("");
    dropzone.focus();
  });
  clearBtn.addEventListener("click", function () {
    clearDocument();
    setError("");
    dropzone.focus();
  });
  resetBtn.addEventListener("click", function () {
    clearDocument();
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  updateButtons();
})();
