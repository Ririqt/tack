// Simulated players. Tapping is modelled the usual way: an internal clock and
// the finger each add their own noise, the tempo wanders a little, and the
// keyboard only reports every 8 ms.
"use strict";

function random(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

function gauss(rand) {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Perfectly even taps, `beat` ms apart. */
function even(count, beat, from = 0) {
  return Array.from({ length: count }, (_, i) => from + i * beat);
}

/** A person: `noise` is how much their beat varies, as a fraction of it. */
function person(count, beat, noise, seed) {
  const rand = random(seed);
  const sd = noise * beat;
  const finger = sd * 0.45;
  const clock = Math.sqrt(sd * sd - 2 * finger * finger);
  const taps = [];
  let time = 0;
  let pace = beat;
  for (let i = 0; i < count; i++) {
    pace *= 1 + gauss(rand) * 0.002;
    time += pace + gauss(rand) * clock;
    taps.push(Math.ceil((time + gauss(rand) * finger) / 8) * 8);
  }
  return taps.sort((a, b) => a - b);
}

module.exports = { even, person };
