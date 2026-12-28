// The menu the game opens on, and the lesson behind it.
"use strict";
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { launch, missing } = require("./harness.js");

const KEY = "#space-keycap";
let site;

const play = (name, options, body) => test(name, { timeout: 60000 }, async () => {
  const page = await site.game({ clock: true, menu: true, ...options });
  await body(page);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});
const text = (page, part) => page.locator(part).textContent();
const mode = (page) => page.locator("#lcd").getAttribute("data-mode");
const shown = (page, part) => page.locator(part).isVisible();
const wanted = (page) => page.locator(".is-wanted").evaluateAll((all) => all.map(({ id }) => id));

async function tap(page, times, every = 200) {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press("Space");
    await page.clock.runFor(every);
  }
}

describe("the menu and the lesson", { skip: missing, concurrency: 4 }, () => {
  before(async () => {
    site = await launch();
  });
  after(() => site.close());

  play("a newcomer is welcomed, and the big key starts the lesson", {}, async (page) => {
    assert.match(await text(page, "#menu-title"), /WELCOME TO TACK/);
    assert.deepEqual(await wanted(page), ["space-keycap"]);
    await page.locator(KEY).click();
    assert.equal(await shown(page, "#menu"), false);
    assert.equal(await shown(page, "#coach"), true);
    assert.equal(await mode(page), "playing", "the character plays first");
  });

  play("someone who has been here before goes straight to playing", {}, async (page) => {
    await page.locator("#menu-start").click();
    await page.clock.runFor(1000);
    await page.reload();
    assert.match(await text(page, "#menu-title"), /BACK/);
    await page.keyboard.press("Space");
    assert.equal(await shown(page, "#menu"), false);
    assert.equal(await shown(page, "#coach"), false);
    assert.equal(Number(await text(page, "#readout")), 0, "the press that closes the menu is no note");
    await tap(page, 2);
    assert.equal(Number(await text(page, "#readout")), 2);
  });

  play("the arrow keys, Esc and the other buttons work on the menu", {}, async (page) => {
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    assert.equal(await shown(page, "#coach"), false, "JUST PLAY was marked");
    await page.keyboard.press("h");
    assert.equal(await shown(page, "#menu"), true);
    await page.keyboard.press("Escape");
    assert.equal(await shown(page, "#menu"), false);
    await page.locator("#btn-menu").click();
    await page.locator("#btn-rec").click();
    assert.equal(await shown(page, "#menu"), false);
    assert.equal(await mode(page), "armed");
  });

  play("the whole lesson, one step after the other, leaves no trace", {}, async (page) => {
    const step = async (number, target) => {
      assert.equal(await text(page, "#hint"), `LESSON ${number} OF 8`);
      assert.deepEqual(await wanted(page), [target]);
    };
    await page.keyboard.press("Space");
    await step(1, "space-keycap");
    await page.clock.runFor(9000);
    await step(2, "space-keycap");
    await page.keyboard.press("r");
    assert.equal(await mode(page), "free", "only what it points at works");
    await tap(page, 4);
    await step(3, "space-keycap");
    await tap(page, 12);
    await step(4, "btn-rec");
    await tap(page, 2);
    assert.equal(await mode(page), "free");
    await page.locator("#btn-rec").click();
    await step(5, "space-keycap");
    await tap(page, 5);
    await page.clock.runFor(4000);
    await step(5, "space-keycap"); // stopping half-way only means starting again
    await tap(page, 17);
    await step(6, "btn-play");
    await tap(page, 3);
    assert.equal(await mode(page), "result", "hands that keep going do no harm");
    await page.locator("#btn-play").click();
    await step(7, "space-keycap");
    await page.clock.runFor(9000);
    await step(8, "btn-songs");
    await page.locator("#btn-songs").click();
    assert.equal(await shown(page, "#coach"), false);
    assert.equal(await shown(page, "#kinds"), true);
    assert.equal(await text(page, "#best-readout"), "--");
    assert.equal(await page.locator("#btn-play").getAttribute("aria-disabled"), "true");
    assert.equal(await page.locator("[inert]").count(), 0);
    await page.clock.runFor(1000);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("tack.save")).best), {});
  });

  play("uneven tapping does not get anyone stuck", {}, async (page) => {
    await page.keyboard.press("Space");
    await page.clock.runFor(9000);
    await tap(page, 4);
    for (let i = 0; i < 30; i++) await tap(page, 1, [150, 420, 260, 700][i % 4]);
    assert.match(await text(page, "#hint"), /LESSON 4/);
  });

  play("SKIP and Esc leave the lesson at every step", {}, async (page) => {
    for (const leave of [() => page.locator("#coach-skip").click(), () => page.keyboard.press("Escape")]) {
      for (const steps of [0, 1, 2]) {
        await page.locator("#btn-menu").click();
        await page.locator("#menu-learn").click();
        if (steps > 0) await page.clock.runFor(9000);
        if (steps > 1) await tap(page, 16);
        await leave();
        assert.equal(await shown(page, "#coach"), false);
        assert.equal(await mode(page), "free");
        assert.equal(await page.locator("[inert]").count(), 0);
        assert.deepEqual(await wanted(page), []);
      }
    }
  });
});
