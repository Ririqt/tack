// Runs in the page. Plays the real sound engine into an offline render and
// measures what comes out.
"use strict";
(() => {
  const RATE = 48000;
  const seconds = (n) => Math.round(n * RATE);
  const decibels = (power) => 10 * Math.log10(power + 1e-12);

  /** Repeatable luck, so that two renders can be compared. */
  function seed(value) {
    let s = value >>> 0;
    Math.random = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  }

  /** `play(engine)` schedules sound; `later` maps a time in seconds to something done then. */
  async function render(length, play, later = {}) {
    const context = new OfflineAudioContext(2, seconds(length), RATE);
    Object.defineProperty(context, "state", { value: "running" }); // offline clocks only report it once rendering
    const engine = new Tack.AudioEngine({ createContext: () => context });
    engine.unlock();
    for (const [time, action] of Object.entries(later)) {
      context.suspend(Number(time)).then(() => {
        action(engine);
        context.resume();
      });
    }
    play(engine);
    const buffer = await context.startRendering();
    return [buffer.getChannelData(0), buffer.getChannelData(1)];
  }

  /**
   * `taps` even taps from the top of a melody, starting a tenth of a second in.
   * Each is made when its moment comes, as in the game, and has its own luck.
   */
  function tune(id, level, { taps = 48, gap = 0.2, tail = 1 } = {}) {
    const melody = Tack.findMelody(id);
    const later = {};
    for (let i = 0; i < taps; i++) {
      later[0.1 + i * gap] = (engine) => {
        seed(i + 1);
        engine.strike(melody, i % melody.steps.length, { level, period: gap * 1000 });
      };
    }
    return render(0.1 + taps * gap + tail, () => {}, later);
  }

  function biquad(samples, [b0, b1, b2, a1, a2]) {
    const out = new Float32Array(samples.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      out[i] = y;
    }
    return out;
  }
  const slice = (samples, from, to) => samples.subarray(seconds(from), to === undefined ? samples.length : seconds(to));
  const power = (samples) => samples.reduce((sum, v) => sum + v * v, 0) / samples.length;
  const peak = (samples) => samples.reduce((most, v) => Math.max(most, Math.abs(v)), 0);

  /** Loudness as heard (ITU-R BS.1770 weighting, for 48 kHz), in LUFS. */
  function loudness(channels) {
    const weigh = (samples) => biquad(
      biquad(samples, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]),
      [1, -2, 1, -1.99004745483398, 0.99007225036621]);
    return -0.691 + decibels(channels.reduce((sum, samples) => sum + power(weigh(samples)), 0));
  }

  /** Average level in dB in each third of an octave from 50 Hz up. */
  function spectrum(channels) {
    const size = 8192;
    const bands = new Float64Array(26);
    for (const samples of channels) {
      for (let start = 0; start + size <= samples.length; start += size) {
        const re = new Float64Array(size);
        const im = new Float64Array(size);
        for (let i = 0; i < size; i++) re[i] = samples[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
        fourier(re, im);
        for (let k = 1; k < size / 2; k++) {
          const band = Math.round(3 * Math.log2((k * RATE) / size / 50));
          if (band >= 0 && band < bands.length) bands[band] += re[k] * re[k] + im[k] * im[k];
        }
      }
    }
    return Array.from(bands, (sum) => decibels((sum * RATE) / size / channels[0].length));
  }

  function fourier(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let half = 1; half < n; half *= 2) {
      const turn = -Math.PI / half;
      for (let k = 0; k < half; k++) {
        const c = Math.cos(turn * k);
        const s = Math.sin(turn * k);
        for (let i = k; i < n; i += 2 * half) {
          const x = re[i + half] * c - im[i + half] * s;
          const y = re[i + half] * s + im[i + half] * c;
          re[i + half] = re[i] - x;
          im[i + half] = im[i] - y;
          re[i] += x;
          im[i] += y;
        }
      }
    }
  }

  /** How far a recording is from a pitch, in cents, from the strongest nearby frequency. */
  function centsFrom(samples, frequency) {
    const strength = (f) => {
      let re = 0, im = 0;
      for (let i = 0; i < samples.length; i++) {
        const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / samples.length);
        re += samples[i] * window * Math.cos((2 * Math.PI * f * i) / RATE);
        im += samples[i] * window * Math.sin((2 * Math.PI * f * i) / RATE);
      }
      return re * re + im * im;
    };
    let best = 0, most = 0;
    for (let cents = -80; cents <= 80; cents += 2) {
      const now = strength(frequency * 2 ** (cents / 1200));
      if (now > most) [best, most] = [cents, now];
    }
    return best;
  }

  window.studio = { RATE, seed, render, tune, slice, power, peak, decibels, loudness, spectrum, centsFrom };
})();
