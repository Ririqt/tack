// How the instruments and the band sound together, melody by melody.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { launch, missing, IDS } = require("./harness.js");

let site;
let page;
before(async () => {
  if (missing) return;
  site = await launch();
  page = await site.studio();
});
after(() => site && site.close());

const measured = (name, body) => test(name, { skip: missing, timeout: 120000 }, body);

measured("every melody with the whole band is loud, balanced, wide and never clips", async () => {
  const takes = await page.evaluate(async (ids) => {
    const measure = async (id) => {
      const [left, right] = await studio.tune(id, 4);
      const apart = left.map((v, i) => v - right[i]);
      return [id, {
        peak: Math.max(studio.peak(left), studio.peak(right)),
        loudness: studio.loudness([left, right]),
        width: studio.decibels(studio.power(apart)) - studio.decibels(studio.power(left)),
        lean: Math.abs(studio.decibels(studio.power(left)) - studio.decibels(studio.power(right))),
      }];
    };
    return Object.fromEntries(await Promise.all(ids.map(measure)));
  }, IDS);
  const middle = Object.values(takes).map((t) => t.loudness).sort((a, b) => a - b)[IDS.length >> 1];
  for (const [id, take] of Object.entries(takes)) {
    assert.ok(take.peak < 0.98, `${id} peaks at ${take.peak}`);
    assert.ok(take.loudness > -20 && take.loudness < -12, `${id} is at ${take.loudness} LUFS`);
    assert.ok(Math.abs(take.loudness - middle) <= 3, `${id} is ${take.loudness - middle} dB from the others`);
    assert.ok(take.width > -20 && take.width < 0, `${id} width ${take.width}`);
    assert.ok(take.lean < 3, `${id} leans ${take.lean} dB to one side`);
  }
});

measured("each layer of the band can be heard joining", async () => {
  const levels = await page.evaluate(async (ids) => {
    const measure = async (id, level) => {
      const sound = await studio.tune(id, level, { taps: 16, tail: 0.3 });
      return { all: studio.loudness(sound), bands: studio.spectrum(sound) };
    };
    const levels = (id) => Promise.all([0, 1, 2, 3, 4].map((level) => measure(id, level)));
    return Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await levels(id)])));
  }, IDS);
  for (const [id, steps] of Object.entries(levels)) {
    for (let level = 1; level <= 4; level++) {
      const floor = steps[4].all - 45; // changes quieter than this do not count
      const gains = steps[level].bands.map((now, i) => (now > floor ? now - Math.max(steps[level - 1].bands[i], floor) : 0));
      assert.ok(Math.max(...gains) >= 2, `${id} level ${level} adds ${gains.map((g) => g.toFixed(1))}`);
    }
    const whole = steps[4].all - steps[0].all;
    assert.ok(whole >= 1.5 && whole <= 8, `${id}: the band adds ${whole.toFixed(1)} dB in all`);
  }
});

measured("every instrument plays in tune over its whole range", async () => {
  const off = await page.evaluate(async (ids) => {
    const measure = async (id, midi, i) => {
      const [left, right] = await studio.render(0.5, (engine) => engine.strike(Tack.findMelody(id), i, { level: 0, period: 600, at: 0.1 }));
      const mono = studio.slice(left.map((v, n) => v + right[n]), 0.11, 0.3);
      return [id, midi, studio.centsFrom(mono, 440 * 2 ** ((midi - 69) / 12))];
    };
    return Promise.all(ids.flatMap((id) => {
      const { steps } = Tack.findMelody(id);
      const single = steps.flatMap((step, i) => (step.notes.length === 1 ? [[step.notes[0].midi, i]] : []));
      single.sort((a, b) => a[0] - b[0]);
      return [single[0], single[Math.floor(single.length / 2)], single.at(-1)].map(([midi, i]) => measure(id, midi, i));
    }));
  }, IDS);
  for (const [id, midi, cents] of off) assert.ok(Math.abs(cents) <= 10, `${id} note ${midi} is ${cents} cents off`);
});

measured("fifteen taps a second stay clean", async () => {
  const takes = await page.evaluate((ids) => Promise.all(ids.map(async (id) => {
    const sound = await studio.tune(id, 4, { taps: 60, gap: 1 / 15 });
    return [id, Math.max(...sound.map(studio.peak)), studio.loudness(sound.map((side) => studio.slice(side, 1, 4)))];
  })), IDS);
  for (const [id, peak, loudness] of takes) assert.ok(peak < 0.98 && loudness < -9, `${id} peaks at ${peak}, ${loudness} LUFS`);
});

measured("the page raised no errors while playing", async () => {
  assert.deepEqual(page.problems, []);
});
