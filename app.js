/* TACK-01 the instrument
 * Turns presses into notes, and shows what they did.
 *
 *            REC            tap              last tap
 *     free ───────► armed ───────► recording ───────► result
 *                     ▲                │                 │
 *                     └── too long ────┘ ◄──── tap ──────┘
 *
 * REC gets ready for a new take from anywhere, and pressed again before the first
 * tap it goes back to free. Esc goes back to free from anywhere. A take can be played back from any
 * of these, which puts the display in "playing" and then back where it was.
 */
(function () {
  "use strict";

  const { groove, kinds, melodies, findMelody, createStore, createBuddy, AudioEngine } = window.Tack;

  const NEEDLE_REACH = 10; // ticks on each side of the middle
  const NEEDLE_STEP = 0.03; // of a beat, for each tick
  const GRAPH_COLUMNS = 48;
  const GRAPH_REACH = 0.35; // of a beat, for a full column
  const CHIME_EVERY = 100; // taps in a session
  const SAVE_AFTER = 500; // ms without a change
  const HANDS_KEEP_GOING = 900; // ms after a take in which taps do nothing
  const AHEAD = 150; // ms between placing a sound in playback and hearing it
  const LAST_CHORD = 1500; // ms it gets before playback ends
  const LESSON_NOTES = 16; // in the lesson's own takes, which are much shorter than a song
  const LESSON_BEAT = 400; // ms between taps when the character plays

  // The line under the key: what to do now. At most 39 letters, or it wraps on small phones.
  const HINTS = {
    free: "KEEP AN EVEN BEAT AND THE BAND JOINS IN",
    armed: "ANY SPEED IS FINE, JUST KEEP IT EVEN",
    recording: "KEEP GOING TO THE END OF THE SONG",
    playing: "TAP THE KEY TO STOP",
    result: "TAP TO GO AGAIN, PLAY TO HEAR IT",
  };
  const GUIDED = { // with the guide on
    free: "TAP EACH TIME THE RING CLOSES",
    armed: "TAP TO START, THEN FOLLOW THE RING",
    recording: "FOLLOW THE RING TO THE END OF THE SONG",
  };
  const NO_TAKE = "NO TAKE YET";
  const HOW_TO_TAKE = "PRESS REC, THEN PLAY A WHOLE SONG";
  const HOW_TO_CHOOSE = "TAP THE BIG KEY TO START";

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
  let guide = groove.createGuide(melody.pace);
  let closing = null; // the ring's movement, while there is a beat to follow
  let next = 0; // the step the next free tap plays
  let session = 0; // taps since the count was cleared
  let recent = []; // times of the last few taps
  let take = null; // the one being recorded
  let result = null; // the one just finished, with when it ended and whether it is a new best
  let playback = null;
  const latest = {}; // this visit's last take of each melody
  let watching = 0;
  let saving = 0;
  let lesson = null; // the one going on, with its step and the taps made in that step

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
  let shelf = null; // the category that is open, or null while the categories are listed
  const shelves = kinds.map(({ id, name }) => {
    const count = melodies.filter(({ kind }) => kind === id).length;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "song";
    row.dataset.kind = id;
    const amount = `${count} ${count === 1 ? "song" : "songs"}`;
    set(row, "aria-label", `${name}, ${amount}`);
    for (const [part, text] of [["title", name], ["about", amount], ["best", "›"]]) {
      const span = document.createElement("span");
      span.className = `song-${part}`;
      span.textContent = text.toUpperCase();
      row.append(span);
    }
    row.addEventListener("click", () => openShelf(id));
    $("kinds").append(row);
    return row;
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
    paintHint();
    write($("best-readout"), bestOf(melody));
    write($("tps-readout"), (mode === "result" ? result.tps : speed()).toFixed(1));
    write($("note-readout"), view.note);
    write($("melody-code"), `${melody.code} · `);
    write($("melody-title"), melody.title.toUpperCase());
    write($("melody-subtitle"), ` · ${melody.subtitle}`.toUpperCase());
    write($("total-readout"), mode === "recording" || mode === "playing"
      ? `LEFT ${view.left}`
      : `TOTAL ${store.data.total.toLocaleString("en-US")}`);
    set($("btn-rec"), "aria-pressed", mode === "armed" || mode === "recording");
    set($("btn-play"), "aria-pressed", mode === "playing");
    set($("btn-play"), "aria-disabled", !takeToPlay());
    set($("btn-sound"), "aria-pressed", audio.enabled);
    set($("btn-guide"), "aria-pressed", store.data.guide);
    key.classList.toggle("is-guided", store.data.guide);
    layers.forEach((layer, i) => layer.classList.toggle("is-on", i < view.level));
    paintNeedle();
    paintStrip();
    paintSongs();
    followLesson();
  }

  function paintHint() {
    write($("hint"), !$("menu").hidden ? HOW_TO_CHOOSE
      : lesson ? `LESSON ${lesson.at + 1} OF ${LESSON.length}`
      : view.notice === NO_TAKE && mode === "free" ? HOW_TO_TAKE
      : (store.data.guide && GUIDED[mode]) || HINTS[mode]);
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
      set(songs[i], "aria-label", `${tune.code} ${tune.title}, ${tune.subtitle}, ${best ? `best grade ${best.grade}` : "no grade yet"}`);
      write(songs[i].lastChild, bestOf(tune));
    });
    const door = shelf && doorway();
    songs.forEach((song) => set(song, "tabindex", song === door ? 0 : -1));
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

  // ---- The guide: a ring that closes on a circle when the next tap is due

  const stillness = window.matchMedia("(prefers-reduced-motion: reduce)");

  /** Closes the ring at `due`, and again every `period` for as long as nobody taps. */
  function aim({ due, period }) {
    stopRing();
    if (!store.data.guide) return;
    const from = stillness.matches ? { opacity: 0 } : { opacity: 0, transform: "scale(2.1)" };
    const to = stillness.matches ? { opacity: 1 } : { opacity: 1, transform: "none" };
    closing = $("guide-ring").animate([from, to], { duration: period, iterations: Infinity, fill: "backwards" });
    closing.currentTime = period - (due - performance.now());
  }

  function stopRing() {
    if (closing) closing.cancel();
    closing = null;
  }

  function toggleGuide() {
    if (!mayUse($("btn-guide"))) return;
    store.data.guide = !store.data.guide;
    guide.reset();
    stopRing();
    paint();
    saveSoon();
  }

  // ---- Playing

  function tack(time) {
    if (!$("menu").hidden) {
      (menuChoice === $("menu-learn") ? startLesson : justPlay)();
      return;
    }
    if (lesson && LESSON[lesson.at].use !== key) {
      audio.tick();
      // Hands that are still going after the take are not a mistake.
      if (mode !== "result" || time - result.ended >= HANDS_KEEP_GOING) nudge();
      return;
    }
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
      take = groove.createTake(lesson ? LESSON_NOTES : melody.steps.length);
      view.offset = null;
    }

    const beat = mode === "recording" ? take.tap(time) : { ...tracker.tap(time), index: next };
    audio.strike(melody, beat.index, beat);
    next = (beat.index + 1) % melody.steps.length;
    session += 1;
    if (lesson) lesson.taps += 1;
    store.data.total += 1;
    if (mode === "free" && session % CHIME_EVERY === 0) audio.chime(melody);

    recent = beat.verdict === "start" ? [time] : [...recent.slice(-8), time];
    show(beat, mode === "recording" ? take.evenness : null);
    if (beat.done) {
      finish(time);
      return;
    }
    aim(guide.tap(time));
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
    guide.reset();
    stopRing();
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
    guide = groove.createGuide(tune.pace);
    store.data.melody = tune.id;
    audio.prepare(tune);
    restart();
    saveSoon();
  }

  // ---- The song list, which takes over the display until something else is pressed

  const onShelf = () => songs.filter((_, i) => melodies[i].kind === shelf);

  /** The song that gets the focus first: the chosen one, or else the top one. */
  function doorway() {
    return melody.kind === shelf ? songs[melodies.indexOf(melody)] : onShelf()[0];
  }

  /** Brings a row to the middle of its list, ready for the keyboard. */
  function goTo(row) {
    const list = row.parentElement;
    list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
    row.focus({ preventScroll: true });
  }

  function openShelf(kind) {
    shelf = kind;
    songs.forEach((song, i) => (song.hidden = melodies[i].kind !== kind));
    const { name } = kinds.find(({ id }) => id === kind);
    write($("shelf-name"), name.toUpperCase());
    set($("songs"), "aria-label", `${name} songs`);
    $("kinds").hidden = true;
    $("btn-back").hidden = $("songs").hidden = false;
    paintSongs();
    goTo(doorway());
  }

  /** The list of categories, at the one that was open or else the chosen song's. */
  function openShelves() {
    const from = shelf || melody.kind;
    shelf = null;
    $("btn-back").hidden = $("songs").hidden = true;
    $("kinds").hidden = false;
    shelves.forEach((row) => set(row, "aria-current", row.dataset.kind === melody.kind));
    goTo(shelves.find((row) => row.dataset.kind === from));
  }

  function toggleSongs() {
    if (!mayUse($("btn-songs"))) return;
    if (lesson) endLesson();
    if (!$("songbook").hidden) {
      closeSongs();
      return;
    }
    $("songbook").hidden = false;
    set($("btn-songs"), "aria-expanded", true);
    shelf = null;
    openShelves();
  }

  function closeSongs() {
    if ($("songbook").hidden) return;
    // Focus cannot stay on a song that is gone, and the next Space should play.
    if ($("songbook").contains(document.activeElement)) key.focus({ preventScroll: true });
    $("songbook").hidden = true;
    set($("btn-songs"), "aria-expanded", false);
  }

  function clear() {
    if (!mayUse($("btn-clear"))) return;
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

  /** Gets ready for a take, or stops waiting for one. Pressed during a take, it starts over. */
  function toggleRecord() {
    if (!mayUse($("btn-rec"))) return;
    setRecord(mode !== "armed");
  }

  function setRecord(on) {
    const dropped = mode === "recording";
    restart();
    mode = on ? "armed" : "free";
    paint();
    if (dropped) notice("TAKE DROPPED");
    // After pressing REC with Space, the next Space should be the first tap, not REC again.
    if (on && document.activeElement === $("btn-rec")) key.focus();
    say((dropped ? "Take dropped. " : "") + (on ? "Ready. Your first tap starts the take." : "Recording off"));
  }

  function finish(time) {
    result = { ...take.result(), ended: time };
    result.isBest = !lesson && store.addTake(melody.id, result);
    latest[melody.id] = result;
    clearInterval(watching);
    watching = 0;
    mode = "result";
    guide.reset();
    stopRing();
    paintGraph(result);
    if (result.isBest || lesson) audio.chime(melody, audio.now + 0.6);
    save();
    if (!lesson) say(`Grade ${result.grade}. Evenness ${result.evenness}, ${result.tps.toFixed(1)} taps a second.${result.isBest ? " New best." : ""}`);
  }

  function togglePlayback() {
    if (!mayUse($("btn-play"))) return;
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
      notice(NO_TAKE);
      say("No take to play yet. Press REC, then play a whole song.");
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
        const following = start + taps[i + 1]; // not a number after the last
        const held = Math.min(90, (i + 1 < taps.length ? taps[i + 1] - taps[i] : Infinity) / 2);
        audio.strike(melody, i, { ...beat, at: soundAt(time) });
        audio.keyUp(soundAt(time + held));
        at(time, () => {
          key.classList.add("is-pressed");
          recent = beat.verdict === "start" ? [time] : [...recent.slice(-8), time];
          show(beat, evenness);
          if (following > time) aim({ due: following, period: following - time });
          else stopRing();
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
    if (!$("menu").hidden) justPlay();
    else if (lesson) endLesson();
    else if (!$("songbook").hidden) closeSongs();
    else if (mode === "playing") stopPlayback();
    else if (mode !== "free") setRecord(false);
  }

  // ---- The menu, which is on the display when the page opens

  const menuBuddy = createBuddy($("menu-buddy"));
  let menuChoice = $("menu-learn"); // what the big key presses

  function mark(choice) {
    menuChoice = choice;
    for (const button of [$("menu-learn"), $("menu-start")]) button.classList.toggle("is-marked", button === choice);
  }

  function openMenu() {
    if (lesson) endLesson();
    else if (mode !== "free") setRecord(false);
    closeSongs();
    write($("menu-title"), store.data.met ? "WELCOME BACK!" : "WELCOME TO TACK");
    mark(store.data.met ? $("menu-start") : $("menu-learn"));
    $("menu").hidden = false;
    menuBuddy.set("wave");
    key.classList.add("is-wanted");
    paintHint();
  }

  function closeMenu() {
    if ($("menu").hidden) return;
    if ($("menu").contains(document.activeElement)) key.focus({ preventScroll: true });
    $("menu").hidden = true;
    menuBuddy.set(null);
    key.classList.remove("is-wanted");
    store.data.met = true;
    saveSoon();
    paint();
  }

  function justPlay() {
    closeMenu();
    audio.tick();
    say(byTouch ? "Tap to play." : "Press Space or the big key to play.");
  }

  // ---- The lesson. Each step points at one thing, and is over once that has been used.

  const coachBuddy = createBuddy($("coach-buddy"));
  const byTouch = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  const theKey = byTouch ? "THE BIG KEY" : "SPACE OR THE BIG KEY";
  const toGo = (count) => `${count} MORE ${count === 1 ? "TAP" : "TAPS"}`;

  const LESSON = [
    {
      use: key, pose: "happy",
      text: () => "WATCH ME FIRST! ONE KEY PLAYS THE WHOLE TUNE.",
      over: () => mode !== "playing",
    },
    {
      use: key, pose: "down",
      text: () => (lesson.taps ? `NICE! ${toGo(4 - lesson.taps)}.` : `YOUR TURN! TAP ${theKey}.`),
      over: () => lesson.taps >= 4,
    },
    {
      use: key, pose: "down",
      text: () => (view.level ? "THERE'S THE BASS! KEEP GOING FOR THE DRUMS."
        : store.data.guide ? "NOW TAP EACH TIME THE RING CLOSES. THE BAND JOINS IN."
        : "NOW TAP STEADILY, LIKE A CLOCK. THE BAND JOINS IN."),
      over: () => view.level >= 2 || lesson.taps >= 30, // nobody should get stuck here
    },
    {
      use: $("btn-rec"), pose: "up",
      text: () => "GREAT! NOW PRESS REC TO RECORD YOURSELF.",
      over: () => mode === "armed",
    },
    {
      use: key, pose: "down",
      text: () => (mode === "recording" ? `KEEP IT EVEN. ${toGo(view.left)}.`
        : `TAP ${LESSON_NOTES + 1} TIMES. YOUR FIRST TAP STARTS IT.`),
      over: () => mode === "result",
    },
    {
      use: $("btn-play"), pose: "up",
      text: () => `${{ S: "WOW, AN S! THAT'S THE TOP GRADE.", A: "AN A! SO CLOSE TO THE TOP, AN S." }[result.grade]
        || "GOOD FIRST TRY! EVEN TAPS EARN AN S."} PRESS PLAY TO HEAR IT.`,
      over: () => mode === "playing",
    },
    {
      use: key, pose: "happy",
      text: () => "THAT'S YOU PLAYING!",
      over: () => mode !== "playing",
    },
    {
      use: $("btn-songs"), pose: "up", skip: "DONE",
      text: () => "THAT'S ALL! PRESS SONGS TO PICK A TUNE, OR DONE TO PLAY.",
      over: () => false,
    },
  ];

  function startLesson() {
    closeMenu();
    lesson = { at: 0, taps: 0, before: latest[melody.id], starting: true };
    startPlayback(Array.from({ length: LESSON_NOTES }, (_, i) => i * LESSON_BEAT));
    lesson.starting = false;
    session = 0;
    showStep();
  }

  /** Called whenever anything has changed. */
  function followLesson() {
    if (!lesson || lesson.starting) return;
    if (LESSON[lesson.at].over()) {
      lesson.at += 1;
      lesson.taps = 0;
      showStep();
    } else {
      write($("coach-text"), LESSON[lesson.at].text());
    }
  }

  function showStep() {
    const step = LESSON[lesson.at];
    write($("coach-text"), step.text());
    write($("coach-skip").firstChild, step.skip || "SKIP");
    coachBuddy.set(step.pose);
    $("coach").hidden = false;
    for (const button of document.querySelectorAll(".chassis .is-wanted")) button.classList.remove("is-wanted");
    step.use.classList.add("is-wanted");
    // What the card covers cannot be pressed, or reached with Tab.
    const [covered, inside] = step.use === key ? [$("switches"), $("panel")] : [key, $("key-well")];
    for (const part of [$("switches"), key]) part.inert = part === covered;
    if ($("coach").parentElement !== inside) inside.append($("coach"));
    $("coach").dataset.use = step.use.id;
    paintHint();
    say(step.text());
  }

  function endLesson() {
    const { before } = lesson;
    for (const part of [$("switches"), key]) part.inert = false;
    if ($("coach").contains(document.activeElement)) key.focus({ preventScroll: true });
    lesson = null;
    // The short take was only for practice.
    if (before) latest[melody.id] = before;
    else delete latest[melody.id];
    coachBuddy.set(null);
    $("coach").hidden = true;
    for (const button of document.querySelectorAll(".chassis .is-wanted")) button.classList.remove("is-wanted");
    session = 0;
    restart();
    mode = "free";
    paint();
  }

  /** Whether a button does its work now. In the lesson only the one pointed at does. */
  function mayUse(button) {
    closeMenu();
    if (!lesson || LESSON[lesson.at].use === button) return true;
    nudge();
    return false;
  }

  function nudge() {
    const coach = $("coach");
    coach.classList.remove("is-nudged");
    void coach.offsetWidth; // starts the shake again
    coach.classList.add("is-nudged");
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
  $("btn-guide").addEventListener("click", toggleGuide);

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
  $("btn-menu").addEventListener("click", openMenu);
  $("menu-learn").addEventListener("click", startLesson);
  $("menu-start").addEventListener("click", justPlay);
  $("coach-skip").addEventListener("click", endLesson);
  $("btn-back").addEventListener("click", openShelves);
  $("songbook").addEventListener("keydown", (event) => {
    const row = shelf ? onShelf() : shelves;
    const last = row.length - 1;
    const at = row.indexOf(document.activeElement); // -1 on BACK
    if (shelf && (event.key === "ArrowLeft" || event.key === "Backspace")) {
      event.preventDefault();
      openShelves();
    } else if (!shelf && event.key === "ArrowRight" && at >= 0) {
      event.preventDefault();
      openShelf(row[at].dataset.kind);
    } else {
      const to = {
        ArrowDown: at === last ? 0 : at + 1, ArrowUp: at <= 0 ? last : at - 1, Home: 0, End: last,
      }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      row[to].focus();
    }
  });

  const SHORTCUTS = {
    r: toggleRecord,
    p: togglePlayback,
    c: clear,
    s: toggleSongs,
    h: openMenu,
    g() {
      toggleGuide();
      say(store.data.guide ? "Guide on" : "Guide off");
    },
    m() {
      toggleSound();
      say(audio.enabled ? "Sound on" : "Sound off");
    },
    escape,
  };

  function chooseByNumber(number) {
    if (!melodies[number - 1] || !mayUse($("btn-songs"))) return;
    if (lesson) endLesson();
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
    if (!$("menu").hidden && event.key.startsWith("Arrow")) {
      event.preventDefault();
      mark(menuChoice === $("menu-learn") ? $("menu-start") : $("menu-learn"));
      if ($("menu").contains(document.activeElement)) menuChoice.focus();
      return;
    }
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
  openMenu();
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
