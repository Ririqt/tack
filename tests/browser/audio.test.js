// What each of the engine's calls does, tap by tap.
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

measured("a layer sounds on the very tap that earns it, even in the middle of a bar", async () => {
  const gains = await page.evaluate(async () => {
    const bach = Tack.findMelody("bach");
    const second = async (level, now) => {
      const sound = await studio.render(1.2, () => {}, {
        0.1: (engine) => { studio.seed(1); engine.strike(bach, 0, { level, period: 250 }); },
        0.6: (engine) => { studio.seed(2); engine.strike(bach, 3, { level: now, period: 250 }); },
      });
      return studio.spectrum(sound.map((side) => studio.slice(side, 0.6, 1)));
    };
    return Promise.all([1, 2, 3, 4].map(async (level) => {
      const [before, after] = await Promise.all([second(level - 1, level - 1), second(level - 1, level)]);
      return Math.max(...after.map((now, i) => (now > -60 ? now - Math.max(before[i], -60) : 0)));
    }));
  });
  gains.forEach((gain, i) => assert.ok(gain >= 3, `level ${i + 1} adds ${gain.toFixed(1)} dB at most`));
});

measured("the whole band can come in on any tap of any melody", async () => {
  const silent = await page.evaluate((ids) => {
    const found = [];
    for (const id of ids) {
      const melody = Tack.findMelody(id);
      const context = new OfflineAudioContext(2, studio.RATE, studio.RATE);
      Object.defineProperty(context, "state", { value: "running" });
      const engine = new Tack.AudioEngine({ createContext: () => context });
      engine.unlock();
      const joining = (i, level) => {
        engine.hush();
        try {
          engine.strike(melody, i, { level, period: 200 });
        } catch (error) {
          found.push(`${id} ${i}: ${error.message}`);
        }
        return engine.voices.length;
      };
      for (let i = 0; i <= melody.steps.length; i++) {
        // Everything has a harmony on every tap but the canon, whose second line rests now and then.
        if (joining(i, 4) <= joining(i, 3) && id !== "canon") found.push(`${id} ${i}: no harmony`);
      }
    }
    return found;
  }, IDS);
  assert.deepEqual(silent, []);
});

measured("the key is heard within 2 ms of being pressed", async () => {
  const delays = await page.evaluate(async (ids) => {
    return Promise.all(ids.map(async (id) => {
      const [left] = await studio.render(0.3, (engine) => engine.strike(Tack.findMelody(id), 0, { level: 0, period: 250, at: 0.1 }));
      return left.findIndex((v) => Math.abs(v) > 0.01) / studio.RATE - 0.1;
    }));
  }, IDS);
  for (const delay of delays) assert.ok(delay >= 0 && delay <= 0.002, `${delay * 1000} ms`);
});

measured("once a melody is prepared, no tap has to work a sound out", async () => {
  const { prepared, unprepared } = await page.evaluate(async (ids) => {
    // Working a sound out means filling lists of samples, so count those.
    const Plain = window.Float32Array;
    let filled = 0;
    window.Float32Array = class extends Plain {
      constructor(...args) {
        super(...args);
        filled += this.length;
      }
    };
    const play = async (id, prepare) => {
      const melody = Tack.findMelody(id);
      const context = new OfflineAudioContext(2, studio.RATE, studio.RATE);
      Object.defineProperty(context, "state", { value: "running" });
      const engine = new Tack.AudioEngine({ createContext: () => context });
      if (prepare) await engine.prepare(melody);
      filled = 0;
      engine.unlock();
      for (let i = 0; i <= melody.steps.length; i++) engine.strike(melody, i, { level: 4, period: 200, at: i * 0.2 });
      return [id, filled];
    };
    const out = { prepared: [], unprepared: [] };
    for (const id of ids) {
      out.prepared.push(await play(id, true));
      out.unprepared.push(await play(id, false));
    }
    window.Float32Array = Plain;
    return out;
  }, ["bach", "canon", "sunny"]);
  for (const [id, filled] of prepared) assert.ok(filled < 10000, `${id} still works out ${filled} samples`);
  for (const [id, filled] of unprepared) assert.ok(filled > 100000, `${id}: the count sees only ${filled} samples`);
});

measured("letting go of the key makes a small sound of its own", async () => {
  const [down, up] = await page.evaluate(async () => {
    const [press] = await studio.render(0.3, (engine) => engine.tick(0.1));
    const [release] = await studio.render(0.3, (engine) => engine.keyUp(0.1));
    return [press, release].map((sound) => studio.peak(sound));
  });
  assert.ok(up > 0.01 && up < down, `down ${down}, up ${up}`);
});

