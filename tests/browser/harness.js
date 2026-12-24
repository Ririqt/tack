// Serves the game from disk and opens it in Chromium, with the autoplay rule
// real visitors get. Tests are skipped when Playwright is not installed.
"use strict";
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const IDS = ["sunny", "bach", "lofi", "pocket", "elise", "moon", "canon", "bee"];
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

let playwright = null;
try {
  playwright = require("playwright");
} catch (_) {
  // Reported through `missing`.
}

function serve() {
  const server = http.createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (name === "/blank") {
      response.writeHead(200, { "content-type": TYPES[".html"] }).end("<!DOCTYPE html><title>blank</title>");
      return;
    }
    const file = path.join(ROOT, name === "/" ? "index.html" : path.normalize(name));
    fs.readFile(file, (error, body) => {
      if (error || !file.startsWith(ROOT)) response.writeHead(404).end("not found");
      else response.writeHead(200, { "content-type": TYPES[path.extname(file)] || "text/plain" }).end(body);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function launch() {
  const server = await serve();
  const browser = await playwright.chromium.launch({ args: ["--autoplay-policy=document-user-activation-required"] });
  const url = `http://127.0.0.1:${server.address().port}/`;

  /** A fresh visitor. Page errors and console errors end up in `page.problems`. */
  async function page(options = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
    const visit = await context.newPage();
    visit.problems = [];
    visit.on("pageerror", (error) => visit.problems.push(String(error)));
    visit.on("console", (message) => message.type() === "error" && visit.problems.push(message.text()));
    return visit;
  }

  return {
    url,
    browser,
    page,
    /** A bare page with the sound engine and the tools to measure it. */
    async studio() {
      const visit = await page();
      await visit.goto(`${url}blank`);
      for (const file of ["groove.js", "melodies.js", "audio.js", "tests/browser/studio.js"]) {
        await visit.addScriptTag({ path: path.join(ROOT, file) });
      }
      return visit;
    },
    async stopServing() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
    async close() {
      await browser.close();
      server.closeAllConnections();
      server.close();
    },
  };
}

module.exports = { ROOT, IDS, launch, missing: playwright ? false : "Playwright is not installed" };
