// Recording a take, its grade, and hearing it back.
"use strict";
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { launch, missing, isKeyDown } = require("./harness.js");

const KEY = "#space-keycap";
const SUNNY = 64 + 1; // its notes and the closing chord
let site;

const play = (name, options, body) => test(name, { timeout: 60000 }, async () => {
  const page = await site.game({ clock: true, ...options });
  await body(page);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

const text = (page, selector) => page.locator(selector).textContent();
const mode = (page) => page.locator("#lcd").getAttribute("data-mode");
const attribute = (page, selector, name) => page.locator(selector).getAttribute(name);
const pressed = (page) => page.locator(KEY).evaluate((key) => key.classList.contains("is-pressed"));
const keysDown = async (page) => (await page.evaluate(() => window.sounds)).filter(isKeyDown);

async function tap(page, times, gap = 200) {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press("Space");
    await page.clock.runFor(typeof gap === "function" ? gap(i) : gap);
  }
}

/** One whole take of the melody that is on, ending on its last tap. */
async function record(page, gap) {
  if ((await mode(page)) === "free") await page.keyboard.press("r");
  await tap(page, SUNNY - 1, gap);
  assert.equal(await mode(page), "recording");
  await page.keyboard.press("Space");
  assert.equal(await mode(page), "result");
}

const hide = (page) => page.evaluate(() => {
  Object.defineProperty(document, "hidden", { value: true, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  delete document.hidden;
});

// Each test has a page to itself, so a few can run at once.
describe("takes", { skip: missing, concurrency: 4 }, () => {
  before(async () => {
    site = await launch();
  });
  after(() => site.close());

  play("record with nothing but Tab and Space", {}, async (page) => {
    for (const enters of ["Space", "Enter"]) {
      await page.keyboard.press("Tab"); // MENU
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.id), "btn-rec");
      await page.keyboard.press(enters);
      assert.equal(await mode(page), "armed");
      await tap(page, SUNNY); // the first of these must not press REC again
      assert.equal(await mode(page), "result");
      await page.reload();
      await page.clock.runFor(100);
    }
  });

  play("record, play it through once, and get a grade that is still there tomorrow", {}, async (page) => {
    assert.equal(await mode(page), "free");
    assert.equal(await attribute(page, "#btn-rec", "aria-pressed"), "false");
    await page.locator("#btn-rec").click();
    assert.equal(await mode(page), "armed");
    assert.equal(await attribute(page, "#btn-rec", "aria-pressed"), "true");
    assert.equal(await text(page, "#readout"), "READY");

    await tap(page, 1);
    assert.equal(await mode(page), "recording");
    assert.match(await text(page, "#total-readout"), /LEFT 64/);
    await tap(page, 40);
    assert.match(await text(page, "#readout"), /100\.0/, "evenness so far");
    await tap(page, 23);
    assert.equal(await mode(page), "recording");
    assert.match(await text(page, "#total-readout"), /LEFT 1$/);

    await page.keyboard.press("Space");
    assert.equal(await mode(page), "result");
    assert.equal(await text(page, "#readout"), "S");
    assert.equal(await text(page, "#even-readout"), "100.0");
    assert.equal(await text(page, "#tps-readout"), "5.0");
    assert.equal(await text(page, "#best-readout"), "S 100.0");
    assert.equal(await page.locator("#new-best").isVisible(), true);
    assert.match(await text(page, "[data-melody=sunny] .song-best"), /^S \d/);
    assert.match(await attribute(page, "[data-melody=sunny]", "aria-label"), /grade S/);

    await page.reload();
    assert.equal(await mode(page), "free");
    assert.equal(await text(page, "#best-readout"), "S 100.0");
    assert.match(await text(page, "[data-melody=sunny] .song-best"), /^S \d/);
    assert.match(await text(page, "#total-readout"), /TOTAL 65$/, "taps in a take count too");
  });

  play("a worse take keeps the best one", {}, async (page) => {
    await record(page);
    await page.clock.runFor(1000);
    await record(page, (i) => (i % 2 ? 180 : 240));
    assert.match(await text(page, "#readout"), /^[BCD]$/);
    assert.equal(await text(page, "#best-readout"), "S 100.0");
    assert.equal(await page.locator("#new-best").isVisible(), false);
    assert.match(await text(page, "[data-melody=sunny] .song-best"), /^S \d/);
  });

  play("the result shows where the taps were early and late", {}, async (page) => {
    await record(page, (i) => (i === 20 ? 260 : i === 40 ? 140 : 200));
    const bars = await page.locator("#graph > *").evaluateAll((all) =>
      all.map((bar) => ({ late: bar.classList.contains("is-late"), early: bar.classList.contains("is-early") })));
    assert.equal(bars.length, 48);
    const late = bars.findIndex((bar) => bar.late);
    const early = bars.findIndex((bar) => bar.early);
    assert.ok(late >= 13 && late <= 17, `the late tap is a third of the way in, not at ${late}`);
    assert.ok(early > late);
    assert.ok(bars.filter((bar) => !bar.late && !bar.early).length > 30);
  });

  play("hands that keep going do not spoil the result, and a later tap starts over", {}, async (page) => {
    await record(page);
    await page.clock.runFor(200);
    await tap(page, 3);
    assert.equal(await mode(page), "result");
    await page.clock.runFor(200);
    await tap(page, 1);
    assert.equal(await mode(page), "recording");
    assert.match(await text(page, "#total-readout"), /LEFT 64/);
  });

  play("stopping for too long drops the take and arms again", {}, async (page) => {
    await page.keyboard.press("r");
    await page.clock.runFor(10000);
    assert.equal(await mode(page), "armed", "there is no hurry to start");
    await tap(page, 10);
    await page.clock.runFor(2200);
    assert.equal(await mode(page), "recording");
    await page.clock.runFor(300);
    assert.equal(await mode(page), "armed");
    assert.match(await text(page, "#readout-label"), /DROPPED/);
    await tap(page, 1);
    assert.equal(await text(page, "#note-readout"), "F4", "from the top");
  });

  play("R and REC pressed during a take start it over, and say so", {}, async (page) => {
    for (const how of [() => page.keyboard.press("r"), () => page.locator("#btn-rec").click()]) {
      await page.keyboard.press("r");
      await tap(page, 5);
      await how();
      assert.equal(await mode(page), "armed");
      assert.equal(await text(page, "#readout-label"), "TAKE DROPPED");
      assert.equal(await attribute(page, "#btn-rec", "aria-pressed"), "true");
      await page.keyboard.press("Escape");
    }
    await record(page);
    assert.equal(await attribute(page, "#btn-rec", "aria-pressed"), "false", "the light is out once the take is over");
    await page.keyboard.press("r");
    assert.equal(await mode(page), "armed", "and REC gets ready for another");
  });

  play("R, REC and Esc leave recording, and Esc does so from anywhere", {}, async (page) => {
    const leave = async (how) => {
      await how();
      assert.equal(await mode(page), "free");
    };
    const byKey = () => page.keyboard.press("r");
    const byButton = () => page.locator("#btn-rec").click();
    const byEscape = () => page.keyboard.press("Escape");
    for (const how of [byKey, byButton, byEscape]) {
      await page.keyboard.press("r");
      await leave(how);
    }
    await page.keyboard.press("r");
    await tap(page, 5);
    await leave(byEscape);
    await record(page);
    await leave(byEscape);
    await leave(byEscape);
    const before = Number(await text(page, "#readout"));
    await tap(page, 1);
    assert.equal(Number(await text(page, "#readout")), before + 1, "and tapping is free again");
  });

  play("holding R or P acts once", {}, async (page) => {
    for (let i = 0; i < 5; i++) await page.keyboard.down("r");
    await page.keyboard.up("r");
    assert.equal(await mode(page), "armed");
  });

  play("changing melody, leaving the page or losing focus drops the take", {}, async (page) => {
    const start = async () => {
      if ((await mode(page)) === "free") await page.keyboard.press("r");
      await tap(page, 5);
      await page.keyboard.down("Space");
      assert.equal(await mode(page), "recording");
    };
    await start();
    await page.keyboard.press("2");
    assert.equal(await mode(page), "armed", "ready to record the other one");
    assert.match(await text(page, "#melody-readout"), /PRELUDE/);
    await page.keyboard.up("Space");
    assert.equal(await pressed(page), false);

    await start();
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    assert.equal(await mode(page), "armed");
    assert.equal(await pressed(page), false);
    await page.keyboard.up("Space");

    await start();
    await hide(page);
    assert.equal(await mode(page), "armed");
    assert.equal(await pressed(page), false);
    await page.keyboard.up("Space");
  });

  play("clearing in the middle of a take starts the take again", {}, async (page) => {
    await page.keyboard.press("r");
    await tap(page, 5);
    await page.keyboard.press("c");
    assert.equal(await mode(page), "armed");
  });

  play("playback repeats the take, key and all", {}, async (page) => {
    const gap = (i) => 180 + ((i * 37) % 60);
    await record(page, gap);
    await page.clock.runFor(1000);
    const before = (await keysDown(page)).length;
    await page.keyboard.press("p");
    assert.equal(await mode(page), "playing");
    assert.equal(await attribute(page, "#btn-play", "aria-pressed"), "true");

    await page.evaluate((selector) => {
      const key = document.querySelector(selector);
      window.presses = [];
      let down = false;
      new MutationObserver(() => {
        if (key.classList.contains("is-pressed") && !down) window.presses.push(performance.now());
        down = key.classList.contains("is-pressed");
      }).observe(key, { attributes: true });
    }, KEY);
    await page.clock.runFor(30 * 220);
    assert.match(await text(page, "#total-readout"), /LEFT 3\d$/);
    await page.clock.runFor(10000);
    assert.equal(await mode(page), "result", "and back to where it was");

    const seen = await page.evaluate(() => window.presses);
    const [button, ...heard] = (await keysDown(page)).slice(before).map((sound) => sound.when * 1000);
    assert.ok(button < heard[0]);
    assert.equal(heard.length, SUNNY);
    assert.equal(seen.length, SUNNY);
    for (let i = 1; i < SUNNY; i++) {
      const off = heard[i] - heard[i - 1] - gap(i - 1);
      assert.ok(Math.abs(off) < 0.5, `tap ${i} is heard ${off.toFixed(2)} ms off`);
      assert.ok(Math.abs(seen[i] - seen[i - 1] - gap(i - 1)) < 5, `and seen at ${seen[i]}`);
    }
    assert.match(await text(page, "#best-readout"), /^[A-D]/);
  });

  play("a tap, Esc or another melody stops playback, and the sound switch does not", {}, async (page) => {
    await record(page);
    await page.clock.runFor(1000);
    const total = await page.evaluate(() => JSON.parse(localStorage.getItem("tack.save")).total);

    await page.keyboard.press("p");
    await page.clock.runFor(1000);
    await page.keyboard.press("m");
    await page.keyboard.press("m");
    assert.equal(await mode(page), "playing");
    await page.keyboard.press("Space");
    assert.equal(await mode(page), "result");
    await page.clock.runFor(1000);
    assert.equal(await mode(page), "result", "the tap that stops it does not start a take");
    assert.equal(await pressed(page), false);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("tack.save")).total), total);

    await page.keyboard.press("p");
    await page.clock.runFor(1000);
    await page.keyboard.press("Escape");
    assert.equal(await mode(page), "result");
    await page.keyboard.press("p");
    await page.keyboard.press("p");
    assert.equal(await mode(page), "result", "P is also its own off switch");
    await page.keyboard.press("p");
    await page.clock.runFor(500);
    await page.keyboard.press("3");
    assert.equal(await mode(page), "armed");
    const sounds = (await keysDown(page)).length;
    await page.clock.runFor(3000);
    assert.equal((await keysDown(page)).length, sounds, "nothing plays on");
  });

  play("leaving the page stops playback", {}, async (page) => {
    await record(page);
    await page.keyboard.press("p");
    await page.clock.runFor(1000);
    await hide(page);
    assert.equal(await mode(page), "result");
    assert.equal(await pressed(page), false);
  });

  play("playback offers this visit's last take, then the saved best", {}, async (page) => {
    await record(page);
    await page.clock.runFor(1000);
    await record(page, (i) => (i % 2 ? 180 : 240)); // worse, but the latest
    await page.clock.runFor(1000);
    const length = async () => {
      const before = (await keysDown(page)).length;
      await page.keyboard.press("p");
      await page.clock.runFor(16000);
      const heard = (await keysDown(page)).slice(before + 1); // the first is the button
      return Math.round((heard.at(-1).when - heard[0].when) * 1000);
    };
    assert.equal(await length(), 64 * 210);
    await page.reload();
    await page.keyboard.press("m"); // a first press, so that sound is allowed again
    await page.keyboard.press("m");
    assert.equal(await length(), 64 * 200);
    assert.equal(await mode(page), "free");
  });

  play("with nothing recorded, PLAY says so", {}, async (page) => {
    assert.equal(await attribute(page, "#btn-play", "aria-disabled"), "true");
    await page.keyboard.press("p");
    assert.equal(await mode(page), "free");
    assert.match(await text(page, "#readout-label"), /NO TAKE YET/);
    assert.match(await text(page, "#status"), /no take/i);
    await page.clock.runFor(3000);
    assert.equal(await text(page, "#readout-label"), "TACKS");
  });

  play("the result is read out once, and nothing during the take", {}, async (page) => {
    await page.evaluate(() => {
      window.said = [];
      new MutationObserver(() => window.said.push(document.querySelector("#status").textContent))
        .observe(document.querySelector("#status"), { subtree: true, childList: true, characterData: true });
    });
    await record(page);
    await page.clock.runFor(3000);
    const said = await page.evaluate(() => window.said);
    assert.equal(said.length, 2, said.join(" | "));
    assert.match(said[0], /ready/i);
    assert.match(said[1], /grade S.*100.*5\.0 taps a second.*new best/i);
  });

  play("a take can be finished without Web Audio, and played back in silence", {
    setup: () => {
      delete window.AudioContext;
      delete window.webkitAudioContext;
    },
  }, async (page) => {
    await record(page);
    assert.equal(await text(page, "#readout"), "S");
    await page.clock.runFor(1000);
    await page.keyboard.press("p");
    await page.clock.runFor(1000);
    assert.equal(await mode(page), "playing");
    await page.clock.runFor(16000);
    assert.equal(await mode(page), "result");
  });
});
