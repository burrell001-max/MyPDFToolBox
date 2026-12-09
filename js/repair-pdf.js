/* MyPDFToolBox — Repair PDF.
   First attempt: qpdf rewrites the file structure and keeps the original pages.
   Second attempt: pdf.js draws the pages it can still read and pdf-lib writes
   them into a new document. Both run in the tab; nothing is uploaded. */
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

  if (!dropzone || !input) {
    return;
  }

  var state = { file: null, bytes: null, busy: false };
  var downloadUrl = null;

  /* A page drawn wider than this is downscaled, so one huge page cannot fill
     the memory of the tab. */
  var MAX_PIXELS = 16000000;

  /* ---------- UI ---------- */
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
      setProgress(0, "Reading the file…");
    }
  }

  function nextFrame() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 16);
    });
  }

  function resetDownload() {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }
    if (downloadBtn) {
      downloadBtn.hidden = true;
      downloadBtn.removeAttribute("href");
    }
    if (result) {
      result.hidden = true;
    }
  }

  function sync() {
    var hasFile = Boolean(state.file);
    if (summary) {
      if (!hasFile) {
        summary.textContent = "No file yet";
      } else {
        summary.textContent =
          T.formatBytes(state.file.size) +
          (state.busy ? " · working…" : " · ready to try");
      }
    }
    if (docRow) {
      docRow.hidden = !hasFile;
    }
    if (docEmpty) {
      docEmpty.hidden = hasFile;
    }
    if (applyBtn) {
      applyBtn.disabled = !hasFile || state.busy;
    }
    if (clearBtn) {
      clearBtn.disabled = !hasFile || state.busy;
    }
    if (removeBtn) {
      removeBtn.disabled = state.busy;
    }
  }

  /* ---------- Opening the file ---------- */
  function isPdf(file) {
    return file && (file.type === "application/pdf" || /\.pdf$/i.test(file.name || ""));
  }

  /* pdf.js is the tolerant reader: it can often show pages whose index is
     broken. A password exception is the one answer we must not call damage. */
  async function inspect(bytes) {
    try {
      var doc = await window.pdfjsLib.getDocument({
        data: bytes.slice(0),
        isEvalSupported: false
      }).promise;
      var pages = doc.numPages;
      await doc.destroy();
      return { ok: true, pages: pages };
    } catch (error) {
      var name = (error && error.name) || "";
      var message = (error && error.message) || "";
      if (/Password/i.test(name) || /password/i.test(message)) {
        return { ok: false, encrypted: true };
      }
      return { ok: false, message: message || String(error) };
    }
  }

  /* Route 2: read what can be read and write it again with a fresh index. */
  async function copyThrough(bytes) {
    var doc = await PDFLib.PDFDocument.load(bytes.slice(0), {
      ignoreEncryption: true,
      updateMetadata: false
    });
    var pages = doc.getPageCount();
    return { bytes: await doc.save(), pages: pages };
  }

  /* ---------- Route 1: qpdf rewrite ---------- */
  async function qpdfRewrite(bytes) {
    if (typeof window.Module !== "function") {
      return { bytes: null, log: "The repair engine did not load." };
    }
    var log = [];
    var quiet = function (line) {
      if (line) {
        log.push(String(line));
      }
    };
    var instance = await window.Module({
      locateFile: function (file) {
        return "vendor/qpdf/" + file;
      },
      print: quiet,
      printErr: quiet
    });
    instance.FS.writeFile("/in.pdf", bytes);
    try {
      instance.callMain(["/in.pdf", "/out.pdf"]);
    } catch (error) {
      /* qpdf leaves through an exception when it calls exit(); the output file
         is still on its disk, so the result is read below. */
    }
    var out = null;
    try {
      out = instance.FS.readFile("/out.pdf");
    } catch (error) {
      out = null;
    }
    return { bytes: out && out.length ? out : null, log: log.join(" ").trim() };
  }

  /* ---------- Route 2: redraw the pages ---------- */
  async function redrawPages(bytes, onProgress) {
    var doc = await window.pdfjsLib.getDocument({
      data: bytes.slice(0),
      isEvalSupported: false
    }).promise;
    var out = await PDFLib.PDFDocument.create();

    for (var n = 1; n <= doc.numPages; n++) {
      var page = await doc.getPage(n);
      var base = page.getViewport({ scale: 1 });
      var scale = 2;
      var pixels = base.width * scale * base.height * scale;
      if (pixels > MAX_PIXELS) {
        scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
      }
      var viewport = page.getViewport({ scale: scale });
      var canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      await page.render({
        canvasContext: canvas.getContext("2d"),
        viewport: viewport,
        intent: "print"
      }).promise;

      var url = canvas.toDataURL("image/jpeg", 0.92);
      var binary = atob(url.split(",")[1]);
      var jpeg = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) {
        jpeg[i] = binary.charCodeAt(i);
      }
      var image = await out.embedJpg(jpeg);
      var sheet = out.addPage([base.width, base.height]);
      sheet.drawImage(image, { x: 0, y: 0, width: base.width, height: base.height });
      page.cleanup();
      onProgress(n, doc.numPages);
      await nextFrame();
    }

    var count = doc.numPages;
    await doc.destroy();
    return { bytes: await out.save(), pages: count };
  }

  /* ---------- The repair ---------- */
  function offer(bytes, title, meta) {
    var blob = new Blob([bytes], { type: "application/pdf" });
    downloadUrl = URL.createObjectURL(blob);
    if (downloadBtn) {
      downloadBtn.href = downloadUrl;
      downloadBtn.setAttribute("download", T.fileName("repaired"));
      downloadBtn.hidden = false;
    }
    if (resultTitle) {
      resultTitle.textContent = title;
    }
    if (resultMeta) {
      resultMeta.textContent = meta;
    }
    if (result) {
      result.hidden = false;
    }
    if (downloadBtn) {
      downloadBtn.focus();
    }
  }

  async function repair() {
    if (state.busy || !state.file) {
      return;
    }

    state.busy = true;
    resetDownload();
    setError("");
    showProgress(true);
    sync();

    var bytes = state.bytes;
    var size = T.formatBytes(bytes.length);

    try {
      setProgress(12, "Looking at the file…");
      await nextFrame();

      var first = await inspect(bytes);
      if (!first.ok && first.encrypted) {
        throw new Error(
          "This PDF asks for a password. A locked file is not a damaged one — open it with the Unlock PDF tool first, then try a repair if it still misbehaves."
        );
      }

      setProgress(30, "Rebuilding the file structure…");
      await nextFrame();

      var rebuilt = await qpdfRewrite(bytes);
      if (rebuilt.bytes) {
        setProgress(62, "Checking the rebuilt file…");
        await nextFrame();
        var check = await inspect(rebuilt.bytes);
        if (check.ok) {
          setProgress(100, "Done");
          offer(
            rebuilt.bytes,
            "Your repaired PDF is ready",
            check.pages +
              (check.pages === 1 ? " page" : " pages") +
              " · " +
              T.formatBytes(rebuilt.bytes.length) +
              " · the pages, text and images were kept"
          );
          return;
        }
      }

      /* The index could not be rebuilt, but the pages may still be readable.
         Writing them into a new document gives the file a sound index again. */
      setProgress(58, "Copying the pages into a new document…");
      await nextFrame();
      var copy = null;
      try {
        copy = await copyThrough(bytes);
      } catch (copyError) {
        copy = null;
      }
      if (copy) {
        var copyCheck = await inspect(copy.bytes);
        if (copyCheck.ok) {
          setProgress(100, "Done");
          offer(
            copy.bytes,
            "Your repaired PDF is ready",
            copy.pages +
              (copy.pages === 1 ? " page" : " pages") +
              " · " +
              T.formatBytes(copy.bytes.length) +
              " · the pages, text and images were kept"
          );
          return;
        }
      }

      setProgress(66, "Rebuilding the pages as images…");
      await nextFrame();

      var redrawn = await redrawPages(bytes, function (done, total) {
        setProgress(66 + (done / total) * 30, "Redrawing page " + done + " of " + total);
      });

      setProgress(100, "Done");
      offer(
        redrawn.bytes,
        "Your PDF was rebuilt from page images",
        redrawn.pages +
          (redrawn.pages === 1 ? " page" : " pages") +
          " · " +
          T.formatBytes(redrawn.bytes.length) +
          " · the pages were redrawn, so the text is no longer selectable"
      );
    } catch (error) {
      showProgress(false);
      var message = (error && error.message) || "";
      if (/password/i.test(message)) {
        setError(message);
      } else {
        setError(
          "This file could not be repaired. The repairable part of its structure is gone, and the pages could not be redrawn either — severely damaged files sometimes cannot be recovered. Nothing was downloaded, and your original file is untouched. If you have another copy of the file, try that one."
        );
      }
    } finally {
      state.busy = false;
      showProgress(false);
      sync();
    }
  }

  /* ---------- File handling ---------- */
  async function useFile(file) {
    if (!file) {
      return;
    }
    if (!isPdf(file)) {
      setError("That file is not a PDF. Choose a .pdf file.");
      return;
    }
    var limit = T.checkFileSize(file);
    if (limit.blocked) {
      setError(limit.blocked);
      return;
    }
    if (limit.warning) {
      T.showSizeWarning(limit.warning);
    }

    resetDownload();
    setError("");
    state.file = file;
    state.bytes = new Uint8Array(await file.arrayBuffer());

    if (docName) {
      docName.textContent = file.name;
      docName.title = file.name;
    }
    if (docMeta) {
      docMeta.textContent = T.formatBytes(file.size) + " · PDF";
    }
    sync();
    if (applyBtn) {
      applyBtn.focus();
    }
  }

  function clearAll() {
    state.file = null;
    state.bytes = null;
    resetDownload();
    setError("");
    showProgress(false);
    if (input) {
      input.value = "";
    }
    if (docName) {
      docName.textContent = "";
    }
    if (docMeta) {
      docMeta.textContent = "";
    }
    sync();
  }

  /* ---------- Events ---------- */
  dropzone.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      input.click();
    }
  });

  input.addEventListener("change", function () {
    useFile(input.files && input.files[0]);
    input.value = "";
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
    if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]) {
      useFile(event.dataTransfer.files[0]);
    }
  });

  window.addEventListener("dragover", function (event) {
    event.preventDefault();
  });
  window.addEventListener("drop", function (event) {
    event.preventDefault();
  });

  if (applyBtn) {
    applyBtn.addEventListener("click", function () {
      repair();
    });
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
      dropzone.focus();
    });
  }

  sync();
})();
