/* TACK-01 offline
 * Keeps a copy of the game in the browser, so it opens without a connection.
 * The network is always asked first, so a new version shows up on the next
 * visit. When the page itself cannot be reached, the rest is not even tried
 * and all of it comes from the copy.
 *
 * Every file the game uses has to be in FILES.
 */
"use strict";

const COPY = "tack";
const PATIENCE = 3000; // ms to wait for a network that does not answer
const FILES = [
  "./",
  "styles.css",
  "groove.js",
  "melodies.js",
  "store.js",
  "audio.js",
  "buddy.js",
  "app.js",
  "manifest.webmanifest",
  "assets/fonts/ibm-plex-mono-500.woff2",
  "assets/fonts/ibm-plex-mono-600.woff2",
  "assets/fonts/space-grotesk-700.woff2",
  "assets/icons/icon.svg",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/maskable-512.png",
  "assets/icons/apple-touch-icon.png",
].map((file) => new URL(file, self.location).href);

let reachable = true; // whether the last page load got through

/** The file a request is for, or undefined when it is none of the game's. */
function fileFor(request) {
  const url = new URL(request.url);
  url.search = url.hash = "";
  url.pathname = url.pathname.replace(/\/index\.html$/, "/");
  return request.method === "GET" ? FILES.find((file) => file === url.href) : undefined;
}

/** Asks the network, not the browser's own cache, which may be minutes old. */
async function ask(request) {
  const patience = new AbortController();
  const timer = setTimeout(() => patience.abort(), PATIENCE);
  try {
    const response = await fetch(request.url, { cache: "no-cache", redirect: request.redirect, signal: patience.signal });
    if (response.status >= 500) throw new Error(`the server says ${response.status}`);
    return response;
  } finally {
    clearTimeout(timer);
  }
}

async function answer(event, file) {
  const copy = await caches.open(COPY);
  const isPage = event.request.mode === "navigate";
  if (isPage || reachable) {
    try {
      const response = await ask(event.request);
      if (isPage) reachable = true;
      if (response.ok) event.waitUntil(copy.put(file, response.clone()));
      return response;
    } catch (_) {
      if (isPage) reachable = false;
    }
  }
  return (await copy.match(file, { ignoreVary: true })) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const file = fileFor(event.request);
  if (file) event.respondWith(answer(event, file));
});

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const copy = await caches.open(COPY);
    await copy.addAll(FILES.map((file) => new Request(file, { cache: "no-cache" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const copy = await caches.open(COPY);
    for (const { url } of await copy.keys()) {
      if (!FILES.includes(url)) await copy.delete(url);
    }
    await self.clients.claim();
  })());
});
