// Playing without a network, and putting the game on a home screen.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { launch, missing, ROOT, IDS } = require("./harness.js");

const count = async (page) => Number(await page.locator("#readout").textContent());
const about = (page) => page.locator("#menu-about").textContent();

/** Opens the game and waits until the browser has its copy. */
async function firstVisit(site) {
  const page = await site.page({ serviceWorkers: "allow" });
  await page.goto(site.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  return page;
}

async function playable(page) {
  await page.locator("#menu-start").click();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Space");
  assert.equal(await count(page), 3);
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].map(({ status }) => status);
  });
  assert.deepEqual(fonts, ["loaded", "loaded", "loaded"]);
  assert.equal(await page.locator("[data-melody]").count(), IDS.length);
  assert.notEqual(await page.locator(".chassis").evaluate((element) => getComputedStyle(element).borderRadius), "0px");
  assert.deepEqual(page.problems, []);
}

// Each test has a browser and a server of its own, because it breaks them.
describe("offline", { skip: missing, concurrency: 4 }, () => {
  const visiting = (name, body, prepare = () => ROOT) => test(name, { timeout: 60000 }, async () => {
    const root = prepare();
    const site = await launch(root);
    try {
      await body(site, root);
    } finally {
      await site.close();
    }
  });

  visiting("a second visit works with the network off, fonts included", async (site) => {
    const page = await firstVisit(site);
    await page.context().setOffline(true);
    for (const address of ["", "index.html", "?from=a-friend"]) {
      await page.goto(site.url + address);
      await playable(page);
    }
  });

  const copyOfTheGame = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "tack-"));
    for (const name of fs.readdirSync(ROOT)) {
      if (/\.(html|css|js|webmanifest)$|^assets$/.test(name)) fs.cpSync(path.join(ROOT, name), path.join(root, name), { recursive: true });
    }
    return root;
  };
  visiting("a changed file shows up on the next visit", async (site, root) => {
    try {
      const page = await firstVisit(site);
      assert.match(await about(page), /TINY BAND/);
      const change = (name, from, to) => {
        const file = path.join(root, name);
        const before = fs.readFileSync(file, "utf8");
        assert.ok(before.includes(from));
        fs.writeFileSync(file, before.replace(from, to));
      };
      change("index.html", "A TINY BAND", "A NEW VERSION");
      change("app.js", '"TACKS"', '"TOCKS"');
      for (const offline of [false, true]) {
        await page.context().setOffline(offline);
        await page.goto(site.url);
        assert.match(await about(page), /A NEW VERSION/);
        assert.equal(await page.locator("#readout-label").textContent(), "TOCKS");
        await playable(page);
      }
    } finally {
      fs.rmSync(root, { recursive: true });
    }
  }, copyOfTheGame);

  visiting("a network that never answers does not keep the game waiting", async (site) => {
    const page = await firstVisit(site);
    site.stopAnswering();
    const start = performance.now();
    await page.goto(site.url, { timeout: 10000 });
    assert.ok(performance.now() - start < 5000, "every file waited its turn");
    await playable(page);
  });

  visiting("every file the worker lists exists, and it lists every file the game uses", async (site) => {
    const visitor = await site.page({ serviceWorkers: "allow" });
    const used = new Set();
    visitor.on("request", (request) => used.add(request.url()));
    await visitor.goto(site.url);
    await visitor.waitForFunction(() => navigator.serviceWorker.controller !== null);
    const { kept, linked, other } = await visitor.evaluate(async () => {
      const copy = await caches.open("tack");
      const { href } = document.querySelector("link[rel=manifest]");
      const { icons } = await (await fetch(href)).json();
      await (await fetch("blank")).text();
      return {
        kept: await Promise.all((await copy.keys()).map(async (request) => [request.url, (await copy.match(request)).status])),
        linked: [...document.querySelectorAll("link[href], script[src]")].map((element) => element.href || element.src)
          .concat(icons.map(({ src }) => new URL(src, href).href)),
        other: Boolean(await caches.match("blank")),
      };
    });
    for (const [url, status] of kept) assert.equal(status, 200, url);
    const names = kept.map(([url]) => url);
    used.delete(`${site.url}blank`);
    used.delete(`${site.url}sw.js`);
    for (const url of [...used, ...linked]) assert.ok(names.includes(url), `${url} is not kept`);
    assert.equal(other, false, "it keeps nothing else");
  });

  test("the manifest's icons exist at their stated sizes", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));
    const sizeOf = (file) => {
      const png = fs.readFileSync(path.join(ROOT, file));
      assert.equal(png.toString("latin1", 1, 4), "PNG", file);
      return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
    };
    for (const { src, sizes, type } of manifest.icons) {
      assert.equal(type, "image/png");
      assert.equal(sizeOf(src), sizes, src);
    }
    const sizes = manifest.icons.filter(({ purpose }) => purpose !== "maskable").map((icon) => icon.sizes);
    assert.deepEqual(sizes, ["192x192", "512x512"], "the two that browsers ask for before offering to install");
    assert.ok(manifest.icons.some(({ purpose }) => purpose === "maskable"));
    assert.equal(sizeOf("assets/icons/apple-touch-icon.png"), "180x180");
    assert.equal(manifest.display, "standalone");
  });

  visiting("the browser finds nothing wrong with the manifest, and the bars around the page match the desk", async (site) => {
    for (const colorScheme of ["light", "dark"]) {
      const page = await site.page({ colorScheme });
      await page.goto(site.url);
      const devtools = await page.context().newCDPSession(page);
      const { errors, url } = await devtools.send("Page.getAppManifest");
      assert.deepEqual(errors, []);
      assert.equal(url, `${site.url}manifest.webmanifest`);
      const [bars, desk] = await page.evaluate(() => {
        const probe = document.createElement("i");
        probe.style.color = [...document.querySelectorAll("meta[name=theme-color]")].find((meta) => matchMedia(meta.media).matches).content;
        document.body.append(probe);
        return [getComputedStyle(probe).color, getComputedStyle(document.body).backgroundColor];
      });
      assert.equal(bars, desk);
      await page.context().close();
    }
  });
});
