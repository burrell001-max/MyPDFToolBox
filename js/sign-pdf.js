/* MyPDFToolBox — Sign PDF.
   Draw, type or upload a signature, drag it onto any page, save. The PDF and
   the signature stay in this tab; nothing is uploaded. */
(function () {
  "use strict";

  var el = function (id) {
    return document.getElementById(id);
  };

  var dropzone = el("dropzone");
  var input = el("file-input");
  var editor = el("editor");
  var fileLine = el("file-line");
  var pagesBox = el("pages");
  var sigCanvas = el("sig-canvas");
  var sigName = el("sig-name");
  var sigFile = el("sig-file");
  var preview = el("sig-preview");
  var previewImg = el("sig-preview-img");
  var previewEmpty = el("sig-preview-empty");
  var applyBtn = el("apply-btn");
  var resetTop = el("reset-btn-top");
  var errorBox = el("tool-error");
  var progressWrap = el("progress-wrap");
  var progressBar = el("progress-bar");
  var progressPct = el("progress-pct");
  var progressLabel = el("progress-label");
  var progressTrack = el("progress-track");
  var result = el("result");
  var resultMeta = el("result-meta");
  var downloadBtn = el("download-btn");
  var resetBtn = el("reset-btn");

  var state = {
    file: null,
    pdf: null,
    bytes: null,
    pageCount: 0,
    placements: [],
    signature: null,
    aspect: 2.9,
    mode: "draw",
    selected: null,
    busy: false
  };

  var objectUrl = "";

  /* ---------- Notices and progress ---------- */
  function setError(message) {
    if (!errorBox) {
      return;
    }
    errorBox.hidden = !message;
    errorBox.textContent = message || "";
  }

  function setProgress(percent, label) {
    if (!progressWrap) {
      return;
    }
    var value = Math.max(0, Math.min(100, Math.round(percent)));
    progressWrap.hidden = value === 0 && !label;
    progressBar.style.width = value + "%";
    progressPct.textContent = value + "%";
    if (label) {
      progressLabel.textContent = label;
    }
    if (progressTrack) {
      progressTrack.setAttribute("aria-valuenow", String(value));
      progressTrack.setAttribute("aria-valuetext", value + "%" + (label ? " — " + label : ""));
    }
  }

  function hideProgress() {
    if (progressWrap) {
      progressWrap.hidden = true;
      progressBar.style.width = "0%";
      progressPct.textContent = "0%";
    }
  }

  function resetResult() {
    if (result) {
      result.hidden = true;
    }
    if (downloadBtn) {
      downloadBtn.hidden = true;
      downloadBtn.setAttribute("href", "#");
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = "";
    }
  }

  /* ---------- Signature drawing ---------- */
  var drawContext = sigCanvas ? sigCanvas.getContext("2d") : null;
  var drawing = false;

  function signatureScale() {
    return sigCanvas.width / sigCanvas.getBoundingClientRect().width;
  }

  function pointOnCanvas(event) {
    var box = sigCanvas.getBoundingClientRect();
    var scale = sigCanvas.width / box.width;
    return { x: (event.clientX - box.left) * scale, y: (event.clientY - box.top) * scale };
  }

  function clearSignatureCanvas() {
    if (!drawContext) {
      return;
    }
    drawContext.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
    drawContext.strokeStyle = "#111111";
    drawContext.fillStyle = "#111111";
    drawContext.lineWidth = 3.4;
    drawContext.lineCap = "round";
    drawContext.lineJoin = "round";
  }

  function startDraw(event) {
    if (!drawContext || state.mode !== "draw") {
      return;
    }
    event.preventDefault();
    drawing = true;
    var point = pointOnCanvas(event);
    drawContext.beginPath();
    drawContext.moveTo(point.x, point.y);
    if (sigCanvas.setPointerCapture) {
      try {
        sigCanvas.setPointerCapture(event.pointerId);
      } catch (e) {
        /* Some engines refuse capture on a synthetic event; drawing still works. */
      }
    }
  }

  function moveDraw(event) {
    if (!drawing) {
      return;
    }
    event.preventDefault();
    var point = pointOnCanvas(event);
    drawContext.lineTo(point.x, point.y);
    drawContext.stroke();
  }

  function endDraw(event) {
    if (!drawing) {
      return;
    }
    drawing = false;
    if (event && sigCanvas.releasePointerCapture && event.pointerId !== undefined) {
      try {
        sigCanvas.releasePointerCapture(event.pointerId);
      } catch (e) {
        /* Nothing to release. */
      }
    }
    adoptSignature();
  }

  if (sigCanvas) {
    sigCanvas.addEventListener("pointerdown", startDraw);
    sigCanvas.addEventListener("pointermove", moveDraw);
    sigCanvas.addEventListener("pointerup", endDraw);
    sigCanvas.addEventListener("pointercancel", endDraw);
    sigCanvas.addEventListener("pointerleave", endDraw);
  }

  function drawTypedName() {
    if (!drawContext) {
      return;
    }
    var text = sigName ? sigName.value.trim() : "";
    clearSignatureCanvas();
    if (!text) {
      state.signature = null;
      updatePreview();
      return;
    }
    var size = 104;
    drawContext.font = "italic " + size + "px Georgia, 'Times New Roman', serif";
    var width = drawContext.measureText(text).width;
    while (width > sigCanvas.width - 40 && size > 34) {
      size -= 4;
      drawContext.font = "italic " + size + "px Georgia, 'Times New Roman', serif";
      width = drawContext.measureText(text).width;
    }
    drawContext.fillStyle = "#111111";
    drawContext.textBaseline = "middle";
    drawContext.fillText(text, Math.max(20, (sigCanvas.width - width) / 2), sigCanvas.height / 2 + 6);
    adoptSignature();
  }

  function adoptSignature() {
    if (!sigCanvas) {
      return;
    }
    /* Trim empty rows and columns so the placed picture has no big margins. */
    var context = sigCanvas.getContext("2d");
    var data = context.getImageData(0, 0, sigCanvas.width, sigCanvas.height).data;
    var left = sigCanvas.width;
    var right = 0;
    var top = sigCanvas.height;
    var bottom = 0;
    var found = false;
    for (var y = 0; y < sigCanvas.height; y++) {
      for (var x = 0; x < sigCanvas.width; x++) {
        var alpha = data[(y * sigCanvas.width + x) * 4 + 3];
        if (alpha > 12) {
          found = true;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
      }
    }

    if (!found) {
      state.signature = null;
      updatePreview();
      return;
    }

    var pad = 10;
    left = Math.max(0, left - pad);
    top = Math.max(0, top - pad);
    right = Math.min(sigCanvas.width - 1, right + pad);
    bottom = Math.min(sigCanvas.height - 1, bottom + pad);

    var cut = document.createElement("canvas");
    cut.width = right - left + 1;
    cut.height = bottom - top + 1;
    cut.getContext("2d").drawImage(sigCanvas, left, top, cut.width, cut.height, 0, 0, cut.width, cut.height);

    state.signature = cut.toDataURL("image/png");
    state.aspect = cut.width / cut.height;
    updatePreview();
  }

  function updatePreview() {
    if (!previewImg) {
      return;
    }
    if (state.signature) {
      previewImg.src = state.signature;
      previewImg.hidden = false;
      previewEmpty.hidden = true;
    } else {
      previewImg.hidden = true;
      previewImg.removeAttribute("src");
      previewEmpty.hidden = false;
    }
    updateButtons();
  }

  function updateButtons() {
    var ready = state.pageCount > 0 && state.placements.length > 0 && !state.busy;
    if (applyBtn) {
      applyBtn.disabled = !ready;
    }
  }

  /* ---------- Tabs ---------- */
  var tabs = document.querySelectorAll("[data-mode]");
  var panels = document.querySelectorAll("[data-panel]");

  function setMode(mode) {
    state.mode = mode;
    for (var i = 0; i < tabs.length; i++) {
      var active = tabs[i].getAttribute("data-mode") === mode;
      tabs[i].classList.toggle("is-active", active);
      tabs[i].setAttribute("aria-selected", String(active));
    }
    for (var p = 0; p < panels.length; p++) {
      panels[p].hidden = panels[p].getAttribute("data-panel") !== mode;
    }
  }

  for (var t = 0; t < tabs.length; t++) {
    tabs[t].addEventListener("click", function () {
      setMode(this.getAttribute("data-mode"));
    });
  }

  if (sigName) {
    sigName.addEventListener("input", function () {
      if (state.mode === "type") {
        drawTypedName();
      }
    });
  }

  if (sigFile) {
    sigFile.addEventListener("change", function () {
      var file = sigFile.files && sigFile.files[0];
      if (!file) {
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var image = new Image();
        image.onload = function () {
          clearSignatureCanvas();
          var scale = Math.min(
            (sigCanvas.width - 30) / image.width,
            (sigCanvas.height - 30) / image.height,
            4
          );
          var width = image.width * scale;
          var height = image.height * scale;
          drawContext.drawImage(
            image,
            (sigCanvas.width - width) / 2,
            (sigCanvas.height - height) / 2,
            width,
            height
          );
          adoptSignature();
        };
        image.onerror = function () {
          setError("That picture could not be read. Try a PNG or a JPG file.");
        };
        image.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  var clearBtn = el("sig-clear");
  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      clearSignatureCanvas();
      state.signature = null;
      updatePreview();
    });
  }

  /* ---------- Pages ---------- */
  async function loadFile(file) {
    setError("");
    resetResult();

    if (!file) {
      return;
    }
    if (!PDFTools.isPdf(file)) {
      setError("That is not a PDF. Choose a file that ends in .pdf.");
      return;
    }
    var sizeCheck = PDFTools.checkFileSize(file);
    PDFTools.showSizeWarning(sizeCheck.warning);
    if (sizeCheck.blocked) {
      setError(sizeCheck.blocked);
      return;
    }

    state.busy = true;
    updateButtons();
    setProgress(12, "Opening your PDF…");

    try {
      var opened = await PDFTools.openDocument(file);
      state.file = file;
      state.bytes = opened.bytes;
      state.pdf = opened.pdf;
      state.pageCount = opened.pageCount;
      state.placements = [];
      state.selected = null;

      fileLine.textContent = file.name + " · " + PDFTools.plural(state.pageCount, "page");
      editor.hidden = false;

      await buildPages();
      setProgress(100, "Ready. Drag your signature onto a page.");
      setTimeout(hideProgress, 900);
    } catch (err) {
      var name = err && err.name ? err.name : "";
      if (name === "PasswordException") {
        setError("This PDF is password-protected. Use the Unlock PDF tool first, then sign the copy.");
      } else {
        setError("This PDF could not be opened. It may be damaged or saved in an unusual format.");
      }
      state.pageCount = 0;
      editor.hidden = true;
    } finally {
      state.busy = false;
      updateButtons();
    }
  }

  async function buildPages() {
    pagesBox.textContent = "";
    for (var i = 1; i <= state.pageCount; i++) {
      var pageWrap = document.createElement("div");
      pageWrap.className = "sign-page";
      pageWrap.setAttribute("data-page", String(i - 1));

      var canvas = document.createElement("canvas");
      pageWrap.appendChild(canvas);

      var layer = document.createElement("div");
      layer.className = "sign-layer";
      pageWrap.appendChild(layer);

      pagesBox.appendChild(pageWrap);

      await PDFTools.renderPage(state.pdf, i, canvas, 0, 720);
    }
    pagesBox.hidden = false;
  }

  /* ---------- Placing and moving signatures ---------- */
  function pageRectOf(index) {
    var page = pagesBox.querySelector('.sign-page[data-page="' + index + '"]');
    return page ? page.getBoundingClientRect() : null;
  }

  function placeSignature(pageIndex, fractionX, fractionY) {
    if (!state.signature) {
      return;
    }
    var width = 0.3;
    var rect = pageRectOf(pageIndex);
    var heightFraction = width * (rect ? rect.height / rect.width : 1) / state.aspect;
    var x = Math.min(0.98 - width, Math.max(0, fractionX - width / 2));
    var y = Math.min(0.98 - heightFraction, Math.max(0, fractionY - heightFraction / 2));

    var placement = {
      page: pageIndex,
      x: x,
      y: y,
      w: width,
      id: "sig-" + Date.now() + "-" + Math.round(Math.random() * 9999)
    };
    state.placements.push(placement);
    renderPlacements();
    selectPlacement(placement.id);
    setError("");
  }

  function renderPlacements() {
    var layers = pagesBox.querySelectorAll(".sign-layer");
    for (var i = 0; i < layers.length; i++) {
      layers[i].textContent = "";
    }

    for (var p = 0; p < state.placements.length; p++) {
      var placement = state.placements[p];
      var page = pagesBox.querySelector('.sign-page[data-page="' + placement.page + '"]');
      if (!page) {
        continue;
      }
      var layer = page.querySelector(".sign-layer");
      var item = document.createElement("div");
      item.className = "sign-item";
      item.setAttribute("data-id", placement.id);
      item.style.left = placement.x * 100 + "%";
      item.style.top = placement.y * 100 + "%";
      item.style.width = placement.w * 100 + "%";

      var img = document.createElement("img");
      img.src = state.signature || "";
      img.alt = "Placed signature";
      item.appendChild(img);

      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "sign-item-delete";
      remove.setAttribute("aria-label", "Remove this signature");
      remove.textContent = "×";
      item.appendChild(remove);

      var handle = document.createElement("span");
      handle.className = "sign-resize";
      item.appendChild(handle);

      layer.appendChild(item);
    }

    if (state.selected) {
      var chosen = pagesBox.querySelector('.sign-item[data-id="' + state.selected + '"]');
      if (chosen) {
        chosen.classList.add("is-selected");
      }
    }
    updateButtons();
  }

  function selectPlacement(id) {
    state.selected = id;
    var items = pagesBox.querySelectorAll(".sign-item");
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle("is-selected", items[i].getAttribute("data-id") === id);
    }
  }

  function findPlacement(id) {
    for (var i = 0; i < state.placements.length; i++) {
      if (state.placements[i].id === id) {
        return state.placements[i];
      }
    }
    return null;
  }

  /* One pointer handler for the whole page view: move and resize placed items. */
  pagesBox.addEventListener("pointerdown", function (event) {
    var target = event.target;
    if (!target) {
      return;
    }

    if (target.classList && target.classList.contains("sign-item-delete")) {
      var parent = target.closest(".sign-item");
      if (parent) {
        var id = parent.getAttribute("data-id");
        state.placements = state.placements.filter(function (p) {
          return p.id !== id;
        });
        if (state.selected === id) {
          state.selected = null;
        }
        renderPlacements();
      }
      return;
    }

    var item = target.closest ? target.closest(".sign-item") : null;
    if (!item) {
      if (state.selected) {
        selectPlacement(null);
      }
      return;
    }

    var placement = findPlacement(item.getAttribute("data-id"));
    if (!placement) {
      return;
    }
    selectPlacement(placement.id);

    var rect = pageRectOf(placement.page);
    if (!rect) {
      return;
    }

    var resizing = target.classList && target.classList.contains("sign-resize");
    var startX = event.clientX;
    var startY = event.clientY;
    var origin = { x: placement.x, y: placement.y, w: placement.w };
    var pointerId = event.pointerId;
    event.preventDefault();

    function onMove(moveEvent) {
      if (pointerId !== undefined && moveEvent.pointerId !== pointerId) {
        return;
      }
      var dx = (moveEvent.clientX - startX) / rect.width;
      var dy = (moveEvent.clientY - startY) / rect.height;
      if (resizing) {
        var nextWidth = Math.min(0.9, Math.max(0.06, origin.w + dx));
        placement.w = nextWidth;
      } else {
        placement.x = Math.min(0.99 - origin.w, Math.max(0, origin.x + dx));
        placement.y = Math.min(0.99, Math.max(0, origin.y + dy));
      }
      var node = pagesBox.querySelector('.sign-item[data-id="' + placement.id + '"]');
      if (node) {
        node.style.left = placement.x * 100 + "%";
        node.style.top = placement.y * 100 + "%";
        node.style.width = placement.w * 100 + "%";
      }
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  });

  /* ---------- Dragging the preview onto a page ---------- */
  var ghost = null;

  function pageUnderPoint(x, y) {
    var pages = pagesBox.querySelectorAll(".sign-page");
    for (var i = 0; i < pages.length; i++) {
      var box = pages[i].getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
        return pages[i];
      }
    }
    return null;
  }

  function clearTargets() {
    var pages = pagesBox.querySelectorAll(".sign-page.is-target");
    for (var i = 0; i < pages.length; i++) {
      pages[i].classList.remove("is-target");
    }
  }

  function startPreviewDrag(event) {
    if (!state.signature || !state.pageCount) {
      if (!state.pageCount) {
        setError("Choose a PDF first, then drag your signature onto a page.");
      } else if (!state.signature) {
        setError("Make a signature in the box above first: draw it, type your name, or upload a picture.");
      }
      return;
    }
    event.preventDefault();

    ghost = document.createElement("img");
    ghost.className = "sign-ghost";
    ghost.src = state.signature;
    ghost.alt = "";
    ghost.style.width = "160px";
    document.body.appendChild(ghost);

    function moveGhost(x, y) {
      ghost.style.left = x - 80 + "px";
      ghost.style.top = y - 30 + "px";
      clearTargets();
      var page = pageUnderPoint(x, y);
      if (page) {
        page.classList.add("is-target");
      }
    }

    moveGhost(event.clientX, event.clientY);

    function onMove(moveEvent) {
      moveGhost(moveEvent.clientX, moveEvent.clientY);
    }

    function onUp(upEvent) {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (ghost) {
        ghost.remove();
        ghost = null;
      }
      var page = pageUnderPoint(upEvent.clientX, upEvent.clientY);
      clearTargets();
      if (!page) {
        return;
      }
      var box = page.getBoundingClientRect();
      var fx = (upEvent.clientX - box.left) / box.width;
      var fy = (upEvent.clientY - box.top) / box.height;
      placeSignature(Number(page.getAttribute("data-page")), fx, fy);
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  if (preview) {
    preview.addEventListener("pointerdown", startPreviewDrag);
    preview.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (state.signature && state.pageCount) {
          placeSignature(0, 0.5, 0.5);
        } else {
          startPreviewDrag(event);
        }
      }
    });
  }

  /* ---------- Export ---------- */
  async function save() {
    if (state.busy || !state.bytes || !state.signature || !state.placements.length) {
      return;
    }
    state.busy = true;
    updateButtons();
    setError("");
    resetResult();
    setProgress(25, "Adding your signature…");

    try {
      var { PDFDocument } = window.PDFLib;
      var doc = await PDFDocument.load(state.bytes, { ignoreEncryption: false });
      var png = state.signature.split(",")[1];
      var binary = atob(png);
      var data = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) {
        data[i] = binary.charCodeAt(i);
      }
      var image = await doc.embedPng(data);

      var pages = doc.getPages();
      for (var p = 0; p < state.placements.length; p++) {
        var placement = state.placements[p];
        var page = pages[placement.page];
        if (!page) {
          continue;
        }
        var width = page.getWidth();
        var height = page.getHeight();
        var drawWidth = placement.w * width;
        var drawHeight = drawWidth / state.aspect;
        page.drawImage(image, {
          x: placement.x * width,
          y: height - placement.y * height - drawHeight,
          width: drawWidth,
          height: drawHeight
        });
      }

      setProgress(70, "Writing the PDF…");
      var bytes = await doc.save();

      var blob = new Blob([bytes], { type: "application/pdf" });
      objectUrl = URL.createObjectURL(blob);
      var base = (state.file.name || "document.pdf").replace(/\.pdf$/i, "");
      downloadBtn.href = objectUrl;
      downloadBtn.download = base + "-signed.pdf";
      downloadBtn.hidden = false;
      resultMeta.textContent =
        PDFTools.plural(state.placements.length, "signature") +
        " on " +
        PDFTools.plural(state.pageCount, "page") +
        " · " +
        PDFTools.formatBytes(bytes.length);
      result.hidden = false;
      setProgress(100, "Your signed PDF is ready.");
      setTimeout(hideProgress, 800);
    } catch (err) {
      setError("The signed PDF could not be written. The file may be damaged or use a feature this tool cannot copy.");
      hideProgress();
    } finally {
      state.busy = false;
      updateButtons();
    }
  }

  function startOver() {
    state.file = null;
    state.pdf = null;
    state.bytes = null;
    state.pageCount = 0;
    state.placements = [];
    state.selected = null;
    state.signature = null;
    editor.hidden = true;
    pagesBox.textContent = "";
    input.value = "";
    if (sigFile) {
      sigFile.value = "";
    }
    clearSignatureCanvas();
    updatePreview();
    resetResult();
    hideProgress();
    setError("");
    PDFTools.showSizeWarning("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- File input ---------- */
  if (input) {
    input.addEventListener("change", function () {
      loadFile(input.files && input.files[0]);
    });
  }

  if (dropzone) {
    dropzone.addEventListener("dragover", function (event) {
      event.preventDefault();
      dropzone.classList.add("is-dragging");
    });
    dropzone.addEventListener("dragleave", function () {
      dropzone.classList.remove("is-dragging");
    });
    dropzone.addEventListener("drop", function (event) {
      event.preventDefault();
      dropzone.classList.remove("is-dragging");
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) {
        loadFile(file);
      }
    });
    dropzone.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        input.click();
      }
    });
  }

  if (applyBtn) {
    applyBtn.addEventListener("click", save);
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", startOver);
  }
  if (resetTop) {
    resetTop.addEventListener("click", startOver);
  }

  clearSignatureCanvas();
  updatePreview();
  setMode("draw");
})();
