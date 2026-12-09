/* MyPDFToolBox — Word to PDF: mammoth reads the .docx, html2pdf prints it.
   Everything happens in this tab; the document is never uploaded. */
(function () {
  "use strict";

  var T = window.PDFTools;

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
  var preview = el("doc-preview");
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

  var state = { file: null, busy: false, html: "" };
  var urls = [];

  var PDF_OPTIONS = {
    margin: 12,
    image: { type: "jpeg", quality: 0.95 },
    html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff", logging: false },
    jsPDF: { unit: "mm", format: "a4" },
    pagebreak: { mode: ["css", "legacy"] }
  };

  /* html2canvas copies the page into its own frame and keeps the window scroll
     unless it is told otherwise. On a scrolled page that copy starts below the
     text, and the PDF comes out blank, so pin it to the top of the page and to
     the viewport size at the moment of the print. */
  function printOptions(filename) {
    var canvas = Object.assign({}, PDF_OPTIONS.html2canvas, {
      scrollX: 0,
      scrollY: 0,
      windowWidth: document.documentElement.clientWidth,
      windowHeight: document.documentElement.clientHeight
    });
    return Object.assign({}, PDF_OPTIONS, { filename: filename, html2canvas: canvas });
  }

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

  function formatBytes(bytes) {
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

  function plural(count, singular) {
    return count + " " + (count === 1 ? singular : singular + "s");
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
      applyBtn.disabled = state.busy || !state.html;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
  }

  /* ---------- Reading the .docx ---------- */
  /* mammoth only emits simple HTML, but strip anything active anyway: the markup
     is inserted into this page, and a crafted .docx should not run anything. */
  function sanitise(html) {
    var parsed;
    try {
      parsed = new DOMParser().parseFromString(html, "text/html");
    } catch (err) {
      return "";
    }
    if (!parsed || !parsed.body) {
      return "";
    }

    var dangerous = parsed.body.querySelectorAll(
      "script, iframe, frame, frameset, object, embed, link, meta, form, input, button, textarea, select, base"
    );
    for (var d = 0; d < dangerous.length; d++) {
      dangerous[d].parentNode.removeChild(dangerous[d]);
    }

    var nodes = parsed.body.querySelectorAll("*");
    for (var i = 0; i < nodes.length; i++) {
      var attributes = Array.prototype.slice.call(nodes[i].attributes);
      for (var a = 0; a < attributes.length; a++) {
        var name = attributes[a].name.toLowerCase();
        var value = String(attributes[a].value || "");
        if (name.indexOf("on") === 0) {
          nodes[i].removeAttribute(attributes[a].name);
        } else if ((name === "href" || name === "src" || name === "xlink:href") && /^\s*(javascript|data:text\/html)/i.test(value)) {
          nodes[i].removeAttribute(attributes[a].name);
        } else if (name === "style" && /expression\s*\(|javascript:/i.test(value)) {
          nodes[i].removeAttribute(attributes[a].name);
        }
      }
    }

    return parsed.body.innerHTML;
  }

  function isDocx(file) {
    if (!file) {
      return false;
    }
    var name = (file.name || "").toLowerCase();
    if (/\.doc$/.test(name)) {
      return false;
    }
    return /\.docx$/.test(name) ||
      file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  function readableOpenError(error) {
    var message = (error && error.message) || "";
    if (/zip|end of central directory|corrupt/i.test(message)) {
      return "That .docx file could not be read. It may be damaged, password-protected, or renamed from another format.";
    }
    return "That Word document could not be read. Try opening it in Word and saving a fresh copy as .docx.";
  }

  function resetDocumentUi() {
    state.file = null;
    state.html = "";
    state.busy = false;
    releaseUrls();
    if (preview) {
      preview.textContent = "";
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
    resetResult();
    releaseUrls();

    if (!isDocx(file)) {
      resetDocumentUi();
      setError(
        /\.doc$/i.test(file.name || "")
          ? "Old .doc files are not supported. Open the file in Word, choose Save As, and pick .docx — then drop that here."
          : "That file is not a Word document. Choose a file ending in .docx."
      );
      return;
    }

    if (typeof mammoth === "undefined") {
      resetDocumentUi();
      setError("The Word reader could not be loaded. Check your connection, then reload the page.");
      return;
    }

    state.busy = true;
    updateButtons();

    try {
      var buffer = await file.arrayBuffer();
      var converted = await mammoth.convertToHtml({ arrayBuffer: buffer });
      var html = sanitise(converted.value || "");
      var notes = (converted.messages || []).length;

      if (!html || !html.replace(/<[^>]*>/g, "").trim()) {
        resetDocumentUi();
        setError("That document has no readable text. Scanned pages and images inside the .docx cannot be recognised here.");
        return;
      }

      state.file = file;
      state.html = html;
      preview.innerHTML = html;

      docName.textContent = file.name;
      docMeta.textContent = formatBytes(file.size) + (notes ? " · " + plural(notes, "conversion note") : "");
      docRow.hidden = false;
      docEmpty.hidden = true;
      controls.hidden = false;
      summary.textContent = formatBytes(file.size);
      if (pagesStatus) {
        pagesStatus.textContent = notes
          ? "Ready to print · " + plural(notes, "Word feature") + " simplified"
          : "Ready to print";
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

  /* ---------- Convert ---------- */
  async function run() {
    if (!state.html || state.busy) {
      return;
    }
    setError("");
    state.busy = true;
    updateButtons();
    resetResult();
    showProgress(true);

    /* The preview scrolls, and html2canvas would only capture the visible box:
       let it size to its content while the print is taken. */
    var savedStyle = {
      maxHeight: preview.style.maxHeight,
      overflow: preview.style.overflow,
      height: preview.style.height
    };
    preview.style.maxHeight = "none";
    preview.style.overflow = "visible";
    preview.style.height = "auto";

    try {
      setProgress(15, "Laying out the document…");
      await nextFrame();
      setProgress(35, "Printing the pages…");

      var options = printOptions(
        (state.file.name || "document").replace(/\.docx$/i, "") + ".pdf"
      );

      var worker = html2pdf().set(options).from(preview);
      var pdf = await worker.toPdf().get("pdf");
      var pages = 0;
      try {
        pages = pdf.internal.getNumberOfPages();
      } catch (err) {
        pages = 0;
      }

      setProgress(90, "Finishing the PDF…");
      var blob = pdf.output("blob");

      if (!blob || !blob.size) {
        throw new Error("empty-pdf");
      }

      var url = URL.createObjectURL(blob);
      urls.push(url);
      downloadBtn.href = url;
      downloadBtn.download = options.filename;
      downloadBtn.hidden = false;
      if (resultTitle) {
        resultTitle.textContent = "Your PDF is ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          (pages ? plural(pages, "page") + " · " : "") + formatBytes(blob.size) + " · from " + state.file.name;
      }
      setProgress(100, "Done");
      result.hidden = false;
    } catch (err) {
      setError(
        "This document could not be printed to PDF. Very long files can run out of memory in the browser — try splitting the .docx, or simplifying complex tables and text boxes."
      );
    } finally {
      preview.style.maxHeight = savedStyle.maxHeight;
      preview.style.overflow = savedStyle.overflow;
      preview.style.height = savedStyle.height;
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
