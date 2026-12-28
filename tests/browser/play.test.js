// Tapping freely, on the real page.
"use strict";
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { launch, missing, isKeyDown, ROOT, IDS } = require("./harness.js");

const KEY = "#space-keycap";
const PHONE = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true };
let site;

/** Every test gets a page of its own, and none may leave an error in the console. */
const play = (name, options, body) => test(name, { timeout: 60000 }, async () => {
  const page = await site.game({ clock: true, ...options });
  await body(page);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

const text = (page, selector) => page.locator(selector).textContent();
const tacks = async (page) => Number(await text(page, "#readout"));
const listed = (page) => page.locator("#songbook").isVisible();
const focused = (page) => page.evaluate(() => document.activeElement.dataset.melody || document.activeElement.id);
const chosen = (page) => page.locator("[data-melody][aria-selected=true]").getAttribute("data-melody");
const soundOn = async (page) => (await page.locator("#btn-sound").getAttribute("aria-pressed")) === "true";
const pressed = (page) => page.locator(KEY).evaluate((key) => key.classList.contains("is-pressed"));
const bandSize = (page) => page.locator("#layers .is-on").count();
const activeColumn = (page) => page.locator("#strip > *").evaluateAll((all) => all.findIndex((c) => c.classList.contains("is-active")));
const needle = (page) => page.locator("#needle > *").evaluateAll((all) => {
  const at = all.findIndex((tick) => tick.classList.contains("is-now"));
  return at < 0 ? null : at - (all.length - 1) / 2;
});

async function centre(page) {
  const box = await page.locator(KEY).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Even taps on the space bar, then `gap` ms of waiting. */
async function tap(page, times, gap = 250) {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press("Space");
    await page.clock.runFor(gap);
  }
}

async function tabTo(page, selector) {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    if (await page.locator(selector).evaluate((element) => element === document.activeElement)) return;
  }
  assert.fail(`Tab never reaches ${selector}`);
}

// Each test has a page to itself, so a few can run at once.
describe("tapping freely", { skip: missing, concurrency: 4 }, () => {
  before(async () => {
    site = await launch();
  });
  after(() => site.close());

  test("the first touch is heard, and every touch only once", { timeout: 60000 }, async () => {
    // Playwright counts its own questions to the page as the visitor's touch, so
    // the key is measured on another page and this one is left alone until then.
    const ruler = await site.game(PHONE);
    const { x, y } = await centre(ruler);
    const page = await site.game(PHONE);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(500);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(300);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(300);
    const keys = (await page.evaluate(() => window.sounds)).filter(isKeyDown);
    assert.equal(keys.length, 3);
    assert.ok(keys.every((sound) => sound.state === "running"), "nothing is scheduled on a stopped clock");
    assert.ok(keys[1].when - keys[0].when > 0.2, "the first two taps are not heard together");
    assert.equal(await tacks(page), 3);
    assert.deepEqual(page.problems, []);
  });

  play("Space, Enter, a mouse press and an assistive click each tack once", {}, async (page) => {
    await page.keyboard.press("Space");
    assert.equal(await tacks(page), 1);
    await page.keyboard.press("Enter");
    assert.equal(await tacks(page), 2);
    await page.locator(KEY).click();
    assert.equal(await tacks(page), 3);
    await page.clock.runFor(1000);
    await page.locator(KEY).evaluate((key) => key.click()); // what screen readers and switches do
    assert.equal(await tacks(page), 4);
    assert.equal(await pressed(page), true, "the key moves for them too");
    await page.clock.runFor(200);
    assert.equal(await pressed(page), false);
    await tabTo(page, KEY);
    await page.keyboard.press("Space");
    await page.keyboard.press("Enter");
    assert.equal(await tacks(page), 6, "and once each when the key has focus");
    const { x, y } = await centre(page);
    await page.mouse.click(x, y, { button: "right" });
    assert.equal(await tacks(page), 6, "a right click is not a tap");
  });

  play("holding a key down acts once", {}, async (page) => {
    const hold = async (name) => {
      for (let i = 0; i < 6; i++) await page.keyboard.down(name);
      await page.keyboard.up(name);
    };
    await hold("Space");
    assert.equal(await tacks(page), 1);
    await hold("Enter");
    assert.equal(await tacks(page), 2);
    await hold("m");
    assert.equal(await soundOn(page), false);
    await tabTo(page, "#btn-sound");
    await hold("Enter");
    assert.equal(await soundOn(page), true, "also on a focused button");
    assert.equal(await tacks(page), 2);
  });

  play("two thumbs both count, and the key stays down until the last one lifts", PHONE, async (page) => {
    const { x, y } = await centre(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...fingers) => cdp.send("Input.dispatchTouchEvent", {
      type, touchPoints: fingers.map((id) => ({ id, x: x + id * 60 - 30, y })),
    });
    await touch("touchStart", 0);
    await touch("touchStart", 0, 1);
    assert.equal(await tacks(page), 2);
    await touch("touchEnd", 1);
    assert.equal(await pressed(page), true);
    await touch("touchEnd");
    assert.equal(await pressed(page), false);
  });

  play("the key is never left stuck down", {}, async (page) => {
    const { x, y } = await centre(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    assert.equal(await pressed(page), true);
    await page.mouse.move(5, 5);
    await page.mouse.up();
    assert.equal(await pressed(page), false, "let go somewhere else");
    await page.keyboard.down("Space");
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    assert.equal(await pressed(page), false, "the window lost focus");
    await page.keyboard.up("Space");
    await page.keyboard.press("Space");
    assert.equal(await tacks(page), 3);
  });

  play("the mouse never steals Space from the big key, but Tab may", {}, async (page) => {
    await page.locator("#btn-sound").click();
    assert.equal(await soundOn(page), false);
    await page.keyboard.press("Space");
    assert.equal(await tacks(page), 1);
    assert.equal(await soundOn(page), false);

    const box = await page.locator("#btn-sound").boundingBox();
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(2, 2);
    await page.mouse.up();
    await page.keyboard.press("Space");
    assert.equal(await tacks(page), 2, "nor by letting go outside the button");

    await tabTo(page, "#btn-sound");
    await page.keyboard.press("Space");
    assert.equal(await soundOn(page), true);
    assert.equal(await tacks(page), 2);
    await page.mouse.click(3, 3);
    await page.keyboard.press("Space");
    assert.equal(await tacks(page), 3, "touching the mouse again gives Space back");
  });

  play("number keys choose one of the first songs straight away", {}, async (page) => {
    assert.equal(await chosen(page), "sunny");
    const names = [];
    for (const digit of "123456789") {
      await page.keyboard.press(digit);
      names.push(await chosen(page));
    }
    assert.deepEqual(names, ["sunny", "lofi", "rain", "stars", "pocket", "neon", "crush", "slow", "city"]);
    assert.match(await text(page, "#melody-readout"), /09.*CITY LIGHTS.*D MINOR/);
    await page.keyboard.press("s");
    await page.keyboard.press("2");
    assert.equal(await chosen(page), "lofi");
    assert.equal(await listed(page), false);
  });

  play("SONGS lists every song on the display by category, and a click picks one", {}, async (page) => {
    assert.equal(await listed(page), false);
    await page.locator("#btn-songs").click();
    assert.equal(await listed(page), true);
    assert.equal(await page.locator("#btn-songs").getAttribute("aria-expanded"), "true");
    assert.equal(await page.locator("#readout").isVisible(), false, "the list has the display to itself");
    const kinds = {};
    for (const row of await page.locator("[data-kind]").all()) {
      const name = await row.locator(".song-title").textContent();
      const amount = parseInt(await row.locator(".song-about").textContent(), 10);
      await row.click();
      assert.equal(await page.locator("#shelf-name").textContent(), name);
      assert.equal(await row.isVisible(), false, "a category has the list to itself");
      kinds[name] = await page.locator("[data-melody]:visible").evaluateAll((all) => all.map((song) => song.dataset.melody));
      assert.equal(kinds[name].length, amount);
      assert.equal(await focused(page), kinds[name][0], "the list is ready for the keyboard");
      assert.equal(await page.locator("#songs [tabindex='0']").count(), 1);
      await page.locator("#btn-back").click();
    }
    assert.deepEqual(Object.keys(kinds), ["CHILL", "POP", "CLASSICAL", "PARTY", "K-POP", "LATIN", "KIDS"]);
    assert.deepEqual(Object.values(kinds).flat(), IDS, "every song is in one category");
    assert.equal(await chosen(page), "sunny", "looking around is not choosing");
    await page.locator("[data-kind=classical]").click();
    await page.locator("[data-melody=bee]").click(); // further down, so this scrolls
    assert.equal(await chosen(page), "bee");
    assert.equal(await listed(page), false);
    assert.equal(await page.locator("#readout").isVisible(), true);
    await page.keyboard.press("Space");
    assert.equal(await tacks(page), 1, "a clicked song does not keep Space");
    await page.locator("#btn-songs").click();
    assert.equal(await page.locator("[data-melody]:visible").count(), 0, "SONGS always starts with the categories");
    assert.equal(await page.locator("[aria-current=true]").getAttribute("data-kind"), "classical");
    await page.locator("[data-kind=classical]").click();
    const [row, list] = [await page.locator("[data-melody=bee]").boundingBox(), await page.locator("#songs").boundingBox()];
    assert.ok(row.y >= list.y - 1 && row.y + row.height <= list.y + list.height + 1, "it opens at the chosen song");
    await page.locator("#btn-songs").click();
    assert.equal(await listed(page), false);
    assert.equal(await tacks(page), 1, "looking and leaving changes nothing");
  });

  play("the list works by keyboard alone", {}, async (page) => {
    const kind = () => page.evaluate(() => document.activeElement.dataset.kind);
    const keys = async (...names) => {
      for (const name of names) await page.keyboard.press(name);
    };
    await tabTo(page, "#btn-songs");
    await keys("Enter");
    assert.equal(await kind(), "chill", "the categories come first");
    await keys("Enter");
    assert.equal(await focused(page), "sunny");
    await keys("ArrowDown", "ArrowDown", "ArrowUp");
    assert.equal(await focused(page), "lofi");
    assert.equal(await chosen(page), "sunny", "looking is not choosing");
    await keys("Enter");
    assert.equal(await chosen(page), "lofi");
    assert.equal(await listed(page), false);
    await keys("Space");
    assert.equal(await tacks(page), 1, "the next Space plays");

    await keys("s", "ArrowRight");
    assert.equal(await focused(page), "lofi", "at the chosen song");
    await keys("End");
    assert.equal(await focused(page), "stars");
    await keys("ArrowDown");
    assert.equal(await focused(page), "sunny", "round the end");
    await keys("ArrowLeft", "ArrowUp");
    assert.equal(await kind(), "kids", "round to the last category");
    await keys("Home", "ArrowDown", "ArrowDown", "Space");
    assert.equal(await focused(page), "bach");
    await keys("Shift+Tab", "Enter");
    assert.equal(await kind(), "classical", "BACK returns to the category that was open");
    await keys("Enter", "ArrowUp", "Space");
    assert.equal(await chosen(page), "swan");
    await keys("s", "Enter", "Escape");
    assert.equal(await listed(page), false);
    assert.equal(await chosen(page), "swan");
    assert.equal(await tacks(page), 1, "Space in the list picks, and does not play");
    await keys("Space");
    assert.equal(await tacks(page), 2);
  });

  play("the big key and the other buttons put the list away", {}, async (page) => {
    for (const act of [
      () => page.locator(KEY).click(),
      () => page.locator("#btn-rec").click(),
      () => page.locator("#btn-play").click({ force: true }),
      () => page.locator("#btn-clear").click(),
    ]) {
      if (!(await listed(page))) await page.locator("#btn-songs").click();
      await act();
      assert.equal(await listed(page), false);
    }
    await page.keyboard.press("Escape"); // leaves REC
    await tap(page, 1);
    await page.locator("#btn-songs").click();
    await page.locator(KEY).click();
    assert.equal(await tacks(page), 2, "the tap that puts it away counts");
  });

  play("the display follows the tune, page by page, and starts over at the end", {}, async (page) => {
    await tap(page, 1);
    assert.equal(await text(page, "#note-readout"), "F4");
    assert.equal(await activeColumn(page), 0);
    assert.equal(await page.locator("#strip > *").count(), 16);
    await tap(page, 16);
    assert.equal(await activeColumn(page), 0, "the second page");
    await tap(page, 47);
    assert.equal(await activeColumn(page), 15);
    await tap(page, 1);
    assert.equal(await activeColumn(page), 0);
    assert.equal(await text(page, "#note-readout"), "F4", "from the top");
    await page.keyboard.press("8");
    assert.equal(await page.locator("#strip > *").count(), 12, "the slow dance counts in threes");
    assert.equal(await activeColumn(page), -1);
  });

  play("clearing starts the count and the melody again", {}, async (page) => {
    await tap(page, 5);
    await page.keyboard.press("c");
    assert.equal(await tacks(page), 0);
    await tap(page, 1);
    assert.equal(await text(page, "#note-readout"), "F4");
    await page.locator("#btn-clear").click();
    assert.equal(await tacks(page), 0);
    assert.match(await text(page, "#total-readout"), /6$/, "the total stays");
  });

  play("even tapping brings in the band one by one, and stopping sends it home", {}, async (page) => {
    const heard = [];
    for (let i = 1; i <= 30; i++) {
      await tap(page, 1, 250);
      if ([5, 6, 12, 20, 30].includes(i)) heard.push(await bandSize(page));
    }
    assert.deepEqual(heard, [0, 1, 2, 3, 4]);
    assert.equal(await text(page, "#tps-readout"), "4.0");
    await page.clock.runFor(1500);
    assert.equal(await bandSize(page), 0);
    assert.equal(await text(page, "#tps-readout"), "0.0");
    assert.equal(await needle(page), null);
  });

  play("every tap counts while the band comes in, whatever the melody", {}, async (page) => {
    for (let number = 1; number <= 8; number++) {
      await page.keyboard.press(String(number));
      await page.keyboard.press("c");
      await tap(page, 32, 200);
      assert.equal(await tacks(page), 32, await chosen(page));
      assert.equal(await bandSize(page), 4, await chosen(page));
    }
  });

  play("the needle shows early and late, not good and bad", {}, async (page) => {
    await tap(page, 5, 250);
    assert.equal(await needle(page), 0);
    await page.clock.runFor(30); // 12% of a beat
    await tap(page, 1, 250);
    assert.equal(await needle(page), 4);
    await tap(page, 5, 250);
    await tap(page, 1, 212);
    await tap(page, 1, 250);
    assert.ok((await needle(page)) < -2);
    assert.doesNotMatch(await page.locator("#lcd").innerText(), /EVEN|GRADE|MISS|GOOD|BAD/i);
  });

  play("tapping is not read out, and an idle page is perfectly still", {}, async (page) => {
    await page.evaluate(() => {
      window.changes = { spoken: 0, any: 0 };
      const watch = (target, name) => new MutationObserver((all) => (window.changes[name] += all.length))
        .observe(target, { subtree: true, childList: true, characterData: true, attributes: true });
      watch(document.querySelector("#status"), "spoken");
      watch(document.body, "any");
    });
    assert.equal(await page.locator("[aria-live], [role=status], [role=alert]").count(), 1);
    await tap(page, 20, 200);
    await page.clock.runFor(3000);
    const { spoken, any } = await page.evaluate(() => window.changes);
    assert.equal(spoken, 0);
    assert.ok(any > 0);
    await page.clock.runFor(10000);
    assert.equal((await page.evaluate(() => window.changes)).any, any);
  });

  play("progress is kept, but not written on every tap", {}, async (page) => {
    await page.evaluate(() => {
      window.writes = 0;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (...args) {
        window.writes++;
        return setItem.apply(this, args);
      };
    });
    await tap(page, 20, 200);
    assert.equal(await page.evaluate(() => window.writes), 0);
    await page.clock.runFor(1000);
    assert.equal(await page.evaluate(() => window.writes), 1);
    await page.keyboard.press("5");
    await page.keyboard.press("m");
    await tap(page, 1, 0);
    await page.reload(); // straight away, before the pause that normally saves
    assert.equal(await chosen(page), "pocket");
    assert.equal(await soundOn(page), false);
    assert.match(await text(page, "#total-readout"), /21$/);
    assert.equal(await tacks(page), 0);
  });

  play("the guide's ring closes when the next tap is due, and can be turned off", {}, async (page) => {
    const ring = () => page.evaluate(() => document.querySelector("#guide-ring").getAnimations().map((a) => {
      const { duration, iterations } = a.effect.getTiming();
      return { duration, endless: iterations === Infinity };
    }));
    assert.deepEqual(await ring(), [], "still until the first tap");
    assert.match(await text(page, "#hint"), /RING/);
    await tap(page, 3, 440);
    assert.deepEqual(await ring(), [{ duration: 440, endless: true }]);
    await page.clock.runFor(3000);
    assert.deepEqual(await ring(), [], "still again after a pause");
    await tap(page, 1, 100);
    await page.keyboard.press("g");
    assert.deepEqual(await ring(), []);
    assert.equal(await page.locator("#guide").isVisible(), false);
    assert.doesNotMatch(await text(page, "#hint"), /RING/);
    await tap(page, 2, 440);
    assert.deepEqual(await ring(), []);
    await page.clock.runFor(1000);
    await page.reload();
    assert.equal(await page.locator("#btn-guide").getAttribute("aria-pressed"), "false");
  });

  play("a returning player keeps their old total and settings", {
    setup: () => {
      localStorage.setItem("tack01.totalTacks", "1234");
      localStorage.setItem("tack01.activeBank", "lofi");
      localStorage.setItem("tack01.soundEnabled", "false");
    },
  }, async (page) => {
    assert.match(await text(page, "#total-readout"), /1,234$/);
    assert.equal(await chosen(page), "lofi");
    assert.equal(await soundOn(page), false);
  });

  play("the browser's own shortcuts are left alone", {}, async (page) => {
    await tap(page, 3);
    for (const shortcut of ["Control+c", "Meta+m", "Alt+2"]) await page.keyboard.press(shortcut);
    assert.equal(await tacks(page), 3);
    assert.equal(await soundOn(page), true);
    assert.equal(await chosen(page), "sunny");
  });

  play("letters work on a keyboard that does not type Latin ones", {}, async (page) => {
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "ь", code: "KeyM", bubbles: true })));
    assert.equal(await soundOn(page), false);
  });

  play("a touch is felt, a key press is not", {
    ...PHONE,
    setup: () => {
      window.buzzes = [];
      navigator.vibrate = (ms) => window.buzzes.push(ms);
    },
  }, async (page) => {
    const { x, y } = await centre(page);
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    await page.keyboard.press("Space");
    assert.equal((await page.evaluate(() => window.buzzes)).length, 2);
  });

  play("a hidden page saves, lets go of the key and gives the speakers back", {}, async (page) => {
    await page.keyboard.down("Space");
    const states = await page.evaluate(async () => {
      const suspended = new Promise((resolve) => {
        const suspend = AudioContext.prototype.suspend;
        AudioContext.prototype.suspend = function () {
          resolve(true);
          return suspend.call(this);
        };
      });
      window.suspended = suspended;
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      return { save: JSON.parse(localStorage.getItem("tack.save")) };
    });
    assert.equal(states.save.total, 1);
    assert.equal(await pressed(page), false);
    await page.clock.runFor(200);
    assert.equal(await page.evaluate(() => window.suspended), true);
  });

  play("it plays on in silence without Web Audio", {
    setup: () => {
      delete window.AudioContext;
      delete window.webkitAudioContext;
    },
  }, async (page) => {
    await tap(page, 30);
    assert.equal(await tacks(page), 30);
    assert.equal(await bandSize(page), 4);
    await page.keyboard.press("2");
    await page.keyboard.press("m");
    await page.keyboard.press("m");
    await tap(page, 2);
    assert.equal(await tacks(page), 32);
  });

  play("it plays where storage is forbidden", {
    setup: () => {
      Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } });
    },
  }, async (page) => {
    await tap(page, 3);
    await page.clock.runFor(2000);
    assert.equal(await tacks(page), 3);
  });

  test("it plays inside another page, space bar included", { timeout: 60000 }, async () => {
    const page = await site.page({ serviceWorkers: "allow" }); // the frame does not allow them anyway
    await page.goto(`${site.url}blank`);
    // What sites that host small games do: scripts are allowed, and little else.
    await page.setContent(`<iframe sandbox="allow-scripts" src="${site.url}" width="900" height="760"></iframe>`);
    const game = page.frameLocator("iframe");
    await game.locator("#menu-start").click();
    await game.locator(KEY).click();
    assert.equal(await tacks(game), 1);
    await page.keyboard.press("Space");
    assert.equal(await tacks(game), 2);
    await game.locator("#btn-songs").click();
    await game.locator("[data-kind=classical]").click();
    await game.locator("[data-melody=bach]").click();
    await page.keyboard.press("Space");
    assert.equal(await tacks(game), 3);
    assert.deepEqual(page.problems, []);
    await page.context().close();
  });

  play("it opens with a double-click, straight from disk", {
    address: pathToFileURL(path.join(ROOT, "index.html")).href,
  }, async (page) => {
    await tap(page, 2);
    assert.equal(await tacks(page), 2);
  });
});
