/* MyPDFToolBox — Unlock PDF tool.
   The visitor supplies the password they already know; qpdf, compiled to WebAssembly
   and served from this site, removes it. Nothing is uploaded and nothing is guessed. */
(function () {
  "use strict";

  var T = window.PDFTools;

  var dropzone = document.getElementById("dropzone");
  var input = document.getElementById("file-input");
  var summary = document.getElementById("file-summary");
  var status = document.getElementById("file-status");
  var passwordInput = document.getElementById("password-input");
  var showBtn = document.getElementById("show-btn");
  var applyBtn = document.getElementById("apply-btn");
  var clearBtn = document.getElementById("clear-btn");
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

  if (!dropzone || !input || !applyBtn) {
    return;
  }

  var state = { file: null, bytes: null, encrypted: null, busy: false };
  var downloadUrl = null;

  /* ---------- Small helpers ---------- */
  function setError(message) {
    if (!errorBox) {
      return;
    }
    if (!message) {
      errorBox.hidden = true;
      errorBox.textContent = "";
      return;
    }
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function setStatus(message) {
    if (status) {
      status.textContent = message;
    }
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
      setProgress(0, "Opening your file…");
    }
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

  function baseName(name) {
    return String(name || "document").replace(/\.pdf$/i, "");
  }

  /* A plain timer, not requestAnimationFrame: browsers pause animation frames in
     hidden tabs, which would stall the work if the visitor switched away. */
  function nextFrame() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 16);
    });
  }

  /* ---------- Reading the chosen file ---------- */
  async function acceptFile(file) {
    if (!file) {
      return;
    }
    resetDownload();
    setError("");

    var limit = T.checkFileSize(file);
    if (limit.blocked) {
      setError(limit.blocked);
      return;
    }
    if (limit.warning) {
      T.showSizeWarning(limit.warning);
    }
    if (!T.isPdf(file)) {
      setError("This file is not a PDF. Add a .pdf file, then type its password.");
      return;
    }

    state.file = file;
    state.bytes = null;
    state.encrypted = null;
    applyBtn.disabled = true;
    if (summary) {
      summary.textContent = file.name + " · " + T.formatBytes(file.size);
    }
    setStatus("Checking the file…");

    try {
      state.bytes = new Uint8Array(await file.arrayBuffer());
    } catch (err) {
      setError("This file could not be read. Try another copy of it.");
      setStatus("Add a PDF above to see whether it is protected.");
      return;
    }

    await inspect();
  }

  /* pdf.js opens an unprotected file without a password and stops with a
     PasswordException on a protected one, so this makes no guesses either. */
  async function inspect() {
    if (!window.pdfjsLib) {
      setError("The PDF reader could not be loaded. Check your connection, then reload this page.");
      return;
    }
    try {
      var doc = await window.pdfjsLib
        .getDocument({ data: state.bytes.slice(0), isEvalSupported: false })
        .promise;
      await doc.destroy();
      state.encrypted = false;
      applyBtn.disabled = true;
      setStatus("This file is not password-protected, so there is nothing to remove. Add another file.");
    } catch (err) {
      if (err && err.name === "PasswordException") {
        state.encrypted = true;
        applyBtn.disabled = false;
        setStatus("This file is password-protected. Type its password, then press Unlock PDF.");
        if (passwordInput) {
          passwordInput.focus();
        }
      } else {
        state.encrypted = null;
        setStatus("Add a PDF above to see whether it is protected.");
        setError("This file could not be read. It may be damaged or not a PDF.");
      }
    }
  }

  /* ---------- qpdf ---------- */
  /* One fresh instance per attempt: qpdf exits after a command, so a second run
     needs its own copy of the module. */
  async function runQpdf(password) {
    var notes = [];
    var instance = await window.Module({
      locateFile: function (file) {
        return "vendor/qpdf/" + file;
      },
      print: function (text) {
        notes.push(String(text));
      },
      printErr: function (text) {
        notes.push(String(text));
      }
    });

    instance.FS.writeFile("/in.pdf", state.bytes);

    var code = 0;
    try {
      code = instance.callMain(["--password=" + password, "--decrypt", "/in.pdf", "/out.pdf"]);
    } catch (err) {
      /* qpdf leaves through an exception; the exit code tells what happened. */
      code = code || 2;
    }

    var bytes = null;
    try {
      bytes = instance.FS.readFile("/out.pdf");
    } catch (err) {
      bytes = null;
    }

    return { code: code, bytes: bytes ? new Uint8Array(bytes) : null, notes: notes.join(" ") };
  }

  /* ---------- Unlocking ---------- */
  async function unlock() {
    if (state.busy) {
      return;
    }
    if (!state.file || !state.bytes) {
      setError("Add a PDF first, then type its password.");
      return;
    }
    if (state.encrypted === false) {
      setError("This file is not password-protected, so there is nothing to unlock.");
      return;
    }
    var password = passwordInput ? passwordInput.value : "";
    if (!password) {
      setError("Type the password for this file, then press Unlock PDF.");
      if (passwordInput) {
        passwordInput.focus();
      }
      return;
    }
    if (typeof window.Module !== "function") {
      setError("The decryption engine could not be loaded. Check your connection, then reload this page.");
      return;
    }

    state.busy = true;
    resetDownload();
    setError("");
    showProgress(true);
    setProgress(12, "Opening your file…");
    applyBtn.disabled = true;

    try {
      await nextFrame();
      setProgress(45, "Removing the password…");
      var outcome = await runQpdf(password);

      if (outcome.code !== 0 || !outcome.bytes) {
        showProgress(false);
        if (outcome.code === 2) {
          setError(
            "That password does not open this file. Check the capital letters and the keyboard language, then try again."
          );
        } else {
          setError(
            "This file could not be unlocked. It may be damaged, or it may not really be a PDF. Try another copy."
          );
        }
        return;
      }

      setProgress(82, "Checking the new copy…");
      var pages = 0;
      try {
        var doc = await window.pdfjsLib
          .getDocument({ data: outcome.bytes.slice(0), isEvalSupported: false })
          .promise;
        pages = doc.numPages;
        await doc.destroy();
      } catch (checkError) {
        showProgress(false);
        setError(
          "The unlocked copy could not be checked, so it was not offered for download. Try the file again."
        );
        return;
      }

      var blob = new Blob([outcome.bytes], { type: "application/pdf" });
      downloadUrl = URL.createObjectURL(blob);

      setProgress(100, "Done");
      if (downloadBtn) {
        downloadBtn.href = downloadUrl;
        downloadBtn.setAttribute("download", baseName(state.file.name) + "-unlocked.pdf");
        downloadBtn.hidden = false;
      }
      if (resultMeta) {
        resultMeta.textContent =
          pages +
          (pages === 1 ? " page" : " pages") +
          " · " +
          T.formatBytes(blob.size) +
          " · password removed";
      }
      if (result) {
        result.hidden = false;
      }
      if (downloadBtn) {
        downloadBtn.focus();
      }
    } catch (error) {
      showProgress(false);
      setError("Something went wrong while unlocking. Reload the page and try again.");
    } finally {
      state.busy = false;
      applyBtn.disabled = !(state.encrypted === true);
    }
  }

  function clearAll() {
    state.file = null;
    state.bytes = null;
    state.encrypted = null;
    resetDownload();
    setError("");
    showProgress(false);
    if (summary) {
      summary.textContent = "No file yet";
    }
    setStatus("Add a PDF above to see whether it is protected.");
    if (passwordInput) {
      passwordInput.value = "";
    }
    if (input) {
      input.value = "";
    }
    applyBtn.disabled = true;
  }

  /* ---------- Events ---------- */
  dropzone.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      input.click();
    }
  });

  input.addEventListener("change", function () {
    if (input.files && input.files.length) {
      acceptFile(input.files[0]);
    }
    input.value = "";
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
    if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length) {
      acceptFile(event.dataTransfer.files[0]);
    }
  });

  /* Keep the browser from opening a dropped PDF when it misses the target. */
  window.addEventListener("dragover", function (event) {
    event.preventDefault();
  });
  window.addEventListener("drop", function (event) {
    event.preventDefault();
  });

  applyBtn.addEventListener("click", function () {
    unlock();
  });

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

  if (passwordInput) {
    passwordInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !applyBtn.disabled) {
        event.preventDefault();
        unlock();
      }
    });
  }

  if (showBtn && passwordInput) {
    showBtn.addEventListener("click", function () {
      var showing = passwordInput.getAttribute("type") === "text";
      passwordInput.setAttribute("type", showing ? "password" : "text");
      showBtn.setAttribute("aria-pressed", String(!showing));
      showBtn.textContent = showing ? "Show" : "Hide";
      passwordInput.focus();
    });
  }
})();
