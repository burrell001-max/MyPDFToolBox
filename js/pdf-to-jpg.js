/* MyPDFToolBox — PDF to JPG: render pages, offer single files and one ZIP
   (runs entirely in the browser) */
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
  var sizeSelect = el("image-size");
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
  var resultList = el("result-list");

  var state = { file: null, bytes: null, pdf: null, pageCount: 0, busy: false };
  var cards = {};
  var renderToken = 0;
  var urls = [];

  var MAX_PIXELS = 16000000; /* keeps a huge page from blowing up the canvas */
  var JPEG_QUALITY = 0.92;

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

  function updateButtons() {
    if (applyBtn) {
      applyBtn.disabled = state.busy || state.pageCount === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
  }

  /* ---------- ZIP (stored, no compression) ----------
     JPEGs are already compressed, so a stored archive is smaller to build and
     needs no extra library: just the local headers, the directory and the end
     record. Names are ASCII, so no zip64 or extra fields are needed. */
  var crcTable = null;

  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) {
          c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        crcTable[n] = c >>> 0;
      }
    }
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zipStored(files) {
    var encoder = new TextEncoder();
    var parts = [];
    var central = [];
    var offset = 0;

    for (var f = 0; f < files.length; f++) {
      var file = files[f];
      var nameBytes = encoder.encode(file.name);
      var size = file.bytes.length;
      var crc = crc32(file.bytes);

      var local = new Uint8Array(30 + nameBytes.length);
      var localView = new DataView(local.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true); /* version needed */
      localView.setUint16(6, 0x0800, true); /* UTF-8 names */
      localView.setUint16(8, 0, true); /* stored */
      localView.setUint16(10, 0, true); /* time */
      localView.setUint16(12, 0x21, true); /* 1980-01-01 */
      localView.setUint32(14, crc, true);
      localView.setUint32(18, size, true);
      localView.setUint32(22, size, true);
      localView.setUint16(26, nameBytes.length, true);
      localView.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      parts.push(local);
      parts.push(file.bytes);

      var entry = new Uint8Array(46 + nameBytes.length);
      var entryView = new DataView(entry.buffer);
      entryView.setUint32(0, 0x02014b50, true);
      entryView.setUint16(4, 20, true); /* made by */
      entryView.setUint16(6, 20, true); /* needed */
      entryView.setUint16(8, 0x0800, true);
      entryView.setUint16(10, 0, true); /* stored */
      entryView.setUint16(12, 0, true);
      entryView.setUint16(14, 0x21, true);
      entryView.setUint32(16, crc, true);
      entryView.setUint32(20, size, true);
      entryView.setUint32(24, size, true);
      entryView.setUint16(28, nameBytes.length, true);
      entryView.setUint32(42, offset, true);
      entry.set(nameBytes, 46);
      central.push(entry);

      offset += local.length + size;
    }

    var centralSize = 0;
    for (var c = 0; c < central.length; c++) {
      centralSize += central[c].length;
    }

    var end = new Uint8Array(22);
    var endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(8, files.length, true);
    endView.setUint16(10, files.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, offset, true);

    return new Blob(parts.concat(central, [end]), { type: "application/zip" });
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
    label.textContent = "Page " + pageNumber;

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
  function canvasToJpeg(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(
        function (blob) {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("encode"));
          }
        },
        "image/jpeg",
        JPEG_QUALITY
      );
    });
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
    setProgress(4, "Preparing the pages…");

    try {
      var dpi = Number(sizeSelect.value) || 150;
      var files = [];
      var pageLinks = [];
      var total = state.pageCount;

      for (var n = 1; n <= total; n++) {
        setProgress(6 + Math.round(((n - 1) / total) * 84), "Rendering page " + n + " of " + total + "…");
        await nextFrame();

        var page = await state.pdf.getPage(n);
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
        var blob = await canvasToJpeg(canvas);
        var bytes = new Uint8Array(await blob.arrayBuffer());
        var name = "page-" + n + ".jpg";
        files.push({ name: name, bytes: bytes });

        var url = URL.createObjectURL(blob);
        urls.push(url);
        pageLinks.push({ name: name, url: url, size: blob.size });

        page.cleanup();
        canvas.width = 1;
        canvas.height = 1;
      }

      setProgress(92, "Building the ZIP…");
      var zip = zipStored(files);

      downloadBtn.href = URL.createObjectURL(zip);
      urls.push(downloadBtn.href);
      downloadBtn.download = "pages.zip";
      downloadBtn.hidden = false;

      if (resultList) {
        resultList.textContent = "";
        for (var i = 0; i < pageLinks.length; i++) {
          var li = document.createElement("li");
          var link = document.createElement("a");
          link.href = pageLinks[i].url;
          link.download = pageLinks[i].name;
          link.textContent = pageLinks[i].name;
          var sizeText = document.createElement("span");
          sizeText.className = "result-size";
          sizeText.textContent = T.formatBytes(pageLinks[i].size);
          li.appendChild(link);
          li.appendChild(sizeText);
          resultList.appendChild(li);
        }
        resultList.hidden = false;
      }

      if (resultTitle) {
        resultTitle.textContent = "Your images are ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          T.plural(total, "page") +
          " as JPEG at " +
          dpi +
          " DPI · ZIP " +
          T.formatBytes(zip.size) +
          " · single files listed below";
      }
      setProgress(100, "Done");
      result.hidden = false;
    } catch (err) {
      setError("This PDF could not be converted. It may use features pdf.js cannot render. Try another file.");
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
