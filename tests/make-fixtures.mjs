/* Regenerates the sample files in tests/fixtures/.
   The outputs are committed, so the test run needs no build step; run this only
   when the fixtures themselves need to change:  node make-fixtures.mjs
   Needs the dev dependencies in this folder (playwright, for the JPEG encoder). */

import crypto from "node:crypto";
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

/* ---------- Realistic files to test the converters ----------
   A report with headings, lists, a table and an image, a workbook with two
   sheets, merged cells and formulas, a scan with no text layer, and a long
   document. These look like the files people really bring to the tools. */
async function realisticDocx() {
  const docx = require("../vendor/docx.umd.js");
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    Table,
    TableRow,
    TableCell,
    WidthType,
    ImageRun,
    AlignmentType
  } = docx;

  const cell = (text, bold) =>
    new TableCell({
      children: [new Paragraph({ children: [new TextRun({ text: text, bold: !!bold })] })]
    });

  const doc = new Document({
    numbering: {
      config: [
        {
          reference: "steps",
          levels: [{ level: 0, format: "decimal", text: "%1.", alignment: AlignmentType.START }]
        }
      ]
    },
    sections: [
      {
        children: [
          new Paragraph({ text: "Annual cost review", heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ text: "Prepared for the board", heading: HeadingLevel.HEADING_2 }),
          new Paragraph(
            "This report lists the running costs of the website. All figures are in euros."
          ),
          new Paragraph({ text: "Running costs", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({ text: "Hosting is paid once a year.", bullet: { level: 0 } }),
          new Paragraph({ text: "Backups come with the hosting fee.", bullet: { level: 0 } }),
          new Paragraph({ text: "Open the invoice folder.", numbering: { reference: "steps", level: 0 } }),
          new Paragraph({ text: "Check the amount.", numbering: { reference: "steps", level: 0 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [cell("Item", true), cell("Amount", true)] }),
              new TableRow({ children: [cell("Hosting"), cell("12")] }),
              new TableRow({ children: [cell("Domain"), cell("9")] })
            ]
          }),
          new Paragraph("The logo is below."),
          new Paragraph({
            children: [
              new ImageRun({
                data: photo,
                transformation: { width: 240, height: 320 },
                type: "png"
              })
            ]
          })
        ]
      }
    ]
  });

  fs.writeFileSync(path.join(OUT, "report.docx"), await Packer.toBuffer(doc));
}

