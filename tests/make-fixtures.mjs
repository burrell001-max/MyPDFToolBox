/* Regenerates the sample files in tests/fixtures/.
   The outputs are committed, so the test run needs no build step; run this only
   when the fixtures themselves need to change:  node make-fixtures.mjs
   Needs the dev dependencies in this folder (playwright, for the JPEG encoder). */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts, rgb } = require("../vendor/pdf-lib.min.js");
const { chromium } = require("@playwright/test");

const OUT = path.join(import.meta.dirname, "fixtures");
fs.mkdirSync(OUT, { recursive: true });

/* ---------- A tiny PNG encoder, so the photo fixture has no external tools ---------- */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = ~0;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, pixel) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      raw[row + 1 + x * 3] = r;
      raw[row + 2 + x * 3] = g;
      raw[row + 3 + x * 3] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

/* ---------- Fixtures ---------- */

async function textPdf(file, pageLabels) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of pageLabels) {
    const page = doc.addPage([595, 842]); // A4
    page.drawText("MyPDFToolBox sample document", { x: 64, y: 760, size: 20, font });
    page.drawText(label, { x: 64, y: 720, size: 14, font });
    page.drawRectangle({ x: 64, y: 400, width: 467, height: 220, color: rgb(0.9, 0.92, 1) });
    page.drawText("A distinctive page so a merge or split result can be told apart.", {
      x: 80,
      y: 500,
      size: 11,
      font
    });
  }
  fs.writeFileSync(path.join(OUT, file), await doc.save());
}

function photoPixel(width, height) {
  const cx = width / 2;
  const cy = height / 2;
  return (x, y) => {
    const dx = (x - cx) / width;
    const dy = (y - cy) / height;
    const vignette = 1 - 0.9 * (dx * dx + dy * dy);
    const bands = 14 * Math.sin((x + y) / 90);
    const ripple = 9 * Math.sin(x / 3.1) * Math.sin(y / 3.7);
    return [
      Math.max(0, Math.min(255, Math.round(70 + 150 * vignette + bands + ripple))),
      Math.max(0, Math.min(255, Math.round(110 + 110 * vignette + bands * 0.4 + ripple))),
      Math.max(0, Math.min(255, Math.round(160 + 90 * vignette - bands * 0.6 + ripple)))
    ];
  };
}

/* Small enough to commit: used for the images-to-PDF fixture. */
const PHOTO_WIDTH = 300;
const PHOTO_HEIGHT = 400;
const photo = encodePng(PHOTO_WIDTH, PHOTO_HEIGHT, photoPixel(PHOTO_WIDTH, PHOTO_HEIGHT));
fs.writeFileSync(path.join(OUT, "photo.png"), photo);

async function imagePdf(file, pageCount) {
  const doc = await PDFDocument.create();
  const fonts = await doc.embedFont(StandardFonts.Helvetica);
  /* A page-sized, detail-rich image: deliberately much heavier than the JPEG
     the compress tool renders from it, so the tool has something to shrink. */
  const heavy = encodePng(900, 1150, photoPixel(900, 1150));
  const image = await doc.embedPng(heavy);
  for (let n = 1; n <= pageCount; n++) {
    const page = doc.addPage([612, 792]);
    page.drawImage(image, { x: 0, y: 0, width: 612, height: 792 });
    page.drawText("Compress sample - page " + n, {
      x: 36,
      y: 40,
      size: 12,
      font: fonts,
      color: rgb(1, 1, 1)
    });
  }
  fs.writeFileSync(path.join(OUT, file), await doc.save());
}

/* JPEG has no encoder in Node here, so draw the photo on a canvas and let the
   browser encode it. Two different sizes also prove page-per-image ordering. */
async function jpegs() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const dataUrl = "data:image/png;base64," + photo.toString("base64");
  const encoded = await page.evaluate(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const out = {};
    for (const [name, width, height] of [
      ["photo-a.jpg", 600, 800],
      ["photo-b.jpg", 800, 600]
    ]) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(image, 0, 0, width, height);
      out[name] = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
    }
    return out;
  }, dataUrl);
  await browser.close();
  for (const [name, base64] of Object.entries(encoded)) {
    fs.writeFileSync(path.join(OUT, name), Buffer.from(base64, "base64"));
  }
}

/* A real .docx and .xlsx, written by the same libraries the site vendors. */
async function officeFiles() {
  const docx = require("../vendor/docx.umd.js");
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = docx;
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: "Quarterly report", heading: HeadingLevel.HEADING_1 }),
          new Paragraph({
            children: [
              new TextRun("This document was converted in the browser by MyPDFToolBox."),
              new TextRun({ text: " Nothing is uploaded.", bold: true })
            ]
          }),
          new Paragraph("Hosting costs 12 euros. Domain costs 9 euros.")
        ]
      }
    ]
  });
  fs.writeFileSync(path.join(OUT, "sample.docx"), await Packer.toBuffer(doc));

  const XLSX = require("../vendor/xlsx.full.min.js");
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Item", "Amount"],
    ["Hosting", 12],
    ["Domain", 9],
    ["Total", 21]
  ]);
  XLSX.utils.book_append_sheet(book, sheet, "Costs");
  fs.writeFileSync(path.join(OUT, "sample.xlsx"), XLSX.write(book, { type: "buffer", bookType: "xlsx" }));
}

/* Short markup for the HTML to PDF tool, which takes a textarea, not a file. */
fs.writeFileSync(
  path.join(OUT, "snippet.html"),
  [
    "<h1>Quarterly report</h1>",
    "<p>This PDF was made from pasted HTML.</p>",
    "<table>",
    "  <tr><th>Item</th><th>Amount</th></tr>",
    "  <tr><td>Hosting</td><td>12</td></tr>",
    "  <tr><td>Domain</td><td>9</td></tr>",
    "</table>"
  ].join("\n") + "\n"
);

await textPdf("two-pages.pdf", ["Sample A - page 1 of 2", "Sample A - page 2 of 2"]);
await textPdf("one-page.pdf", ["Sample B - page 1 of 1"]);
await textPdf("three-pages.pdf", [
  "Sample C - page 1 of 3",
  "Sample C - page 2 of 3",
  "Sample C - page 3 of 3"
]);
await imagePdf("image-heavy.pdf", 2);
await jpegs();
await officeFiles();

for (const file of fs.readdirSync(OUT).sort()) {
  const size = fs.statSync(path.join(OUT, file)).size;
  console.log(file.padEnd(20), (size / 1024).toFixed(1) + " KB");
}
