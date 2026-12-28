"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { gradeFor, createTracker, createTake, judge } = require("../groove.js");
const { even, person } = require("./tapper.js");

const play = (tracker, taps) => taps.map((ms) => tracker.tap(ms));
const loose = (beats) => beats.filter((b) => b.verdict === "loose" || b.verdict === "wild").length;
const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const median = (list) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];

test("steady taps bring in the four layers one by one", () => {
  const levels = play(createTracker(), even(40, 250)).map((b) => b.level);
  assert.deepEqual([1, 2, 3, 4].map((level) => levels.indexOf(level) + 1), [6, 12, 20, 30]);
  assert.equal(levels.at(-1), 4);
});

test("the player picks the speed", () => {
  for (const beat of [140, 250, 600]) {
    const beats = play(createTracker(), even(40, beat));
    assert.equal(beats.at(-1).level, 4, `${beat} ms`);
    assert.ok(average(beats.slice(2).map((b) => b.score)) >= 95, `${beat} ms`);
  }
});

test("the first two taps set the beat and are not judged", () => {
  const [first, second, third] = play(createTracker(), [1000, 1300, 1600]);
  assert.deepEqual([first.verdict, first.offset, first.score], ["start", null, null]);
  assert.deepEqual([second.verdict, second.offset, second.score], ["pace", null, null]);
  assert.deepEqual([third.verdict, third.offset, third.score], ["tight", 0, 100]);
});

test("early is negative, late is positive", () => {
  const early = play(createTracker(), [...even(10, 400), 3960]).at(-1);
  const late = play(createTracker(), [...even(10, 400), 4040]).at(-1);
  assert.equal(early.offset.toFixed(2), "-0.10");
  assert.equal(late.offset.toFixed(2), "0.10");
  assert.deepEqual([early.verdict, late.verdict], ["near", "near"]);
});

test("one slip from the top costs nothing you can hear", () => {
  const taps = even(50, 250);
  taps[45] += 65;
  const levels = play(createTracker(), taps).map((b) => b.level);
  assert.deepEqual([...new Set(levels.slice(40))], [4]);
});

test("a mess strips the band away", () => {
  const taps = even(45, 250);
  let time = taps.at(-1);
  const mess = [410, 130, 390, 120, 450, 140, 380, 110];
  for (const gap of [...mess, ...mess]) taps.push((time += gap));
  const levels = play(createTracker(), taps).map((b) => b.level);
  assert.equal(levels[44], 4);
  assert.equal(levels.at(-1), 0);
});

test("speeding up gradually keeps the band", () => {
  const taps = [0];
  for (let i = 0, gap = 320; i < 80; i++, gap *= 0.99) taps.push(taps.at(-1) + gap);
  const beats = play(createTracker(), taps);
  assert.equal(loose(beats), 0);
  assert.equal(beats.at(-1).level, 4);
});

test("changing speed on purpose locks on again within three taps", () => {
  for (const [from, to] of [[250, 500], [500, 250], [300, 200]]) {
    const taps = even(40, from);
    const beats = play(createTracker(), [...taps, ...even(12, to, taps.at(-1) + to)]);
    const after = beats.slice(40);
    assert.ok(loose(after) <= 2, `${from} to ${to}: ${after.map((b) => b.verdict)}`);
    assert.deepEqual([...new Set(after.slice(2).map((b) => b.verdict))], ["tight"], `${from} to ${to}`);
  }
});

test("one bad tap is charged once, whether you carry on from it or snap back", () => {
  for (const slip of [50, 75, 100, 120, -60, -100]) {
    const carryOn = even(60, 250).map((t, i) => (i >= 40 ? t + slip : t));
    const snapBack = even(60, 250).map((t, i) => (i === 40 ? t + slip : t));
    assert.equal(loose(play(createTracker(), carryOn)), 1, `carry on after ${slip}`);
    assert.equal(loose(play(createTracker(), snapBack)), 1, `snap back after ${slip}`);
  }
});

test("stopping for four beats stops the band, once", () => {
  const tracker = createTracker();
  play(tracker, even(20, 500));
  assert.equal(tracker.level, 3);
  assert.equal(tracker.idle(9500 + 1990), false);
  assert.equal(tracker.level, 3);
  assert.equal(tracker.idle(9500 + 2010), true);
  assert.equal(tracker.level, 0);
  assert.equal(tracker.idle(9500 + 3000), false);
  assert.equal(tracker.tap(13000).verdict, "start");
});

test("fast players still get 1.2 s before the band stops", () => {
  const tracker = createTracker();
  play(tracker, even(20, 150));
  assert.equal(tracker.idle(2850 + 1190), false);
  assert.equal(tracker.idle(2850 + 1210), true);
});

