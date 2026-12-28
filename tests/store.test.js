"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createStore } = require("../store.js");
const { judge } = require("../groove.js");
const { even, person } = require("./tapper.js");

const melodies = [{ id: "sunny", steps: Array(8) }, { id: "bach", steps: Array(12) }];
const steady = judge(even(9, 300));
const shaky = judge(person(9, 300, 0.12, 4).map((ms, _, all) => ms - all[0]));
const fresh = { total: 0, melody: "sunny", sound: true, guide: true, met: false, best: {} };

/** localStorage as browsers have it: strings only, null for a missing key. */
function memory(contents = {}) {
  const items = new Map(Object.entries(contents));
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => void items.set(key, String(value)),
  };
}

test("starts clean", () => {
  assert.deepEqual(createStore(memory(), melodies).data, fresh);
});

test("carries over what the first version saved", () => {
  const old = memory({
    "tack01.totalTacks": "1234", "tack01.activeBank": "bach", "tack01.soundEnabled": "false", "tack01.bestScore": "99",
  });
  assert.deepEqual(createStore(old, melodies).data, { total: 1234, melody: "bach", sound: false, guide: true, met: false, best: {} });
});

test("everything comes back on the next visit, including the take itself", () => {
  const storage = memory();
  const store = createStore(storage, melodies);
  store.data.total = 42;
  store.data.melody = "bach";
  store.data.sound = false;
  store.addTake("sunny", shaky);
  store.save();
  assert.deepEqual(createStore(storage, melodies).data, { total: 42, melody: "bach", sound: false, guide: true, met: false, best: { sunny: shaky } });
});

test("remembers who has been past the menu", () => {
  const storage = memory();
  const store = createStore(storage, melodies);
  store.data.met = true;
  store.save();
  assert.equal(createStore(storage, melodies).data.met, true);
  const odd = memory({ "tack.save": JSON.stringify({ ...fresh, met: "yes" }) });
  assert.equal(createStore(odd, melodies).data.met, false);
});

test("only a better take replaces the best", () => {
  const store = createStore(memory(), melodies);
  assert.equal(store.addTake("sunny", shaky), true);
  assert.equal(store.addTake("sunny", steady), true);
  assert.equal(store.addTake("sunny", shaky), false);
  assert.equal(store.addTake("sunny", steady), false);
  assert.equal(store.data.best.sunny, steady);
  assert.equal(store.data.best.bach, undefined);
});

test("damaged saves are repaired instead of breaking the game", () => {
  const good = { total: 7, melody: "bach", sound: false, best: { sunny: steady.taps } };
  const kept = { total: 7, melody: "bach", sound: false, guide: true, met: false, best: { sunny: steady } };
  const saved = (changes) => JSON.stringify({ ...good, ...changes });
  const cases = [
    ["intact", saved({}), kept],
    ["cut off", saved({}).slice(0, 40), fresh],
    ["empty", "", fresh],
    ["not an object", "[1, 2]", fresh],
    ["null", "null", fresh],
    ["negative total", saved({ total: -5 }), { ...kept, total: 0 }],
    ["total is text", saved({ total: "lots" }), { ...kept, total: 0 }],
    ["endless total", '{"total":1e999}', fresh],
    ["unknown melody", saved({ melody: "polka" }), { ...kept, melody: "sunny" }],
    ["guide is off", saved({ guide: false }), { ...kept, guide: false }],
    ["guide is text", saved({ guide: "no" }), kept],
    ["sound is text", saved({ sound: "no" }), { ...kept, sound: true }],
    ["best is gone", saved({ best: null }), { ...kept, best: {} }],
    ["best without taps", saved({ best: { sunny: { grade: "S", evenness: 100 } } }), { ...kept, best: {} }],
    ["best of another length", saved({ best: { sunny: even(20, 300) } }), { ...kept, best: {} }],
    ["best with a hole", saved({ best: { sunny: [0, 300, null, 900, 1200, 1500, 1800, 2100, 2400] } }), { ...kept, best: {} }],
    ["best running backwards", saved({ best: { sunny: even(9, 300).reverse() } }), { ...kept, best: {} }],
    ["best of an unknown melody", saved({ best: { polka: steady.taps } }), { ...kept, best: {} }],
  ];
  for (const [name, text, expected] of cases) {
    assert.deepEqual(createStore(memory({ "tack.save": text }), melodies).data, expected, name);
  }
});

test("a save that cannot be read falls back to the first version's totals", () => {
  const storage = memory({ "tack.save": "{", "tack01.totalTacks": "500" });
  assert.equal(createStore(storage, melodies).data.total, 500);
});

test("blocked or full storage never stops the game", () => {
  const refuse = () => { throw new Error("denied"); };
  const blocked = { getItem: refuse, setItem: refuse };
  const full = { getItem: () => null, setItem: refuse };
  for (const [name, storage] of Object.entries({ blocked, full, missing: null })) {
    const store = createStore(storage, melodies);
    assert.deepEqual(store.data, fresh, name);
    store.data.total = 3;
    assert.equal(store.addTake("sunny", steady), true, name);
    store.save();
    assert.equal(store.data.total, 3, name);
    assert.equal(store.data.best.sunny, steady, name);
  }
});

test("two open tabs add up instead of overwriting each other", () => {
  const storage = memory({ "tack.save": JSON.stringify({ total: 100, melody: "sunny", sound: true, best: {} }) });
  const one = createStore(storage, melodies);
  const two = createStore(storage, melodies);
  one.data.total += 10;
  one.addTake("sunny", steady);
  one.save();
  two.data.total += 5;
  two.addTake("sunny", shaky);
  two.save();
  two.save();
  const next = createStore(storage, melodies).data;
  assert.equal(next.total, 115);
  assert.deepEqual(next.best.sunny, steady);
});

test("clearing the browser's data mid-game does not shrink the total", () => {
  const storage = memory({ "tack.save": '{"total":100}' });
  const store = createStore(storage, melodies);
  store.data.total += 1;
  storage.setItem("tack.save", "");
  store.save();
  assert.equal(store.data.total, 101);
  assert.equal(createStore(storage, melodies).data.total, 101);
});
