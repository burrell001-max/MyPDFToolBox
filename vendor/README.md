# vendor/ — self-hosted libraries and fonts

These are the exact third-party browser builds the tools load, plus the web font.
They are committed here so no page depends on a public CDN being reachable: every
`<script src>` and every `<link rel="stylesheet">` for a third party points at a file
in this folder, and the pdf.js worker is resolved from here too.

Each file is the unmodified upstream build (minified where upstream ships it that
way). Do not edit them; to upgrade, replace the file with the new version and update
the version in this table and in `README.md`.

| File | Package | Version | Upstream build | Licence |
| --- | --- | --- | --- | --- |
| `pdf-lib.min.js` | [pdf-lib](https://www.npmjs.com/package/pdf-lib) | 1.17.1 | `dist/pdf-lib.min.js` | MIT |
| `pdf.min.js` | [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) | 3.11.174 | `build/pdf.min.js` | Apache-2.0 |
| `pdf.worker.min.js` | [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) | 3.11.174 | `build/pdf.worker.min.js` | Apache-2.0 |
| `jszip.min.js` | [jszip](https://www.npmjs.com/package/jszip) | 3.10.1 | `dist/jszip.min.js` | MIT or GPLv3 |
| `pptxgen.bundle.js` | [pptxgenjs](https://www.npmjs.com/package/pptxgenjs) | 3.12.0 | `dist/pptxgen.bundle.js` | MIT |
| `mammoth.browser.min.js` | [mammoth](https://www.npmjs.com/package/mammoth) | 1.6.0 | `mammoth.browser.min.js` | BSD-2-Clause |
| `html2pdf.bundle.min.js` | [html2pdf.js](https://www.npmjs.com/package/html2pdf.js) | 0.10.1 | `dist/html2pdf.bundle.min.js` | MIT |
| `xlsx.full.min.js` | [xlsx](https://www.npmjs.com/package/xlsx) | 0.18.5 | `dist/xlsx.full.min.js` | Apache-2.0 |
| `jspdf.umd.min.js` | [jspdf](https://www.npmjs.com/package/jspdf) | 2.5.1 | `dist/jspdf.umd.min.js` | MIT |
| `jspdf.plugin.autotable.min.js` | [jspdf-autotable](https://www.npmjs.com/package/jspdf-autotable) | 3.8.2 | `dist/jspdf.plugin.autotable.min.js` | MIT |
| `docx.umd.js` | [docx](https://www.npmjs.com/package/docx) | 8.5.0 | `build/index.umd.js` | MIT |
| `qpdf/qpdf.js`, `qpdf/qpdf.wasm` | [@jspawn/qpdf-wasm](https://www.npmjs.com/package/@jspawn/qpdf-wasm) | 0.0.2 | package root | Apache-2.0 |
| `tesseract/tesseract.min.js` | [tesseract.js](https://www.npmjs.com/package/tesseract.js) | 5.1.1 | `dist/tesseract.min.js` | Apache-2.0 |
| `tesseract/worker.min.js` | [tesseract.js](https://www.npmjs.com/package/tesseract.js) | 5.1.1 | `dist/worker.min.js` | Apache-2.0 |
| `tesseract/tesseract-core-*.wasm(.js)` | [tesseract.js-core](https://www.npmjs.com/package/tesseract.js-core) | 5.1.0 | package root | Apache-2.0 |
| `tesseract/lang/*.traineddata.gz` | [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) | 4.0.0 | `tessdata.projectnaptha.com/4.0.0_fast` | Apache-2.0 |

Licence texts for each package are in `vendor/licenses/`. `jsPDF-AutoTable` ships no
separate licence file; its build carries the MIT notice in its banner.
`html2pdf.bundle.min.js` refers to `html2pdf.bundle.min.js.LICENSE.txt`, which is
included alongside it.

## Fonts

`fonts/inter.css` declares Inter for weights 400–800 and points at the two `.woff2`
files beside it. Those are the latin and latin-ext subsets of the variable font, which
covers all five weights the site uses from two downloads; they are the files
`fonts.gstatic.com` served for `css2?family=Inter:wght@400..800`, committed
unmodified. Pages load the stylesheet instead of Google Fonts, so a visitor's browser
contacts no other domain. Text outside those two subsets falls back to the system
font, as it would have from Google.

| File | Family | Version | Licence |
| --- | --- | --- | --- |
| `fonts/inter.css` | Inter | v21 `@font-face` rules | SIL OFL 1.1 |
| `fonts/inter-latin.woff2` | Inter | v21 (variable, latin) | SIL OFL 1.1 |
| `fonts/inter-latin-ext.woff2` | Inter | v21 (variable, latin-ext) | SIL OFL 1.1 |

The licence text is `licenses/inter.txt`. To update, request the CSS with a current
browser user agent, then download the `/* latin */` and `/* latin-ext */` URLs it
returns into `fonts/`:

```bash
curl -fsSL -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
(KHTML, like Gecko) Chrome/126.0 Safari/537.36" \
  'https://fonts.googleapis.com/css2?family=Inter:wght@400..800&display=swap'
```

Keep the `unicode-range` lines in `fonts/inter.css` in step with the CSS Google
returns; the weight range stays `400 800` as long as the site only uses those weights.

## Replacing a file

```bash
curl -fsSL -o vendor/pdf-lib.min.js \
  https://cdn.jsdelivr.net/npm/pdf-lib@<version>/dist/pdf-lib.min.js
```

Then update the version in the table above and in `README.md`, and open one tool that
uses the library to confirm it still loads. pdf.js needs **both** `pdf.min.js` and
`pdf.worker.min.js` from the same version — a mismatch breaks every page preview.
