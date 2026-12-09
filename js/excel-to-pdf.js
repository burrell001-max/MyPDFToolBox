/* MyPDFToolBox — Excel to PDF: read a workbook with SheetJS, print each sheet
   with jsPDF + AutoTable. Everything stays in the browser. */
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
  var sheetList = el("sheet-list");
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

  var state = { file: null, sheets: [], busy: false };
  var urls = [];

  /* ---------- Small helpers ---------- */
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

  function plural(count, singular, pluralWord) {
    return count + " " + (count === 1 ? singular : pluralWord || singular + "s");
  }

  function isSpreadsheet(file) {
    if (!file) {
      return false;
    }
    if (/\.(xlsx|xlsm|xls|csv)$/i.test(file.name || "")) {
      return true;
    }
    return /spreadsheetml|ms-excel|csv/i.test(file.type || "");
  }

  function baseName(name) {
    return String(name || "spreadsheet").replace(/\.[^.]+$/, "") || "spreadsheet";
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
    if (!progressWrap) {
      return;
    }
    progressWrap.hidden = !show;
    if (show) {
      setProgress(0, "Preparing…");
    }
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
      applyBtn.disabled = state.busy || state.sheets.length === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
  }

  /* ---------- Workbook reading ---------- */
  function rowsFor(workbook, sheetName) {
    var worksheet = workbook.Sheets[sheetName];
    if (!worksheet) {
      return [];
    }
    var raw = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false, defval: "" });
    var rows = [];
    for (var r = 0; r < raw.length; r++) {
      var row = raw[r] || [];
      var hasCell = false;
      for (var c = 0; c < row.length; c++) {
        if (String(row[c] == null ? "" : row[c]).trim() !== "") {
          hasCell = true;
          break;
        }
      }
      if (hasCell) {
        rows.push(row.map(function (cell) {
          return String(cell == null ? "" : cell);
        }));
      }
    }
    return rows;
  }

  function buildSheetChips() {
    sheetList.textContent = "";
    for (var i = 0; i < state.sheets.length; i++) {
      var sheet = state.sheets[i];
      var card = document.createElement("div");
      card.className = "page-card is-static";

      var icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("class", "icon");
      icon.setAttribute("viewBox", "0 0 24 24");
      icon.setAttribute("aria-hidden", "true");
      icon.setAttribute("focusable", "false");
      icon.innerHTML =
        '<rect x="3" y="4" width="18" height="16" rx="2"></rect>' +
        '<path d="M3 9.4h18M3 14.6h18M9.2 9.4V20M15 9.4V20"></path>';

      var label = document.createElement("span");
      label.className = "page-num";
      label.textContent =
        sheet.name + " · " + (sheet.rows.length ? plural(Math.max(sheet.rows.length - 1, 0), "row") : "empty");

      card.appendChild(icon);
      card.appendChild(label);
      sheetList.appendChild(card);
    }
  }

  function resetDocumentUi() {
    state.file = null;
    state.sheets = [];
    state.busy = false;
    if (sheetList) {
      sheetList.textContent = "";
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
    if (!isSpreadsheet(file)) {
      setError("That file is not a spreadsheet. Choose a .xlsx, .xls or .csv file.");
      resetDocumentUi();
      return;
    }
    if (typeof XLSX === "undefined") {
      setError("The spreadsheet library could not be loaded. Check your connection, then reload this page.");
      resetDocumentUi();
      return;
    }

    state.busy = true;
    updateButtons();
    resetResult();
    releaseUrls();

    try {
      var bytes = await file.arrayBuffer();
      var workbook = XLSX.read(bytes, { type: "array" });
      var names = workbook.SheetNames || [];
      if (!names.length) {
        throw new Error("no-sheets");
      }

      var sheets = [];
      for (var i = 0; i < names.length; i++) {
        sheets.push({ name: names[i], rows: rowsFor(workbook, names[i]) });
      }

      state.file = file;
      state.sheets = sheets;

      docName.textContent = file.name;
      docMeta.textContent = plural(sheets.length, "sheet") + " · " + formatBytes(file.size);
      docRow.hidden = false;
      docEmpty.hidden = true;
      controls.hidden = false;
      if (summary) {
        summary.textContent = plural(sheets.length, "sheet") + " · " + formatBytes(file.size);
      }
      if (pagesStatus) {
        pagesStatus.textContent = plural(sheets.length, "sheet") + " found";
      }

      buildSheetChips();
    } catch (err) {
      resetDocumentUi();
      setError(
        "This spreadsheet could not be read. It may be damaged, password-protected or saved in an unusual format. .xlsx, .xls and .csv work best."
      );
      return;
    } finally {
      state.busy = false;
      updateButtons();
    }
  }

  /* ---------- Build the PDF ---------- */
  function newDocument() {
    var JsPDF = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!JsPDF) {
      throw new Error("jsPDF missing");
    }
    return new JsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  }

  function drawSheet(doc, sheet) {
    var pageWidth = doc.internal.pageSize.getWidth();
    var margin = 40;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(43, 45, 58);
    doc.text(sheet.name, margin, 42);

    var rows = sheet.rows;
    if (!rows.length) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(110, 112, 130);
      doc.text("This sheet is empty, so nothing was printed for it.", margin, 66);
      return;
    }

    var head = rows[0];
    var width = head.length;
    var body = rows.slice(1).map(function (row) {
      var out = [];
      for (var c = 0; c < width; c++) {
        out.push(String(row[c] == null ? "" : row[c]));
      }
      return out;
    });

    doc.autoTable({
      head: [head.map(String)],
      body: body,
      startY: 56,
      margin: { left: margin, right: margin, bottom: 38, top: 56 },
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 2, overflow: "linebreak", textColor: [43, 45, 58] },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [246, 246, 251] },
      tableWidth: pageWidth - margin * 2
    });
  }

  function addFooters(doc) {
    var total = doc.getNumberOfPages();
    for (var page = 1; page <= total; page++) {
      doc.setPage(page);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(130, 132, 148);
      doc.text(
        page + " / " + total,
        doc.internal.pageSize.getWidth() - 40,
        doc.internal.pageSize.getHeight() - 18,
        { align: "right" }
      );
    }
  }

  async function run() {
    if (!state.file || !state.sheets.length || state.busy) {
      return;
    }
    setError("");
    state.busy = true;
    updateButtons();
    resetResult();
    showProgress(true);
    setProgress(4, "Laying out the sheets…");

    try {
      var doc = newDocument();
      var printed = 0;

      for (var i = 0; i < state.sheets.length; i++) {
        setProgress(10 + Math.round((i / state.sheets.length) * 75), "Printing sheet " + (i + 1) + " of " + state.sheets.length + "…");
        if (i > 0) {
          doc.addPage();
        }
        drawSheet(doc, state.sheets[i]);
        printed++;
      }

      setProgress(92, "Adding page numbers…");
      addFooters(doc);

      var blob = doc.output("blob");
      if (!blob || !blob.size) {
        throw new Error("empty-output");
      }
      var url = URL.createObjectURL(blob);
      urls.push(url);

      downloadBtn.href = url;
      downloadBtn.download = baseName(state.file.name) + ".pdf";
      downloadBtn.hidden = false;

      if (resultTitle) {
        resultTitle.textContent = "Your PDF is ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          plural(printed, "sheet") +
          " · " +
          plural(doc.getNumberOfPages(), "page") +
          " · " +
          formatBytes(blob.size) +
          " (A4 landscape)";
      }
      setProgress(100, "Done");
      result.hidden = false;
    } catch (err) {
      if (err && err.message === "jsPDF missing") {
        setError("The PDF library could not be loaded. Check your connection, reload the page, then try again.");
      } else {
        setError("This spreadsheet could not be converted. Try a file with plain rows and columns.");
      }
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