function realisticXlsx() {
  const XLSX = require("../vendor/xlsx.full.min.js");
  const book = XLSX.utils.book_new();

  const costs = XLSX.utils.aoa_to_sheet([
    ["Quarterly costs"],
    ["Item", "Q1", "Q2"],
    ["Hosting", 12, 14],
    ["Domain", 9, 9],
    ["Total"]
  ]);
  /* A formula with its last saved result, the way Excel writes the file. */
  costs.B5 = { t: "n", f: "SUM(B3:B4)", v: 21 };
  costs.C5 = { t: "n", f: "SUM(C3:C4)", v: 23 };
  costs["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }];
  costs["!cols"] = [{ wch: 18 }, { wch: 10 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(book, costs, "Costs");

  const notes = XLSX.utils.aoa_to_sheet([
    ["Notes"],
    ["All figures are in euros."],
    ["Growth", 0.05],
    ["Next year"]
  ]);
  notes.B4 = { t: "n", f: "B5*(1+B3)", v: 22.05 };
  notes["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];
  XLSX.utils.book_append_sheet(book, notes, "Notes");

  fs.writeFileSync(
    path.join(OUT, "workbook.xlsx"),
    XLSX.write(book, { type: "buffer", bookType: "xlsx" })
  );
}

/* A scan: the page is one image and there is no text layer at all. */
async function scannedPdf() {
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(encodePng(800, 1000, photoPixel(800, 1000)));
  for (let n = 1; n <= 2; n++) {
    const page = doc.addPage([612, 792]);
    page.drawImage(image, { x: 0, y: 0, width: 612, height: 792 });
  }
  fs.writeFileSync(path.join(OUT, "scanned.pdf"), await doc.save());
}

/* ---------- A locked PDF and a damaged one ----------
   pdf-lib cannot write encryption, and the tools must answer a locked file
   with a clear message, so the bytes are put together here: one page, one
   content stream, encrypted the way revision 2 files were (RC4, 40-bit key). */
function rc4(key, data) {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    const swap = s[i];
    s[i] = s[j];
    s[j] = swap;
  }
  const out = Buffer.alloc(data.length);
  let a = 0;
  let b = 0;
  for (let n = 0; n < data.length; n++) {
    a = (a + 1) & 255;
    b = (b + s[a]) & 255;
    const swap = s[a];
    s[a] = s[b];
    s[b] = swap;
    out[n] = data[n] ^ s[(s[a] + s[b]) & 255];
  }
  return out;
}

/* The 32-byte password padding from the PDF specification. */
const PASSWORD_PAD = Buffer.from(
  "28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a",
  "hex"
);

function lockedPdf() {
  const md5 = (data) => crypto.createHash("md5").update(data).digest();
  const pad = (password) => Buffer.concat([Buffer.from(password), PASSWORD_PAD]).subarray(0, 32);

  const user = pad("hidden");
  const owner = pad("owner");
  const id = crypto.randomBytes(16);
  const permissions = Buffer.alloc(4);
  permissions.writeInt32LE(-1, 0);

  const ownerKey = md5(owner).subarray(0, 5);
  const O = rc4(ownerKey, user);
  const fileKey = md5(Buffer.concat([user, O, permissions, id])).subarray(0, 5);
  const U = rc4(fileKey, PASSWORD_PAD);

  const content = Buffer.from("BT /F1 24 Tf 72 720 Td (Locked sample) Tj ET");
  /* Object 4 is the content stream, so its number and generation go in. */
  const objectKey = md5(Buffer.concat([fileKey, Buffer.from([4, 0, 0, 0, 0])])).subarray(0, 10);
  const encrypted = rc4(objectKey, content);

  const bodies = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Filter /Standard /V 1 /R 2 /O <" +
      O.toString("hex") +
      "> /U <" +
      U.toString("hex") +
      "> /P -1 >>"
  ];

  const parts = [Buffer.from("%PDF-1.4\n")];
  let length = parts[0].length;
  const offsets = [];

  for (let i = 0; i < bodies.length; i++) {
    offsets.push(length);
    const number = i < 3 ? i + 1 : i + 2; // object 4 is the stream
    const piece =
      i === 3
        ? Buffer.concat([
            Buffer.from("4 0 obj\n<< /Length " + encrypted.length + " >>\nstream\n"),
            encrypted,
            Buffer.from("\nendstream\nendobj\n")
          ])
        : Buffer.from(number + " 0 obj\n" + bodies[i] + "\nendobj\n");
    parts.push(piece);
    length += piece.length;
  }

  const startxref = length;
  let xref = "xref\n0 7\n0000000000 65535 f \n";
  for (const offset of offsets) xref += String(offset).padStart(10, "0") + " 00000 n \n";
  xref +=
    "trailer\n<< /Size 7 /Root 1 0 R /Encrypt 6 0 R /ID [<" +
    id.toString("hex") +
    "> <" +
    id.toString("hex") +
    ">] >>\nstartxref\n" +
    startxref +
    "\n%%EOF\n";
  parts.push(Buffer.from(xref));
  return Buffer.concat(parts);
}

fs.writeFileSync(path.join(OUT, "locked.pdf"), lockedPdf());

/* Header, then nothing a reader can use: no objects and no cross-reference. */
fs.writeFileSync(
  path.join(OUT, "broken.pdf"),
  "%PDF-1.4\n" + "This file says PDF but holds no readable objects.\n".repeat(40)
);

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

await realisticDocx();
realisticXlsx();
await scannedPdf();

const fiftyLabels = [];
for (let n = 1; n <= 50; n++) {
  fiftyLabels.push("Sample D - page " + n + " of 50");
}
await textPdf("fifty-pages.pdf", fiftyLabels);

for (const file of fs.readdirSync(OUT).sort()) {
  const size = fs.statSync(path.join(OUT, file)).size;
  console.log(file.padEnd(20), (size / 1024).toFixed(1) + " KB");
}
