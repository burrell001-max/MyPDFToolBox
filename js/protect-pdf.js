/* MyPDFToolBox — Protect PDF (runs entirely in the browser)
   The encryption itself is done by qpdf, compiled to WebAssembly and served
   from vendor/qpdf/. Each run gets a fresh copy of the program, because qpdf
   exits after it has written one file. */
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
  var userInput = el("user-password");
  var ownerInput = el("owner-password");
  var showPasswords = el("show-passwords");
  var optionsError = el("options-error");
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

  var state = { file: null, bytes: null, pageCount: 0, busy: false };
  var urls = [];

  /* ---------- UI helpers ---------- */
  function setError(message) {
    if (!errorBox) {
      return;
    }
    errorBox.hidden = !message;
    errorBox.textContent = message || "";
  }

  function setOptionsError(message) {
    if (!optionsError) {
      return;
    }
    optionsError.hidden = !message;
    optionsError.textContent = message || "";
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

  /* Timers, not requestAnimationFrame: frames pause in hidden tabs. */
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
    releaseUrls();
  }

  function updateButtons() {
    if (applyBtn) {
      applyBtn.disabled = state.busy || !state.file;
    }
    if (clearBtn) {
      clearBtn.disabled = state.busy || !state.file;
    }
  }

  function resetDocumentUi() {
    state.file = null;
    state.bytes = null;
    state.pageCount = 0;
    state.busy = false;
    if (docRow) {
      docRow.hidden = true;
    }
    if (docEmpty) {
      docEmpty.hidden = false;
    }
    if (controls) {
      controls.hidden = true;
    }
    if (input) {
      input.value = "";
    }
    if (summary) {
      summary.textContent = "No file yet";
    }
    if (userInput) {
      userInput.value = "";
    }
    if (ownerInput) {
      ownerInput.value = "";
    }
    updateButtons();
  }

  function fileName(file) {
    return file && file.name ? file.name : "file";
  }

  function outputName(name) {
    var base = String(name || "file").replace(/\.pdf$/i, "");
    return base + "-protected.pdf";
  }

  /* ---------- Loading ---------- */
  async function loadFile(file) {
    if (state.busy || !file) {
      return;
    }
    setError("");
    setOptionsError("");
    resetResult();
    resetDocumentUi();

    if (!T.isPdf(file)) {
      setError("That file is not a PDF. Choose a file that ends in .pdf.");
      return;
    }

    var size = T.checkFileSize(file);
    if (size.blocked) {
      setError(size.blocked);
      return;
    }
    T.showSizeWarning(size.warning);

    var bytes = new Uint8Array(await file.arrayBuffer());
    var pageCount = 0;

    /* Reading the file once with pdf.js tells us the page count, and catches a
       file that is already locked before qpdf is started. */
    try {
      if (!window.pdfjsLib) {
        throw new Error("no pdf.js");
      }
      var pdf = await window.pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false })
        .promise;
      pageCount = pdf.numPages;
      try {
        await pdf.destroy();
      } catch (ignored) {}
    } catch (err) {
      var name = err && err.name;
      if (name === "PasswordException") {
        setError(
          "This PDF already has a password, so it cannot be locked again here. Remove the old password with the Unlock PDF tool, then come back."
        );
        return;
      }
      setError(
        "This PDF could not be read. It may be damaged or saved in an unusual format. The Repair PDF tool may be able to open it."
      );
      return;
    }

    state.file = file;
    state.bytes = bytes;
    state.pageCount = pageCount;

    if (docName) {
      docName.textContent = fileName(file);
    }
    if (docMeta) {
      docMeta.textContent = T.formatBytes(file.size) + " · " + T.plural(pageCount, "page");
    }
    if (docRow) {
      docRow.hidden = false;
    }
    if (docEmpty) {
      docEmpty.hidden = true;
    }
    if (summary) {
      summary.textContent = T.plural(pageCount, "page") + " · " + T.formatBytes(file.size);
    }
    if (controls) {
      controls.hidden = false;
    }
    updateButtons();
    if (userInput) {
      userInput.focus();
    }
  }

  /* ---------- Encrypting ---------- */
  function readableFailure(detail) {
    if (/invalid password/i.test(detail)) {
      return "This PDF is already locked with a password that was not given. Open it with the Unlock PDF tool first, then add your own.";
    }
    if (/damaged|unable to find trailer|not a pdf/i.test(detail)) {
      return "qpdf could not read this file. It looks damaged, so a password cannot be added. The Repair PDF tool may help.";
    }
    return (
      "The file could not be encrypted." +
      (detail ? " qpdf reported: " + detail.slice(0, 180) : " It may be damaged or in an unusual format.")
    );
  }

  async function run() {
    if (state.busy || !state.file) {
      return;
    }

    var user = userInput ? userInput.value : "";
    var owner = (ownerInput && ownerInput.value) || user;

    setError("");
    setOptionsError("");
    resetResult();

    if (!user) {
      setOptionsError("Type a password first. An empty password would leave the file open to anyone.");
      if (userInput) {
        userInput.focus();
      }
      return;
    }
    if (user.length > 127) {
      setOptionsError("This password is too long. Use 127 characters or fewer.");
      if (userInput) {
        userInput.focus();
      }
      return;
    }
    if (!window.Module) {
      setError(
        "The encryption program did not load. Check your connection, then reload this page and try again."
      );
      return;
    }

    state.busy = true;
    updateButtons();
    showProgress(true);
    setProgress(14, "Reading the file…");
    await nextFrame();

    var messages = [];

    try {
      var factory = window.Module;
      var inst = await factory({
        locateFile: function (name) {
          return "vendor/qpdf/" + name;
        },
        print: function (line) {
          messages.push(String(line));
        },
        printErr: function (line) {
          messages.push(String(line));
        }
      });

      inst.FS.writeFile("/in.pdf", state.bytes);
      setProgress(48, "Adding the password…");
      await nextFrame();

      var code = 0;
      try {
        code = inst.callMain(["--encrypt", user, owner, "256", "--", "/in.pdf", "/out.pdf"]);
      } catch (err) {
        code = 2;
        messages.push((err && err.message) || String(err));
      }

      var out = null;
      try {
        out = inst.FS.readFile("/out.pdf");
      } catch (err) {
        out = null;
      }

      if (code !== 0 || !out || !out.length) {
        setError(readableFailure(messages.join(" ")));
        return;
      }

      setProgress(92, "Building the download…");
      var blob = new Blob([out], { type: "application/pdf" });
      var url = URL.createObjectURL(blob);
      urls.push(url);

      if (downloadBtn) {
        downloadBtn.href = url;
        downloadBtn.download = outputName(fileName(state.file));
        downloadBtn.hidden = false;
      }
      if (resultTitle) {
        resultTitle.textContent = "Your protected PDF is ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          T.plural(state.pageCount, "page") +
          " · AES-256 · " +
          T.formatBytes(blob.size) +
          " · asks for a password to open";
      }
      setProgress(100, "Done");
      if (result) {
        result.hidden = false;
      }
    } catch (err) {
      setError("The encryption program stopped before it finished. Reload the page and try again.");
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

  if (showPasswords) {
    showPasswords.addEventListener("change", function () {
      var type = showPasswords.checked ? "text" : "password";
      if (userInput) {
        userInput.type = type;
      }
      if (ownerInput) {
        ownerInput.type = type;
      }
    });
  }

  [userInput, ownerInput].forEach(function (field) {
    if (field) {
      field.addEventListener("input", function () {
        setOptionsError("");
      });
    }
  });

  function clearAll() {
    resetResult();
    resetDocumentUi();
    setError("");
    setOptionsError("");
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