measured("two identical taps are not identical sounds", async () => {
  const difference = await page.evaluate(async () => {
    const [left] = await studio.render(3, (engine) => {
      for (const at of [0.1, 1.6]) engine.strike(Tack.findMelody("moon"), 0, { level: 0, period: 250, at });
    });
    const one = studio.slice(left, 0.1, 0.4);
    const two = studio.slice(left, 1.6, 1.9);
    return studio.decibels(studio.power(one.map((v, i) => v - two[i]))) - studio.decibels(studio.power(one));
  });
  assert.ok(difference > -40 && difference < 3, `${difference} dB`);
});

measured("switching the sound off is silent", async () => {
  const loudest = await page.evaluate(async () => {
    const [left, right] = await studio.render(1, (engine) => {
      engine.enabled = false;
      engine.strike(Tack.findMelody("sunny"), 0, { level: 4, period: 250, at: 0.1 });
      engine.keyUp(0.2);
      engine.tick(0.3);
      engine.chime(Tack.findMelody("sunny"), 0.4);
    });
    return Math.max(studio.peak(left), studio.peak(right));
  });
  assert.equal(loudest, 0);
});

measured("hush leaves nothing after a tenth of a second, and the next tap is whole", async () => {
  const levels = await page.evaluate(async (ids) => {
    return Promise.all(ids.map(async (id) => {
      const melody = Tack.findMelody(id);
      studio.seed(1);
      const strike = (engine, i, at) => engine.strike(melody, i, { level: 4, period: 200, at });
      const [left] = await studio.render(3, (engine) => {
        for (let i = 0; i < 5; i++) strike(engine, i, 0.1 + i * 0.2);
      }, { 1: (engine) => engine.hush(), 2: (engine) => strike(engine, 0) });
      const loud = (from, to) => studio.decibels(studio.power(studio.slice(left, from, to)));
      return { id, playing: loud(0.7, 1), hushed: loud(1.1, 2), again: loud(2, 2.2), first: loud(0.1, 0.3) };
    }));
  }, IDS);
  for (const { id, playing, hushed, again, first } of levels) {
    assert.ok(hushed < -60 && playing > -40, `${id} goes from ${playing} to ${hushed} dB`);
    assert.ok(Math.abs(again - first) < 4, `${id} comes back at ${again} instead of ${first} dB`);
  }
});

measured("hush also takes back what was placed ahead of time", async () => {
  const loudest = await page.evaluate(async () => {
    const [left] = await studio.render(1.5, (engine) => {
      for (const at of [0.3, 0.5]) engine.strike(Tack.findMelody("canon"), 0, { level: 4, period: 200, at });
      engine.keyUp(0.6);
      engine.chime(Tack.findMelody("canon"), 0.7);
    }, { 0.1: (engine) => engine.hush() });
    return studio.peak(left);
  });
  assert.equal(loudest, 0);
});

measured("a second hush does not let the old room back in", async () => {
  const loudest = await page.evaluate(async () => {
    const [left] = await studio.render(2, (engine) => {
      for (let i = 0; i < 5; i++) engine.strike(Tack.findMelody("moon"), i, { level: 4, period: 200, at: 0.1 + i * 0.1 });
    }, { 0.6: (engine) => engine.hush(), 0.8: (engine) => engine.hush() });
    return studio.peak(studio.slice(left, 0.7));
  });
  assert.ok(loudest < 0.001, `${loudest}`);
});

measured("a pause fades what is held and lets the rest ring out", async () => {
  const { resting, holding, ringing } = await page.evaluate(async () => {
    const moon = Tack.findMelody("moon");
    const after = async (level, later) => {
      studio.seed(1);
      const [left] = await studio.render(3, (engine) => engine.strike(moon, 0, { level, period: 250, at: 0.1 }), later);
      return studio.decibels(studio.power(studio.slice(left, 1.4, 1.8)));
    };
    const rest = { 0.6: (engine) => engine.rest() };
    return { resting: await after(4, rest), holding: await after(4, {}), ringing: await after(0, rest) };
  });
  assert.ok(holding - resting > 3, `held at ${holding}, let go at ${resting} dB`);
  assert.ok(ringing > -60, `the string itself is at ${ringing} dB`);
});

measured("held notes let go by themselves when the tapping stops", async () => {
  const tails = await page.evaluate(async (ids) => {
    return Promise.all(ids.map(async (id) => {
      const [left] = await studio.tune(id, 4, { taps: 14, gap: 0.2, tail: 7 });
      return [id, studio.decibels(studio.power(studio.slice(left, 8.5)))];
    }));
  }, IDS);
  for (const [id, level] of tails) assert.ok(level < -60, `${id} is still at ${level} dB`);
});

