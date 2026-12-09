# MyPDFToolBox

A free, static PDF toolbox that runs entirely in the browser. Files are opened with
the [File API](https://developer.mozilla.org/docs/Web/API/File), rewritten in memory
with [pdf-lib](https://pdf-lib.js.org/), previewed with
[pdf.js](https://mozilla.github.io/pdf.js/), and saved with a blob download. Nothing
is uploaded, and there is no backend to upload to.

Built for GitHub Pages: plain HTML, one stylesheet, and small vanilla-JS files.

## What works today

| Tool | Page | What it does |
| --- | --- | --- |
| Merge PDF | `merge-pdf.html` | Drag files in, reorder, merge, download |
| Split PDF | `split-pdf.html` | Extract a page range, or save every page as its own file |
| Rotate PDF | `rotate-pdf.html` | Rotate single pages or the whole document, saved into the PDF |
| Delete Pages | `delete-pages.html` | Mark pages in a visual grid and remove them |
| Organize PDF | `organize-pdf.html` | Drag page thumbnails into a new order and save the rebuilt file |
| Page Numbers | `page-numbers.html` | Number every page, with position, start number and font size |
| Watermark | `watermark.html` | Stamp text across every page, with position and opacity |
| JPG to PDF | `jpg-to-pdf.html` | Turn JPG/PNG images into one PDF, one page per image |
| PDF to JPG | `pdf-to-jpg.html` | Render each page as a JPEG and download them as a ZIP |
| Crop PDF | `crop-pdf.html` | Trim margins from each edge, with a live crop preview |
| Compress PDF | `compress-pdf.html` | Re-renders pages as JPEG, and only offers the file when it is smaller |
| PDF to PowerPoint | `pdf-to-powerpoint.html` | One slide per page, each slide a rendered page image |
| Word to PDF | `word-to-pdf.html` | .docx text and headings to PDF, via mammoth + html2pdf |
| Excel to PDF | `excel-to-pdf.html` | One printed table per sheet, from .xlsx or .csv |
| PDF to Word | `pdf-to-word.html` | Text layer to an editable .docx, with guessed headings |
| HTML to PDF | `html-to-pdf.html` | Paste markup, preview it, save the rendered page as PDF |
| Sign PDF | `sign-pdf.html` | Draw, type or upload a signature, drag it onto any page |
| Edit PDF | `edit-pdf.html` | Text, pictures, boxes, highlights and pen strokes, moved and resized before saving |
| Protect PDF | `protect-pdf.html` | AES-256 open password, written by qpdf in WebAssembly |
| Unlock PDF | `unlock-pdf.html` | Remove a password you know; a wrong one gets a clear message |
| Redact PDF | `redact-pdf.html` | Boxes burned into a page image, so the covered text is gone |
| OCR PDF | `ocr-pdf.html` | Invisible text layer from Tesseract, six languages, cancel button |
| Repair PDF | `repair-pdf.html` | Rewrite the index, then redraw pages if the file still will not open |

All twenty-three tools on the home page work and are clickable; no card is marked
*Coming soon*. Sign PDF says on the page that its signature is visual, not a
certified digital signature. Protect, Unlock and Repair download a 1.3 MB qpdf
WebAssembly build the first time they run. Compress PDF is deliberately candid in its UI: it redraws each page as a
JPEG (so text stops being selectable) and skips the download when the result would be
bigger than the original. PDF to JPG packs its JPEGs into a ZIP with **JSZip** from
`vendor/`, storing the entries instead of deflating them (they are already JPEG).

The five conversion tools carry a **Basic** badge and a one-line limits note under
their title, because each approximates something a desktop suite does exactly:
slides are page images, Word and HTML output is rasterised, spreadsheets lose merged
cells and colours, and PDF to Word only ever sees the text layer.

The Convert PDF menu holds the seven working conversions in two columns. Every
format that is not built yet is parked as a comment in `js/nav.js`: PowerPoint to
PDF, PDF to Excel and PDF to PDF/A in `CONVERT`; Repair PDF, OCR PDF and Edit PDF in
`ALL_TOOLS`; and the whole Security group (Protect, Unlock, Sign, Redact). None of
them has a home-page card or a sitemap entry, and the menu draws one column per
group, so a parked group leaves no gap. Uncommenting a line, or the Security block,
brings the item back.

## Pages

| File | Purpose |
| --- | --- |
| `index.html` | Hero, intro paragraph, category filters, 16-tool grid, Why section |
| `merge-pdf.html` | Merge tool, then the written section |
| `split-pdf.html` | Split tool (same layout) |
| `rotate-pdf.html` | Rotate tool (same layout) |
| `delete-pages.html` | Delete pages tool (same layout) |
| `organize-pdf.html` | Organize tool: drag-to-reorder thumbnails (same layout) |
| `page-numbers.html` | Page numbers tool (same layout) |
| `watermark.html` | Watermark tool (same layout) |
| `jpg-to-pdf.html` | Images to PDF, with the Merge-style file list |
| `pdf-to-jpg.html` | PDF to JPG, single files plus a ZIP |
| `crop-pdf.html` | Crop tool with live crop frames |
| `compress-pdf.html` | Compress tool: re-renders pages, refuses bigger output |
| `pdf-to-powerpoint.html` | One slide per page, via PptxGenJS |
| `word-to-pdf.html` | .docx to PDF, via mammoth + html2pdf |
| `excel-to-pdf.html` | Sheets to PDF tables, via SheetJS + jsPDF-AutoTable |
| `pdf-to-word.html` | PDF text to .docx, via the docx library |
| `html-to-pdf.html` | Pasted HTML, previewed and printed to PDF |

Every tool page ends with a written section below the tool: a short intro, "How to
use it", "Why use this tool", five questions, and a privacy note. The text is
written for that one tool, in `section.tool-info` with the classes `tool-intro`,
`info-columns`, `info-steps`, `faq` and `privacy-note`; the styles are in
`css/styles.css`. Keep it that way when a tool changes: the answer must match what
the tool really does. There are no advertising boxes on any page — the layout is
the tool, then the reading.
| `about.html` | How it works, FAQ, promise |
| `contact.html` | How to report a bug or request a tool |
| `privacy.html` | Privacy policy and file-handling details |
| `terms.html` | Terms of use |
| `404.html` | Not-found page for GitHub Pages |
| `sitemap.xml` | All indexable pages, for search engines |
| `robots.txt` | Crawl rules and a pointer to the sitemap |

## Structure

```
mypdftoolbox/
├── index.html
├── merge-pdf.html
├── split-pdf.html
├── rotate-pdf.html
├── delete-pages.html
├── organize-pdf.html
├── page-numbers.html
├── watermark.html
├── jpg-to-pdf.html
├── pdf-to-jpg.html
├── crop-pdf.html
├── compress-pdf.html
├── pdf-to-powerpoint.html
├── word-to-pdf.html
├── excel-to-pdf.html
├── pdf-to-word.html
├── html-to-pdf.html
├── about.html
├── contact.html
├── privacy.html
├── terms.html
├── 404.html
├── sitemap.xml
├── robots.txt
├── css/
│   └── styles.css            # tokens, light + dark theme, components
├── js/
│   ├── app.js                # theme toggle, tool filtering
│   ├── nav.js                # navbar dropdowns, keyboard support, mobile menu
│   ├── merge-pdf.js          # upload, reorder, merge, progress, download
│   ├── pdf-tools-common.js   # range parsing, pdf.js loading, page rendering
│   ├── split-pdf.js          # split modes and results
│   ├── rotate-pdf.js         # per-page rotation state and output
│   ├── delete-pages.js       # page marking and removal
│   ├── organize-pdf.js       # drag-and-drop page reordering
│   ├── page-numbers.js       # position, start number and font size
│   ├── watermark.js          # text, position and opacity
│   ├── jpg-to-pdf.js         # image rows, reorder, one page per image
│   ├── pdf-to-jpg.js         # page rendering, JPEG encoding, JSZip packaging
│   ├── crop-pdf.js           # margin trimming with rotation-aware boxes
│   ├── compress-pdf.js       # page re-rendering and the size comparison
│   ├── pdf-to-powerpoint.js  # page images into PptxGenJS slides
│   ├── word-to-pdf.js        # mammoth HTML preview, then html2pdf
│   ├── excel-to-pdf.js       # SheetJS rows into jsPDF-AutoTable tables
│   ├── pdf-to-word.js        # pdf.js text lines into docx paragraphs
│   └── html-to-pdf.js        # sanitised paste preview, then html2pdf
├── vendor/                   # the libraries and fonts below, self-hosted
│   ├── pdf-lib.min.js
│   ├── pdf.min.js            # + pdf.worker.min.js
│   ├── fonts/                # inter.css and the two woff2 files
│   └── …                     # one file per library, plus licences/
├── tools/
│   └── set-site-url.mjs      # rewrites the canonical, og:url and sitemap URLs
├── tests/                    # cross-browser test suite, not part of the site
│   ├── flows-a.spec.mjs      # rotate, delete, organize, page numbers, watermark
│   ├── flows-b.spec.mjs      # merge, split, crop, compress, PDF to JPG
│   ├── flows-c.spec.mjs      # the six conversions
│   ├── tools.spec.mjs        # all 16 tool pages load and initialise
│   ├── smoke.spec.mjs        # the first four end-to-end flows
│   ├── helpers.mjs           # error watcher, blob reader, PDF and ZIP checks
│   ├── serve.mjs             # static server the tests run against
│   ├── make-fixtures.mjs     # rebuilds the committed sample files
│   └── fixtures/             # sample PDFs, JPGs, .docx, .xlsx and markup
├── assets/
│   └── favicon.svg           # original open-box mark
└── README.md
```

## Run locally

Any static file server works. From this folder:

```bash
python -m http.server 8080
# or
npx serve .
```

Then open <http://localhost:8080>. Opening the pages straight from disk mostly works,
but page previews are more reliable over HTTP — and it is closer to GitHub Pages.

## Tests

`tests/` holds a Playwright suite that runs everything in Chromium, Firefox and
WebKit, in three parts:

- **`flows-a.spec.mjs`, `flows-b.spec.mjs`, `flows-c.spec.mjs`** run all twenty-three
  tools with a committed sample file: upload it, set the options, click the tool's
  own button, then read the produced bytes back out of the browser and check them.
  PDFs are parsed with pdf-lib (page count, page boxes, rotation), JPEGs are
  checked for their signature, and the .pptx/.docx conversions are opened as ZIPs
  to confirm their parts and slide count. The page tools' PDFs are also read with
  the site's pdf.js build, so the text of each page shows the real result: the
  order after organize and delete, and the watermark and page numbers on every
  page.
- **`tools.spec.mjs`** opens all twenty-three tool pages and checks each one
  initialises: the page answers 200, its heading renders, the shared nav ran,
  every PDF/conversion engine that page needs has parsed with its worker
  configured, and pressing Enter on the dropzone opens the file picker — which is
  only possible if that tool's own script is attached. HTML to PDF has no
  dropzone, so it is checked for its live preview of the sample markup instead.
- **`limits.spec.mjs`** covers the file size guard and unreadable PDFs: the
  101 MB refusal on every tool that takes a file, a 26 MB PDF that warns and
  still works, no warning on a small file, and the message for a damaged and a
  locked PDF (`broken.pdf`, `locked.pdf`).
- **`real-files.spec.mjs`** runs the converters on files that look like real
  work: `report.docx` (headings, bullets, a numbered list, a table and an
  image), `workbook.xlsx` (two sheets, merged cells, formulas), `scanned.pdf`
  (a picture with no text layer) and `fifty-pages.pdf`. It checks the content,
  not only the file type: the Word print must hold ink even when the page is
  scrolled, the spreadsheet's formula results must appear as numbers, a scan
  must be refused with a message instead of an empty .docx, and fifty pages must
  survive as fifty pages, slides, pictures or stamped pages.

```bash
cd tests
npm install              # once; add the browser engines with: npx playwright install
npm test                 # all three engines, 162 tests
npm run test:firefox     # or test:chromium / test:webkit for one engine
```

The sample files in `tests/fixtures/` are committed, so a run needs no network
and no build step: `three-pages.pdf`, `two-pages.pdf`, `one-page.pdf`,
`image-heavy.pdf`, `photo.png`, `photo-a.jpg`, `photo-b.jpg`, `sample.docx`,
`sample.xlsx`, `report.docx`, `workbook.xlsx`, `scanned.pdf`, `fifty-pages.pdf`,
`locked.pdf` (really encrypted, revision 2), `broken.pdf` and `snippet.html`. `node make-fixtures.mjs` rebuilds them (it
needs the dev dependencies, because the browser encodes the JPEGs). The suite
serves the site itself with `tests/serve.mjs` on port 4173 (`SMOKE_PORT`
overrides it), and `node_modules/` is ignored by git.

What it does not cover: Office files with columns, text boxes or tracked changes,
files above the 100 MB limit, phones, or Safari on macOS — WebKit here is Playwright's build
of the engine, not the Safari app.

## Deploy to GitHub Pages

This folder is self-contained and has no build step:

1. Push the repository.
2. In **Settings → Pages**, pick the branch and the repository root (where `index.html`
   lives), so the site is served from `/`.
3. The domain in `CNAME` is the address GitHub Pages serves, and it sets the custom
   domain in the repository settings at the same time.

The site is published at <https://YOUR-REAL-DOMAIN.com/> from `main` / root. The root of
the domain serves `index.html`, and every language is a folder below it, such as
<https://YOUR-REAL-DOMAIN.com/es/>.

### DNS records for the domain

At the registrar, point the apex domain at GitHub Pages and the `www` host at the
repository:

| Type | Name | Value |
| --- | --- | --- |
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `burrell001-max.github.io` |

After the records resolve, set **Settings → Pages → Custom domain** to
`YOUR-REAL-DOMAIN.com` and tick **Enforce HTTPS**. The old github.io address is
redirected: GitHub redirects the whole site, and `js/nav.js` also sends a page
that is still served from `github.io` to its canonical address.

### Changing the public URL

The domain lives in `CNAME` at the repository root. `tools/i18n-build.mjs`,
`tools/site-audit.mjs` and the tests read it from there. The canonical, `og:url`,
`og:image`, `twitter:url`, `twitter:image`, JSON-LD `url`, sitemap `<loc>` values
and the `Sitemap:` line in `robots.txt` are written from `SITE_URL` at the top of
`tools/set-site-url.mjs`. To change the address:

1. Put the bare domain in `CNAME`.
2. Set the same address in `SITE_URL`.
3. Run `node tools/set-site-url.mjs`, then `node tools/i18n-build.mjs`.

`node tools/set-site-url.mjs https://your-domain.com/` shows a value without
editing the file. Nothing else in the site holds an absolute site URL.

## Third-party code

Every library and the web font are committed under `vendor/`, so the tools work
without reaching a public CDN and nothing about them changes if jsDelivr has an
outage or a network blocks it. Tool pages load only what they need from that folder:

- `vendor/pdf-lib.min.js` — pdf-lib 1.17.1, reads and writes the PDFs.
- `vendor/pdf.min.js` — pdfjs-dist 3.11.174, draws the page previews on a canvas.
  Its worker is the matching `vendor/pdf.worker.min.js`; the shared helper sets
  `workerSrc` to that file, resolved from its own script URL.
- `vendor/jszip.min.js`, `pptxgen.bundle.js`, `mammoth.browser.min.js`,
  `html2pdf.bundle.min.js`, `xlsx.full.min.js`, `jspdf.umd.min.js`,
  `jspdf.plugin.autotable.min.js`, `docx.umd.js` — the conversion tools.
- `vendor/fonts/inter.css` and the two `.woff2` files beside it — Inter, the page
  font, in weights 400 to 800. Every page links that stylesheet, so no visitor
  contacts Google Fonts.

Pinned versions, upstream paths and licences are listed in `vendor/README.md`. The
pages that need a library show a clear error if it cannot load, rather than failing
silently.

## How the tools work

- **Merge** — `copyPages` from each source into one output document, in list order.
- **Split** — parses ranges like `1-3, 5`, then copies either the selected pages into
  one document or each page into its own document. "Split every page" exposes a
  download link per file and a "Download all" button; browsers may ask permission
  before saving several files in a row.
- **Rotate** — keeps a rotation offset per page, previews it with pdf.js, then writes
  the offset into each page's `/Rotate` entry with pdf-lib.
- **Delete** — copies every page except the marked ones. Deleting all pages is
  blocked with an explanation.

Page previews are rendered at about 150 px wide, one page at a time, with a status
line above the grid. Very long documents take a moment to draw.

## Navigation

The navbar is built once in `js/nav.js` and enhanced in place: the existing links keep
working without JavaScript, and the script turns the old "All PDF Tools" link into the
*Convert PDF* and *All PDF Tools* dropdowns. Tools that are not built yet render as
badges with no link. Below 900 px the same markup becomes a hamburger menu with
tap-to-expand sections.

## Editing the design

All colours, radii and shadows live in the `:root` and
`html[data-theme="dark"]` blocks at the top of `css/styles.css`. The theme choice is
stored in `localStorage` under `mypdftoolbox-theme`, and defaults to the visitor's
`prefers-color-scheme`.

## Adding a tool

1. Add an `<li data-category="…">` card in `index.html` with an inline SVG icon,
   title and one-line description. Wrap the card in an `<a href="…">` to make it live.
2. Create the tool page next to `split-pdf.html` and reuse the header, footer and
   `.tool-shell` layout.
3. Include `vendor/pdf-lib.min.js`, `vendor/pdf.min.js`, `js/pdf-tools-common.js` and
   the tool's own script, in that order.
4. Keep all file handling client-side — the site has no server to fall back on.

## Notes and limits

- Memory, not a server quota, is the limit. `js/pdf-tools-common.js` sets two
  sizes for every tool that takes a file: files over 25 MB still run but show a
  warning, and files over 100 MB are refused before they are read, with a
  message that says to split the file. The pasted-HTML tool has no upload, so it
  has no limit.
- A damaged or password-protected PDF gets a specific message instead of a silent
  failure. A locked PDF must be unlocked first; pdf-lib cannot rewrite one.
- Word to PDF and HTML to PDF print the page as one picture per page, the way a
  browser print does. The layout, table borders, lists and images survive, but the
  text in the result cannot be selected or searched. Use PDF to Word for the other
  direction.
- A scanned PDF has no text layer, so PDF to Word says so and produces nothing.
  PDF to PowerPoint and PDF to JPG still work: they copy the page pictures.
- Extracted and merged files are new documents: bookmarks, forms and attachments from
  the source are not carried across, and digital signatures are invalidated.
- No analytics, no cookies, no accounts.
