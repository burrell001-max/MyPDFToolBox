/* MyPDFToolBox — JPG to PDF: one image per page (runs entirely in the browser) */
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
  var listEl = el("file-list");
  var summary = el("file-summary");
  var emptyState = el("empty-state");
  var createBtn = el("create-btn");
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

  var items = [];
  var nextId = 1;
  var busy = false;
  var dragId = null;
  var outputUrl = null;

  var SVG = {
    grip:
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<circle cx="9.5" cy="7" r="1.3"></circle><circle cx="14.5" cy="7" r="1.3"></circle>' +
      '<circle cx="9.5" cy="12" r="1.3"></circle><circle cx="14.5" cy="12" r="1.3"></circle>' +
      '<circle cx="9.5" cy="17" r="1.3"></circle><circle cx="14.5" cy="17" r="1.3"></circle></svg>',
    up: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6.5 14.5 5.5-5.5 5.5 5.5"></path></svg>',
    down: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6.5 9.5 5.5 5.5 5.5-5.5"></path></svg>',
    remove:
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M18 6 6 18M6 6l12 12"></path></svg>'
  };

  var LAYOUT_LIMIT_PT = 1600;

  /* ---------- Helpers ---------- */
  function isImage(file) {
    if (!file) {
      return false;
    }
    return (
      file.type === "image/jpeg" ||
      file.type === "image/png" ||
      /\.(jpe?g|png)$/i.test(file.name || "")
    );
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

  function nextFrame() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 16);
    });
  }

  function resetDownload() {
    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
      outputUrl = null;
    }
    if (downloadBtn) {
      downloadBtn.hidden = true;
      downloadBtn.removeAttribute("href");
    }
    if (result) {
      result.hidden = true;
    }
  }

  function syncSummary() {
    if (!summary) {
      return;
    }
    if (!items.length) {
      summary.textContent = "No images yet";
    } else {
      summary.textContent = T.plural(items.length, "image") + " · " + T.plural(items.length, "page");
    }
    if (emptyState) {
      emptyState.hidden = items.length > 0;
    }
    if (createBtn) {
      createBtn.disabled = busy || items.length === 0;
    }
    if (clearBtn) {
      clearBtn.disabled = busy || items.length === 0;
    }
  }

  /* ---------- Rendering the rows ---------- */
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

  function describe(item) {
    var kind = /png/i.test(item.file.type) || /\.png$/i.test(item.file.name) ? "PNG" : "JPG";
    return item.width + " × " + item.height + " · " + kind + " · " + T.formatBytes(item.file.size);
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
      handle.innerHTML = SVG.grip;

      var index = document.createElement("span");
      index.className = "file-index";
      index.setAttribute("aria-hidden", "true");
      index.textContent = String(i + 1);

      var thumb = document.createElement("img");
      thumb.className = "file-thumb";
      thumb.src = item.url;
      thumb.alt = "";
      thumb.loading = "lazy";

      var meta = document.createElement("span");
      meta.className = "file-meta";
      var name = document.createElement("span");
      name.className = "file-name";
      name.textContent = item.file.name;
      name.title = item.file.name;
      var size = document.createElement("span");
      size.className = "file-size";
      size.textContent = describe(item);
      meta.appendChild(name);
      meta.appendChild(size);

      var actions = document.createElement("span");
      actions.className = "file-actions";
      actions.appendChild(iconButton("up", "Move " + item.file.name + " up", SVG.up, "", i === 0 || busy));
      actions.appendChild(
        iconButton("down", "Move " + item.file.name + " down", SVG.down, "", i === items.length - 1 || busy)
      );
      actions.appendChild(iconButton("remove", "Remove " + item.file.name, SVG.remove, "is-danger", busy));

      li.appendChild(handle);
      li.appendChild(index);
      li.appendChild(thumb);
      li.appendChild(meta);
      li.appendChild(actions);
      listEl.appendChild(li);
    }
    syncSummary();
  }

  /* ---------- Reading images ---------- */
  function readImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var image = new Image();
      image.onload = function () {
        resolve({ url: url, width: image.naturalWidth, height: image.naturalHeight });
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("unreadable"));
      };
      image.src = url;
    });
  }

  async function addFiles(fileList) {
    var files = fileList ? Array.prototype.slice.call(fileList) : [];
    var rejected = [];
    var tooBig = [];
    var added = 0;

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
      if (!isImage(file)) {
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
      try {
        var info = await readImage(file);
        items.push({
          id: "i" + nextId++,
          file: file,
          url: info.url,
          width: info.width,
          height: info.height
        });
        added++;
      } catch (err) {
        rejected.push(file.name || "unnamed image");
      }
    }

    render();

    if (tooBig.length) {
      setError(
        (tooBig.length === 1 ? "This image is too large to add: " : "These images are too large to add: ") +
          tooBig.join(", ") +
          ". Each file must be under 100 MB."
      );
    } else if (rejected.length) {
      setError(
        (rejected.length === 1 ? "This file is not a JPG or PNG: " : "These files are not JPG or PNG: ") +
          rejected.join(", ") +
          ". Add image files only."
      );
    } else if (added) {
      setError("");
    }
    if (added) {
      resetDownload();
    }
  }

  function move(from, to) {
    if (to < 0 || to >= items.length) {
      return;
    }
    var moved = items.splice(from, 1)[0];
    items.splice(to, 0, moved);
    render();
    var row = listEl.querySelector('[data-id="' + moved.id + '"]');
    if (row) {
      var button = row.querySelector('[data-action="' + (to < from ? "up" : "down") + '"]');
      if (button && !button.disabled) {
        button.focus();
      }
    }
  }

  function removeAt(index) {
    var item = items[index];
    if (!item) {
      return;
    }
    URL.revokeObjectURL(item.url);
    items.splice(index, 1);
    resetDownload();
    setError("");
    render();
    if (createBtn) {
      createBtn.focus();
    }
  }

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

  /* ---------- Build the PDF ---------- */
  async function createPdf() {
    if (busy || !items.length) {
      return;
    }
    setError("");
    busy = true;
    syncSummary();
    resetDownload();
    showProgress(true);
    setProgress(4, "Reading your images…");

    var failed = [];

    try {
      var doc = await PDFLib.PDFDocument.create();
      var total = items.length;

      for (var i = 0; i < total; i++) {
        var item = items[i];
        setProgress(8 + Math.round((i / total) * 74), "Adding image " + (i + 1) + " of " + total + "…");
        await nextFrame();

        var bytes = new Uint8Array(await item.file.arrayBuffer());
        var isPng = /png/i.test(item.file.type) || /\.png$/i.test(item.file.name);
        var embedded;
        try {
          embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        } catch (err) {
          failed.push(item.file.name);
          continue;
        }

        /* 96 CSS pixels per inch maps to 72 PDF points per inch. */
        var width = item.width * 0.75;
        var height = item.height * 0.75;
        var scale = Math.min(1, LAYOUT_LIMIT_PT / Math.max(width, height));
        width = Math.max(1, width * scale);
        height = Math.max(1, height * scale);

        var page = doc.addPage([width, height]);
        page.drawImage(embedded, { x: 0, y: 0, width: width, height: height });
      }

      if (failed.length) {
        setError(
          (failed.length === 1 ? "This image could not be embedded: " : "These images could not be embedded: ") +
            failed.join(", ") +
            ". Re-save them as standard JPG or PNG files and try again."
        );
        return;
      }

      setProgress(88, "Building the PDF…");
      var out = await doc.save();
      var blob = new Blob([out], { type: "application/pdf" });
      outputUrl = URL.createObjectURL(blob);

      downloadBtn.href = outputUrl;
      downloadBtn.download = T.fileName("images");
      downloadBtn.hidden = false;
      if (resultTitle) {
        resultTitle.textContent = "Your PDF is ready";
      }
      if (resultMeta) {
        resultMeta.textContent =
          T.plural(doc.getPageCount(), "page") + " from " + T.plural(total, "image") + " · " + T.formatBytes(blob.size);
      }
      setProgress(100, "Done");
      result.hidden = false;
    } catch (err) {
      setError("Something went wrong while building the PDF. Try again with fewer images or reload the page.");
    } finally {
      busy = false;
      showProgress(false);
      syncSummary();
    }
  }

  function clearAll() {
    for (var i = 0; i < items.length; i++) {
      URL.revokeObjectURL(items[i].url);
    }
    items = [];
    setError("");
    resetDownload();
    if (input) {
      input.value = "";
    }
    render();
    if (dropzone) {
      dropzone.focus();
    }
  }

  /* ---------- Wiring ---------- */
  if (input) {
    input.addEventListener("change", function () {
      if (input.files && input.files.length) {
        addFiles(input.files);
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
        addFiles(files);
      }
    });
  }

  window.addEventListener("dragover", function (event) {
    if (event.dataTransfer && event.dataTransfer.types.indexOf("Files") !== -1) {
      event.preventDefault();
    }
  });
  window.addEventListener("drop", function (event) {
    if (dragId) {
      return;
    }
    if (event.target.closest && event.target.closest(".dropzone")) {
      return;
    }
    event.preventDefault();
    var files = event.dataTransfer && event.dataTransfer.files;
    if (files && files.length) {
      addFiles(files);
    }
  });

  if (listEl) {
    listEl.addEventListener("click", function (event) {
      var button = event.target.closest ? event.target.closest("[data-action]") : null;
      if (!button) {
        return;
      }
      var row = button.closest(".file-item");
      if (!row) {
        return;
      }
      var index = -1;
      for (var i = 0; i < items.length; i++) {
        if (items[i].id === row.getAttribute("data-id")) {
          index = i;
          break;
        }
      }
      if (index === -1) {
        return;
      }
      var action = button.getAttribute("data-action");
      if (action === "up") {
        move(index, index - 1);
      } else if (action === "down") {
        move(index, index + 1);
      } else if (action === "remove") {
        removeAt(index);
      }
    });

    listEl.addEventListener("dragstart", function (event) {
      var row = event.target.closest ? event.target.closest(".file-item") : null;
      if (!row || busy) {
        event.preventDefault();
        return;
      }
      dragId = row.getAttribute("data-id");
      row.classList.add("is-dragging");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        try {
          event.dataTransfer.setData("text/plain", dragId);
        } catch (err) {
          /* Some browsers restrict drag data; reordering still works. */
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
      target.classList.add("is-drop-target");
      if (event.clientY > box.top + box.height / 2) {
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
  }

  if (createBtn) {
    createBtn.addEventListener("click", createPdf);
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

  render();
})();
