// How the device looks at the sizes it ships at, by day and by night.
"use strict";
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { launch, missing, ROOT } = require("./harness.js");
const { melodies } = require("../../melodies.js");

// Computers, tablets and phones, without the space the browser's own bars take.
const SIZES = [
  [1440, 900], [1366, 657], [1280, 600], [768, 1024],
  [412, 915], [390, 664], [375, 553], [360, 560], [320, 568],
  [844, 340], [667, 320], [568, 320],
];
// A laptop zoomed in to 125, 150, 200, 250, 300 and 400%, and a folded phone. Here the page may scroll, but only down.
const ZOOMED = [[1093, 526], [911, 438], [683, 328], [640, 400], [546, 262], [455, 219], [341, 164], [320, 256], [280, 653]];
const KEY = "#space-keycap";
const TOUCH = { isMobile: true, hasTouch: true };
const ofSize = ([width, height]) => ({ viewport: { width, height }, ...(width < 900 ? TOUCH : {}) });

const saved = (progress) => `localStorage.setItem("tack.save", ${JSON.stringify(JSON.stringify(progress))});`;
/** Someone who has played before. Silent, because hundreds of taps a second
    would keep the machine busy mixing them. */
const player = (total) => saved({ total, melody: "pocket", sound: false });
const VETERAN = player(1234567);

let site;

/** Takes the display through everything it can show, and looks at each. */
async function everyMode(page, look) {
  const length = melodies.find(({ id }) => id === "pocket").steps.length;
  // Made inside the page, because real presses wait for the next frame.
  const tapOnce = () => ["keydown", "keyup"].forEach((type) => window.dispatchEvent(new KeyboardEvent(type, { code: "Space" })));
  const tap = async (times) => {
    for (let i = 0; i < times; i++) {
      await page.evaluate(tapOnce);
      await page.clock.runFor(200);
    }
  };
  await look("untouched");
  await page.keyboard.press("p");
  await look("a notice");
  await page.keyboard.press("s");
  await look("the categories");
  await page.keyboard.press("End");
  await look("the end of the categories");
  await page.locator("[data-kind=classical]").evaluate((row) => row.click());
  await look("a category");
  await page.keyboard.press("End");
  await look("the end of a category");
  await page.keyboard.press("Escape");
  await tap(35);
  await look("free, with the whole band");
  await page.keyboard.press("r");
  await look("armed");
  await tap(length);
  await look("recording");
  await page.keyboard.press("Space");
  await look("result");
  await page.clock.runFor(1000);
  await page.keyboard.press("p");
  await page.clock.runFor(8000);
  await look("playing");

  await page.keyboard.press("h");
  await look("the menu");
  await page.locator("#menu-learn").evaluate((button) => button.click());
  for (let step = 1; step <= 8; step++) {
    await look(`lesson ${step}`);
    if (step === 1 || step === 7) await page.clock.runFor(9000); // it plays by itself
    else if (step === 2) await tap(4);
    else if (step === 3) await tap(12);
    else if (step === 4) await page.keyboard.press("r");
    else if (step === 5) await tap(17);
    else if (step === 6) await page.keyboard.press("p");
    if (step < 8) assert.match(await page.locator("#hint").textContent(), new RegExp(`LESSON ${step + 1} `));
  }
}

