// Serves the game from disk and opens it in Chromium, with the autoplay rule
// real visitors get. Tests are skipped when Playwright is not installed.
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const IDS = require("../../melodies.js").melodies.map(({ id }) => id);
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

/** Runs in the page before the game does: keeps a list of every sound that is
    started. `unplug` them when a test plays minutes of music in one second. */
function listen(unplug) {
  window.sounds = [];
  for (const { prototype } of [AudioBufferSourceNode, OscillatorNode]) {
    const { start } = prototype;
    prototype.start = function (when = 0, ...rest) {
      const { currentTime, state } = this.context;
      window.sounds.push({ when, currentTime, state, length: this.buffer ? this.buffer.duration : null });
      start.call(this, when, ...rest);
      if (unplug) this.disconnect();
    };
  }
}

/** Runs in the page before the game does: chooses JUST PLAY as soon as there is a
    menu. This is not a visitor's touch, so it must not wake the sound card. */
function passMenu() {
  document.addEventListener("DOMContentLoaded", () => {
    const start = document.getElementById("menu-start");
    if (!start) return;
    const { AudioContext } = window;
    window.AudioContext = undefined;
    start.click();
    window.AudioContext = AudioContext;
  });
}

/** The key going down is the only sound of this length. */
const isKeyDown = (sound) => sound.length !== null && Math.abs(sound.length - 0.045) < 0.001;

/** Behaves like GitHub Pages: the game is in a folder, other sites may load its
    files, and a browser may use a file for ten minutes before asking again. */
const FOLDER = "/tack/";
function serve(root) {
  const server = http.createServer((request, response) => {
    if (server.silent) return; // connected, but nothing ever comes back
    const { pathname } = new URL(request.url, "http://localhost");
    const name = pathname.startsWith(FOLDER) ? decodeURIComponent(pathname.slice(FOLDER.length)) : "not in the folder";
    if (name === "blank") {
      response.writeHead(200, { "content-type": TYPES[".html"] }).end("<!DOCTYPE html><title>blank</title>");
      return;
    }
    const file = path.join(root, name || "index.html");
    fs.readFile(file, (error, body) => {
      if (error || !file.startsWith(root)) {
        response.writeHead(404).end("not found");
        return;
      }
      const etag = `"${crypto.createHash("sha1").update(body).digest("hex")}"`;
      const type = TYPES[path.extname(file)] || "text/plain";
      const unchanged = request.headers["if-none-match"] === etag;
      response.writeHead(unchanged ? 304 : 200, {
        "content-type": type, "cache-control": "max-age=600", "access-control-allow-origin": "*", etag,
      });
      response.end(unchanged ? undefined : body);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function launch(root = ROOT) {
  const server = await serve(root);
  const browser = await playwright.chromium.launch({ args: ["--autoplay-policy=document-user-activation-required"] });
  const url = `http://127.0.0.1:${server.address().port}${FOLDER}`;

  /** A fresh visitor. Page errors and console errors end up in `page.problems`. */
  async function page(options = {}) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      serviceWorkers: "block", // except in the tests about playing offline
      ...options,
    });
    const visit = await context.newPage();
    visit.setDefaultTimeout(3000); // the page is local, so anything slower is missing
    visit.problems = [];
    visit.on("pageerror", (error) => visit.problems.push(String(error)));
    visit.on("console", (message) => message.type() === "error" && visit.problems.push(message.text()));
    return visit;
  }

  return {
    url,
    browser,
    page,
    /**
     * The game. `setup` runs in the page before anything else does. With
     * `clock`, time stands still except when the test calls `page.clock.runFor`.
     * The menu is closed first, without a gesture, unless the test is about it.
     */
    async game({ clock = false, menu = false, setup, address = url, ...options } = {}) {
      const visit = await page(options);
      if (setup) await visit.addInitScript(setup);
      else await visit.addInitScript(listen, clock);
      if (!menu) await visit.addInitScript(passMenu);
      if (clock) await visit.clock.install({ time: 0 });
      await visit.goto(address);
      if (clock) await visit.clock.pauseAt(20000); // later than any page takes to open
      return visit;
    },
    /** A bare page with the sound engine and the tools to measure it. */
    async studio() {
      const visit = await page();
      await visit.goto(`${url}blank`);
      for (const file of ["groove.js", "melodies.js", "audio.js", "tests/browser/studio.js"]) {
        await visit.addScriptTag({ path: path.join(ROOT, file) });
      }
      return visit;
    },
    /** The kind of bad connection that looks fine. */
    stopAnswering() {
      server.silent = true;
    },
    async close() {
      await browser.close();
      server.closeAllConnections();
      server.close();
    },
  };
}

module.exports = { ROOT, IDS, isKeyDown, passMenu, launch, missing: playwright ? false : "Playwright is not installed" };
