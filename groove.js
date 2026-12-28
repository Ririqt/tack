/* TACK-01 timekeeping
 * Follows the player's own beat, decides which of the band is playing, and
 * grades takes. No page and no sound in here, so it can be tested on its own.
 */
(function (root) {
  "use strict";

  // Every number that decides how the game feels, in one place.
  const RULES = {
    // How close a tap has to be, as a fraction of a beat.
    tight: 0.07,
    near: 0.18,
    loose: 0.35, // anything further out is "wild"
    // A beat shorter than this is judged as if it were this long, because
    // keyboards only report every few milliseconds.
    shortestJudgedBeat: 200,

    // Following the player: how much of each small miss moves the next due
    // time, and how much of it changes the beat itself.
    followPhase: 0.6,
    followBeat: 0.2,
    followBeatEarly: 0.5, // for the first few taps, while the beat settles
    earlyTaps: 3,
    sameSpeed: 0.18, // two gaps this alike, both off the beat, are a new speed

    // The band. Each tap warms or cools a meter; layers enter at these marks.
    warmth: { tight: 1, near: 0.8, loose: -0.5, wild: -5 }, // kind to unsteady hands
    enterAt: [4, 10, 18, 28],
    hottest: 34,

    // The guide.
    guideReach: 0.35, // of a beat: closer than this counts as tapping with it
    guideGives: 0.4, // how much of a miss it takes over, so that it stays easy to catch
    guideFastest: 180, // ms between beats
    guideSlowest: 1200,

    // Silence.
    pauseBeats: 4,
    shortestPause: 1200,
    longestPause: 2500,
    shortestBeat: 60,

    // Grading.
    freeError: 0.01,
    pointsPerBeat: 260,
    grades: [["S", 95], ["A", 88], ["B", 78], ["C", 62], ["D", 0]],
  };

  const LAYERS = ["bass", "drums", "chords", "harmony"];

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const round = (value, places) => Number(value.toFixed(places));

  function gradeFor(evenness) {
    return RULES.grades.find(([, from]) => evenness >= from)[0];
  }

  function verdictFor(error) {
    const size = Math.abs(error);
    if (size <= RULES.tight) return "tight";
    if (size <= RULES.near) return "near";
    if (size <= RULES.loose) return "loose";
    return "wild";
  }

  function scoreFor(error) {
    return clamp(100 - RULES.pointsPerBeat * (Math.abs(error) - RULES.freeError), 0, 100);
  }

  /** Follows one run of taps. All times are in milliseconds. */
  function createTracker() {
    let last; // time of the previous tap, null when nothing is running
    let gap; // time between the previous two taps
    let beat; // current idea of the player's beat
    let anchors; // where the next beat may be counted from
    let judged;
    let warmth;
    let slipped; // the previous tap was off the beat

    function reset() {
      last = gap = beat = null;
      anchors = [];
      judged = 0;
      warmth = 0;
      slipped = false;
    }
    reset();

    const level = () => RULES.enterAt.filter((mark) => warmth >= mark).length;
    const pause = () =>
      beat === null
        ? RULES.longestPause
        : clamp(RULES.pauseBeats * beat, RULES.shortestPause, RULES.longestPause);
    const report = (verdict, offset, score) => ({ verdict, offset, score, level: level(), period: beat });

    function tap(ms) {
      if (last !== null && ms - last > pause()) reset();

      if (last === null) {
        last = ms;
        return report("start", null, null);
      }

      const newGap = ms - last;
      if (beat === null) {
        beat = clamp(newGap, RULES.shortestBeat, RULES.longestPause);
        gap = newGap;
        last = ms;
        anchors = [ms];
        return report("pace", null, null);
      }

      const misses = anchors.map((anchor) => ms - (anchor + beat));
      const miss = misses.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
      const error = miss / Math.max(beat, RULES.shortestJudgedBeat);
      const verdict = verdictFor(error);
      judged += 1;
      warmth = clamp(warmth + RULES.warmth[verdict], 0, RULES.hottest);

      if (verdict === "tight" || verdict === "near") {
        const follow = judged <= RULES.earlyTaps ? RULES.followBeatEarly : RULES.followBeat;
        anchors = [ms - miss + RULES.followPhase * miss];
        beat += follow * miss;
        slipped = false;
      } else if (slipped && Math.abs(newGap - gap) <= RULES.sameSpeed * Math.max(newGap, gap)) {
        // Twice off the beat by the same amount: that is a new speed.
        beat = (newGap + gap) / 2;
        anchors = [ms];
        slipped = false;
      } else {
        // A slip. The player may snap back to the old beat or carry on from
        // here; the next tap is judged by whichever it fits better.
        anchors = [ms - miss, ms];
        slipped = true;
      }
      beat = clamp(beat, RULES.shortestBeat, RULES.longestPause);
      gap = newGap;
      last = ms;
      return report(verdict, error, scoreFor(error));
    }

    /** Call often. True once, when the player has stopped. */
    function idle(ms) {
      if (last === null || ms - last <= pause()) return false;
      reset();
      return true;
    }

    return {
      tap,
      idle,
      reset,
      get level() { return level(); },
      get period() { return beat; },
    };
  }

  /**
   * Shows the player when to tap. It starts at the song's own `pace`, gives way
   * a little to every tap, waits after a missed beat, and goes along with a
   * player who settles on another speed.
   */
  function createGuide(pace) {
    let period, due, last, gap;

    function reset() {
      period = pace;
      due = last = gap = null;
    }
    reset();

    /** When the next tap is due, now that there was one at `ms`. */
    function tap(ms) {
      if (last === null) {
        due = ms + period;
      } else {
        const newGap = ms - last;
        const miss = ms - (due + Math.round((ms - due) / period) * period);
        if (Math.abs(miss) <= RULES.guideReach * period) {
          due = ms - miss + RULES.guideGives * miss + period;
        } else {
          if (gap !== null && Math.abs(newGap - gap) <= RULES.sameSpeed * Math.max(newGap, gap)) {
            period = clamp((newGap + gap) / 2, RULES.guideFastest, RULES.guideSlowest);
          }
          due = ms + period;
        }
        gap = newGap;
      }
      last = ms;
      return { due, period };
    }

    return { tap, reset };
  }

  /**
   * One time through a melody of `length` notes, plus the closing chord.
   * Taps are judged as they will be saved, counted from the first one in tenths
   * of a millisecond, so that a saved take always earns the same grade.
   */
  function createTake(length) {
    const tracker = createTracker();
    const total = length + 1;
    const beats = [];
    const times = [];
    let first = null;

    const evenness = () => {
      const scores = beats.map((b) => b.score).filter((score) => score !== null);
      return scores.length ? round(scores.reduce((a, b) => a + b, 0) / scores.length, 1) : null;
    };

    return {
      tap(ms) {
        if (times.length === total) return null;
        if (first === null) first = ms;
        const time = round(ms - first, 1);
        let beat = tracker.tap(time);
        // Stopping part-way is a miss. The tracker would let it pass as a fresh start.
        if (beat.verdict === "start" && times.length > 0) {
          beat = { ...beat, verdict: "wild", offset: 1, score: 0 };
        }
        beats.push(beat);
        times.push(time);
        const left = total - times.length;
        return { ...beat, index: times.length - 1, left, done: left === 0 };
      },
      stalled(ms) {
        const running = times.length > 0 && times.length < total;
        return running && ms - first - times[times.length - 1] > RULES.longestPause;
      },
      get evenness() { return evenness(); },
      result() {
        if (times.length < total) return null;
        const seconds = times[total - 1] / 1000;
        return {
          evenness: evenness(),
          grade: gradeFor(evenness()),
          tps: seconds > 0 ? round((total - 1) / seconds, 1) : 0,
          taps: times.slice(),
          levels: beats.map((b) => b.level),
          offsets: beats.map((b) => (b.offset === null ? null : round(b.offset, 3))),
        };
      },
    };
  }

  /** The result of a finished take, from nothing but its tap times. */
  function judge(taps) {
    const take = createTake(taps.length - 1);
    taps.forEach((ms) => take.tap(ms));
    return take.result();
  }

  const groove = { RULES, LAYERS, gradeFor, createTracker, createGuide, createTake, judge };
  root.Tack = Object.assign(root.Tack || {}, { groove });
  if (typeof module === "object" && module.exports) module.exports = groove;
})(typeof window === "object" ? window : globalThis);
