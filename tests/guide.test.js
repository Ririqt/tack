"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createGuide, createTracker } = require("../groove.js");
const { melodies } = require("../melodies.js");
const { even, person } = require("./tapper.js");

const follow = (guide, taps) => taps.map((ms) => guide.tap(ms));

test("the first tap starts the guide at the song's own pace", () => {
  assert.deepEqual(createGuide(420).tap(1000), { due: 1420, period: 420 });
});

test("tapping with the guide leaves its pace alone", () => {
  const last = follow(createGuide(420), even(30, 420)).at(-1);
  assert.deepEqual(last, { due: 30 * 420, period: 420 });
});

test("uneven taps do not shake the pace, and the next beat stays easy to catch", () => {
  for (let seed = 1; seed <= 50; seed++) {
    const taps = person(60, 420, 0.1, seed);
    follow(createGuide(420), taps).forEach(({ due, period }, i) => {
      assert.ok(due - taps[i] > 0.5 * period && due - taps[i] < 1.5 * period, `seed ${seed}, tap ${i}`);
    });
  }
});

test("after a missed beat or a stumble the guide waits for the player", () => {
  const taps = even(10, 400);
  for (const late of [600, 1000]) {
    const guide = createGuide(400);
    follow(guide, taps);
    assert.deepEqual(guide.tap(3600 + late), { due: 3600 + late + 400, period: 400 });
  }
});

test("a player who settles on another speed takes the guide along", () => {
  for (const beat of [220, 300, 650, 900]) {
    const { period } = follow(createGuide(420), even(12, beat)).at(-1);
    assert.ok(Math.abs(period - beat) < 0.1 * beat, `${beat}: ${period}`);
  }
});

test("a new start goes back to the song's pace", () => {
  const guide = createGuide(420);
  follow(guide, even(12, 250));
  guide.reset();
  assert.deepEqual(guide.tap(9000), { due: 9420, period: 420 });
});

test("every song has a relaxed pace", () => {
  for (const { id, pace } of melodies) assert.ok(pace >= 280 && pace <= 480, `${id}: ${pace}`);
});

test("a beginner with an unsteady hand still hears most of the band", () => {
  const levels = Array.from({ length: 200 }, (_, seed) => {
    const tracker = createTracker();
    const all = person(65, 420, 0.13, seed + 1).map((ms) => tracker.tap(ms).level);
    return Math.max(...all);
  });
  const most = levels.filter((level) => level >= 3).length;
  assert.ok(most > 150, `${most} of 200 heard three layers`);
});
