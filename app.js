/* TACK-01 the instrument
 * Turns presses into notes, and shows what they did.
 *
 *            REC            tap              last tap
 *     free ───────► armed ───────► recording ───────► result
 *                     ▲                │                 │
 *                     └── too long ────┘ ◄──── tap ──────┘
 *
 * REC and Esc go back to free from anywhere. A take can be played back from any
 * of these, which puts the display in "playing" and then back where it was.
 */
(function () {
  "use strict";

  const { groove, melodies, findMelody, createStore, AudioEngine } = window.Tack;

  const NEEDLE_REACH = 10; // ticks on each side of the middle
  const NEEDLE_STEP = 0.03; // of a beat, for each tick
  const GRAPH_COLUMNS = 48;
  const GRAPH_REACH = 0.35; // of a beat, for a full column
  const CHIME_EVERY = 100; // taps in a session
  const SAVE_AFTER = 500; // ms without a change
  const HANDS_KEEP_GOING = 900; // ms after a take in which taps do nothing
  const AHEAD = 150; // ms between placing a sound in playback and hearing it
  const LAST_CHORD = 1500; // ms it gets before playback ends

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
  const tracker = groove.createTracker(); // follows free tapping; a take follows itself
  audio.enabled = store.data.sound;

  let mode = "free";
  let melody = findMelody(store.data.melody);
  let next = 0; // the step the next free tap plays
  let session = 0; // taps since the count was cleared
  let recent = []; // times of the last few taps
  let take = null; // the one being recorded
  let result = null; // the one just finished, with when it ended and whether it is a new best
  let playback = null;
  const latest = {}; // this visit's last take of each melody
  let watching = 0;
  let saving = 0;

  // What the display is showing about the last tap.
  const view = { index: -1, note: "--", level: 0, offset: null, before: null, evenness: null, left: 0, notice: "" };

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
  ticks.forEach((tick, i) =>
    tick.classList.toggle("is-tight", Math.abs(i - NEEDLE_REACH) * NEEDLE_STEP <= groove.RULES.tight));
  const bars = fill($("graph"), GRAPH_COLUMNS);
  const layers = [...$("layers").children];
  const [ghost, digits] = $("readout").children;
  let columns = [];
  let columnsShow = "";

  const songs = melodies.map((tune) => {
    const song = document.createElement("button");
    song.type = "button";
    song.className = "song";
    song.dataset.melody = tune.id;
    song.setAttribute("role", "option");
    for (const [name, text] of [["number", tune.code], ["title", tune.title], ["about", tune.subtitle], ["best", ""]]) {
      const part = document.createElement("span");
      part.className = `song-${name}`;
      part.textContent = text.toUpperCase();
      song.append(part);
    }
    song.addEventListener("click", () => {
      choose(tune);
      say(`${tune.title}, ${tune.subtitle}`);
    });
    $("songs").append(song);
    return song;
  });

  /** The mode under the playback, if there is one. */
  const settled = () => (playback ? playback.back : mode);
  const takeToPlay = () => latest[melody.id] || store.data.best[melody.id];

  /** Taps a second over the last few taps. */
  function speed() {
    const span = recent[recent.length - 1] - recent[0];
    return span > 0 ? ((recent.length - 1) * 1000) / span : 0;
  }

  function paint() {
    set($("lcd"), "data-mode", mode);
    paintReadout();
    write($("best-readout"), bestOf(melody));
    write($("tps-readout"), (mode === "result" ? result.tps : speed()).toFixed(1));
    write($("note-readout"), view.note);
    write($("melody-title"), `${melody.code} · ${melody.title}`.toUpperCase());
    write($("melody-subtitle"), ` · ${melody.subtitle}`.toUpperCase());
    write($("total-readout"), mode === "recording" || mode === "playing"
      ? `LEFT ${view.left}`
      : `TOTAL ${store.data.total.toLocaleString("en-US")}`);
    set($("btn-rec"), "aria-pressed", settled() !== "free");
    set($("btn-play"), "aria-pressed", mode === "playing");
    set($("btn-play"), "aria-disabled", !takeToPlay());
    set($("btn-sound"), "aria-pressed", audio.enabled);
    layers.forEach((layer, i) => layer.classList.toggle("is-on", i < view.level));
    paintNeedle();
    paintStrip();
    paintSongs();
  }

  function paintReadout() {
    const evenness = view.evenness === null ? "" : view.evenness.toFixed(1);
    const [label, value, cells] = {
      free: ["TACKS", String(session), 5],
      armed: ["TAP TO START", "READY", 0],
      recording: ["EVENNESS", evenness, 5],
      playing: ["PLAYBACK", evenness, 5],
      result: ["GRADE", result ? result.grade : "", 0],
    }[mode];
    write($("readout-label"), view.notice || label);
    write(ghost, "0".repeat(Math.max(0, cells - value.length)));
    write(digits, value);
    $("new-best").hidden = !(mode === "result" && result.isBest);
    if (mode === "result") write($("even-readout"), result.evenness.toFixed(1));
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

  /** The furthest miss in each stretch of a take: late goes up, early goes down. */
  function paintGraph({ offsets }) {
    bars.forEach((bar, i) => {
      const from = Math.floor((i * offsets.length) / bars.length);
      const to = Math.floor(((i + 1) * offsets.length) / bars.length);
      const worst = offsets.slice(from, to).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
      bar.style.setProperty("--size", Math.min(1, Math.abs(worst) / GRAPH_REACH));
      bar.classList.toggle("is-late", worst > groove.RULES.freeError);
      bar.classList.toggle("is-early", worst < -groove.RULES.freeError);
    });
  }

  const bestOf = (tune) => {
    const best = store.data.best[tune.id];
    return best ? `${best.grade} ${best.evenness.toFixed(1)}` : "--";
  };

  function paintSongs() {
    melodies.forEach((tune, i) => {
      const best = store.data.best[tune.id];
      set(songs[i], "aria-selected", tune === melody);
      set(songs[i], "tabindex", tune === melody ? 0 : -1);
      set(songs[i], "aria-label", `${tune.code} ${tune.title}, ${tune.subtitle}, ${best ? `best grade ${best.grade}` : "no grade yet"}`);
      write(songs[i].lastChild, bestOf(tune));
    });
  }

  function blink() {
    const led = $("power-led");
    led.classList.add("is-lit");
    clearTimeout(blink.timer);
    blink.timer = setTimeout(() => led.classList.remove("is-lit"), 95);
  }

  /** A few words above the big readout, for a moment. */
  function notice(text) {
    view.notice = text;
    paint();
    clearTimeout(notice.timer);
    notice.timer = setTimeout(() => {
      view.notice = "";
      paint();
    }, 2000);
  }

  /** For screen readers. Tapping itself is never announced. */
  function say(text) {
    const status = $("status");
    status.textContent = status.textContent === text ? `${text}\u00a0` : text; // or a repeat goes unread
  }

  // ---- Playing

  function tack(time) {
    closeSongs();
    if (mode === "playing") {
      stopPlayback();
      audio.tick();
      return;
    }
    if (mode === "result" && time - result.ended < HANDS_KEEP_GOING) {
      audio.tick();
      return;
    }
    if (mode === "armed" || mode === "result") {
      mode = "recording";
      take = groove.createTake(melody.steps.length);
      view.offset = null;
    }

    const beat = mode === "recording" ? take.tap(time) : { ...tracker.tap(time), index: next };
    audio.strike(melody, beat.index, beat);
    next = (beat.index + 1) % melody.steps.length;
    session += 1;
    store.data.total += 1;
    if (mode === "free" && session % CHIME_EVERY === 0) audio.chime(melody);

    recent = beat.verdict === "start" ? [time] : [...recent.slice(-8), time];
    show(beat, mode === "recording" ? take.evenness : null);
    if (beat.done) {
      finish(time);
      return;
    }
    if (!watching) watching = setInterval(watch, 100);
    paint();
    saveSoon();
  }

  function show(beat, evenness) {
    view.index = beat.index;
    view.note = (melody.steps[beat.index] || melody.ending).label;
    view.level = beat.level;
    view.before = view.offset;
    view.offset = beat.offset;
    view.left = beat.left;
    view.evenness = evenness;
    view.notice = "";
    blink();
  }

  /** The beat is over. */
  function pause() {
    clearInterval(watching);
    watching = 0;
    tracker.reset();
    recent = [];
    view.level = 0;
    view.offset = view.before = null;
    paint();
  }

  /** Runs between taps, to notice that they have stopped. */
  function watch() {
    const now = performance.now();
    if (mode === "recording" && take.stalled(now)) {
      audio.rest();
      rewind();
      notice("TAKE DROPPED");
      say("Take dropped. Ready again.");
    } else if (tracker.idle(now)) {
      audio.rest();
      pause();
    }
  }

  /** Back to the top of the melody. A take in progress is dropped, but REC stays on. */
  function rewind() {
    mode = settled() === "free" ? "free" : "armed";
    endPlayback();
    next = 0;
    take = null;
    view.index = -1;
    view.note = "--";
    view.evenness = null;
    view.notice = "";
    pause();
  }

  function restart() {
    closeSongs();
    audio.hush();
    audio.tick();
    rewind();
  }

  function choose(tune) {
    melody = tune;
    store.data.melody = tune.id;
    audio.prepare(tune);
    restart();
    saveSoon();
  }

  // ---- The song list, which takes over the display until something else is pressed

  function toggleSongs() {
    if (!$("songs").hidden) {
      closeSongs();
      return;
    }
    const list = $("songs");
    const chosen = songs[melodies.indexOf(melody)];
    list.hidden = false;
    set($("btn-songs"), "aria-expanded", true);
    list.scrollTop = chosen.offsetTop - (list.clientHeight - chosen.offsetHeight) / 2;
    chosen.focus({ preventScroll: true });
  }

  function closeSongs() {
    if ($("songs").hidden) return;
    // Focus cannot stay on a song that is gone, and the next Space should play.
    if ($("songs").contains(document.activeElement)) key.focus({ preventScroll: true });
    $("songs").hidden = true;
    set($("btn-songs"), "aria-expanded", false);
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

  // ---- Takes

  function toggleRecord() {
    const on = settled() === "free";
    restart();
    mode = on ? "armed" : "free";
    paint();
    // After pressing REC with Space, the next Space should be the first tap, not REC again.
    if (on && document.activeElement === $("btn-rec")) key.focus();
    say(on ? "Ready. Your first tap starts the take." : "Recording off");
  }

  function finish(time) {
    result = { ...take.result(), ended: time };
    result.isBest = store.addTake(melody.id, result);
    latest[melody.id] = result;
    clearInterval(watching);
    watching = 0;
    mode = "result";
    paintGraph(result);
    if (result.isBest) audio.chime(melody, audio.now + 0.6);
    save();
    say(`Grade ${result.grade}. Evenness ${result.evenness}, ${result.tps.toFixed(1)} taps a second.${result.isBest ? " New best." : ""}`);
  }

  function togglePlayback() {
    closeSongs();
    if (mode === "playing") {
      stopPlayback();
      return;
    }
    const recorded = takeToPlay();
    if (recorded) {
      say(recorded === latest[melody.id] ? "Playing your last take" : "Playing your best take");
      startPlayback(recorded.taps);
    } else {
      notice("NO TAKE YET");
      say("No take to play yet. Record one first.");
    }
  }

  async function startPlayback(taps) {
    const back = mode === "result" ? "result" : mode === "free" ? "free" : "armed";
    restart();
    const mine = (playback = { back, timers: new Set() });
    mode = "playing";
    view.left = taps.length;
    paint();
    await audio.ready();
    if (playback !== mine) return; // stopped meanwhile

    const at = (time, action) => {
      const timer = setTimeout(() => {
        mine.timers.delete(timer);
        action();
      }, time - performance.now());
      mine.timers.add(timer);
    };

    // The take is judged again as it goes by, which gives back the band and the needle.
    const again = groove.createTake(taps.length - 1);
    const start = performance.now() + 2 * AHEAD;
    let toSound = null; // from the page's clock to the sound card's, measured once so it cannot jitter
    let i = 0;

    function feed() {
      const now = performance.now();
      if (toSound === null && audio.running) toSound = audio.now - now / 1000;
      const soundAt = (time) => (toSound === null ? undefined : time / 1000 + toSound);
      for (; i < taps.length && start + taps[i] <= now + 2 * AHEAD; i++) {
        const time = start + taps[i];
        const beat = again.tap(taps[i]);
        const { evenness } = again;
        const held = Math.min(90, (i + 1 < taps.length ? taps[i + 1] - taps[i] : Infinity) / 2);
        audio.strike(melody, i, { ...beat, at: soundAt(time) });
        audio.keyUp(soundAt(time + held));
        at(time, () => {
          key.classList.add("is-pressed");
          recent = beat.verdict === "start" ? [time] : [...recent.slice(-8), time];
          show(beat, evenness);
          paint();
        });
        at(time + held, () => key.classList.remove("is-pressed"));
      }
      if (i < taps.length) at(now + AHEAD, feed);
      else at(start + taps[taps.length - 1] + LAST_CHORD, () => leavePlayback());
    }
    feed();
  }

  /** Forgets everything still planned. */
  function endPlayback() {
    if (!playback) return;
    playback.timers.forEach(clearTimeout);
    playback = null;
    key.classList.remove("is-pressed");
  }

  /** Back to what was on before. */
  function leavePlayback() {
    const { back } = playback;
    rewind();
    mode = back;
    paint();
  }

  function stopPlayback() {
    audio.hush();
    leavePlayback();
  }

  function escape() {
    if (!$("songs").hidden) closeSongs();
    else if (mode === "playing") stopPlayback();
    else if (mode !== "free") toggleRecord();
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
    tack(time);
    key.classList.add("is-pressed");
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

  $("btn-rec").addEventListener("click", toggleRecord);
  $("btn-play").addEventListener("click", togglePlayback);
  $("btn-clear").addEventListener("click", clear);
  $("btn-sound").addEventListener("click", toggleSound);

  // The mouse never leaves focus behind on a button, so Space stays the big key.
  // A button that has focus was reached by keyboard, and Space presses it.
  document.addEventListener("mousedown", (event) => {
    if (event.target.closest("button")) event.preventDefault();
  });
  document.addEventListener("pointerdown", () => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    window.focus(); // inside another page, that page would otherwise keep the keyboard
  });

  $("btn-songs").addEventListener("click", toggleSongs);
  $("songs").addEventListener("keydown", (event) => {
    const last = songs.length - 1;
    const at = songs.indexOf(document.activeElement);
    const to = {
      ArrowDown: at === last ? 0 : at + 1, ArrowUp: at <= 0 ? last : at - 1, Home: 0, End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    songs[to].focus();
  });

  const SHORTCUTS = {
    r: toggleRecord,
    p: togglePlayback,
    c: clear,
    s: toggleSongs,
    m() {
      toggleSound();
      say(audio.enabled ? "Sound on" : "Sound off");
    },
    escape,
  };

  function chooseByNumber(number) {
    if (!melodies[number - 1]) return;
    choose(melodies[number - 1]);
    say(`${melody.title}, ${melody.subtitle}`);
  }

  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.code === "Space" || event.key === " " || event.key === "Enter") {
      const button = document.activeElement && document.activeElement.closest("button");
      const presses = button && button !== key;
      if (!presses || event.repeat) event.preventDefault();
      if (!presses && !event.repeat) press(event.code || event.key, timeOf(event));
      return;
    }

    if (event.repeat) return;
    const typed = String(event.key).toLowerCase();
    const letter = /^[a-z]$/.test(typed) ? typed : String(event.code).replace("Key", "").toLowerCase();
    const number = /^(?:Digit|Numpad)([1-9])$/.exec(event.code) || /^([1-9])$/.exec(typed);
    if (number) chooseByNumber(Number(number[1]));
    else if (SHORTCUTS[letter]) SHORTCUTS[letter]();
  });
  window.addEventListener("keyup", (event) => {
    if (release(event.code || event.key)) event.preventDefault(); // or some browsers click the button too
  });

  // ---- Leaving

  function drop() {
    releaseAll();
    if (mode !== "recording") return;
    audio.rest();
    rewind();
  }

  window.addEventListener("blur", drop);
  window.addEventListener("pagehide", () => saving && save());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    drop();
    if (mode === "playing") stopPlayback();
    pause();
    audio.sleep();
    if (saving) save();
  });

  paint();
  audio.prepare(melody);

  /** For playing offline. */
  async function keepCopy() {
    try {
      await navigator.serviceWorker.register("sw.js");
    } catch (_) {
      // Not allowed here, as in some private windows and frames. It plays online.
    }
  }
  if (location.protocol.startsWith("http")) window.addEventListener("load", keepCopy); // not from a disk
})();