measured("losing a layer is heard at once", async () => {
  const [held, dropped] = await page.evaluate(async () => {
    const melody = Tack.findMelody("moon");
    const out = [];
    for (const later of [4, 2]) {
      studio.seed(1);
      const [left] = await studio.render(3, (engine) => {
        for (let i = 0; i < 3; i++) engine.strike(melody, i, { level: 4, period: 400, at: 0.1 + i * 0.4 });
        for (let i = 3; i < 6; i++) engine.strike(melody, i, { level: later, period: 400, at: 0.1 + i * 0.4 });
      });
      out.push(studio.decibels(studio.power(studio.slice(left, 1.65, 2.05))));
    }
    return out;
  });
  assert.ok(held - dropped >= 1, `${held} against ${dropped} dB`);
});

measured("the closing chord rings longer than an ordinary tap", async () => {
  const rings = await page.evaluate(async (ids) => {
    const later = async (melody, index) => {
      studio.seed(1);
      const [left] = await studio.render(2, (engine) => engine.strike(melody, index, { level: 0, period: 200, at: 0.1 }));
      return studio.decibels(studio.power(studio.slice(left, 0.9, 1.3)));
    };
    return Promise.all(ids.map(async (id) => {
      const melody = Tack.findMelody(id);
      return [id, await later(melody, melody.steps.length), await later(melody, 1)];
    }));
  }, IDS);
  for (const [id, closing, ordinary] of rings) {
    assert.ok(closing > ordinary + 1 && closing > -50, `${id}: ${closing} against ${ordinary} dB`);
  }
});

measured("the chime is a short run that ends by itself", async () => {
  const [during, later] = await page.evaluate(async () => {
    const [left] = await studio.render(4, (engine) => engine.chime(Tack.findMelody("bach"), 0.1));
    return [studio.slice(left, 0.1, 0.6), studio.slice(left, 3.5)].map((part) => studio.decibels(studio.power(part)));
  });
  assert.ok(during > -40 && later < -60, `${during} then ${later} dB`);
});

measured("a hidden page gives the speakers back, and the next tap wakes it", async () => {
  const states = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const calls = [];
    const context = new AudioContext();
    let state = "running";
    Object.defineProperty(context, "state", { get: () => state });
    context.suspend = async () => { calls.push("suspend"); state = "suspended"; };
    context.resume = async () => { calls.push("resume"); state = "running"; };
    const engine = new Tack.AudioEngine({ createContext: () => context });
    engine.unlock();
    engine.sleep();
    const atOnce = [...calls];
    await wait(200);
    engine.unlock();
    engine.sleep();
    engine.unlock();
    await wait(200);
    return { atOnce, calls };
  });
  assert.deepEqual(states.atOnce, [], "the fade is not cut off");
  assert.deepEqual(states.calls, ["suspend", "resume"], "coming straight back cancels the sleep");
});

measured("taps made before the browser allows sound do not pile up", async () => {
  const counts = await page.evaluate(async () => {
    const started = [];
    const start = AudioScheduledSourceNode.prototype.start;
    AudioScheduledSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext) started.push(this.constructor.name);
      return start.apply(this, args);
    };
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const sunny = Tack.findMelody("sunny");
    const options = { level: 0, period: 250 };
    const context = new AudioContext();
    let state = "suspended";
    Object.defineProperty(context, "state", { get: () => state });
    const wake = () => { state = "running"; context.onstatechange(); };
    const engine = new Tack.AudioEngine({ createContext: () => context });

    const once = async (strikes, pause) => {
      state = "suspended";
      started.length = 0;
      for (let i = 0; i < strikes; i++) engine.strike(sunny, i, options);
      const early = started.length;
      await wait(pause);
      wake();
      return [early, started.length];
    };
    engine.unlock();
    const out = { one: await once(1, 50), three: await once(3, 50), late: await once(1, 1100) };
    AudioScheduledSourceNode.prototype.start = start;
    return out;
  });
  assert.equal(counts.one[0], 0, "nothing is scheduled on a stopped clock");
  assert.ok(counts.one[1] > 0, "the waiting tap sounds once the clock starts");
  assert.deepEqual(counts.three, counts.one, "three waiting taps sound like one");
  assert.deepEqual(counts.late, [0, 0], "a tap that waited too long is dropped");
});

