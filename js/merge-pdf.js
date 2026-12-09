/* MyPDFToolBox — Merge PDF tool (all processing happens in the browser) */
(function () {
  "use strict";

  var T = window.PDFTools;

  var dropzone = document.getElementById("dropzone");
  var input = document.getElementById("file-input");
  var listEl = document.getElementById("file-list");
  var emptyState = document.getElementById("empty-state");
  var summary = document.getElementById("file-summary");
  var mergeBtn = document.getElementById("merge-btn");
  var clearBtn = document.getElementById("clear-btn");
  var progressWrap = document.getElementById("progress-wrap");
  var progressTrack = document.getElementById("progress-track");
  var progressBar = document.getElementById("progress-bar");
  var progressLabel = document.getElementById("progress-label");
  var progressPct = document.getElementById("progress-pct");
  var errorBox = document.getElementById("merge-error");
  var result = document.getElementById("result");
  var resultMeta = document.getElementById("result-meta");
  var downloadBtn = document.getElementById("download-btn");
  var resetBtn = document.getElementById("reset-btn");

  if (!dropzone || !input || !listEl) {
    return;
  }

  var items = [];
  var nextId = 1;
  var merging = false;
  var downloadUrl = null;
  var dragId = null;
  var dragDepth = 0;

  /* ---------- Helpers ---------- */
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

  function isPdf(file) {
    if (!file) {
      return false;
    }
    return file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
  }

  function describeCount(count) {
    return count + (count === 1 ? " file" : " files");
  }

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
      setProgress(0, "Preparing your files…");
    }
  }

  function resetDownload() {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }
    if (downloadBtn) {
      downloadBtn.hidden = true;
    }
    if (result) {
      result.hidden = true;
    }
  }

  function syncSummary() {
    var total = 0;
    for (var i = 0; i < items.length; i++) {
      total += items[i].file.size;
    }
    if (summary) {
      summary.textContent = items.length
        ? describeCount(items.length) + " · " + formatBytes(total) + " total"
        : "No files yet";
    }
    if (mergeBtn) {
      mergeBtn.disabled = items.length < 1 || merging;
    }
    if (clearBtn) {
      clearBtn.disabled = items.length === 0 || merging;
    }
    if (emptyState) {
      emptyState.hidden = items.length > 0;
    }
  }

  /* ---------- Rendering ---------- */
  var gripSvg =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<circle cx="9" cy="6" r="1.35"></circle><circle cx="15" cy="6" r="1.35"></circle>' +
    '<circle cx="9" cy="12" r="1.35"></circle><circle cx="15" cy="12" r="1.35"></circle>' +
    '<circle cx="9" cy="18" r="1.35"></circle><circle cx="15" cy="18" r="1.35"></circle>' +
    "</svg>";
  var upSvg =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M12 19V5"></path><path d="m6 11 6-6 6 6"></path></svg>';
  var downSvg =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M12 5v14"></path><path d="m18 13-6 6-6-6"></path></svg>';
  var removeSvg =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M18 6 6 18M6 6l12 12"></path></svg>';

  function iconButton(action, label, svg, extraClass, disabled) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "icon-btn" + (extraClass ? " " + extraClass : "");
    button.setAttribute("data-action", action);
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML = svg;
    if (disabled) {
      button.disabled = true;
    }
    return button;
  }

  function render() {
    listEl.textContent = "";
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var li = document.createElement("li");
      li.className = "file-item";
      li.draggable = true;
      li.setAttribute("data-id", item.id);

      var handle = document.createElement("span");
      handle.className = "drag-handle";
      handle.setAttribute("aria-hidden", "true");
      handle.innerHTML = gripSvg;

      var index = document.createElement("span");
      index.className = "file-index";
      index.setAttribute("aria-hidden", "true");
      index.textContent = String(i + 1);

      var meta = document.createElement("span");
      meta.className = "file-meta";
      var name = document.createElement("span");
      name.className = "file-name";
      name.textContent = item.file.name;
      name.title = item.file.name;
      var size = document.createElement("span");
      size.className = "file-size";
      size.textContent = formatBytes(item.file.size) + " · PDF";
      meta.appendChild(name);
      meta.appendChild(size);

      var actions = document.createElement("span");
      actions.className = "file-actions";
      actions.appendChild(iconButton("up", "Move " + item.file.name + " up", upSvg, "", i === 0 || merging));
      actions.appendChild(
        iconButton("down", "Move " + item.file.name + " down", downSvg, "", i === items.length - 1 || merging)
      );
      actions.appendChild(iconButton("remove", "Remove " + item.file.name, removeSvg, "is-danger", merging));

      li.appendChild(handle);
      li.appendChild(index);
      li.appendChild(meta);
      li.appendChild(actions);
      listEl.appendChild(li);
    }
    syncSummary();
  }

  /* ---------- Adding / removing ---------- */
  function addFiles(fileList) {
    var rejected = [];
    var tooBig = [];
    var added = 0;
    var files = fileList ? Array.prototype.slice.call(fileList) : [];

    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      var limit = T.checkFileSize(file);
      if (limit.blocked) {
        tooBig.push(file.name || "unnamed file");
        continue;
      }
      if (limit.warning) {
        T.showSizeWarning(limit.warning);
      }
      if (!isPdf(file)) {
        rejected.push(file.name || "unnamed file");
        continue;
      }
      var duplicate = false;
      for (var j = 0; j < items.length; j++) {
        var existing = items[j].file;
        if (
          existing.name === file.name &&
          existing.size === file.size &&
          existing.lastModified === file.lastModified
        ) {
          duplicate = true;
          break;
        }
      }
      if (duplicate) {
        continue;
      }
      items.push({ id: "f" + nextId++, file: file });
      added++;
    }

    render();

    if (tooBig.length) {
      setError(
        (tooBig.length === 1 ? "This file is too large to add: " : "These files are too large to add: ") +
          tooBig.join(", ") +
          ". Each file must be under 100 MB. Merge the smaller parts instead."
      );
    } else if (rejected.length) {
      setError(
        (rejected.length === 1 ? "This file is not a PDF: " : "These files are not PDFs: ") +
          rejected.join(", ") +
          ". Add PDF files only."
      );
    } else if (added) {
      setError("");
    }

    if (added) {
      /* The previous download no longer matches the file list. */
      resetDownload();
    }
  }

  function move(indexFrom, indexTo) {
    if (indexTo < 0 || indexTo >= items.length) {
      return;
    }
    var moved = items.splice(indexFrom, 1)[0];
    items.splice(indexTo, 0, moved);
    render();
    var nextItem = listEl.querySelector('[data-id="' + moved.id + '"]');
    if (nextItem) {
      var button = nextItem.querySelector(
        '[data-action="' + (indexTo < indexFrom ? "up" : "down") + '"]'
      );
      if (button && !button.disabled) {
        button.focus();
      }
    }
  }

  function removeAt(index) {
    items.splice(index, 1);
    resetDownload();
    setError("");
    render();
    if (mergeBtn) {
      mergeBtn.focus();
    }
  }

  /* ---------- Events: picker + drop ---------- */
  dropzone.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      input.click();
    }
  });

  input.addEventListener("change", function () {
    addFiles(input.files);
    input.value = "";
  });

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
      addFiles(event.dataTransfer.files);
    }
  });

  /* Keep the browser from opening a dropped PDF when it misses the target. */
  window.addEventListener("dragover", function (event) {
    event.preventDefault();
  });
  window.addEventListener("drop", function (event) {
    event.preventDefault();
  });

  /* ---------- Events: list actions ---------- */
  listEl.addEventListener("click", function (event) {
    var button = event.target.closest("button[data-action]");
    if (!button || button.disabled) {
      return;
    }
    var li = button.closest(".file-item");
    var id = li ? li.getAttribute("data-id") : null;
    var index = -1;
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) {
        index = i;
        break;
      }
    }
    if (index === -1) {
      return;
    }
    var action = button.getAttribute("data-action");
    if (action === "remove") {
      removeAt(index);
    } else if (action === "up") {
      move(index, index - 1);
    } else if (action === "down") {
      move(index, index + 1);
    }
  });

  /* ---------- Drag to reorder ---------- */
  function clearDropTargets() {
    var marked = listEl.querySelectorAll(".is-drop-target");
    for (var i = 0; i < marked.length; i++) {
      marked[i].classList.remove("is-drop-target");
    }
  }

  function syncOrderFromDom() {
    var ordered = [];
    var nodes = listEl.querySelectorAll(".file-item");
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].getAttribute("data-id");
      for (var j = 0; j < items.length; j++) {
        if (items[j].id === id) {
          ordered.push(items[j]);
          break;
        }
      }
    }
    if (ordered.length === items.length) {
      items = ordered;
    }
  }

  listEl.addEventListener("dragstart", function (event) {
    var li = event.target.closest ? event.target.closest(".file-item") : null;
    if (!li || merging) {
      event.preventDefault();
      return;
    }
    dragId = li.getAttribute("data-id");
    li.classList.add("is-dragging");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      try {
        event.dataTransfer.setData("text/plain", dragId);
      } catch (err) {
        /* Some browsers restrict DataTransfer access; dragging still works. */
      }
    }
  });

  listEl.addEventListener("dragover", function (event) {
    if (!dragId) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
    var dragging = listEl.querySelector(".is-dragging");
    if (!dragging) {
      return;
    }
    var target = event.target.closest ? event.target.closest(".file-item") : null;
    clearDropTargets();
    if (!target || target === dragging) {
      return;
    }
    var box = target.getBoundingClientRect();
    var after = event.clientY > box.top + box.height / 2;
    target.classList.add("is-drop-target");
    if (after) {
      listEl.insertBefore(dragging, target.nextSibling);
    } else {
      listEl.insertBefore(dragging, target);
    }
  });

  listEl.addEventListener("dragleave", function (event) {
    if (!listEl.contains(event.relatedTarget)) {
      clearDropTargets();
    }
  });

  listEl.addEventListener("dragend", function () {
    var dragging = listEl.querySelector(".is-dragging");
    if (dragging) {
      dragging.classList.remove("is-dragging");
    }
    clearDropTargets();
    if (dragId) {
      syncOrderFromDom();
      dragId = null;
      render();
    }
  });

  listEl.addEventListener("drop", function (event) {
    if (!dragId) {
      return;
    }
    event.preventDefault();
    syncOrderFromDom();
    clearDropTargets();
    render();
  });

  /* ---------- Merge ---------- */
  /* A plain timer, not requestAnimationFrame: browsers pause animation frames in
     hidden tabs, which would stall the merge if the user switched away. */
  function nextFrame() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 16);
    });
  }

  function readableError(error, fileName) {
    var message = (error && error.message) || "";
    if (/encrypt/i.test(message)) {
      return "“" + fileName + "” is password-protected. Unlock it first, then try merging again.";
    }
    if (/no pdf header|invalid|parse|FailedToParse/i.test(message)) {
      return "“" + fileName + "” does not look like a readable PDF. Try another copy of the file.";
    }
    return "“" + fileName + "” could not be read. It may be damaged or password-protected.";
  }

  async function mergeFiles() {
    if (merging || items.length === 0) {
      return;
    }

    if (typeof PDFLib === "undefined" || !PDFLib.PDFDocument) {
      setError(
        "The PDF engine could not be loaded. Check your connection, then reload this page and try again."
      );
      return;
    }

    merging = true;
    resetDownload();
    setError("");
    showProgress(true);
    syncSummary();
    if (clearBtn) {
      clearBtn.disabled = true;
    }

    var PDFDocument = PDFLib.PDFDocument;
    var merged = await PDFDocument.create();
    var totalFiles = items.length;

    try {
      for (var i = 0; i < totalFiles; i++) {
        var file = items[i].file;
        setProgress((i / totalFiles) * 88, "Reading " + file.name + " (" + (i + 1) + " of " + totalFiles + ")");
        await nextFrame();

        var buffer = await file.arrayBuffer();
        var source;
        try {
          source = await PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false });
        } catch (loadError) {
          throw new Error(readableError(loadError, file.name));
        }

        var copied = await merged.copyPages(source, source.getPageIndices());
        for (var p = 0; p < copied.length; p++) {
          merged.addPage(copied[p]);
        }
      }

      setProgress(93, "Assembling your document…");
      await nextFrame();

      var bytes = await merged.save();
      var blob = new Blob([bytes], { type: "application/pdf" });
      downloadUrl = URL.createObjectURL(blob);

      setProgress(100, "Done");
      if (downloadBtn) {
        downloadBtn.href = downloadUrl;
        downloadBtn.setAttribute("download", window.PDFTools.fileName("merged"));
      }
      if (resultMeta) {
        resultMeta.textContent =
          totalFiles +
          (totalFiles === 1 ? " file" : " files") +
          " merged into " +
          merged.getPageCount() +
          (merged.getPageCount() === 1 ? " page" : " pages") +
          " · " +
          formatBytes(blob.size);
      }
      if (downloadBtn) {
        downloadBtn.hidden = false;
      }
      if (result) {
        result.hidden = false;
      }
      if (downloadBtn) {
        downloadBtn.focus();
      }
    } catch (error) {
      showProgress(false);
      setError(
        (error && error.message) ||
          "Something went wrong while merging. Try again, or remove the file that failed."
      );
    } finally {
      merging = false;
      syncSummary();
    }
  }

  function clearAll() {
    items = [];
    dragId = null;
    resetDownload();
    setError("");
    showProgress(false);
    render();
    if (input) {
      input.value = "";
    }
  }

  if (mergeBtn) {
    mergeBtn.addEventListener("click", function () {
      mergeFiles();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", clearAll);
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      clearAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (dropzone) {
        dropzone.focus();
      }
    });
  }

  render();
})();
