/* TACK-01 saved progress
 * The total, the settings and the best take of each melody, kept in the
 * browser. Everything read back is checked, and a browser that refuses to
 * store anything only means the game forgets.
 */
(function (root) {
  "use strict";

  const { judge } = typeof module === "object" ? require("./groove.js") : root.Tack.groove;

  const KEY = "tack.save";
  const OLD = { total: "tack01.totalTacks", melody: "tack01.activeBank", sound: "tack01.soundEnabled" };

  const better = (take, than) => !than || take.evenness > than.evenness;

  function wholeNumber(value) {
    const number = Math.floor(Number(value));
    return Number.isSafeInteger(number) && number > 0 ? number : 0;
  }

  /** Only tap times are saved; the grade is worked out again from them. */
  function readTake(taps, melody) {
    const complete =
      Array.isArray(taps) &&
      taps.length === melody.steps.length + 1 &&
      taps.every((ms, i) => Number.isFinite(ms) && ms >= (i ? taps[i - 1] : 0));
    return complete ? judge(taps) : null;
  }

  function createStore(storage, melodies) {
    function read(key) {
      try {
        return storage.getItem(key);
      } catch (_) {
        return null;
      }
    }

    function load() {
      let saved = null;
      try {
        saved = JSON.parse(read(KEY));
      } catch (_) {
        // Damaged. Fall through to what the first version left behind.
      }
      if (saved === null || typeof saved !== "object") {
        const sound = read(OLD.sound);
        saved = { total: read(OLD.total), melody: read(OLD.melody), sound: sound === null || sound === "true" };
      }

      const best = {};
      for (const melody of melodies) {
        const take = readTake(saved.best && saved.best[melody.id], melody);
        if (take) best[melody.id] = take;
      }
      return {
        total: wholeNumber(saved.total),
        melody: melodies.some(({ id }) => id === saved.melody) ? saved.melody : melodies[0].id,
        sound: typeof saved.sound === "boolean" ? saved.sound : true,
        guide: saved.guide !== false,
        met: saved.met === true, // has been past the menu before
        best,
      };
    }

    const data = load();
    let savedTotal = data.total;

    return {
      data,

      /** True when this is the best take of that melody so far. */
      addTake(id, take) {
        if (!better(take, data.best[id])) return false;
        data.best[id] = take;
        return true;
      },

      save() {
        // Another tab may have been playing, so add to what is there now.
        const now = load();
        data.total = Math.max(data.total, now.total + data.total - savedTotal);
        savedTotal = data.total;
        for (const [id, take] of Object.entries(now.best)) {
          if (better(take, data.best[id])) data.best[id] = take;
        }

        const best = Object.fromEntries(Object.entries(data.best).map(([id, take]) => [id, take.taps]));
        try {
          storage.setItem(KEY, JSON.stringify({ ...data, best }));
        } catch (_) {
          // Full or forbidden. The game goes on without it.
        }
      },
    };
  }

  root.Tack = Object.assign(root.Tack || {}, { createStore });
  if (typeof module === "object" && module.exports) module.exports = { createStore };
})(typeof window === "object" ? window : globalThis);
