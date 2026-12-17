/* Static file server for the smoke tests, serving the site from the repo root.
   It mirrors GitHub Pages closely enough for these pages: plain files, relative
   links, correct MIME types, and no directory listings. */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
/* SMOKE_PORT, not PORT: other tools in a workspace often export PORT already. */
const PORT = Number(process.env.SMOKE_PORT || 4173);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".wasm": "application/wasm",
  ".gz": "application/gzip"
};

/* Tests run without third-party ad or analytics scripts. The live pages load
   AdSense, Adsterra, Google Tag Manager and GoatCounter; remove those external
   script tags while serving so a blocked ad network cannot fail a tool test.
   Local scripts and the files on disk stay unchanged. */
const EXTERNAL_SCRIPT =
  /<script\b[^>]*\bsrc=["'](?:https?:)?\/\/[^"']+["'][^>]*>\s*<\/script>/gi;

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  if (pathname.endsWith("/")) pathname += "index.html";

  const file = path.resolve(ROOT, "." + pathname);
  if (!file.startsWith(ROOT + path.sep)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const body = type.startsWith("text/html")
      ? Buffer.from(data.toString("utf8").replace(EXTERNAL_SCRIPT, ""), "utf8")
      : data;
    response.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": "no-store"
    });
    response.end(body);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("Serving " + ROOT + " at http://127.0.0.1:" + PORT + "/");
});
