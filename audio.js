/* TACK-01 sound
 * Every sound is made in the browser: eight instruments, a small band that only
 * moves when the player taps, and a room for them to stand in.
 *
 *   key clicks ───────────────────────────┐
 *   instruments and band ─┬───────────────┼─► limiter ─► speakers
 *                         ├─► room ───────┤
 *                         └─► echo ───────┘
 *
 * The limiter is a plain curve. The browser's own compressor would delay every
 * sound by about 6 ms, and a tap must never feel late.
 */
(function (root) {
  "use strict";

  // How each instrument sits in the mix. `room` and `echo` are how much of it is
  // sent there, `sway` a drift from side to side, `second` how loud it plays the
  // harmony when that is in its own voice.
  const MIX = {
    kalimba: { level: 0.53, room: 0.2, echo: 0.2 },
    string: { level: 0.68, room: 0.3 },
    piano: { level: 0.54, room: 0.18, echo: 0.2, sway: 0.3 },
    pulse: { level: 1, room: 0.12, echo: 0.18 },
    musicbox: { level: 0.57, room: 0.35, echo: 0.08, second: 0.45 },
    felt: { level: 0.67, room: 0.35 },
    harp: { level: 0.69, room: 0.35, second: 0.5 },
    buzz: { level: 0.95, room: 0.15, echo: 0.06, second: 0.6 },
    bowed: { level: 1.3, room: 0.4 },
    bass: { level: 0.95 },
    pad: { level: 1.05, room: 0.3 },
    drums: { level: 1, room: 0.08 },
  };

  // Each hit is a pitched thump that drops, or a burst of coloured noise.
  const KITS = {
    shaker: {
      k: [{ from: 125, to: 52, peak: 0.6, fall: 0.26 }],
      s: [{ noise: "snap", peak: 0.5, fall: 0.14 }],
      h: [{ noise: "hiss", peak: 0.4, rise: 0.012, fall: 0.08 }],
      crash: 0.12,
    },
    brush: {
      k: [{ from: 90, to: 48, peak: 0.62, fall: 0.28 }],
      s: [{ noise: "brush", peak: 0.38, rise: 0.02, fall: 0.2 }],
      h: [{ noise: "hiss", peak: 0.24, rise: 0.004, fall: 0.05 }],
      crash: 0.08,
    },
    dusty: {
      k: [{ from: 115, to: 46, peak: 0.75, fall: 0.34 }],
      s: [{ noise: "snap", peak: 0.42, fall: 0.18 }, { from: 230, to: 170, peak: 0.16, fall: 0.12 }],
      h: [{ noise: "brush", peak: 0.26, fall: 0.06 }],
      crash: 0.1,
    },
    pop: {
      k: [{ from: 170, to: 50, peak: 0.7, fall: 0.22 }],
      s: [
        { noise: "snap", peak: 0.26, fall: 0.03 },
        { noise: "snap", peak: 0.26, fall: 0.03, after: 0.011 },
        { noise: "snap", peak: 0.36, fall: 0.16, after: 0.023 },
      ],
      h: [{ noise: "hiss", peak: 0.4, fall: 0.06 }],
      crash: 0.16,
    },
    train: {
      k: [{ from: 105, to: 50, peak: 0.6, fall: 0.18 }],
      s: [{ noise: "brush", peak: 0.42, rise: 0.003, fall: 0.11 }],
      h: [{ noise: "hiss", peak: 0.28, fall: 0.045 }],
      crash: 0.14,
    },
  };

  // Overtones of the waves that are drawn rather than built in, from the first up.
  const WAVES = {
    hammer: [1, 0.62, 0.38, 0.26, 0.15, 0.1, 0.03, 0.05, 0.04, 0.03, 0.02, 0.015],
    air: [1, 0.5, 0.26, 0.15, 0.09, 0.05],
    reed: Array.from({ length: 24 }, (_, n) => Math.sin(Math.PI * (n + 1) * 0.3) / (n + 1)),
  };

  const DEFAULT_BEAT = 0.25; // seconds, until the player has set one
  const WAIT_AT_MOST = 1000; // ms a tap may wait for the browser to allow sound
  const STUCK_AFTER = 900; // ms without a sign of life
  const REOPEN_EVERY = 5000; // ms, in case there is no sound card at all
  const MOST_VOICES = 16;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const frequencyOf = (midi) => 440 * 2 ** ((midi - 69) / 12);
  /** 1, give or take `amount`: no two taps are quite the same. */
  const about = (amount) => 1 + (Math.random() * 2 - 1) * amount;

  // ---- Sounds that are worked out sample by sample, ahead of time

  const RATE = 48000; // browsers convert if the speakers run at another rate
  const samples = (seconds) => new Float32Array(Math.floor(RATE * seconds));
  const noise = () => Math.random() * 2 - 1;

  /** Noise with a colour: everything below `low` and above `high` is taken out. */
  function colouredNoise(low, high) {
    const out = samples(0.5);
    const down = 1 - Math.exp((-2 * Math.PI * high) / RATE);
    const up = 1 - Math.exp((-2 * Math.PI * low) / RATE);
    let a = 0, b = 0, c = 0, d = 0, most = 0;
    for (let i = 0; i < out.length; i++) {
      a += down * (noise() - a);
      b += down * (a - b);
      c += up * (b - c);
      d += up * (b - c - d);
      out[i] = b - c - d;
      most = Math.max(most, Math.abs(out[i]));
    }
    return out.map((v) => v / most);
  }

  /** A key going down or coming back up: a soft tap. It stays well under the notes. */
  function keySound({ click, ring, knock, from, to, length }) {
    const out = samples(length);
    const damping = 0.86;
    const spin = 2 * damping * Math.cos((2 * Math.PI * ring) / RATE);
    let y1 = 0, y2 = 0, turn = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE;
      const y = noise() * Math.exp(-t / 0.004) + spin * y1 - damping * damping * y2;
      y2 = y1;
      y1 = y;
      turn += (2 * Math.PI * from * (to / from) ** Math.min(1, t / 0.026)) / RATE;
      out[i] = click * y + knock * Math.sin(turn) * Math.exp(-t / 0.009);
    }
    return out;
  }

  /** The room, as one ear hears it: noise that dies away, its highs first. */
  function roomSound(seconds) {
    const out = samples(seconds);
    const start = Math.floor(RATE * 0.012);
    const fade = Math.exp(-6.9 / (RATE * seconds));
    const dull = Math.exp(-1 / (RATE * 0.22));
    let level = 1, open = 0.6, smooth = 0;
    for (let i = start; i < out.length; i++) {
      smooth += (0.12 + open) * (noise() - smooth);
      out[i] = smooth * level * Math.min(1, (i - start) / (RATE * 0.006));
      level *= fade;
      open *= dull;
    }
    return out;
  }

  /**
   * A plucked string: one burst sent round a loop as long as the note's wave,
   * losing a little of its brightness on every trip (Karplus and Strong, 1983).
   */
  function pluckedString(frequency, { bright, position, ...shape }) {
    const sustain = shape.sustain * clamp(Math.sqrt(262 / frequency), 0.5, 1.4);
    const out = samples(clamp(sustain, 1, 2.4));
    const smoothing = 0.5 - 0.3 * bright;
    const loop = RATE / frequency - smoothing;
    const size = Math.floor(loop - 0.1);
    const fraction = loop - size; // the loop is never a whole number of samples
    const nudge = (1 - fraction) / (1 + fraction);
    const loss = 10 ** (-3 / (frequency * sustain));

    // The burst holds every overtone of a string plucked at `position`.
    const line = new Float32Array(size);
    for (let n = 1; n * frequency < 9000; n++) {
      const height = Math.sin(Math.PI * n * position) / n ** (1.5 - 0.7 * bright);
      const start = (n * n * 2.399) % (2 * Math.PI); // scattered, but the same every time
      const [c, s] = [Math.cos((2 * Math.PI * n) / size), Math.sin((2 * Math.PI * n) / size)];
      let x = Math.cos(start), y = Math.sin(start);
      for (let i = 0; i < size; i++) {
        line[i] += height * y;
        [x, y] = [x * c - y * s, y * c + x * s];
      }
    }

    const opening = RATE * 0.12;
    let before = 0, inBefore = 0, outBefore = 0, energy = 0;
    for (let i = 0; i < out.length; i++) {
      const x = line[i % size];
      out[i] = x;
      if (i < opening) energy += x * x;
      const smooth = loss * ((1 - smoothing) * x + smoothing * before);
      before = x;
      outBefore = nudge * smooth + inBefore - nudge * outBefore;
      inBefore = smooth;
      line[i % size] = outBefore;
    }
    const even = 0.2 / Math.sqrt(energy / opening); // every pitch equally loud
    const fadeIn = RATE * 0.0008;
    const fadeOut = RATE * 0.1;
    return out.map((v, i) => v * even * Math.min(1, i / fadeIn, (out.length - i) / fadeOut));
  }

  const STRINGS = {
    string: { bright: 0.75, sustain: 2.4, position: 0.12 },
    harp: { bright: 0.1, sustain: 3.2, position: 0.36 },
  };
  /** Strings are worked out for every third pitch; the ones between are shifted. */
  const nearestString = (midi) => Math.round(midi / 3) * 3;

  // Each gives one list of samples per ear.
  const SOUNDS = {
    room: () => [roomSound(1.3), roomSound(1.3)],
    down: () => [keySound({ click: 0.006, ring: 1500, knock: 0.028, from: 170, to: 80, length: 0.045 })],
    up: () => [keySound({ click: 0.003, ring: 2000, knock: 0.01, from: 230, to: 150, length: 0.03 })],
    thump: () => [colouredNoise(60, 420)],
    snap: () => [colouredNoise(700, 3200)],
    brush: () => [colouredNoise(2200, 7000)],
    hiss: () => [colouredNoise(7000, 16000)],
  };

  function workOut(name) {
    if (SOUNDS[name]) return SOUNDS[name]();
    const [voice, midi] = name.split(" ");
    return [pluckedString(frequencyOf(Number(midi)), STRINGS[voice])];
  }

  /** Every worked-out sound a melody needs. */
  function soundsFor(melody) {
    const names = new Set(Object.keys(SOUNDS));
    if (STRINGS[melody.voice]) {
      for (const step of [...melody.steps, melody.ending]) {
        for (const note of step.notes) names.add(`${melody.voice} ${nearestString(note.midi)}`);
      }
    }
    return names;
  }

  const idle = () => new Promise((resolve) => {
    if (root.requestIdleCallback) root.requestIdleCallback(resolve, { timeout: 500 });
    else setTimeout(resolve, 30);
  });

  // ---- The instruments. Each fills one voice with one note.

  const INSTRUMENTS = {
    kalimba(engine, voice, { frequency, at, touch, ring }) {
      const fall = clamp(1.5 * Math.sqrt(440 / frequency), 0.9, 1.9) * ring;
      engine.ring(voice, { frequency, peak: 0.5, fall, at });
      engine.ring(voice, { frequency: frequency * 2, peak: 0.07 * touch, fall: fall * 0.4, at });
      engine.ring(voice, { frequency: frequency * 5.4, peak: 0.07 * touch * touch, rise: 0.001, fall: 0.18, at });
      engine.burst(voice, { noise: "thump", peak: 0.22, fall: 0.05, at });
    },

    string(engine, voice, note) {
      engine.pluck(voice, note, "string");
    },

    harp(engine, voice, note) {
      engine.pluck(voice, note, "harp");
    },

    piano(engine, voice, { frequency, at, touch, ring }) {
      const fall = clamp(2.3 * (262 / frequency) ** 0.4, 1.1, 2.6) * ring;
      const body = engine.ring(voice, { frequency, peak: 0.42, rise: 0.002, fall, at });
      engine.bend(voice, body, { frequency, depth: 1.15 * touch * touch, fall: fall * 0.45, at });
      const bell = Math.min(frequency * 14, 9000);
      engine.ring(voice, { frequency: bell, peak: 0.035 * touch * touch, rise: 0.001, fall: 0.22, at });
    },

    pulse(engine, voice, { frequency, at, touch, ring }) {
      const to = engine.filter(voice, { from: 1200 + 3600 * touch, to: 800, over: 0.09, q: 2.5, at });
      engine.ring(voice, { wave: "reed", frequency, peak: 0.42, fall: 0.8 * ring, at, to });
      engine.ring(voice, { wave: "reed", frequency, detune: 9, peak: 0.18, fall: 0.8 * ring, at, to });
    },

    musicbox(engine, voice, { frequency, at, touch, ring }) {
      const fall = clamp(2 * Math.sqrt(440 / frequency), 1.1, 2.4) * ring;
      const depth = clamp(330 / frequency, 0.3, 1); // low tines need overtones to be heard
      engine.ring(voice, { frequency, peak: 0.4, rise: 0.001, fall, at });
      engine.ring(voice, { frequency: frequency * 2, peak: 0.16 * depth, rise: 0.001, fall: fall * 0.6, at });
      engine.ring(voice, { frequency: frequency * 3, peak: 0.1 * depth, rise: 0.001, fall: fall * 0.4, at });
      engine.ring(voice, { frequency: Math.min(frequency * 6.27, 9500), peak: 0.06 * touch, rise: 0.001, fall: 0.3, at });
    },

    felt(engine, voice, { frequency, at, touch, ring }) {
      const bright = clamp(frequency * 7 * touch, 1100, 4200);
      const to = engine.filter(voice, { from: bright, to: clamp(frequency * 2.5, 600, 1600), over: 0.25, q: 0.5, at });
      engine.ring(voice, { wave: "hammer", frequency, detune: -1.5, peak: 0.24, rise: 0.004, fall: 1 * ring, at, to });
      engine.ring(voice, { wave: "hammer", frequency, detune: 1.5, peak: 0.24, rise: 0.004, fall: 3 * ring, at, to });
      engine.burst(voice, { noise: "thump", peak: 0.16, fall: 0.07, at });
    },

    buzz(engine, voice, { frequency, at, beat, ring }) {
      const until = at + clamp(beat * 0.92, 0.05, 0.24) * (ring > 1 ? 4 : 1);
      const to = engine.filter(voice, { from: 3400, to: 1900, over: 0.05, q: 1.2, at });
      const wings = [
        engine.hold(voice, { wave: "sawtooth", frequency, peak: 0.2, rise: 0.006, until, release: 0.04, at, to }),
        engine.hold(voice, { wave: "square", frequency: frequency / 2, peak: 0.06, rise: 0.006, until, release: 0.04, at, to }),
      ];
      engine.shake(voice, wings, { rate: 27 * about(0.1), cents: 16, at, until: until + 0.04 });
    },

    /** Round and low, with enough overtone to be heard on a phone. */
    bass(engine, voice, { frequency, at, fall }) {
      engine.ring(voice, { frequency, peak: 0.42, rise: 0.006, fall, at });
      engine.ring(voice, { frequency: frequency * 2, peak: 0.16, rise: 0.004, fall: fall * 0.6, at });
      engine.ring(voice, { frequency: frequency * 3, peak: 0.06, rise: 0.004, fall: fall * 0.35, at });
    },
  };

  /** What `part` is sounding at `index`, if it began on an earlier tap. */
  function underway(melody, index, part) {
    for (let back = 0; back <= index; back++) {
      const event = melody.steps[index - back][part];
      if (event) return back < event.hold ? { ...event, hold: event.hold - back } : null;
    }
    return null;
  }

  /** iPhones treat a page's sounds like a ringtone, which the silent switch
      turns off. As playback they are treated like music. Others ignore this. */
  function playLikeMusic() {
    try {
      if (root.navigator.audioSession) root.navigator.audioSession.type = "playback";
    } catch (_) {
      // Then the silent switch wins.
    }
  }

  function openContext() {
    const Context = root.AudioContext || root.webkitAudioContext;
    return Context ? new Context() : null;
  }

  class AudioEngine {
    constructor({ createContext = openContext } = {}) {
      this.enabled = true;
      this.createContext = createContext;
      this.ctx = null;
      this.level = 0; // how much of the band played the last tap
      this.voices = [];
      this.held = {}; // the bass, chord and bowed notes that last until the next one
      this.waiting = null; // the latest tap made before sound was allowed
      this.airless = false; // the room is shut after a hush
      this.sleeping = 0;
      this.pulse = null; // the last sign of life from the sound card
      this.reopened = -Infinity;
      this.worked = new Map(); // sounds made ahead of time, as plain samples
      this.buffers = new Map(); // the same once the browser has them
      this.preparing = null;
    }

    get running() {
      return this.ctx !== null && this.ctx.state === "running";
    }

    /** The sound card's own clock, in seconds. */
    get now() {
      return this.ctx ? this.ctx.currentTime : 0;
    }

    // ---- What the game calls. Sounds start at `at` on that clock, or right away.

    /** Works out a melody's sounds in the page's idle moments, so no tap has to wait. */
    async prepare(melody) {
      this.preparing = melody;
      for (const name of soundsFor(melody)) {
        await idle();
        if (this.preparing !== melody) return;
        if (!this.buffers.has(name)) this.samplesOf(name);
      }
    }

    /** Call inside every tap: browsers only start sound from a real gesture. */
    unlock() {
      if (!this.enabled) return;
      clearTimeout(this.sleeping);
      if (this.ctx && this.stuck()) this.close();
      if (!this.ctx) this.open();
      if (this.ctx && this.ctx.state !== "running") Promise.resolve(this.ctx.resume()).catch(() => {});
    }

    /** After a call or a locked screen, phones can leave sound refusing to start,
        or claiming to run while its clock stands still. */
    stuck() {
      const at = performance.now();
      const { running, now: time } = this;
      const last = this.pulse;
      if (!last || last.running !== running || (running && last.time !== time)) {
        this.pulse = { running, time, at };
        return false;
      }
      return at - last.at > STUCK_AFTER && at - this.reopened > REOPEN_EVERY;
    }

    /** Gives up on this connection to the sound card; the next open() makes another. */
    close() {
      const old = this.ctx;
      old.onstatechange = null;
      Promise.resolve(old.close()).catch(() => {});
      this.ctx = this.pulse = null;
      this.reopened = performance.now();
      this.voices = [];
      this.held = {};
      this.level = 0;
      this.airless = false;
    }

    /** Resolves once sound comes out, or soon enough if it never will. */
    async ready() {
      for (let i = 0; i < 20 && this.enabled && this.ctx && !this.running; i++) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    }

    /** One tap: the note at `index`, or the closing chord just past the end. */
    strike(melody, index, { level = 0, period = null, at = this.now } = {}) {
      if (!this.enabled || !this.ctx) return;
      if (!this.running) {
        // Notes placed on a stopped clock would all sound together once it starts.
        const play = () => this.strike(melody, index, { level, period });
        this.waiting = { play, until: performance.now() + WAIT_AT_MOST };
        return;
      }
      at = Math.max(at, this.now);
      const beat = period ? period / 1000 : DEFAULT_BEAT;
      const closing = index >= melody.steps.length;
      const step = closing ? melody.ending : melody.steps[index];
      const joins = (layer) => level >= layer && this.level < layer;
      const part = (layer, name) => {
        if (level < layer) return null;
        return step[name] || (joins(layer) && !closing ? underway(melody, index, name) : null);
      };
      this.voices = this.voices.filter((voice) => voice.end > this.now);
      this.openAir(at, beat);

      this.click("down", at, 1);
      this.playTune(melody, step, { at, beat, closing });
      this.playBass(part(1, "bass"), { at, beat });
      if (level >= 2) this.playDrums(KITS[melody.kit], joins(2) ? "KH" : step.drums, { at, closing });
      this.playChord(part(3, "chord"), { at, beat });
      this.playHarmony(melody, part(4, "harmony"), { at, beat, closing });

      if (level < 3) this.letGo("chord", at, 0.25);
      if (level < 4) this.letGo("harmony", at, 0.25);
      this.level = level;
    }

    /** The key coming back up. */
    keyUp(at = this.now) {
      if (this.enabled && this.running) this.click("up", at, 1);
    }

    /** A button. */
    tick(at = this.now) {
      if (this.enabled && this.running) this.click("down", at, 0.7);
    }

    /** A run up the closing chord, for round numbers and new bests. */
    chime(melody, at = this.now) {
      if (!this.enabled || !this.running) return;
      const notes = melody.ending.notes.slice(-3).map((note) => note.midi);
      const up = notes[2] + 12 <= 91 ? 12 : 0;
      this.openAir(at, DEFAULT_BEAT);
      notes.forEach((midi, n) => {
        this.play("musicbox", midi + up, { at: at + n * 0.075, beat: DEFAULT_BEAT, level: 0.5, touch: 0.9, pan: (n - 1) * 0.3 });
      });
    }

    /** The player has paused: held notes fade, plucked ones ring out. */
    rest() {
      this.level = 0;
      for (const name of Object.keys(this.held)) this.letGo(name, this.now, 0.5);
    }

    /** Stops everything, the room included. */
    hush() {
      this.level = 0;
      this.waiting = null;
      this.held = {};
      if (!this.ctx) return;
      const at = this.now;
      for (const voice of this.voices) this.cut(voice, at, 0.04);
      this.voices = [];
      if (this.airless) return;
      this.airless = true;
      const { gain } = this.air;
      const now = gain.value;
      gain.cancelScheduledValues(at);
      gain.setValueAtTime(now, at);
      gain.linearRampToValueAtTime(0, at + 0.05);
    }

    /** The page is hidden: hush, and once that has faded give the speakers back. */
    sleep() {
      this.hush();
      clearTimeout(this.sleeping);
      this.sleeping = setTimeout(() => {
        if (this.running) Promise.resolve(this.ctx.suspend()).catch(() => {});
      }, 100);
    }

    // ---- The mixing desk

    open() {
      playLikeMusic();
      try {
        this.ctx = this.createContext();
      } catch (_) {
        // No sound card, or too many pages holding one. Play on in silence.
      }
      if (!this.ctx) return;
      const { ctx } = this;
      ctx.onstatechange = () => {
        if (ctx.state !== "running" || !this.waiting) return;
        const { play, until } = this.waiting;
        this.waiting = null;
        if (performance.now() <= until) play();
      };

      // Untouched up to 0.6, then bending towards 0.97. The curve covers -2 to 2.
      const limiter = ctx.createWaveShaper();
      limiter.curve = Float32Array.from({ length: 4097 }, (_, i) => {
        const x = (i / 2048 - 1) * 2;
        const over = Math.abs(x) - 0.6;
        return over <= 0 ? x : Math.sign(x) * (0.6 + 0.37 * Math.tanh(over / 0.37));
      });
      limiter.connect(ctx.destination);
      this.out = this.gain(0.45, limiter);
      this.air = this.gain(1, this.out); // what comes back from the room and the echo

      this.room = ctx.createConvolver();
      this.room.buffer = this.buffer(this.samplesOf("room"), ctx.sampleRate);
      this.room.connect(this.air);

      // Two delays passing the echo from side to side.
      const near = ctx.createDelay(1);
      const far = ctx.createDelay(1);
      const dull = ctx.createBiquadFilter();
      dull.frequency.value = 2400;
      this.echo = this.gain(1, near);
      near.connect(this.panner(-0.6, this.air));
      near.connect(far);
      far.connect(this.panner(0.6, this.gain(0.6, this.air)));
      far.connect(dull);
      dull.connect(this.gain(0.3, near));
      this.echoTimes = [near.delayTime, far.delayTime];

      this.strips = {};
      this.waves = {};
    }

    gain(value, to) {
      const node = this.ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    }

    panner(pan, to) {
      if (!this.ctx.createStereoPanner) return this.gain(1, to); // Safari before 14.1
      const node = this.ctx.createStereoPanner();
      node.pan.value = pan;
      node.connect(to);
      return node;
    }

    samplesOf(name) {
      if (!this.worked.has(name)) this.worked.set(name, workOut(name));
      return this.worked.get(name);
    }

    buffer(channels, rate = RATE) {
      const buffer = this.ctx.createBuffer(channels.length, channels[0].length, rate);
      channels.forEach((channel, n) => buffer.getChannelData(n).set(channel));
      return buffer;
    }

    sound(name) {
      if (!this.buffers.has(name)) {
        this.buffers.set(name, this.buffer(this.samplesOf(name)));
        this.worked.delete(name);
      }
      return this.buffers.get(name);
    }

    wave(name) {
      if (!WAVES[name]) return null;
      if (!this.waves[name]) {
        const heights = Float32Array.from([0, ...WAVES[name]]);
        this.waves[name] = this.ctx.createPeriodicWave(new Float32Array(heights.length), heights);
      }
      return this.waves[name];
    }

    /** An instrument's place at the desk, set up the first time it plays. */
    strip(name) {
      if (!this.strips[name]) {
        const { level, room, echo, sway } = MIX[name];
        const place = this.panner(0, this.out);
        const strip = this.gain(level, place);
        if (room) strip.connect(this.gain(room, this.room));
        if (echo) strip.connect(this.gain(echo, this.echo));
        if (sway && place.pan) {
          const drift = this.ctx.createOscillator();
          drift.frequency.value = 3.6;
          drift.connect(this.gain(sway, place.pan));
          drift.start();
        }
        this.strips[name] = strip;
      }
      return this.strips[name];
    }

    /** Lets the room back in after a hush, and keeps the echo in time with the player. */
    openAir(at, beat) {
      if (this.airless) {
        this.airless = false;
        this.air.gain.setTargetAtTime(1, at + 0.05, 0.15);
      }
      let time = beat * 1.5; // halfway between two later taps
      while (time > 0.6) time /= 2;
      for (const param of this.echoTimes) param.setTargetAtTime(time, at, 0.08);
    }

    // ---- Voices: one note each, with a fader of its own so it can be cut short

    voice(strip, { at, level = 1, pan = 0 }) {
      return this.join({ level, end: at, sources: [], fader: this.gain(level, this.panner(pan, this.strip(strip))) });
    }

    join(voice) {
      this.voices.push(voice);
      return voice;
    }

    cut(voice, at, fade) {
      if (voice.end <= at + fade) return;
      const { gain } = voice.fader;
      const now = voice.cut ? voice.level * clamp(1 - (at - voice.cut.at) / voice.cut.fade, 0, 1) : voice.level;
      gain.cancelScheduledValues(at);
      gain.setValueAtTime(now, at);
      gain.linearRampToValueAtTime(0, at + fade);
      voice.cut = { at, fade };
      voice.end = at + fade;
      for (const source of voice.sources) source.stop(at + fade);
    }

    letGo(name, at, fade) {
      if (this.held[name]) this.cut(this.held[name], at, fade);
      delete this.held[name];
    }

    /** Starts a source in a voice and remembers when the voice will be over. */
    start(voice, source, at, end) {
      source.start(at);
      source.stop(end);
      voice.sources.push(source);
      voice.end = Math.max(voice.end, end);
      return source;
    }

    oscillator(wave, frequency, detune, to) {
      const node = this.ctx.createOscillator();
      const drawn = this.wave(wave);
      if (drawn) node.setPeriodicWave(drawn);
      else node.type = wave;
      node.frequency.value = frequency;
      node.detune.value = detune;
      node.connect(to);
      return node;
    }

    /** A tone that is struck and dies away; `fall` is how long until it is gone. */
    ring(voice, { wave = "sine", frequency, detune = 0, peak, rise = 0.003, fall, at, to = voice.fader }) {
      const envelope = this.gain(0, to);
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(peak, at + rise);
      envelope.gain.setTargetAtTime(0, at + rise, fall / 6.9);
      const tone = this.oscillator(wave, frequency, detune + (about(3) - 1), envelope);
      return this.start(voice, tone, at, at + rise + fall);
    }

    /** A tone that lasts until it is let go. */
    hold(voice, { wave = "sine", frequency, detune = 0, peak, rise, until, release, at, to = voice.fader }) {
      const envelope = this.gain(0, to);
      const risen = Math.min(at + rise, until);
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(peak, risen);
      envelope.gain.setValueAtTime(peak, until);
      envelope.gain.linearRampToValueAtTime(0, until + release);
      return this.start(voice, this.oscillator(wave, frequency, detune, envelope), at, until + release);
    }

    /** Coloured noise, struck or brushed. */
    burst(voice, { noise, peak, rise = 0.001, fall, at }) {
      const envelope = this.gain(0, voice.fader);
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(peak, at + rise);
      envelope.gain.setTargetAtTime(0, at + rise, fall / 6.9);
      const source = this.ctx.createBufferSource();
      source.buffer = this.sound(noise);
      source.loop = true;
      source.playbackRate.value = about(0.08);
      source.connect(envelope);
      source.start(at, Math.random() * 0.4);
      source.stop(at + rise + fall);
      voice.sources.push(source);
      voice.end = Math.max(voice.end, at + rise + fall);
    }

    /** Rings one tone's pitch with another, which is what makes an electric piano bark. */
    bend(voice, tone, { frequency, depth, fall, at }) {
      const amount = this.gain(0, tone.frequency);
      amount.gain.setValueAtTime(depth * frequency, at);
      amount.gain.setTargetAtTime(depth * frequency * 0.12, at, fall / 6.9);
      this.start(voice, this.oscillator("sine", frequency, 0, amount), at, at + fall * 2);
    }

    /** A quick wobble in pitch. */
    shake(voice, tones, { rate, cents, at, until }) {
      const amount = this.ctx.createGain();
      amount.gain.value = cents;
      for (const tone of tones) amount.connect(tone.detune);
      this.start(voice, this.oscillator("sine", rate, 0, amount), at, until);
    }

    /** A filter that opens with the note and closes after it. */
    filter(voice, { from, to, over, q, at }) {
      const node = this.ctx.createBiquadFilter();
      node.Q.value = q;
      node.frequency.setValueAtTime(from, at);
      node.frequency.setTargetAtTime(to, at, over);
      node.connect(voice.fader);
      return node;
    }

    pluck(voice, { midi, at }, name) {
      const nearest = nearestString(midi);
      const source = this.ctx.createBufferSource();
      source.buffer = this.sound(`${name} ${nearest}`);
      source.playbackRate.value = 2 ** ((midi - nearest) / 12 + (about(3) - 1) / 1200);
      source.connect(voice.fader);
      this.start(voice, source, at, at + source.buffer.duration / source.playbackRate.value);
    }

    // ---- The parts

    /** One note on one of the eight instruments. */
    play(name, midi, { at, beat, level, touch, pan, ring = 1 }) {
      const playing = this.voices.filter((voice) => voice.note);
      if (playing.length >= MOST_VOICES) {
        this.cut(playing[0], at, 0.03);
        this.voices.splice(this.voices.indexOf(playing[0]), 1);
      }
      const voice = this.voice(name, { at, level, pan });
      voice.note = true;
      INSTRUMENTS[name](this, voice, { midi, frequency: frequencyOf(midi), at, beat, touch, ring });
    }

    playTune(melody, step, { at, beat, closing }) {
      const { notes } = step;
      const together = closing ? 1.15 / Math.sqrt(notes.length) : 1;
      notes.forEach((note, n) => {
        const touch = (step.downbeat ? 1.06 : 0.94) * about(0.08);
        this.play(melody.voice, note.midi, {
          at: closing ? at + n * 0.012 : at,
          beat,
          touch,
          level: touch * together * (note.soft ? 0.5 : 1),
          pan: clamp((note.midi - 66) / 45, -0.35, 0.35),
          ring: closing ? 1.8 : 1,
        });
      });
    }

    playBass(note, { at, beat }) {
      if (!note) return;
      this.letGo("bass", at, 0.03);
      const voice = this.voice("bass", { at, level: about(0.06) });
      const fall = clamp(note.hold * beat * 1.8, 0.6, 3.5);
      INSTRUMENTS.bass(this, voice, { frequency: frequencyOf(note.midi), at, fall });
      this.held.bass = voice;
    }

    playDrums(kit, letters, { at, closing }) {
      for (const letter of letters) {
        const drum = letter.toLowerCase();
        const pan = { k: 0, s: -0.12, h: 0.28 }[drum];
        const voice = this.voice("drums", { at, level: (letter === drum ? 0.62 : 1) * about(0.12), pan });
        for (const hit of kit[drum]) this.hit(voice, hit, at + (hit.after || 0));
      }
      if (closing) this.burst(this.voice("drums", { at, pan: 0.15 }), { noise: "hiss", peak: kit.crash, fall: 1.6, at });
    }

    hit(voice, hit, at) {
      if (hit.noise) {
        this.burst(voice, { ...hit, at });
        return;
      }
      const drum = this.ring(voice, { frequency: hit.from, peak: hit.peak, rise: 0.002, fall: hit.fall, at });
      drum.frequency.setValueAtTime(hit.from * about(0.03), at);
      drum.frequency.exponentialRampToValueAtTime(hit.to, at + 0.05);
    }

    playChord(chord, { at, beat }) {
      if (!chord) return;
      this.letGo("chord", at, 0.18);
      const voice = this.voice("pad", { at });
      const left = this.panner(-0.7, voice.fader);
      const right = this.panner(0.7, voice.fader);
      const length = chord.hold * beat;
      const shape = { wave: "air", rise: Math.min(0.09, length / 4), until: at + length * 1.1, release: 0.3, at };
      for (const midi of chord.midi) {
        const frequency = frequencyOf(midi);
        this.hold(voice, { ...shape, frequency, detune: -5, peak: 0.055, to: left });
        this.hold(voice, { ...shape, frequency, detune: 5, peak: 0.055, to: right });
      }
      this.held.chord = voice;
    }

    playHarmony(melody, note, { at, beat, closing }) {
      if (!note) return;
      const { second } = MIX[melody.voice];
      if (second && !closing) {
        this.play(melody.voice, note.midi, { at, beat, level: second * about(0.08), touch: 0.85, pan: -0.4 });
        return;
      }
      this.letGo("harmony", at, 0.2);
      const voice = this.voice("bowed", { at, pan: -0.25 });
      const until = at + note.hold * beat * 1.1;
      const tones = [-8, 0, 7].map((detune) => this.hold(voice, {
        wave: "sawtooth", frequency: frequencyOf(note.midi), detune, peak: 0.045, rise: Math.min(0.16, beat), until, release: 0.35, at,
      }));
      this.shake(voice, tones, { rate: 5.2, cents: 6, at, until: until + 0.35 });
      if (!closing) this.held.harmony = voice;
    }

    /** The key itself, straight to the speakers. */
    click(direction, at, level) {
      const loud = level * about(0.1);
      const voice = this.join({ level: loud, end: at, sources: [], fader: this.gain(loud, this.out) });
      const source = this.ctx.createBufferSource();
      source.buffer = this.sound(direction);
      source.playbackRate.value = about(0.05);
      source.connect(voice.fader);
      this.start(voice, source, at, at + source.buffer.duration * 1.1);
    }
  }

  root.Tack = Object.assign(root.Tack || {}, { AudioEngine });
})(typeof window === "object" ? window : globalThis);
