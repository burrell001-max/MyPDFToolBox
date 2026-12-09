/* MyPDFToolBox — Rotate PDF (runs entirely in the browser) */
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
  var rotateAllLeft = el("rotate-all-left");
  var rotateAllRight = el("rotate-all-right");
  var resetRotations = el("reset-rotations");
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

  var state = { file: null, bytes: null, pdf: null, pageCount: 0, busy: false };
  var rotations = {};
  var cards = {};
  var renderToken = 0;
  var downloadUrl = null;

  var leftSvg =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M20.2 12a8.2 8.2 0 1 0-2.4 5.8"></path><path d="M20.4 19.8v-4.6h-4.6"></path></svg>';
  var rightSvg =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M3.8 12a8.2 8.2 0 1 1 2.4 5.8"></path><path d="M3.6 19.8v-4.6h4.6"></path></svg>';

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

  /* A plain timer, not requestAnimationFrame: browsers pause animation frames in
     hidden tabs, which would stall the rotation if the user switched away. */
  function nextFrame() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 16);
    });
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

  function changedCount() {
    var count = 0;
    for (var n = 1; n <= state.pageCount; n++) {
      if (rotations[n]) {
        count++;
      }
    }
    return count;
  }

  function updateButtons() {
    var changed = changedCount();
    if (applyBtn) {
      applyBtn.disabled = state.busy || changed === 0;
    }
    if (resetRotations) {
      resetRotations.disabled = state.busy || changed === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = !state.file || state.busy;
    }
    if (rotateAllLeft) {
      rotateAllLeft.disabled = !state.file || state.busy;
    }
    if (rotateAllRight) {
      rotateAllRight.disabled = !state.file || state.busy;
    }

    if (state.file) {
      var changedLabel = changed
        ? T.plural(changed, "page") + " rotated"
        : T.plural(state.pageCount, "page");
      summary.textContent = changedLabel + " · " + T.formatBytes(state.file.size);
    } else {
      summary.textContent = "No file yet";
    }
  }

  /* ---------- Previews ---------- */
  function buildCard(pageNumber) {
    var card = document.createElement("div");
    card.className = "page-card is-static";
    card.setAttribute("data-page", String(pageNumber));

    var flag = document.createElement("span");
    flag.className = "page-flag";
    flag.setAttribute("aria-hidden", "true");
    flag.hidden = true;

    var canvas = document.createElement("canvas");
    var label = document.createElement("span");
    label.className = "page-num";
    label.textContent = "Page " + pageNumber;

    var tools = document.createElement("span");
    tools.className = "page-tools";

    var left = document.createElement("button");
    left.type = "button";
    left.className = "icon-btn";
    left.setAttribute("data-rotate", "-90");
    left.setAttribute("aria-label", "Rotate page " + pageNumber + " left");
    left.title = "Rotate left";
    left.innerHTML = leftSvg;

    var right = document.createElement("button");
    right.type = "button";
    right.className = "icon-btn";
    right.setAttribute("data-rotate", "90");
    right.setAttribute("aria-label", "Rotate page " + pageNumber + " right");
    right.title = "Rotate right";
    right.innerHTML = rightSvg;

    tools.appendChild(left);
    tools.appendChild(right);

    card.appendChild(flag);
    card.appendChild(canvas);
    card.appendChild(label);
    card.appendChild(tools);
    return card;
  }

  function syncCard(pageNumber) {
    var card = cards[pageNumber];
    if (!card) {
      return;
    }
    var angle = T.normaliseRotation(rotations[pageNumber] || 0);
    var flag = card.querySelector(".page-flag");
    flag.hidden = angle === 0;
    flag.textContent = angle + "°";
  }

  async function drawPage(pageNumber) {
    var card = cards[pageNumber];
    if (!card) {
      return;
    }
    try {
      await T.renderPage(
        state.pdf,
        pageNumber,
        card.querySelector("canvas"),
        T.normaliseRotation(rotations[pageNumber] || 0),
        150
      );
    } catch (err) {
      /* Keep the previous preview if this page fails to render. */
    }
    syncCard(pageNumber);
  }

  async function renderThumbs() {
    var token = ++renderToken;
    thumbGrid.textContent = "";
    cards = {};
    rotations = {};

    for (var n = 1; n <= state.pageCount; n++) {
      var card = buildCard(n);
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
        /* Leave that page blank. */
      }
      syncCard(p);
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
    rotations = {};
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

  /* ---------- Rotation ---------- */
  async function rotatePage(pageNumber, delta) {
    if (state.busy || !cards[pageNumber]) {
      return;
    }
    rotations[pageNumber] = T.normaliseRotation((rotations[pageNumber] || 0) + delta);
    syncCard(pageNumber);
    updateButtons();
    await drawPage(pageNumber);
  }

  async function rotateEveryPage(delta) {
    if (state.busy || !state.pageCount) {
      return;
    }
    state.busy = true;
    updateButtons();

    for (var n = 1; n <= state.pageCount; n++) {
      rotations[n] = T.normaliseRotation((rotations[n] || 0) + delta);
      syncCard(n);
    }

    for (var p = 1; p <= state.pageCount; p++) {
      pagesStatus.textContent = "Redrawing page " + p + " of " + state.pageCount + "…";
      try {
        await T.renderPage(state.pdf, p, cards[p].querySelector("canvas"), rotations[p], 150);
      } catch (err) {
        /* Keep going; one bad page should not stop the rest. */
      }
    }

    pagesStatus.textContent = T.plural(state.pageCount, "page") + " previewed";
    state.busy = false;
    updateButtons();
  }

  async function resetAllRotations() {
    if (state.busy || !state.pageCount) {
      return;
    }
    state.busy = true;
    updateButtons();
    rotations = {};

    for (var n = 1; n <= state.pageCount; n++) {
      syncCard(n);
      try {
        await T.renderPage(state.pdf, n, cards[n].querySelector("canvas"), 0, 150);
      } catch (err) {
        /* Ignore a failed redraw. */
      }
    }

    state.busy = false;
    updateButtons();
  }

  /* ---------- Applying ---------- */
  async function apply() {
    if (state.busy || !state.bytes || changedCount() === 0) {
      return;
    }
    if (!window.PDFLib || !window.PDFLib.PDFDocument) {
      setError("The PDF engine (pdf-lib) could not be loaded. Check your connection and reload this page.");
      return;
    }

    var PDFDocument = window.PDFLib.PDFDocument;
    var degrees = window.PDFLib.degrees;

    state.busy = true;
    updateButtons();
    revokeDownload();
    setError("");
    showProgress(true);

    try {
      var doc = await PDFDocument.load(state.bytes, {
        ignoreEncryption: true,
        updateMetadata: false
      });
      var pages = doc.getPages();

      for (var i = 0; i < pages.length; i++) {
        var delta = T.normaliseRotation(rotations[i + 1] || 0);
        if (!delta) {
          continue;
        }
        var current = pages[i].getRotation().angle || 0;
        pages[i].setRotation(degrees(T.normaliseRotation(current + delta)));
      }

      setProgress(70, "Saving your PDF…");
      await nextFrame();

      var bytes = await doc.save();
      var blob = new Blob([bytes], { type: "application/pdf" });
      downloadUrl = URL.createObjectURL(blob);

      downloadBtn.href = downloadUrl;
      downloadBtn.setAttribute("download", T.fileName("rotated"));
      downloadBtn.hidden = false;
      resultMeta.textContent =
        T.plural(changedCount(), "page") + " rotated · " + T.formatBytes(blob.size);
      result.hidden = false;
      setProgress(100, "Done");
      downloadBtn.focus();
    } catch (err) {
      showProgress(false);
      setError(
        /encrypt/i.test((err && err.message) || "")
          ? "This PDF is encrypted, so it cannot be rewritten. Unlock it first and try again."
          : "The rotated PDF could not be created. Try another file or reload the page."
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
    var button = event.target.closest ? event.target.closest("button[data-rotate]") : null;
    if (!button) {
      return;
    }
    var card = button.closest(".page-card");
    if (!card) {
      return;
    }
    rotatePage(Number(card.getAttribute("data-page")), Number(button.getAttribute("data-rotate")));
  });

  rotateAllLeft.addEventListener("click", function () {
    rotateEveryPage(-90);
  });
  rotateAllRight.addEventListener("click", function () {
    rotateEveryPage(90);
  });
  resetRotations.addEventListener("click", resetAllRotations);
  applyBtn.addEventListener("click", apply);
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
