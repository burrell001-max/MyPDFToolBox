/* MyPDFToolBox — Edit PDF: text, pictures, boxes, highlights and pen marks.
   The page is drawn by pdf.js; the marks are kept as simple items in page
   coordinates and written into the PDF by pdf-lib when the user saves. */
(function () {
  "use strict";

  var T = window.PDFTools;

  var dropzone = document.getElementById("dropzone");
  var input = document.getElementById("file-input");
  var panel = document.getElementById("editor-panel");
  var pagesEl = document.getElementById("pages");
  var pagesEmpty = document.getElementById("pages-empty");
  var summary = document.getElementById("file-summary");
  var editSummary = document.getElementById("edit-summary");
  var textInput = document.getElementById("text-input");
  var imageInput = document.getElementById("image-input");
  var undoBtn = document.getElementById("undo-btn");
  var deleteBtn = document.getElementById("delete-btn");
  var applyBtn = document.getElementById("apply-btn");
  var clearBtn = document.getElementById("clear-btn");
  var errorBox = document.getElementById("tool-error");
  var progressWrap = document.getElementById("progress-wrap");
  var progressTrack = document.getElementById("progress-track");
  var progressBar = document.getElementById("progress-bar");
  var progressLabel = document.getElementById("progress-label");
  var progressPct = document.getElementById("progress-pct");
  var result = document.getElementById("result");
  var resultMeta = document.getElementById("result-meta");
  var downloadBtn = document.getElementById("download-btn");
  var resetBtn = document.getElementById("reset-btn");
  var toolButtons = document.querySelectorAll("[data-tool]");

  if (!dropzone || !input || !pagesEl) {
    return;
  }

  var state = {
    fileName: "",
    bytes: null,
    pdf: null,
    pages: [],
    items: [],
    selected: null,
    tool: "select",
    seq: 1,
    busy: false,
    undo: [],
    downloadUrl: null,
    imageData: null,
    drag: null
  };

  var TEXT_COLOUR = [0.08, 0.09, 0.16];
  var BOX_COLOUR = [0.12, 0.16, 0.27];
  var PEN_COLOUR = [0.15, 0.28, 0.62];

  /* ---------- Small helpers ---------- */
  function setError(message) {
    if (!errorBox) {
      return;
    }
    errorBox.textContent = message || "";
    errorBox.hidden = !message;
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
      setProgress(0, "Preparing your file…");
    }
  }

  function nextFrame() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 16);
    });
  }

  function releaseDownload() {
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

  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === id) {
        return state.items[i];
      }
    }
    return null;
  }

  function pageIndexOf(info) {
    return state.pages.indexOf(info);
  }

  function syncUi() {
    var count = state.items.length;
    if (applyBtn) {
      applyBtn.disabled = state.busy || count === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || count === 0;
    }
    if (undoBtn) {
      undoBtn.disabled = state.busy || state.undo.length === 0;
    }
    if (deleteBtn) {
      deleteBtn.disabled = state.busy || !state.selected;
    }
    if (editSummary) {
      var pagesWithMarks = {};
      for (var i = 0; i < count; i++) {
        pagesWithMarks[state.items[i].page] = true;
      }
      var pageCount = Object.keys(pagesWithMarks).length;
      editSummary.textContent = count
        ? count +
          (count === 1 ? " mark" : " marks") +
          " on " +
          pageCount +
          (pageCount === 1 ? " page" : " pages") +
          ". Press Save PDF when it looks right."
        : "No marks yet. Choose a tool below, then click or drag on a page.";
    }
  }

  /* ---------- Loading the file ---------- */
  function readableOpenError(error) {
    var message = (error && (error.message || error.name)) || "";
    if (/password/i.test(message) || (error && error.name === "PasswordException")) {
      return "This PDF asks for a password. Open it with Unlock PDF first, then edit the copy you get.";
    }
    if (/InvalidPDF|Invalid PDF|no pdf header/i.test(message)) {
      return "This file does not look like a readable PDF. Try another copy, or run it through Repair PDF.";
    }
    return "This PDF could not be opened. It may be damaged or saved in an unusual format.";
  }

  async function loadFile(file) {
    if (!file || state.busy) {
      return;
    }
    setError("");
    releaseDownload();

    var limit = T.checkFileSize(file);
    if (limit.blocked) {
      setError(limit.blocked);
      return;
    }
    T.showSizeWarning(limit.warning);

    if (!T.isPdf(file)) {
      setError("That file is not a PDF. Choose a file that ends in .pdf.");
      return;
    }

    state.busy = true;
    showProgress(true);
    setProgress(8, "Opening your PDF…");

    try {
      var opened = await T.openDocument(file);
      state.fileName = file.name;
      state.bytes = opened.bytes;
      state.pdf = opened.pdf;
      state.items = [];
      state.selected = null;
      state.undo = [];
      state.imageData = null;

      if (summary) {
        summary.textContent =
          file.name + " · " + T.plural(opened.pageCount, "page") + " · " + T.formatBytes(file.size);
      }

      panel.hidden = false;
      dropzone.hidden = true;
      setProgress(25, "Drawing the pages…");
      await buildPages(opened.pageCount);
      setProgress(100, "Ready");
      setTool("select");
      syncUi();
    } catch (error) {
      panel.hidden = true;
      dropzone.hidden = false;
      setError(readableOpenError(error));
    } finally {
      state.busy = false;
      showProgress(false);
      syncUi();
    }
  }

  async function buildPages(count) {
    pagesEl.textContent = "";
    state.pages = [];

    for (var n = 1; n <= count; n++) {
      var wrap = document.createElement("div");
      wrap.className = "ed-page";
      var canvas = document.createElement("canvas");
      var layer = document.createElement("div");
      layer.className = "ed-layer is-select";
      wrap.appendChild(canvas);
      wrap.appendChild(layer);
      pagesEl.appendChild(wrap);

      var info = { number: n, wrap: wrap, canvas: canvas, layer: layer };
      state.pages.push(info);
      await drawPage(info);
      bindLayer(info);
      setProgress(25 + Math.round((n / count) * 70), "Drawing page " + n + " of " + count + "…");
      if (n % 3 === 0) {
        await nextFrame();
      }
    }

    if (pagesEmpty) {
      pagesEmpty.hidden = count !== 0;
    }
  }

  async function drawPage(info) {
    var page = await state.pdf.getPage(info.number);
    var base = page.getViewport({ scale: 1 });
    var maxWidth = Math.min(720, Math.max(300, pagesEl.clientWidth - 40));
    var scale = maxWidth / base.width;
    var viewport = page.getViewport({ scale: scale });
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    info.canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
    info.canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
    info.canvas.style.width = Math.floor(viewport.width) + "px";
    info.canvas.style.height = Math.floor(viewport.height) + "px";
    info.wrap.style.width = Math.floor(viewport.width) + "px";

    var context = info.canvas.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    await page.render({
      canvasContext: context,
      viewport: viewport,
      transform: [dpr, 0, 0, dpr, 0, 0],
      intent: "print"
    }).promise;

    info.scale = scale;
    info.width = viewport.width;
    info.height = viewport.height;
    info.rotation = (((page.rotate || 0) % 360) + 360) % 360;
    /* Maps user space (PDF points) to this page's on-screen pixels. */
    info.transform = viewport.transform;
    page.cleanup();
  }

  /* Screen pixels -> PDF points, through the page's own viewport transform, so
     turned pages keep their marks in the right place. */
  function toPdf(info, x, y) {
    var t = info.transform;
    var a = t[0];
    var b = t[1];
    var c = t[2];
    var d = t[3];
    var e = t[4];
    var f = t[5];
    var det = a * d - b * c;
    var vx = x - e;
    var vy = y - f;
    return { x: (d * vx - c * vy) / det, y: (a * vy - b * vx) / det };
  }

  function localPoint(info, event) {
    var box = info.layer.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  /* ---------- Tools ---------- */
  function setTool(tool) {
    state.tool = tool;
    for (var i = 0; i < toolButtons.length; i++) {
      toolButtons[i].setAttribute(
        "aria-pressed",
        String(toolButtons[i].getAttribute("data-tool") === tool)
      );
    }
    for (var p = 0; p < state.pages.length; p++) {
      state.pages[p].layer.classList.toggle("is-select", tool === "select");
    }
    if (textInput) {
      textInput.disabled = tool !== "text";
    }
    if (tool !== "select") {
      select(null);
    }
    if (tool === "text" && textInput) {
      textInput.focus();
    }
    if (tool === "image" && imageInput && !state.imageData) {
      imageInput.click();
    }
  }

  function select(id) {
    state.selected = id;
    for (var i = 0; i < state.items.length; i++) {
      var item = state.items[i];
      if (item.node) {
        item.node.classList.toggle("is-selected", item.id === id);
      }
    }
    syncUi();
  }

  function pushUndo() {
    var copy = [];
    for (var i = 0; i < state.items.length; i++) {
      var item = state.items[i];
      var snapshot = {};
      for (var key in item) {
        if (Object.prototype.hasOwnProperty.call(item, key) && key !== "node") {
          snapshot[key] = item[key];
        }
      }
      if (item.points) {
        snapshot.points = item.points.map(function (point) {
          return { x: point.x, y: point.y };
        });
      }
      copy.push(snapshot);
    }
    state.undo.push(copy);
    if (state.undo.length > 30) {
      state.undo.shift();
    }
    syncUi();
  }

  /* ---------- Items on the page ---------- */
  function penSvg(item) {
    var d = "";
    for (var i = 0; i < item.points.length; i++) {
      d += (i ? "L" : "M") + item.points[i].x.toFixed(1) + " " + item.points[i].y.toFixed(1);
    }
    return (
      '<svg viewBox="0 0 ' +
      Math.max(1, item.w).toFixed(1) +
      " " +
      Math.max(1, item.h).toFixed(1) +
      '" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      '<path d="' +
      d +
      '" fill="none" stroke="#26468f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
    );
  }

  function positionNode(item) {
    var node = item.node;
    if (!node) {
      return;
    }
    node.style.left = item.x + "px";
    node.style.top = item.y + "px";
    if (item.type === "text") {
      node.style.fontSize = item.fontSize + "px";
    } else {
      node.style.width = item.w + "px";
      node.style.height = item.h + "px";
    }
  }

  function makeNode(item) {
    var info = state.pages[item.page];
    var node = document.createElement("div");
    node.className = "ed-item ed-item--" + item.type;
    node.setAttribute("data-id", item.id);

    if (item.type === "text") {
      node.textContent = item.text;
    } else if (item.type === "image") {
      var img = document.createElement("img");
      img.src = item.src;
      img.alt = "";
      img.draggable = false;
      node.appendChild(img);
    } else if (item.type === "pen") {
      var holder = document.createElement("span");
      holder.className = "ed-pen-holder";
      holder.innerHTML = penSvg(item);
      node.appendChild(holder);
    }

    var handle = document.createElement("span");
    handle.className = "ed-handle";
    handle.setAttribute("aria-hidden", "true");
    node.appendChild(handle);

    node.addEventListener("pointerdown", onItemDown);
    info.layer.appendChild(node);
    item.node = node;
    positionNode(item);
    return node;
  }

  function addText(info, point) {
    var text = (textInput && textInput.value ? textInput.value : "").replace(/\s+$/, "");
    if (!text.trim()) {
      setError("Type the words you want to add in the field first, then click the page.");
      if (textInput) {
        textInput.focus();
      }
      return;
    }
    if (text.length > 200) {
      text = text.slice(0, 200);
    }
    setError("");
    pushUndo();
    var item = {
      id: "i" + state.seq++,
      page: pageIndexOf(info),
      type: "text",
      x: Math.max(0, Math.min(point.x, info.width - 20)),
      y: Math.max(0, Math.min(point.y, info.height - 12)),
      w: 0,
      h: 0,
      text: text,
      fontSize: 16
    };
    state.items.push(item);
    makeNode(item);
    item.w = item.node.offsetWidth;
    item.h = item.node.offsetHeight;
    select(item.id);
    syncUi();
  }

  function addImage(info, point) {
    if (!state.imageData) {
      if (imageInput) {
        imageInput.click();
      }
      return;
    }
    setError("");
    pushUndo();

    var data = state.imageData;
    state.imageData = null;
    var image = new Image();
    image.onload = function () {
      var maxWidth = Math.min(info.width * 0.5, 320);
      var ratio = image.naturalHeight / Math.max(1, image.naturalWidth);
      var w = maxWidth;
      var h = Math.min(info.height * 0.6, Math.max(24, w * ratio));
      var item = {
        id: "i" + state.seq++,
        page: pageIndexOf(info),
        type: "image",
        x: Math.max(0, Math.min(point.x, info.width - w)),
        y: Math.max(0, Math.min(point.y, info.height - h)),
        w: w,
        h: h,
        src: data
      };
      state.items.push(item);
      makeNode(item);
      select(item.id);
      setTool("select");
      syncUi();
    };
    image.onerror = function () {
      setError("That picture could not be read. Try a PNG or JPEG file.");
    };
    image.src = data;
  }

  function watchPointer(info, onMove, onUp) {
    function move(event) {
      event.preventDefault();
      onMove(event);
    }
    function up(event) {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      onUp(event);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  function startBox(info, point) {
    pushUndo();
    var item = {
      id: "i" + state.seq++,
      page: pageIndexOf(info),
      type: state.tool,
      x: point.x,
      y: point.y,
      w: 1,
      h: 1
    };
    state.items.push(item);
    makeNode(item);

    watchPointer(
      info,
      function (event) {
        var now = localPoint(info, event);
        item.x = Math.max(0, Math.min(point.x, now.x));
        item.y = Math.max(0, Math.min(point.y, now.y));
        item.w = Math.max(1, Math.abs(now.x - point.x));
        item.h = Math.max(1, Math.abs(now.y - point.y));
        positionNode(item);
      },
      function () {
        if (item.w < 6 || item.h < 6) {
          removeItem(item.id, true);
          setError("Drag on the page to draw the box, so it has a size. A single click leaves nothing to save.");
          return;
        }
        setError("");
        setTool("select");
        select(item.id);
        syncUi();
      }
    );
  }

  function startPen(info, point) {
    pushUndo();
    var item = {
      id: "i" + state.seq++,
      page: pageIndexOf(info),
      type: "pen",
      x: point.x,
      y: point.y,
      w: 1,
      h: 1,
      points: [{ x: 0, y: 0 }]
    };
    var absolute = [{ x: point.x, y: point.y }];
    state.items.push(item);
    makeNode(item);

    watchPointer(
      info,
      function (event) {
        var now = localPoint(info, event);
        if (now.x < 0 || now.y < 0 || now.x > info.width || now.y > info.height) {
          return;
        }
        var last = absolute[absolute.length - 1];
        if (Math.abs(now.x - last.x) < 1.5 && Math.abs(now.y - last.y) < 1.5) {
          return;
        }
        absolute.push(now);
        var minX = Infinity;
        var minY = Infinity;
        var maxX = -Infinity;
        var maxY = -Infinity;
        for (var i = 0; i < absolute.length; i++) {
          minX = Math.min(minX, absolute[i].x);
          minY = Math.min(minY, absolute[i].y);
          maxX = Math.max(maxX, absolute[i].x);
          maxY = Math.max(maxY, absolute[i].y);
        }
        item.x = minX;
        item.y = minY;
        item.w = Math.max(1, maxX - minX);
        item.h = Math.max(1, maxY - minY);
        item.points = absolute.map(function (p) {
          return { x: p.x - minX, y: p.y - minY };
        });
        var holder = item.node.querySelector(".ed-pen-holder");
        if (holder) {
          holder.innerHTML = penSvg(item);
        }
        positionNode(item);
      },
      function () {
        if (item.points.length < 2) {
          removeItem(item.id, true);
          setError("Draw a line on the page: press, move, then let go.");
          return;
        }
        setError("");
        setTool("select");
        select(item.id);
        syncUi();
      }
    );
  }

  function removeItem(id, quiet) {
    var item = findItem(id);
    if (!item) {
      return;
    }
    if (!quiet) {
      pushUndo();
    }
    if (item.node && item.node.parentNode) {
      item.node.parentNode.removeChild(item.node);
    }
    state.items = state.items.filter(function (entry) {
      return entry.id !== id;
    });
    if (state.selected === id) {
      state.selected = null;
    }
    releaseDownload();
    syncUi();
    if (!quiet) {
      setError("");
    }
  }

  function onItemDown(event) {
    event.stopPropagation();
    event.preventDefault();
    var node = event.currentTarget;
    var item = findItem(node.getAttribute("data-id"));
    if (!item || state.busy) {
      return;
    }
    select(item.id);
    var info = state.pages[item.page];
    pushUndo();

    var resizing = event.target && event.target.classList.contains("ed-handle");
    state.drag = {
      item: item,
      resizing: resizing,
      startX: event.clientX,
      startY: event.clientY,
      x0: item.x,
      y0: item.y,
      w0: item.w,
      h0: item.h,
      size0: item.fontSize || 0,
      pageWidth: info ? info.width : 0,
      pageHeight: info ? info.height : 0
    };

    function move(moveEvent) {
      var drag = state.drag;
      if (!drag) {
        return;
      }
      var itemNow = drag.item;
      var dx = moveEvent.clientX - drag.startX;
      var dy = moveEvent.clientY - drag.startY;
      if (drag.resizing) {
        if (itemNow.type === "text") {
          var ratio = (drag.h0 + dy) / Math.max(1, drag.h0);
          itemNow.fontSize = Math.max(6, Math.min(120, Math.round(drag.size0 * ratio)));
        } else {
          itemNow.w = Math.max(10, drag.w0 + dx);
          itemNow.h = Math.max(10, drag.h0 + dy);
        }
      } else {
        itemNow.x = Math.max(-4, Math.min(drag.pageWidth - 8, drag.x0 + dx));
        itemNow.y = Math.max(-4, Math.min(drag.pageHeight - 8, drag.y0 + dy));
      }
      positionNode(itemNow);
    }

    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      state.drag = null;
      if (item.type === "text" && item.node) {
        item.w = item.node.offsetWidth;
        item.h = item.node.offsetHeight;
      }
      releaseDownload();
      syncUi();
    }

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  function bindLayer(info) {
    info.layer.addEventListener("pointerdown", function (event) {
      if (event.target !== info.layer) {
        return;
      }
      event.preventDefault();
      var point = localPoint(info, event);

      if (state.tool === "text") {
        addText(info, point);
      } else if (state.tool === "image") {
        addImage(info, point);
      } else if (state.tool === "rect" || state.tool === "highlight") {
        startBox(info, point);
      } else if (state.tool === "pen") {
        startPen(info, point);
      } else {
        select(null);
      }
    });
  }

  /* ---------- Saving ---------- */
  function readableWriteError(error) {
    var message = (error && error.message) || "";
    if (/encrypt/i.test(message)) {
      return "This PDF is protected with a password, so it cannot be written again here. Unlock it first, then edit the copy.";
    }
    if (/WinAnsi|cannot encode|Cannot encode/i.test(message)) {
      return "The text holds a character the Helvetica font cannot draw. Use plain letters, digits and common punctuation, then try again.";
    }
    if (/InvalidPDF|Failed to parse|parse/i.test(message)) {
      return "This PDF could not be read well enough to save. Try Repair PDF, then edit the repaired copy.";
    }
    return "The edited PDF could not be written. Try again with fewer marks, or with a smaller file.";
  }

  function base64ToBytes(dataUrl) {
    var comma = dataUrl.indexOf(",");
    var binary = atob(dataUrl.slice(comma + 1));
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async function savePdf() {
    if (state.busy || !state.bytes) {
      return;
    }
    if (!state.items.length) {
      setError("Add a mark first: choose Text, Picture, Box, Highlight or Draw.");
      return;
    }
    if (typeof PDFLib === "undefined" || !PDFLib.PDFDocument) {
      setError("The PDF writer could not be loaded. Check your connection, then reload this page.");
      return;
    }

    state.busy = true;
    setError("");
    releaseDownload();
    syncUi();
    showProgress(true);
    setProgress(6, "Opening your PDF…");

    try {
      var doc = await PDFLib.PDFDocument.load(state.bytes, { updateMetadata: false });
      var font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      var pages = doc.getPages();
      var images = {};
      var total = state.items.length;

      for (var i = 0; i < total; i++) {
        var item = state.items[i];
        var info = state.pages[item.page];
        var page = pages[item.page];
        if (!info || !page) {
          continue;
        }

        var scale = info.scale;
        var rotate = info.rotation ? PDFLib.degrees(-info.rotation) : undefined;
        var anchor = toPdf(info, item.x, item.y);

        if (item.type === "text") {
          var size = Math.max(4, (item.fontSize || 16) / scale);
          var textOptions = {
            x: anchor.x,
            y: anchor.y - size * 0.8,
            size: size,
            font: font,
            color: PDFLib.rgb(TEXT_COLOUR[0], TEXT_COLOUR[1], TEXT_COLOUR[2])
          };
          if (rotate) {
            textOptions.rotate = rotate;
          }
          page.drawText(item.text, textOptions);
        } else if (item.type === "rect" || item.type === "highlight") {
          var far = toPdf(info, item.x + item.w, item.y + item.h);
          var x = Math.min(anchor.x, far.x);
          var y = Math.min(anchor.y, far.y);
          var width = Math.abs(far.x - anchor.x);
          var height = Math.abs(far.y - anchor.y);
          if (item.type === "rect") {
            page.drawRectangle({
              x: x,
              y: y,
              width: width,
              height: height,
              borderColor: PDFLib.rgb(BOX_COLOUR[0], BOX_COLOUR[1], BOX_COLOUR[2]),
              borderWidth: Math.max(1, 2 / scale)
            });
          } else {
            page.drawRectangle({
              x: x,
              y: y,
              width: width,
              height: height,
              color: PDFLib.rgb(1, 0.84, 0.04),
              opacity: 0.35
            });
          }
        } else if (item.type === "image") {
          var embedded = images[item.src];
          if (!embedded) {
            var bytes = base64ToBytes(item.src);
            embedded = /^data:image\/png/i.test(item.src)
              ? await doc.embedPng(bytes)
              : await doc.embedJpg(bytes);
            images[item.src] = embedded;
          }
          var imageHeight = item.h / scale;
          var imageOptions = {
            x: anchor.x,
            y: anchor.y - imageHeight,
            width: item.w / scale,
            height: imageHeight
          };
          if (rotate) {
            imageOptions.rotate = rotate;
          }
          page.drawImage(embedded, imageOptions);
        } else if (item.type === "pen") {
          for (var s = 1; s < item.points.length; s++) {
            var from = toPdf(info, item.x + item.points[s - 1].x, item.y + item.points[s - 1].y);
            var to = toPdf(info, item.x + item.points[s].x, item.y + item.points[s].y);
            page.drawLine({
              start: from,
              end: to,
              thickness: Math.max(1, 2.4 / scale),
              color: PDFLib.rgb(PEN_COLOUR[0], PEN_COLOUR[1], PEN_COLOUR[2])
            });
          }
        }

        if (i % 4 === 0) {
          setProgress(
            10 + Math.round((i / total) * 76),
            "Adding mark " + (i + 1) + " of " + total + "…"
          );
          await nextFrame();
        }
      }

      setProgress(92, "Writing the file…");
      var outBytes = await doc.save();
      var blob = new Blob([outBytes], { type: "application/pdf" });
      state.downloadUrl = URL.createObjectURL(blob);

      if (downloadBtn) {
        downloadBtn.href = state.downloadUrl;
        var base = (state.fileName || "document").replace(/\.pdf$/i, "");
        downloadBtn.setAttribute("download", base + "-edited.pdf");
        downloadBtn.hidden = false;
      }
      if (resultMeta) {
        var pagesTouched = {};
        for (var k = 0; k < state.items.length; k++) {
          pagesTouched[state.items[k].page] = true;
        }
        resultMeta.textContent =
          state.items.length +
          (state.items.length === 1 ? " mark" : " marks") +
          " on " +
          Object.keys(pagesTouched).length +
          (Object.keys(pagesTouched).length === 1 ? " page" : " pages") +
          " · " +
          T.plural(pages.length, "page") +
          " in the file · " +
          T.formatBytes(blob.size);
      }
      setProgress(100, "Done");
      if (result) {
        result.hidden = false;
      }
      if (downloadBtn) {
        downloadBtn.focus();
      }
    } catch (error) {
      setError(readableWriteError(error));
    } finally {
      state.busy = false;
      showProgress(false);
      syncUi();
    }
  }

  /* ---------- Reset ---------- */
  function startOver() {
    releaseDownload();
    state.items = [];
    state.selected = null;
    state.undo = [];
    state.imageData = null;
    state.fileName = "";
    state.bytes = null;
    state.pdf = null;
    state.pages = [];
    pagesEl.textContent = "";
    panel.hidden = true;
    dropzone.hidden = false;
    input.value = "";
    if (textInput) {
      textInput.value = "";
      textInput.disabled = true;
    }
    setError("");
    showProgress(false);
    syncUi();
    window.scrollTo({ top: 0, behavior: "smooth" });
    dropzone.focus();
  }

  function clearMarks() {
    if (!state.items.length) {
      return;
    }
    pushUndo();
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].node && state.items[i].node.parentNode) {
        state.items[i].node.parentNode.removeChild(state.items[i].node);
      }
    }
    state.items = [];
    state.selected = null;
    releaseDownload();
    setError("");
    syncUi();
  }

  function undoLast() {
    if (!state.undo.length || state.busy) {
      return;
    }
    var snapshot = state.undo.pop();
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].node && state.items[i].node.parentNode) {
        state.items[i].node.parentNode.removeChild(state.items[i].node);
      }
    }
    state.items = [];
    state.selected = null;
    for (var s = 0; s < snapshot.length; s++) {
      var item = snapshot[s];
      item.node = null;
      state.items.push(item);
      makeNode(item);
    }
    releaseDownload();
    setError("");
    syncUi();
  }

  /* ---------- Wiring ---------- */
  dropzone.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      input.click();
    }
  });

  input.addEventListener("change", function () {
    if (input.files && input.files.length) {
      loadFile(input.files[0]);
    }
    input.value = "";
  });

  var dragDepth = 0;
  ["dragenter", "dragover"].forEach(function (type) {
    dropzone.addEventListener(type, function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (type === "dragenter") {
        dragDepth++;
      }
      dropzone.classList.add("is-dragover");
    });
  });

  dropzone.addEventListener("dragleave", function (event) {
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) {
      dropzone.classList.remove("is-dragover");
    }
  });

  dropzone.addEventListener("drop", function (event) {
    event.preventDefault();
    event.stopPropagation();
    dragDepth = 0;
    dropzone.classList.remove("is-dragover");
    if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length) {
      loadFile(event.dataTransfer.files[0]);
    }
  });

  window.addEventListener("dragover", function (event) {
    event.preventDefault();
  });
  window.addEventListener("drop", function (event) {
    if (!dropzone.contains(event.target)) {
      event.preventDefault();
    }
  });

  for (var b = 0; b < toolButtons.length; b++) {
    (function (button) {
      button.addEventListener("click", function () {
        if (state.busy) {
          return;
        }
        var tool = button.getAttribute("data-tool");
        if (tool === "image" && !state.imageData) {
          setTool("image");
          return;
        }
        setTool(tool);
      });
    })(toolButtons[b]);
  }

  if (imageInput) {
    imageInput.addEventListener("change", function () {
      var file = imageInput.files && imageInput.files[0];
      imageInput.value = "";
      if (!file) {
        setTool("select");
        return;
      }
      if (!/^image\/(png|jpeg)$/i.test(file.type || "")) {
        setError("Pictures must be a PNG or a JPEG file.");
        setTool("select");
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        setError("That picture is over 20 MB. Use a smaller copy, then add it to the page.");
        setTool("select");
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        state.imageData = String(reader.result || "");
        setError("");
        setTool("image");
        if (editSummary) {
          editSummary.textContent = "Click the page where the picture should go.";
        }
      };
      reader.onerror = function () {
        setError("That picture could not be read. Try another file.");
      };
      reader.readAsDataURL(file);
    });
  }

  if (undoBtn) {
    undoBtn.addEventListener("click", undoLast);
  }
  if (deleteBtn) {
    deleteBtn.addEventListener("click", function () {
      if (state.selected) {
        removeItem(state.selected, false);
      }
    });
  }
  if (applyBtn) {
    applyBtn.addEventListener("click", savePdf);
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", clearMarks);
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", startOver);
  }

  document.addEventListener("keydown", function (event) {
    if ((event.key === "Delete" || event.key === "Backspace") && state.selected) {
      var active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
        return;
      }
      event.preventDefault();
      removeItem(state.selected, false);
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "z" && state.undo.length) {
      var active2 = document.activeElement;
      if (active2 && (active2.tagName === "INPUT" || active2.tagName === "TEXTAREA")) {
        return;
      }
      event.preventDefault();
      undoLast();
    }
  });

  if (textInput) {
    textInput.disabled = true;
    textInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        if (editSummary) {
          editSummary.textContent = "Now click the page where the words should go.";
        }
      }
    });
  }

  syncUi();
})();