/** Runs in the page: everything that does not fit right now. */
function misfits({ width, height }) {
  const found = [];
  const page = document.scrollingElement;
  if (page.scrollWidth > width) found.push(`the page is ${page.scrollWidth} wide`);
  if (page.scrollHeight > height) found.push(`the page is ${page.scrollHeight} high`);

  const name = (element) => element.id || element.dataset.melody || element.dataset.kind || element.className;
  // Songs that are scrolled away, or halfway there, are not looked at.
  const away = (element) => {
    const song = element.closest(".songs > .song");
    if (!song) return false;
    const list = song.parentElement.getBoundingClientRect();
    const { top, bottom } = song.getBoundingClientRect();
    return top < list.top - 0.5 || bottom > list.bottom + 0.5;
  };
  for (const button of document.querySelectorAll("button")) {
    if (!button.checkVisibility({ visibilityProperty: true }) || away(button) || button.closest("[inert]")) continue; // or under the lesson
    const box = button.getBoundingClientRect();
    if (box.left < 0 || box.top < 0 || box.right > width || box.bottom > height) found.push(`${name(button)} is off the screen`);
    if (Math.min(box.width, box.height) < 40) found.push(`${name(button)} is ${box.width} by ${box.height}`);
  }

  // Every word stays on the part it is printed on, uncut, and clear of the others.
  const words = [];
  const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { data, parentElement: parent } = walker.currentNode;
    if (!data.trim() || parent.closest(".unseen, noscript, [inert]") || !parent.checkVisibility({ visibilityProperty: true }) || away(parent)) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    const { left, right, top, bottom } = range.getBoundingClientRect();
    const half = 0.4 * parseFloat(getComputedStyle(parent).fontSize); // the letters, not the line
    const box = { left, right, top: (top + bottom) / 2 - half, bottom: (top + bottom) / 2 + half };
    for (let around = parent; around.id !== "lcd" && around !== document.body; around = around.parentElement) {
      if (getComputedStyle(around).overflowX === "visible") continue;
      const edge = around.getBoundingClientRect();
      if (box.right > edge.right + 1 && !parent.matches("#melody-subtitle, .song-about")) found.push(`"${data}" is cut off`);
      if (top < edge.top - 0.5 || bottom > edge.bottom + 0.5) found.push(`"${data}" loses its accents`);
      box.right = Math.min(box.right, edge.right);
    }
    const part = parent.closest("button, .coach, .lcd-screen, .chassis").getBoundingClientRect();
    const room = Math.min(box.left - part.left, part.right - box.right, box.top - part.top, part.bottom - box.bottom);
    if (room < 3) found.push(`"${data}" is ${room.toFixed(1)} from the edge`);
    for (const other of words) {
      const across = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
      const down = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
      if (across > 1 && down > 0) found.push(`"${data}" is on top of "${other.data}"`);
    }
    words.push({ data, box });
  }
  return found;
}

/** Runs in the page: every readable word, its colour, and where it is. */
function wordsShown() {
  const dot = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const words = [];
  const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { data, parentElement: parent } = walker.currentNode;
    if (!data.trim() || parent.closest(".unseen, .ghost, noscript, [inert]") || !parent.checkVisibility({ visibilityProperty: true })) continue;
    const song = parent.closest(".songs > .song");
    const list = song && song.parentElement.getBoundingClientRect();
    if (song && (song.getBoundingClientRect().top < list.top - 0.5 || song.getBoundingClientRect().bottom > list.bottom + 0.5)) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    const { x, y, width, height } = range.getBoundingClientRect();
    const { color, fontSize } = getComputedStyle(parent);
    dot.clearRect(0, 0, 1, 1);
    dot.fillStyle = color;
    dot.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = dot.getImageData(0, 0, 1, 1).data;
    let opacity = alpha / 255;
    for (let around = parent; around; around = around.parentElement) opacity *= getComputedStyle(around).opacity;
    words.push({ word: data, size: parseFloat(fontSize), ink: [red, green, blue], opacity, box: { x, y, width, height } });
  }
  return words;
}

