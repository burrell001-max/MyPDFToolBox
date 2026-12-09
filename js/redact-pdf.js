/* MyPDFToolBox — Redact PDF tool.
   Boxes are painted onto a picture of each page, so the text is gone from the
   downloaded file; nothing is uploaded and nothing is kept. */
(function () {
  "use strict";

  var T = window.PDFTools;

  var dropzone = document.getElementById("dropzone");
  var input = document.getElementById("file-input");
  var summary = document.getElementById("file-summary");
  var pageList = document.getElementById("page-list");
  var emptyState = document.getElementById("empty-state");
  var toolsBar = document.getElementById("redact-tools");
  var applyBtn = document.getElementById("apply-btn");
  var undoBtn = document.getElementById("undo-btn");
  var clearBoxesBtn = document.getElementById("clear-boxes-btn");
  var progressWrap = document.getElementById("progress-wrap");
  var progressTrack = document.getElementById("progress-track");
  var progressBar = document.getElementById("progress-bar");
  var progressLabel = document.getElementById("progress-label");
  var progressPct = document.getElementById("progress-pct");
  var errorBox = document.getElementById("tool-error");
  var result = document.getElementById("result");
  var resultMeta = document.getElementById("result-meta");
  var downloadBtn = document.getElementById("download-btn");
  var resetBtn = document.getElementById("reset-btn");

  if (!dropzone || !input || !pageList) {
    return;
  }

  var state = {
    file: null,
    pdf: null,
    pages: [],
    busy: false,
    rendering: false,
    downloadUrl: null,
    lastWidth: 0
  };

  /* ---------- Small helpers ---------- */
  function clamp01(value) {
    return Math.max(0, Math.min(1, value));
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) {
      return "";
    }
    if (bytes < 1024) {
      return bytes + " B";
    }
    var units = ["KB", "MB", "GB"];
    var value = bytes / 1024;
    var unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    return (value < 10 ? value.toFixed(1) : Math.round(value)) + " " + units[unit];
  }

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
    if (progressWrap) {
      progressWrap.hidden = !show;
    }
    if (show) {
      setProgress(0, "Preparing your pages…");
    }
  }

  function resetDownload() {
    if (state.downloadUrl) {
      URL.revokeObjectURL(state.downloadUrl);
      state.downloadUrl = null;
    }
    if (downloadBtn) {
      downloadBtn.hidden = true;
    }
    if (result) {
      result.hidden = true;
    }
  }

  function boxCount() {
    var total = 0;
    for (var i = 0; i < state.pages.length; i++) {
      total += state.pages[i].boxes.length;
    }
    return total;
  }

  function syncUi() {
    var boxes = boxCount();
    if (summary) {
      if (!state.file) {
        summary.textContent = "No file yet";
      } else {
        var pages = state.pages.length;
        summary.textContent =
          state.file.name +
          " · " +
          pages +
          (pages === 1 ? " page" : " pages") +
          " · " +
          boxes +
          (boxes === 1 ? " box" : " boxes");
      }
    }
    if (applyBtn) {
      applyBtn.disabled = !state.file || state.busy;
    }
    if (undoBtn) {
      undoBtn.disabled = state.busy || boxes === 0;
    }
    if (clearBoxesBtn) {
      clearBoxesBtn.disabled = state.busy || boxes === 0;
    }
    if (toolsBar) {
      toolsBar.hidden = !state.file;
    }
    if (emptyState) {
      emptyState.hidden = Boolean(state.file);
    }
  }

  /* ---------- Drawing on a page ---------- */
  function paintBoxes(entry) {
    var boxes = entry.overlay.querySelectorAll(".redact-box");
    for (var i = 0; i < boxes.length; i++) {
      boxes[i].parentNode.removeChild(boxes[i]);
    }
    for (var j = 0; j < entry.boxes.length; j++) {
      var box = entry.boxes[j];
      var node = document.createElement("span");
      node.className = "redact-box";
      node.setAttribute("data-index", String(j));
      node.title = "Remove this box";
      node.style.left = box.x * 100 + "%";
      node.style.top = box.y * 100 + "%";
      node.style.width = box.w * 100 + "%";
      node.style.height = box.h * 100 + "%";
      entry.overlay.appendChild(node);
    }
  }

  function startDrawing(entry, event) {
    if (state.busy || entry.drawing) {
      return;
    }
    if (event.button !== undefined && event.button > 0) {
      return;
    }
    /* A press on a box may become a new box drawn over it. Only a press without
       movement removes the old one, which is decided when the finger lifts. */
    var boxNode = event.target && event.target.closest ? event.target.closest(".redact-box") : null;
    var pendingBox = boxNode ? Number(boxNode.getAttribute("data-index")) : -1;
    var rect = entry.overlay.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return;
    }
    event.preventDefault();
    var startX = clamp01((event.clientX - rect.left) / rect.width);
    var startY = clamp01((event.clientY - rect.top) / rect.height);

    var preview = document.createElement("span");
    preview.className = "redact-drawing";
    entry.overlay.appendChild(preview);

    entry.drawing = {
      startX: startX,
      startY: startY,
      preview: preview,
      rect: rect,
      pendingBox: pendingBox
    };
    if (entry.overlay.setPointerCapture && event.pointerId !== undefined) {
      try {
        entry.overlay.setPointerCapture(event.pointerId);
      } catch (err) {
        /* Capture is a convenience; drawing still works without it. */
      }
    }
  }

  function moveDrawing(entry, event) {
    if (!entry.drawing) {
      return;
    }
    event.preventDefault();
    var rect = entry.drawing.rect;
    var x = clamp01((event.clientX - rect.left) / rect.width);
    var y = clamp01((event.clientY - rect.top) / rect.height);
    var area = normaliseBox(entry.drawing.startX, entry.drawing.startY, x, y);
    entry.drawing.preview.style.left = area.x * 100 + "%";
    entry.drawing.preview.style.top = area.y * 100 + "%";
    entry.drawing.preview.style.width = area.w * 100 + "%";
    entry.drawing.preview.style.height = area.h * 100 + "%";
  }

  function normaliseBox(startX, startY, endX, endY) {
    var x = Math.min(startX, endX);
    var y = Math.min(startY, endY);
    return { x: x, y: y, w: Math.abs(endX - startX), h: Math.abs(endY - startY) };
  }

  function finishDrawing(entry, event) {
    if (!entry.drawing) {
      return;
    }
    event.preventDefault();
    var rect = entry.drawing.rect;
    var x = clamp01((event.clientX - rect.left) / rect.width);
    var y = clamp01((event.clientY - rect.top) / rect.height);
    var area = normaliseBox(entry.drawing.startX, entry.drawing.startY, x, y);
    var pendingBox = entry.drawing.pendingBox;

    entry.overlay.removeChild(entry.drawing.preview);
    entry.drawing = null;

    /* A stray click is not a box. Keep the smallest useful area. */
    if (area.w < 0.008 || area.h < 0.006) {
      if (pendingBox >= 0 && pendingBox < entry.boxes.length) {
        entry.boxes.splice(pendingBox, 1);
        paintBoxes(entry);
        resetDownload();
        syncUi();
      }
      return;
    }
    entry.boxes.push(area);
    paintBoxes(entry);
    setError("");
    resetDownload();
    syncUi();
  }

  /* ---------- Page markup and rendering ---------- */
  function buildPages() {
    pageList.textContent = "";
    state.pages = [];

    for (var n = 1; n <= state.pdf.numPages; n++) {
      var wrap = document.createElement("div");
      wrap.className = "redact-page";
      wrap.setAttribute("data-page", String(n));

      var label = document.createElement("p");
      label.className = "redact-page-label";
      label.textContent = "Page " + n + " of " + state.pdf.numPages;

      var stage = document.createElement("div");
      stage.className = "redact-stage";

      var canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");

      var overlay = document.createElement("div");
      overlay.className = "redact-overlay";
      overlay.setAttribute("tabindex", "0");
      overlay.setAttribute(
        "aria-label",
        "Page " + n + ". Drag to draw a redaction box, or click a box to remove it."
      );

      stage.appendChild(canvas);
      stage.appendChild(overlay);
      wrap.appendChild(label);
      wrap.appendChild(stage);
      pageList.appendChild(wrap);

      state.pages.push({
        number: n,
        canvas: canvas,
        overlay: overlay,
        stage: stage,
        boxes: [],
        drawing: null
      });
    }

    for (var i = 0; i < state.pages.length; i++) {
      attachPointerHandlers(state.pages[i]);
    }
  }

  function attachPointerHandlers(entry) {
    entry.overlay.addEventListener("pointerdown", function (event) {
      startDrawing(entry, event);
    });
    entry.overlay.addEventListener("pointermove", function (event) {
      moveDrawing(entry, event);
    });
    entry.overlay.addEventListener("pointerup", function (event) {
      finishDrawing(entry, event);
    });
    entry.overlay.addEventListener("pointercancel", function (event) {
      if (entry.drawing) {
        entry.overlay.removeChild(entry.drawing.preview);
        entry.drawing = null;
      }
      event.preventDefault();
    });
  }

  function pageWidthFor(entry) {
    var width = entry.stage.clientWidth || 0;
    if (!width) {
      width = 700;
    }
    return Math.min(width, 760);
  }

  async function renderOne(entry) {
    var page = await state.pdf.getPage(entry.number);
    var base = page.getViewport({ scale: 1 });
    var scale = Math.max(0.2, Math.min(1.75, pageWidthFor(entry) / base.width));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var viewport = page.getViewport({ scale: scale * dpr });

    entry.canvas.width = Math.max(1, Math.floor(viewport.width));
    entry.canvas.height = Math.max(1, Math.floor(viewport.height));

    var context = entry.canvas.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    await page.render({ canvasContext: context, viewport: viewport, intent: "print" }).promise;
    page.cleanup();
    paintBoxes(entry);
  }

  async function renderAll() {
    if (!state.pdf || state.rendering) {
      return;
    }
    state.rendering = true;
    try {
      for (var i = 0; i < state.pages.length; i++) {
        await renderOne(state.pages[i]);
      }
    } catch (err) {
      setError("Some pages could not be drawn. The file may be damaged.");
    } finally {
      state.rendering = false;
    }
  }

  function readableOpenError(error) {
    var name = (error && error.name) || "";
    var message = (error && error.message) || "";
    if (name === "PasswordException" || /password/i.test(message)) {
      return "This PDF needs a password. Use Unlock PDF first, then redact the unlocked copy.";
    }
    if (/InvalidPDF|MissingPDF|no pdf header/i.test(name + " " + message)) {
      return "This file does not look like a PDF. Try another copy of the document.";
    }
    return "This PDF could not be opened. It may be damaged or password-protected.";
  }

  async function loadFile(file) {
    if (!file) {
      return;
    }
    if (!T.isPdf(file)) {
      setError("That file is not a PDF. Choose a .pdf file.");
      return;
    }
    var limit = T.checkFileSize(file);
    if (limit.blocked) {
      setError(limit.blocked);
      return;
    }
    T.showSizeWarning(limit.warning || "");

    resetDownload();
    setError("");
    showProgress(false);
    state.busy = true;
    syncUi();

    try {
      var opened = await T.openDocument(file);
      state.file = file;
      state.pdf = opened.pdf;
      buildPages();
      state.lastWidth = pageWidthFor(state.pages[0] || { stage: pageList });
      setProgress(0, "Drawing the pages…");
      await renderAll();
      if (applyBtn && !state.busy) {
        applyBtn.focus();
      }
    } catch (err) {
      state.file = null;
      state.pdf = null;
      state.pages = [];
      pageList.textContent = "";
      setError(readableOpenError(err));
    } finally {
      state.busy = false;
      syncUi();
    }
  }

  /* ---------- Export ---------- */
  function base64ToBytes(base64) {
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function nextFrame() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 16);
    });
  }

  async function redactAndDownload() {
    if (!state.pdf || state.busy) {
      return;
    }
    if (boxCount() === 0) {
      setError("Draw at least one box first: drag across the words you want to hide.");
      return;
    }
    if (typeof PDFLib === "undefined" || !PDFLib.PDFDocument) {
      setError("The PDF engine could not be loaded. Check your connection, then reload this page.");
      return;
    }

    var fileName = state.file && state.file.name ? state.file.name : "document.pdf";
    state.busy = true;
    syncUi();
    resetDownload();
    setError("");
    showProgress(true);

    var PDFDocument = PDFLib.PDFDocument;
    var output = await PDFDocument.create();
    var total = state.pages.length;

    try {
      for (var i = 0; i < total; i++) {
        var entry = state.pages[i];
        setProgress((i / total) * 92, "Redacting page " + (i + 1) + " of " + total + "…");
        await nextFrame();

        var page = await state.pdf.getPage(entry.number);
        var plain = page.getViewport({ scale: 1 });

        /* Twice the normal size keeps small print readable. Very wide pages are
           capped so a single page cannot exhaust memory. */
        var scale = 2;
        if (plain.width * scale > 2600) {
          scale = 2600 / plain.width;
        }
        var viewport = page.getViewport({ scale: scale });

        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        var context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context, viewport: viewport, intent: "print" }).promise;
        page.cleanup();

        context.fillStyle = "#000000";
        for (var b = 0; b < entry.boxes.length; b++) {
          var box = entry.boxes[b];
          context.fillRect(
            Math.floor(box.x * canvas.width),
            Math.floor(box.y * canvas.height),
            Math.ceil(box.w * canvas.width),
            Math.ceil(box.h * canvas.height)
          );
        }

        var dataUrl = canvas.toDataURL("image/jpeg", 0.94);
        var image = await output.embedJpg(base64ToBytes(dataUrl.split(",")[1]));
        var outPage = output.addPage([plain.width, plain.height]);
        outPage.drawImage(image, { x: 0, y: 0, width: plain.width, height: plain.height });
        canvas.width = 0;
        canvas.height = 0;
      }

      setProgress(96, "Writing the file…");
      await nextFrame();
      var bytes = await output.save();
      var blob = new Blob([bytes], { type: "application/pdf" });
      state.downloadUrl = URL.createObjectURL(blob);

      if (downloadBtn) {
        downloadBtn.href = state.downloadUrl;
        downloadBtn.setAttribute("download", fileName.replace(/\.pdf$/i, "") + "-redacted.pdf");
      }
      if (resultMeta) {
        resultMeta.textContent =
          total +
          (total === 1 ? " page" : " pages") +
          " with " +
          boxCount() +
          (boxCount() === 1 ? " box" : " boxes") +
          " burned in · " +
          formatBytes(blob.size) +
          " · text removed";
      }
      if (downloadBtn) {
        downloadBtn.hidden = false;
      }
      if (result) {
        result.hidden = false;
      }
      setProgress(100, "Done");
      if (downloadBtn) {
        downloadBtn.focus();
      }
    } catch (err) {
      showProgress(false);
      setError(
        "The redacted copy could not be written. Try a smaller file, or reload the page and try again."
      );
    } finally {
      state.busy = false;
      syncUi();
    }
  }

  /* ---------- Undo and reset ---------- */
  function undoLast() {
    for (var i = state.pages.length - 1; i >= 0; i--) {
      if (state.pages[i].boxes.length) {
        state.pages[i].boxes.pop();
        paintBoxes(state.pages[i]);
        break;
      }
    }
    resetDownload();
    syncUi();
  }

  function clearBoxes() {
    for (var i = 0; i < state.pages.length; i++) {
      state.pages[i].boxes = [];
      paintBoxes(state.pages[i]);
    }
    resetDownload();
    setError("");
    syncUi();
  }

  function clearAll() {
    state.file = null;
    state.pdf = null;
    state.pages = [];
    pageList.textContent = "";
    resetDownload();
    setError("");
    showProgress(false);
    T.showSizeWarning("");
    if (input) {
      input.value = "";
    }
    syncUi();
  }

  /* ---------- Events ---------- */
  dropzone.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      input.click();
    }
  });

  input.addEventListener("change", function () {
    var file = input.files && input.files[0];
    input.value = "";
    if (file) {
      loadFile(file);
    }
  });

  ["dragenter", "dragover"].forEach(function (type) {
    dropzone.addEventListener(type, function (event) {
      event.preventDefault();
      event.stopPropagation();
      dropzone.classList.add("is-dragover");
    });
  });

  dropzone.addEventListener("dragleave", function (event) {
    event.preventDefault();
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

  if (applyBtn) {
    applyBtn.addEventListener("click", redactAndDownload);
  }
  if (undoBtn) {
    undoBtn.addEventListener("click", undoLast);
  }
  if (clearBoxesBtn) {
    clearBoxesBtn.addEventListener("click", clearBoxes);
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      clearAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
      dropzone.focus();
    });
  }

  /* Keep the pages sharp when the window gets narrower or wider. The boxes are
     stored as parts of the page, so they stay where they were drawn. */
  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (!state.pdf || state.busy || state.rendering) {
        return;
      }
      var first = state.pages[0];
      if (!first) {
        return;
      }
      var width = pageWidthFor(first);
      if (Math.abs(width - state.lastWidth) < 40) {
        return;
      }
      state.lastWidth = width;
      renderAll();
    }, 250);
  });

  syncUi();
})();
