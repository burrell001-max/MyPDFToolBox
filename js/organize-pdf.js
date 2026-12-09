/* MyPDFToolBox — Organize PDF: drag pages into a new order (runs entirely in the browser) */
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
  var resetOrderBtn = el("reset-order-btn");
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

  var state = { file: null, bytes: null, pdf: null, pageCount: 0, order: [], busy: false };
  var cards = {};
  var renderToken = 0;
  var urls = [];
  var dragSource = null;
  var dropIndex = null;

  var ARROW_EARLIER =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="m15 5-7 7 7 7"></path></svg>';
  var ARROW_LATER =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="m9 5 7 7-7 7"></path></svg>';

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

  /* A plain timer rather than requestAnimationFrame: browsers pause animation
     frames in hidden tabs, which would stall the copy if the user switched away. */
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

  /* ---------- Order helpers ---------- */
  function naturalOrder() {
    var list = [];
    for (var n = 1; n <= state.pageCount; n++) {
      list.push(n);
    }
    return list;
  }

  function isChanged() {
    for (var i = 0; i < state.order.length; i++) {
      if (state.order[i] !== i + 1) {
        return true;
      }
    }
    return false;
  }

  function clearDropMarks() {
    for (var key in cards) {
      if (Object.prototype.hasOwnProperty.call(cards, key)) {
        cards[key].classList.remove("is-dragging", "is-drop-before", "is-drop-after");
      }
    }
  }

  function layout() {
    if (!thumbGrid) {
      return;
    }
    for (var i = 0; i < state.order.length; i++) {
      var source = state.order[i];
      var card = cards[source];
      if (!card) {
        continue;
      }
      thumbGrid.appendChild(card);

      var label = card.querySelector(".page-num");
      if (label) {
        label.textContent = "Page " + (i + 1);
      }
      card.setAttribute(
        "aria-label",
        "Position " + (i + 1) + " — page " + source + " of " + state.pageCount
      );

      var flag = card.querySelector(".page-flag");
      if (flag) {
        var moved = source !== i + 1;
        flag.hidden = !moved;
        flag.textContent = moved ? "was " + source : "";
      }

      var earlier = card.querySelector('button[data-move="-1"]');
      var later = card.querySelector('button[data-move="1"]');
      if (earlier) {
        earlier.disabled = i === 0;
      }
      if (later) {
        later.disabled = i === state.order.length - 1;
      }
    }
    updateStatus();
  }

  function updateStatus() {
    if (!state.file) {
      if (summary) {
        summary.textContent = "No file yet";
      }
      updateButtons();
      return;
    }
    var changed = isChanged();
    if (summary) {
      summary.textContent = changed
        ? T.plural(state.pageCount, "page") + " · order changed"
        : T.plural(state.pageCount, "page") + " · " + T.formatBytes(state.file.size);
    }
    if (pagesStatus) {
      pagesStatus.textContent = changed
        ? "Order changed — save it to download"
        : T.plural(state.pageCount, "page") + " · drag a tile to reorder";
    }
    updateButtons();
  }

  function updateButtons() {
    if (applyBtn) {
      applyBtn.disabled = state.busy || state.pageCount === 0;
    }
    if (resetOrderBtn) {
      resetOrderBtn.disabled = state.busy || !state.file || !isChanged();
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
  }

  function focusMovedCard(source) {
    var card = cards[source];
    if (!card) {
      return;
    }
    var target =
      card.querySelector('button[data-move="-1"]:not(:disabled)') ||
      card.querySelector('button[data-move="1"]:not(:disabled)');
    if (target) {
      target.focus();
    }
  }

  function commitDrop() {
    var source = dragSource;
    var to = dropIndex;
    clearDropMarks();
    dragSource = null;
    dropIndex = null;

    if (source == null || to == null) {
      return;
    }
    var from = state.order.indexOf(source);
    if (from === -1) {
      return;
    }
    var moved = state.order.splice(from, 1)[0];
    if (from < to) {
      to--;
    }
    to = Math.max(0, Math.min(state.order.length, to));
    state.order.splice(to, 0, moved);
    layout();
  }

  /* ---------- Document ---------- */
  function resetDocumentUi() {
    state.file = null;
    state.bytes = null;
    state.pdf = null;
    state.pageCount = 0;
    state.order = [];
    state.busy = false;
    cards = {};
    dragSource = null;
    dropIndex = null;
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

  function buildCard(sourcePage) {
    var card = document.createElement("div");
    card.className = "page-card is-static";
    card.setAttribute("draggable", "true");
    card.setAttribute("data-page", String(sourcePage));

    var flag = document.createElement("span");
    flag.className = "page-flag";
    flag.setAttribute("aria-hidden", "true");
    flag.hidden = true;

    var canvas = document.createElement("canvas");

    var label = document.createElement("span");
    label.className = "page-num";
    label.textContent = "Page " + sourcePage;

    var tools = document.createElement("span");
    tools.className = "page-tools";

    var earlier = document.createElement("button");
    earlier.type = "button";
    earlier.className = "icon-btn";
    earlier.setAttribute("data-move", "-1");
    earlier.setAttribute("aria-label", "Move page " + sourcePage + " earlier");
    earlier.title = "Move earlier";
    earlier.innerHTML = ARROW_EARLIER;

    var later = document.createElement("button");
    later.type = "button";
    later.className = "icon-btn";
    later.setAttribute("data-move", "1");
    later.setAttribute("aria-label", "Move page " + sourcePage + " later");
    later.title = "Move later";
    later.innerHTML = ARROW_LATER;

    tools.appendChild(earlier);
    tools.appendChild(later);

    card.appendChild(flag);
    card.appendChild(canvas);
    card.appendChild(label);
    card.appendChild(tools);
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
    layout();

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
        /* Leave the page blank rather than stopping the whole preview. */
      }
    }

    if (token === renderToken) {
      updateStatus();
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
      state.order = naturalOrder();

      docName.textContent = file.name;
      docMeta.textContent = T.plural(opened.pageCount, "page") + " · " + T.formatBytes(file.size);
      docRow.hidden = false;
      docEmpty.hidden = true;
      controls.hidden = false;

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

  /* ---------- Save ---------- */
  async function run() {
    if (!state.bytes || state.busy) {
      return;
    }
    setError("");
    state.busy = true;
    updateButtons();
    resetResult();
    showProgress(true);
    setProgress(5, "Reading your PDF…");

    try {
      var source = await PDFLib.PDFDocument.load(state.bytes);
      var out = await PDFLib.PDFDocument.create();
      var total = state.order.length;

      for (var i = 0; i < total; i++) {
        var copied = await out.copyPages(source, [state.order[i] - 1]);
        out.addPage(copied[0]);
        setProgress(
          10 + Math.round(((i + 1) / total) * 80),
          "Copying page " + (i + 1) + " of " + total + "…"
        );
        await nextFrame();
      }

      setProgress(94, "Building the download…");
      var bytes = await out.save();
      var blob = new Blob([bytes], { type: "application/pdf" });
      var url = URL.createObjectURL(blob);
      urls.push(url);

      downloadBtn.href = url;
      downloadBtn.download = T.fileName("organized");
      downloadBtn.hidden = false;
      if (resultTitle) {
        resultTitle.textContent = "Your reordered PDF is ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          T.plural(total, "page") + " in the new order · " + T.formatBytes(blob.size);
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
    if (dragSource != null) {
      return;
    }
    if (event.target.closest && event.target.closest(".dropzone")) {
      return;
    }
    event.preventDefault();
    var files = event.dataTransfer && event.dataTransfer.files;
    if (files && files.length) {
      loadFile(files[0]);
    }
  });

  if (thumbGrid) {
    thumbGrid.addEventListener("dragstart", function (event) {
      var card = event.target.closest ? event.target.closest(".page-card") : null;
      if (!card) {
        return;
      }
      dragSource = Number(card.getAttribute("data-page"));
      dropIndex = null;
      card.classList.add("is-dragging");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        try {
          event.dataTransfer.setData("text/plain", String(dragSource));
        } catch (err) {
          /* Some browsers refuse custom drag data; the reorder still works. */
        }
      }
    });

    thumbGrid.addEventListener("dragend", function () {
      dragSource = null;
      dropIndex = null;
      clearDropMarks();
    });

    thumbGrid.addEventListener("dragover", function (event) {
      if (dragSource == null) {
        return;
      }
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "move";
      }
      clearDropMarks();

      var card = event.target.closest ? event.target.closest(".page-card") : null;
      var sourceCard = cards[dragSource];
      if (!card || card === sourceCard) {
        return;
      }
      var position = state.order.indexOf(Number(card.getAttribute("data-page")));
      if (position === -1) {
        return;
      }
      var rect = card.getBoundingClientRect();
      var after = event.clientX - rect.left > rect.width / 2;
      dropIndex = position + (after ? 1 : 0);
      card.classList.add(after ? "is-drop-after" : "is-drop-before");
    });

    thumbGrid.addEventListener("drop", function (event) {
      if (dragSource == null) {
        return;
      }
      event.preventDefault();
      commitDrop();
    });

    thumbGrid.addEventListener("click", function (event) {
      var button = event.target.closest ? event.target.closest("button[data-move]") : null;
      if (!button) {
        return;
      }
      var card = button.closest(".page-card");
      if (!card) {
        return;
      }
      var source = Number(card.getAttribute("data-page"));
      var from = state.order.indexOf(source);
      var to = from + Number(button.getAttribute("data-move"));
      if (from === -1 || to < 0 || to >= state.order.length) {
        return;
      }
      var moved = state.order.splice(from, 1)[0];
      state.order.splice(to, 0, moved);
      layout();
      focusMovedCard(source);
    });
  }

  if (applyBtn) {
    applyBtn.addEventListener("click", run);
  }

  if (resetOrderBtn) {
    resetOrderBtn.addEventListener("click", function () {
      state.order = naturalOrder();
      layout();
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
