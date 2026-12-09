/* MyPDFToolBox — HTML to PDF: paste markup, preview it, save a PDF.
   Sanitising, layout and PDF capture all happen in the browser. */
(function () {
  "use strict";

  var SAMPLE =
    "<h1>Quarterly report</h1>\n" +
    "<p>This PDF was made from pasted HTML, entirely in your browser.</p>\n" +
    "<table>\n" +
    "  <tr><th>Item</th><th>Amount</th></tr>\n" +
    "  <tr><td>Hosting</td><td>€12</td></tr>\n" +
    "  <tr><td>Domain</td><td>€9</td></tr>\n" +
    "</table>";

  function el(id) {
    return document.getElementById(id);
  }

  var input = el("html-input");
  var preview = el("html-preview");
  var status = el("pages-status");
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

  var busy = false;
  var debounceTimer = null;
  var lastUrl = null;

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
    if (progressWrap) {
      progressWrap.hidden = !show;
    }
  }

  function resetResult() {
    if (result) {
      result.hidden = true;
    }
    if (downloadBtn) {
      downloadBtn.hidden = true;
      downloadBtn.removeAttribute("href");
    }
    if (lastUrl) {
      URL.revokeObjectURL(lastUrl);
      lastUrl = null;
    }
  }

  function setStatus(text) {
    if (status) {
      status.textContent = text;
    }
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) {
      return "";
    }
    if (bytes < 1024) {
      return bytes + " B";
    }
    var value = bytes / 1024;
    if (value < 1024) {
      return (value < 10 ? value.toFixed(1) : Math.round(value)) + " KB";
    }
    return (value / 1024).toFixed(1) + " MB";
  }

  /* ---------- Sanitising ---------- */
  /* Anything interactive is dropped before the markup touches the live DOM:
     scripts, frames, objects, SVG scripts, javascript: URLs and on* handlers. */
  var BLOCKED = ["script", "iframe", "frame", "frameset", "object", "embed", "link", "meta", "base"];

  function sanitize(markup) {
    var doc = new DOMParser().parseFromString(markup || "", "text/html");
    var body = doc.body;

    for (var b = 0; b < BLOCKED.length; b++) {
      var nodes = body.querySelectorAll(BLOCKED[b]);
      for (var n = nodes.length - 1; n >= 0; n--) {
        nodes[n].parentNode.removeChild(nodes[n]);
      }
    }
    var nestedScripts = body.querySelectorAll("svg script, svg foreignObject");
    for (var s = nestedScripts.length - 1; s >= 0; s--) {
      nestedScripts[s].parentNode.removeChild(nestedScripts[s]);
    }

    var all = body.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      var attrs = Array.prototype.slice.call(all[i].attributes);
      for (var a = 0; a < attrs.length; a++) {
        var name = attrs[a].name.toLowerCase();
        var value = String(attrs[a].value || "").replace(/\s+/g, "").toLowerCase();
        if (name.indexOf("on") === 0) {
          all[i].removeAttribute(attrs[a].name);
        } else if ((name === "href" || name === "src" || name === "xlink:href") && value.indexOf("javascript:") === 0) {
          all[i].removeAttribute(attrs[a].name);
        }
      }
    }
    return body;
  }

  function renderPreview() {
    if (!preview) {
      return false;
    }
    var source = input.value;
    if (!source.trim()) {
      preview.textContent = "";
      setStatus("Nothing to preview yet.");
      if (summary) {
        summary.textContent = "Empty";
      }
      return false;
    }

    var clean = sanitize(source);
    preview.textContent = "";
    var children = Array.prototype.slice.call(clean.childNodes);
    for (var i = 0; i < children.length; i++) {
      preview.appendChild(document.importNode(children[i], true));
    }

    var blocks = preview.querySelectorAll("h1, h2, h3, h4, p, li, tr");
    setStatus(blocks.length ? blocks.length + " block-level elements in the preview" : "Preview updated");
    if (summary) {
      summary.textContent = "Live preview";
    }
    return true;
  }

  function queuePreview() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      if (busy) {
        return;
      }
      renderPreview();
    }, 180);
  }

  /* ---------- Conversion ---------- */
  /* The capture target is the preview itself, with its height cap lifted and its
     chrome removed. It has to stay on screen while it is captured: html2canvas
     returns an empty (zero-height) canvas for an element parked off-screen. */
  function openForCapture() {
    var saved = preview.getAttribute("style") || "";
    preview.style.maxHeight = "none";
    preview.style.overflow = "visible";
    preview.style.marginTop = "0";
    preview.style.padding = "0";
    preview.style.border = "0";
    preview.style.borderRadius = "0";
    return saved;
  }

  function closeAfterCapture(saved) {
    if (saved) {
      preview.setAttribute("style", saved);
    } else {
      preview.removeAttribute("style");
    }
  }

  function convert() {
    if (busy) {
      return;
    }
    setError("");
    resetResult();

    if (!window.html2pdf) {
      setError("The PDF engine (html2pdf.js) could not be loaded. Check your connection, then reload this page.");
      return;
    }
    if (!input.value.trim()) {
      setError("Paste some HTML first — the box is empty.");
      input.focus();
      return;
    }
    if (!renderPreview()) {
      setError("Paste some HTML first — the box is empty.");
      return;
    }

    busy = true;
    applyBtn.disabled = true;
    showProgress(true);
    setProgress(12, "Laying out the page…");

    var savedStyle = openForCapture();

    html2pdf()
      .set({
        margin: 12,
        image: { type: "jpeg", quality: 0.95 },
        /* Pin the copy to the top of the page: html2canvas keeps the window
           scroll otherwise, and a scrolled page prints as a blank sheet. */
        html2canvas: {
          scale: 2,
          useCORS: true,
          backgroundColor: "#ffffff",
          logging: false,
          scrollX: 0,
          scrollY: 0,
          windowWidth: document.documentElement.clientWidth,
          windowHeight: document.documentElement.clientHeight
        },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"] }
      })
      .from(preview)
      .outputPdf("blob")
      .then(function (blob) {
        setProgress(96, "Finishing the PDF…");
        var url = URL.createObjectURL(blob);
        lastUrl = url;

        downloadBtn.href = url;
        downloadBtn.download = "document.pdf";
        downloadBtn.hidden = false;

        if (resultTitle) {
          resultTitle.textContent = "Your PDF is ready";
        }
        if (resultMeta) {
          resultMeta.textContent = formatBytes(blob.size) + " · A4 · made from the markup in the box";
        }
        result.hidden = false;
        setStatus("PDF built");
        setProgress(100, "Done");
      })
      .catch(function () {
        setError("The PDF could not be built from this markup. Simplify the HTML and try again.");
      })
      .then(function () {
        closeAfterCapture(savedStyle);
        busy = false;
        applyBtn.disabled = false;
        showProgress(false);
      });
  }

  /* ---------- Wiring ---------- */
  if (input) {
    input.addEventListener("input", function () {
      setError("");
      resetResult();
      queuePreview();
    });
    input.value = SAMPLE;
  }

  renderPreview();

  if (applyBtn) {
    applyBtn.addEventListener("click", convert);
  }

  function reset() {
    clearTimeout(debounceTimer);
    input.value = SAMPLE;
    setError("");
    resetResult();
    setStatus("Updating as you type…");
    renderPreview();
    if (input) {
      input.focus();
    }
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", reset);
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      reset();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
})();