/** Runs in the page: how each word stands out from the picture behind it, and how bright that picture is. */
async function measure({ picture, words }) {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
  const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d", { willReadFrequently: true });
  canvas.drawImage(image, 0, 0);
  const linear = (channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const pixels = ({ x, y, width, height }) => {
    const { data } = canvas.getImageData(Math.floor(x), Math.floor(y), Math.ceil(width), Math.ceil(height));
    return Array.from({ length: data.length / 4 }, (_, i) => [data[4 * i], data[4 * i + 1], data[4 * i + 2]]);
  };
  const contrast = words.map(({ word, size, ink, opacity, box }) => {
    const ratios = pixels(box).map((under) => {
      const seen = ink.map((channel, i) => channel * opacity + under[i] * (1 - opacity));
      const [dark, light] = [luminance(seen), luminance(under)].sort((a, b) => a - b);
      return (light + 0.05) / (dark + 0.05);
    });
    ratios.sort((a, b) => a - b);
    return { word, size, ratio: ratios[Math.floor(ratios.length / 10)] }; // a line close by may touch the box
  });
  canvas.drawImage(image, 0, 0, 40, 40); // small enough to average quickly
  const all = pixels({ x: 0, y: 0, width: 40, height: 40 }).map(luminance);
  return { contrast, brightness: all.reduce((a, b) => a + b, 0) / all.length };
}

// Each test has a page to itself, so a few can run at once.
describe("the look", { skip: missing, concurrency: 4 }, () => {
  before(async () => {
    site = await launch();
  });
  after(() => site.close());

  for (const [kind, sizes, options] of [
    ["computers", SIZES.filter(([width]) => width >= 900), {}],
    ["phones and tablets", SIZES.filter(([width]) => width < 900), TOUCH],
    ["zoomed-in pages and a folded phone", ZOOMED, {}],
  ]) {
    const fits = sizes === ZOOMED ? "everything can be scrolled to" : "the key and record are on screen without scrolling";
    test(`on ${kind}, ${fits}, nothing overflows sideways, `
      + "buttons are at least 40px high, and the key stays put", { timeout: 60000 }, async () => {
      const setup = sizes === ZOOMED ? player(12345) : VETERAN;
      const page = await site.game({ clock: true, setup, reducedMotion: "reduce", ...options });
      const found = [];
      const home = {};
      const tryOn = async (state) => {
        for (const [width, height] of sizes) {
          const size = `${width}x${height}`;
          await page.setViewportSize({ width, height });
          const faults = await page.evaluate(misfits, { width, height: sizes === ZOOMED ? Infinity : height });
          found.push(...faults.map((fault) => `${size}, ${state}: ${fault}`));
          const well = JSON.stringify(await page.locator(".key-well").boundingBox());
          home[size] = home[size] || well;
          if (well !== home[size]) found.push(`${size}, ${state}: the key has moved`);
        }
      };
      for (const { id } of [...melodies, { id: "pocket" }]) {
        await page.evaluate((melody) => document.querySelector(`[data-melody=${melody}]`).click(), id);
        await tryOn(id);
      }
      await everyMode(page, tryOn);
      assert.deepEqual(found, []);
      await page.context().close();
    });
  }

  for (const [colorScheme, about] of [["light", "day"], ["dark", "night"]]) {
    for (const size of [[1280, 800], [390, 664]]) {
      test(`by ${about} at ${size.join("x")}, every text is 11px or more and 4.5:1 or more`, { timeout: 60000 }, async () => {
        const page = await site.game({ clock: true, setup: VETERAN, colorScheme, reducedMotion: "reduce", ...ofSize(size) });
        await everyMode(page, async (mode) => {
          const words = await page.evaluate(wordsShown);
          assert.ok(words.length > 10, `only ${words.length} words`);
          const veil = await page.addStyleTag({ content: "main * { color: transparent !important }" });
          const picture = (await page.screenshot()).toString("base64");
          await veil.evaluate((element) => element.remove());
          const { contrast, brightness } = await page.evaluate(measure, { picture, words });
          const poor = contrast.filter(({ size: px, ratio }) => px < 11 || ratio < 4.5);
          assert.deepEqual(poor.map(({ word, size: px, ratio }) => `${word}: ${px}px ${ratio.toFixed(2)}`), [], mode);
          if (about === "day") assert.ok(brightness > 0.5, `${brightness}`);
          else assert.ok(brightness < 0.15, `${brightness} is too bright for a dark room`);
        });
        await page.context().close();
      });
    }
  }

  test("the device stays the same with fifty songs, and the last one is in reach", { timeout: 60000 }, async () => {
    for (const size of [[1280, 800], [390, 664], [667, 320]]) {
      const page = await site.page({ ...ofSize(size), reducedMotion: "reduce" });
      const shape = async () => JSON.stringify([
        await page.locator(".chassis").boundingBox(), await page.locator("#lcd").boundingBox(), await page.locator(KEY).boundingBox(),
      ]);
      await page.goto(site.url);
      const before = await shape();
      await page.route("**/melodies.js", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: `${await response.text()}
          for (let i = Tack.melodies.length + 1; i <= 50; i++) Tack.melodies.push({ ...Tack.melodies[0], id: "more" + i, code: String(i) });` });
      });
      await page.goto(site.url);
      await page.locator("#btn-songs").click();
      assert.equal(await page.locator("#songs [data-melody]").count(), 50);
      assert.equal(await shape(), before, size.join("x"));
      await page.locator("[data-kind=kids]").click(); // the last one, so this scrolls
      await page.locator("#btn-back").click();
      await page.locator("[data-kind=chill]").click();
      await page.locator("[data-melody=more50]").click();
      assert.match(await page.locator("#melody-readout").textContent(), /^50/);
      await page.context().close();
    }
  });

  test("button labels use Space Grotesk, which comes with the game", { timeout: 60000 }, async () => {
    for (const address of [site.url, pathToFileURL(path.join(ROOT, "index.html")).href]) {
      const page = await site.page();
      const elsewhere = [];
      page.on("request", (request) => {
        if (!request.url().startsWith(address.replace("index.html", "")) && !request.url().startsWith("data:")) elsewhere.push(request.url());
      });
      await page.goto(address);
      const faces = await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].map(({ family, weight, status }) => `${family} ${weight} ${status}`.replaceAll('"', ""));
      });
      assert.deepEqual(faces.sort(), ["IBM Plex Mono 500 loaded", "IBM Plex Mono 600 loaded", "Space Grotesk 700 loaded"]);
      assert.deepEqual(elsewhere, []);

      // What the letters are really drawn with, whatever the stylesheet asks for.
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      const { nodeIds } = await devtools.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: ".switch-name" });
      assert.equal(nodeIds.length, 6);
      for (const nodeId of nodeIds) {
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        assert.equal(fonts.length, 1);
        assert.match(fonts[0].familyName, /^Space Grotesk/);
        assert.equal(fonts[0].isCustomFont, true, "the one in assets/fonts");
      }
      // With developer tools attached, Chromium mentions that a file on a disk cannot be installed as an app.
      assert.deepEqual(page.problems.filter((problem) => !/file:.*manifest\.webmanifest/.test(problem)), []);
      await page.context().close();
    }
  });

  test("phones are not told to press keys", { timeout: 60000 }, async () => {
    const words = async (options) => {
      const page = await site.game(options);
      const shown = await page.locator("main").innerText();
      const shortcuts = await page.locator(".shortcut").evaluateAll((all) => all.filter((letter) => letter.checkVisibility()).length);
      await page.context().close();
      return { shown, shortcuts };
    };
    const computer = await words({});
    assert.match(computer.shown, /SPACE/);
    assert.equal(computer.shortcuts, 6);
    for (const size of [[390, 664], [844, 340]]) {
      const phone = await words(ofSize(size));
      assert.match(phone.shown, /TACK/);
      assert.doesNotMatch(phone.shown, /SPACE|KEY|CLICK|PRESS/i);
      assert.equal(phone.shortcuts, 0);
    }
  });

  test("reduced motion removes movement other than the key", { timeout: 60000 }, async () => {
    const page = await site.game({ clock: true, setup: VETERAN, reducedMotion: "reduce" });
    await everyMode(page, async (mode) => {
      const moving = await page.evaluate(() => {
        const moves = ({ animationName, transitionDuration }) =>
          animationName !== "none" || transitionDuration.split(",").some((time) => parseFloat(time) > 0);
        document.querySelector("#power-led").classList.add("is-lit");
        const found = [...document.querySelectorAll("main *:not(.key-well *)")]
          .filter((element) => ["", "::before", "::after"].some((part) => moves(getComputedStyle(element, part))))
          .map((element) => element.id || element.className);
        if (getComputedStyle(document.querySelector("#power-led")).transform !== "none") found.push("the light");
        return found;
      });
      assert.deepEqual(moving, [], mode);
    });
    await page.context().close();
  });
});
