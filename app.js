/* TACK-01 the instrument
 * Turns presses into notes, and shows what they did.
 */
(function () {
  "use strict";

  const { groove, melodies, findMelody, createStore, AudioEngine } = window.Tack;

  const NEEDLE_REACH = 10; // ticks on each side of the middle
  const NEEDLE_STEP = 0.03; // of a beat, for each tick
  const CHIME_EVERY = 100; // taps in a session
  const SAVE_AFTER = 500; // ms without a change

  const $ = (id) => document.getElementById(id);
  const key = $("space-keycap");
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  function openStorage() {
    try {
      return window.localStorage;
    } catch (_) {
      return null; // forbidden here, so the game will forget
    }
  }

  const store = createStore(openStorage(), melodies);
  const audio = new AudioEngine();
  const tracker = groove.createTracker();
  audio.enabled = store.data.sound;

  let melody = findMelody(store.data.melody);
  let next = 0; // the step the next tap plays
  let session = 0; // taps since the count was cleared
  let recent = []; // times of the last few taps
  let watching = 0;
  let saving = 0;

  // What the display is showing about the last tap.
  const view = { index: -1, note: "--", level: 0, offset: null, before: null };

  // ---- The display. Everything on it is written here, and only when it changes.

  function write(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function set(element, name, value) {
    if (element.getAttribute(name) !== String(value)) element.setAttribute(name, value);
  }

  function fill(parent, count) {
    parent.replaceChildren(...Array.from({ length: count }, () => document.createElement("i")));
    return [...parent.children];
  }

  const ticks = fill($("needle"), 2 * NEEDLE_REACH + 1);
  const layers = [...$("layers").children];
  const [ghost, digits] = $("readout").children;
  let columns = [];
  let columnsShow = "";

  const pads = melodies.map((tune) => {
    const pad = document.createElement("button");
    pad.type = "button";
    pad.className = "pad";
    pad.dataset.melody = tune.id;
    pad.setAttribute("role", "radio");
    for (const [name, text] of [["number", tune.code], ["name", tune.name.toUpperCase()], ["mark", ""]]) {
      const part = document.createElement("span");
      part.className = `pad-${name}`;
      part.textContent = text;
      pad.append(part);
    }
    pad.addEventListener("click", () => choose(tune));
    $("pads").append(pad);
    return pad;
  });

  /** Taps a second over the last few taps. */
  function speed() {
    const span = recent[recent.length - 1] - recent[0];
    return span > 0 ? ((recent.length - 1) * 1000) / span : 0;
  }

  function paint() {
    const best = store.data.best[melody.id];
    write(ghost, "0".repeat(Math.max(0, 5 - String(session).length)));
    write(digits, String(session));
    write($("best-readout"), best ? `${best.grade} ${best.evenness.toFixed(1)}` : "--");
    write($("tps-readout"), speed().toFixed(1));
    write($("note-readout"), view.note);
    write($("melody-title"), `${melody.code} · ${melody.title}`.toUpperCase());
    write($("melody-subtitle"), ` · ${melody.subtitle}`.toUpperCase());
    write($("total-readout"), `TOTAL ${store.data.total.toLocaleString("en-US")}`);
    set($("btn-sound"), "aria-pressed", audio.enabled);
    layers.forEach((layer, i) => layer.classList.toggle("is-on", i < view.level));
    paintNeedle();
    paintStrip();
    paintPads();
  }

  function paintNeedle() {
    const tickOf = (offset) =>
      offset === null ? -1 : NEEDLE_REACH + clamp(Math.round(offset / NEEDLE_STEP), -NEEDLE_REACH, NEEDLE_REACH);
    const now = tickOf(view.offset);
    const before = tickOf(view.before);
    ticks.forEach((tick, i) => {
      tick.classList.toggle("is-now", i === now);
      tick.classList.toggle("is-before", i === before && i !== now);
    });
  }

  /** One page of the melody, each column as tall as its note is high. */
  function paintStrip() {
    const from = Math.floor(clamp(view.index, 0, melody.steps.length - 1) / melody.page) * melody.page;
    const shows = `${melody.id} ${from}`;
    if (shows !== columnsShow) {
      columnsShow = shows;
      const steps = melody.steps.slice(from, from + melody.page);
      const pitches = steps.map(({ notes }) => notes[notes.length - 1].midi);
      const low = Math.min(...pitches);
      const range = Math.max(1, Math.max(...pitches) - low);
      if (columns.length !== steps.length) columns = fill($("strip"), steps.length);
      columns.forEach((column, i) => {
        column.style.setProperty("--height", 0.2 + (0.8 * (pitches[i] - low)) / range);
        column.classList.toggle("is-downbeat", steps[i].downbeat);
      });
    }
    columns.forEach((column, i) => {
      column.classList.toggle("is-active", from + i === view.index);
      column.classList.toggle("is-played", from + i < view.index);
    });
  }

  function paintPads() {
    melodies.forEach((tune, i) => {
      const best = store.data.best[tune.id];
      const about = tune.title === tune.name ? tune.subtitle : `${tune.title}, ${tune.subtitle}`;
      set(pads[i], "aria-checked", tune === melody);
      set(pads[i], "tabindex", tune === melody ? 0 : -1);
      set(pads[i], "aria-label", `${tune.code} ${tune.name}: ${about}, ${best ? `best grade ${best.grade}` : "no grade yet"}`);
      set(pads[i], "data-grade", best ? best.grade : "");
    });
  }

  function blink() {
    const led = $("power-led");
    led.classList.add("is-lit");
    clearTimeout(blink.timer);
    blink.timer = setTimeout(() => led.classList.remove("is-lit"), 95);
  }

  /** For screen readers. Tapping itself is never announced. */
  function say(text) {
    const status = $("status");
    status.textContent = status.textContent === text ? `${text}\u00a0` : text; // or a repeat goes unread
  }

  // ---- Playing

  function tack(time) {
    const beat = tracker.tap(time);
    const index = next;
    next = (index + 1) % melody.steps.length;
    audio.strike(melody, index, beat);

    session += 1;
    store.data.total += 1;
    if (session % CHIME_EVERY === 0) audio.chime(melody);
    recent = beat.verdict === "start" ? [time] : [...recent.slice(-8), time];
    show(index, beat);
    blink();
    paint();
    saveSoon();
    if (!watching) watching = setInterval(watch, 100);
  }

  function show(index, beat) {
    view.index = index;
    view.note = melody.steps[index].label;
    view.level = beat.level;
    view.before = view.offset;
    view.offset = beat.offset;
  }

  /** The beat is over. The melody stays where it is. */
  function pause() {
    clearInterval(watching);
    watching = 0;
    tracker.reset();
    recent = [];
    view.level = 0;
    view.offset = view.before = null;
    paint();
  }

  function watch() {
    if (!tracker.idle(performance.now())) return;
    audio.rest();
    pause();
  }

  function restart() {
    next = 0;
    view.index = -1;
    view.note = "--";
    audio.hush();
    audio.tick();
    pause();
  }

  function choose(tune) {
    melody = tune;
    store.data.melody = tune.id;
    audio.prepare(tune);
    restart();
    saveSoon();
  }

  function clear() {
    session = 0;
    restart();
    say("Cleared");
  }

  function toggleSound() {
    audio.enabled = store.data.sound = !store.data.sound;
    if (audio.enabled) {
      audio.unlock();
      audio.tick();
    } else {
      audio.hush();
    }
    paint();
    saveSoon();
  }

  // ---- Saving, once the player pauses or leaves

  function save() {
    clearTimeout(saving);
    saving = 0;
    store.save();
    paint(); // another tab may have added to the total
  }

  function saveSoon() {
    clearTimeout(saving);
    saving = setTimeout(save, SAVE_AFTER);
  }

  // ---- The big key. It can be held by several things at once: two thumbs, or a
  // finger and the space bar. Each press counts, and it comes up after the last.

  const holding = new Set();

  function press(by, time) {
    if (holding.has(by)) return;
    holding.add(by);
    key.classList.add("is-pressed");
    tack(time);
  }

  function release(by) {
    if (!holding.delete(by)) return false;
    if (holding.size === 0) {
      key.classList.remove("is-pressed");
      audio.keyUp();
    }
    return true;
  }

  function releaseAll() {
    holding.clear();
    key.classList.remove("is-pressed");
  }

  /** When the press happened, which is a little before the page hears of it. */
  function timeOf(event) {
    const now = performance.now();
    const age = now - event.timeStamp;
    return age >= 0 && age < 1000 ? event.timeStamp : now; // some browsers use another clock
  }

  /** Felt under the finger. Browsers refuse it, loudly, until the first touch is over. */
  function buzz() {
    const { userActivation, vibrate } = navigator;
    if (vibrate && (!userActivation || userActivation.hasBeenActive)) navigator.vibrate(10);
  }

  // Browsers only allow sound from inside a gesture, and disagree on which ones count.
  for (const type of ["pointerdown", "pointerup", "touchend", "keydown", "click"]) {
    window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
  }

  let lifted = -Infinity; // when a pointer last let go of the key

  key.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    if (event.pointerType === "touch") buzz();
    press(event.pointerId, timeOf(event));
  });
  for (const type of ["pointerup", "pointercancel"]) {
    window.addEventListener(type, (event) => {
      if (release(event.pointerId)) lifted = timeOf(event);
    });
  }
  key.addEventListener("click", (event) => {
    // Presses by finger, mouse and keyboard have been counted by now. Screen
    // readers, switches and voice control send nothing but this click.
    const time = timeOf(event);
    if (time - lifted < 500) return;
    const by = {};
    press(by, time);
    setTimeout(() => release(by), 90);
  });
  key.addEventListener("contextmenu", (event) => event.preventDefault());

  // ---- Buttons and keys

  $("btn-clear").addEventListener("click", clear);
  $("btn-sound").addEventListener("click", toggleSound);

  // The mouse never leaves focus behind on a button, so Space stays the big key.
  // A button that has focus was reached by keyboard, and Space presses it.
  document.addEventListener("mousedown", (event) => {
    if (event.target.closest("button")) event.preventDefault();
  });
  document.addEventListener("pointerdown", () => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  });

  $("pads").addEventListener("keydown", (event) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const at = (melodies.indexOf(melody) + by + melodies.length) % melodies.length;
    choose(melodies[at]);
    pads[at].focus();
  });

  const SHORTCUTS = {
    c: clear,
    m() {
      toggleSound();
      say(audio.enabled ? "Sound on" : "Sound off");
    },
  };

  function chooseByNumber(number) {
    const inPads = $("pads").contains(document.activeElement);
    choose(melodies[number - 1]);
    if (inPads) pads[number - 1].focus();
    else say(`${melody.title}, ${melody.subtitle}`);
  }

  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.code === "Space" || event.key === " " || event.key === "Enter") {
      const button = document.activeElement && document.activeElement.closest("button");
      const presses = button && button !== key && !pads.includes(button);
      if (!presses || event.repeat) event.preventDefault();
      if (!presses && !event.repeat) press(event.code || event.key, timeOf(event));
      return;
    }

    if (event.repeat) return;
    const typed = String(event.key).toLowerCase();
    const letter = /^[a-z]$/.test(typed) ? typed : String(event.code).replace("Key", "").toLowerCase();
    const number = /^(?:Digit|Numpad)([1-8])$/.exec(event.code) || /^([1-8])$/.exec(typed);
    if (number) chooseByNumber(Number(number[1]));
    else if (SHORTCUTS[letter]) SHORTCUTS[letter]();
  });
  window.addEventListener("keyup", (event) => {
    if (release(event.code || event.key)) event.preventDefault(); // or some browsers click the button too
  });

  // ---- Leaving

  window.addEventListener("blur", releaseAll);
  window.addEventListener("pagehide", () => saving && save());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    releaseAll();
    pause();
    audio.sleep();
    if (saving) save();
  });

  paint();
  audio.prepare(melody);
})();