test("a tap after a long gap starts a new run even if nobody checked", () => {
  const tracker = createTracker();
  play(tracker, even(20, 250));
  const beat = tracker.tap(4750 + 1300);
  assert.deepEqual([beat.verdict, beat.level], ["start", 0]);
});

test("extreme taps stay finite and never build a band by accident", () => {
  const cases = {
    "all at once": [0, 0, 0, 0, 0, 0, 0, 0],
    "fifteen a second": even(60, 66),
    "three seconds apart": even(10, 3000),
    "a double hit now and then": even(40, 250).flatMap((t, i) => (i % 5 === 4 ? [t, t + 9] : [t])),
  };
  for (const [name, taps] of Object.entries(cases)) {
    for (const beat of play(createTracker(), taps)) {
      if (beat.offset !== null) assert.ok(Number.isFinite(beat.offset), name);
      if (beat.score !== null) assert.ok(beat.score >= 0 && beat.score <= 100, name);
      if (beat.period !== null) assert.ok(beat.period >= 60 && beat.period <= 2500, name);
    }
  }
  assert.equal(play(createTracker(), cases["all at once"]).at(-1).level, 0);
  assert.equal(play(createTracker(), cases["three seconds apart"]).at(-1).level, 0);
  assert.equal(play(createTracker(), cases["fifteen a second"]).at(-1).level, 4);
});

test("grades change exactly where they should", () => {
  const table = [[100, "S"], [95, "S"], [94.9, "A"], [88, "A"], [87.9, "B"], [78, "B"], [77.9, "C"], [62, "C"], [61.9, "D"], [0, "D"]];
  for (const [evenness, grade] of table) assert.equal(gradeFor(evenness), grade, String(evenness));
});

const takeOf = (length, taps) => {
  const take = createTake(length);
  const beats = taps.map((ms) => take.tap(ms));
  return { take, beats, result: take.result() };
};

test("players of different skill get the grade the design promises", () => {
  for (const [noise, grade] of [[0.025, "S"], [0.04, "A"], [0.085, "B"], [0.12, "C"], [0.3, "D"]]) {
    const scores = Array.from({ length: 200 }, (_, seed) => takeOf(64, person(65, 222, noise, seed + 1)).result.evenness);
    assert.equal(gradeFor(median(scores)), grade, `noise ${noise} scored ${median(scores)}`);
  }
});

test("a casual player hears the whole band in most takes", () => {
  const full = Array.from({ length: 200 }, (_, seed) => takeOf(64, person(65, 222, 0.085, seed + 1)).result.levels.includes(4));
  assert.ok(full.filter(Boolean).length > 140, `${full.filter(Boolean).length} of 200`);
});

test("a take is the melody plus one closing tap", () => {
  const { take, beats, result } = takeOf(8, even(9, 300));
  assert.deepEqual(beats.map((b) => b.left), [8, 7, 6, 5, 4, 3, 2, 1, 0]);
  assert.deepEqual(beats.map((b) => b.done), [false, false, false, false, false, false, false, false, true]);
  assert.equal(result.evenness, 100);
  assert.equal(result.grade, "S");
  assert.equal(take.tap(2700), null);
  assert.equal(take.result().taps.length, 9);
});

test("a take has no result until it is finished", () => {
  const take = createTake(8);
  assert.equal(take.evenness, null);
  for (const ms of even(8, 300)) take.tap(ms);
  assert.equal(take.evenness, 100);
  assert.equal(take.result(), null);
});

test("a result keeps the timing, the band and the speed", () => {
  const { result } = takeOf(12, even(13, 250, 91234.5));
  assert.deepEqual(result.taps, even(13, 250));
  assert.deepEqual(result.levels, [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2]);
  assert.deepEqual(result.offsets.slice(0, 3), [null, null, 0]);
  assert.equal(result.tps, 4);
});

test("judging the saved times again gives exactly the same take", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { result } = takeOf(64, person(65, 233.3, 0.026, seed).map((ms) => ms + 5000.0333));
    assert.deepEqual(judge(result.taps), result);
  }
});

test("a break in the middle of a take is scored as a miss, not forgotten", () => {
  const before = even(20, 250);
  const { beats, result } = takeOf(39, [...before, ...even(20, 250, before.at(-1) + 2000)]);
  assert.equal(beats[20].verdict, "wild");
  assert.equal(beats[20].score, 0);
  assert.ok(result.evenness < 98 && result.evenness > 90, String(result.evenness));
});

test("a take stalls after two and a half seconds, but not before it starts", () => {
  const take = createTake(8);
  assert.equal(take.stalled(60000), false);
  take.tap(1000);
  assert.equal(take.stalled(3400), false);
  assert.equal(take.stalled(3600), true);
  for (const ms of even(8, 300, 3600)) take.tap(ms);
  assert.equal(take.stalled(60000), false);
});