measured("ready waits for the sound to start, but not for ever", async () => {
  const waits = await page.evaluate(async () => {
    const time = async (engine) => {
      const start = performance.now();
      await engine.ready();
      return performance.now() - start;
    };
    let state = "suspended";
    const context = new AudioContext();
    Object.defineProperty(context, "state", { get: () => state });
    context.resume = async () => {};
    const engine = new Tack.AudioEngine({ createContext: () => context });
    engine.unlock();
    const never = await time(engine);
    setTimeout(() => (state = "running"), 100);
    const soon = await time(engine);
    const already = await time(engine);
    const none = await time(new Tack.AudioEngine({ createContext: () => null }));
    return { never, soon, already, none };
  });
  assert.ok(waits.never > 300 && waits.never < 1000, `${waits.never} ms`);
  assert.ok(waits.soon >= 90 && waits.soon < 250, `${waits.soon} ms`);
  assert.ok(waits.already < 20 && waits.none < 20);
});

measured("a phone on silent still plays, because the game says it is music", async () => {
  const types = await page.evaluate(() => {
    const session = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { value: session, configurable: true });
    const seen = [];
    const createContext = () => {
      seen.push(session.type);
      return new AudioContext();
    };
    const muted = new Tack.AudioEngine({ createContext });
    muted.enabled = false;
    muted.unlock();
    const untouched = session.type;
    const engine = new Tack.AudioEngine({ createContext });
    engine.unlock();
    delete navigator.audioSession;
    return { untouched, seen };
  });
  assert.deepEqual(types, { untouched: "auto", seen: ["playback"] });
});

measured("sound that got stuck is started afresh by the next taps", async () => {
  const out = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const made = [];
    const fake = { state: "running", time: null };
    const createContext = () => {
      const context = new AudioContext();
      if (made.length === 0) {
        Object.defineProperty(context, "state", { get: () => fake.state });
        Object.defineProperty(context, "currentTime", { get: () => (fake.time === null ? performance.now() / 1000 : fake.time) });
        context.resume = () => new Promise(() => {}); // never answers
      }
      made.push(context);
      return context;
    };
    const taps = async (engine, times) => {
      for (let i = 0; i < times; i++) {
        engine.unlock();
        engine.strike(Tack.findMelody("sunny"), i, { level: 4, period: 250 });
        await wait(300);
      }
    };
    const run = async (break_) => {
      made.length = 0;
      Object.assign(fake, { state: "running", time: null });
      const engine = new Tack.AudioEngine({ createContext });
      await taps(engine, 4);
      const healthy = made.length;
      break_();
      await taps(engine, 6);
      return { healthy, made: made.length, moving: engine.ctx === made[made.length - 1] && engine.running, closed: made[0].state };
    };
    return {
      frozen: await run(() => (fake.time = 5)), // says it is running, but its clock stands still
      refused: await run(() => (fake.state = "interrupted")),
    };
  });
  for (const [name, { healthy, made, moving }] of Object.entries(out)) {
    assert.equal(healthy, 1, `${name}: working sound is left alone`);
    assert.equal(made, 2, `${name}: one new start is enough`);
    assert.equal(moving, true, name);
  }
});

measured("a browser without Web Audio gets silence, not errors", async () => {
  const running = await page.evaluate(() => {
    const engine = new Tack.AudioEngine({ createContext: () => null });
    engine.unlock();
    engine.strike(Tack.findMelody("sunny"), 0, { level: 4, period: 250 });
    engine.keyUp();
    engine.tick();
    engine.chime(Tack.findMelody("sunny"));
    engine.rest();
    engine.hush();
    engine.sleep();
    return engine.running;
  });
  assert.equal(running, false);
});

measured("the page raised no errors while playing", async () => {
  assert.deepEqual(page.problems, []);
});

measured("the key itself stays well under the notes", async () => {
  const [key, notes] = await page.evaluate(async (ids) => {
    const power = async (play) => {
      const [left] = await studio.render(0.6, play);
      return [studio.peak(left), studio.decibels(studio.power(studio.slice(left, 0.1, 0.2)))];
    };
    const note = (id) => power((engine) => {
      engine.click = () => {};
      engine.strike(Tack.findMelody(id), 0, { level: 0, period: 300, at: 0.1 });
    });
    return [await power((engine) => engine.click("down", 0.1, 1)), await Promise.all(ids.map(async (id) => [id, ...(await note(id))]))];
  }, IDS);
  assert.ok(key[1] > -65, `${key[1]} dB: it can still be heard`);
  for (const [id, peak, level] of notes) {
    assert.ok(key[0] < peak / 2 && key[1] < level - 12, `${id}: key ${key}, note ${peak},${level}`);
  }
});
