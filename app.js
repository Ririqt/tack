/* TACK-01 Interaction Controller
 * Handles zero-latency Spacebar + mouse/touch input, live TPS metering,
 * 16-step LCD pitch visualizer, milestones, and localStorage persistence.
 */

(function () {
  "use strict";

  const STORAGE_KEYS = {
    best: "tack01.bestScore",
    total: "tack01.totalTacks",
    bank: "tack01.activeBank",
    sound: "tack01.soundEnabled"
  };

  const BANK_ORDER = ["sunny", "bach", "lofi", "pocket"];
  const MILESTONES = [10, 50, 150, 350, 750];

  const audio = new window.TackAudioEngine();

  // DOM references
  const powerLed = document.getElementById("power-led");
  const btnSound = document.getElementById("btn-sound");
  const btnReset = document.getElementById("btn-reset");
  const scoreReadout = document.getElementById("score-readout");
  const scoreGhost = document.getElementById("score-ghost");
  const scoreLive = document.getElementById("score-live");
  const bestReadout = document.getElementById("best-readout");
  const tpsReadout = document.getElementById("tps-readout");
  const noteReadout = document.getElementById("note-readout");
  const sequencerStrip = document.getElementById("sequencer-strip");
  const bankMeta = document.getElementById("bank-meta");
  const streakMeta = document.getElementById("streak-meta");
  const bankButtons = Array.from(document.querySelectorAll(".bank-btn"));
  const spaceKeycap = document.getElementById("space-keycap");
  const markPips = Array.from(document.querySelectorAll(".mark-pip"));

  // Persistent state
  const state = {
    score: 0,
    best: readNumber(STORAGE_KEYS.best, 0),
    total: readNumber(STORAGE_KEYS.total, 0),
    bankId: readBank(STORAGE_KEYS.bank, "sunny"),
    soundEnabled: readBool(STORAGE_KEYS.sound, true),
    step: 0,
    tapTimestamps: [],
    isSpaceDown: false,
    ledTimer: null,
    bumpTimer: null
  };

  function readNumber(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = Number.parseInt(raw, 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function readBank(key, fallback) {
    try {
      const val = localStorage.getItem(key);
      return val && window.TACK_BANKS[val] ? val : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function readBool(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return raw === "true";
    } catch (_) {
      return fallback;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEYS.best, String(state.best));
      localStorage.setItem(STORAGE_KEYS.total, String(state.total));
      localStorage.setItem(STORAGE_KEYS.bank, state.bankId);
      localStorage.setItem(STORAGE_KEYS.sound, String(state.soundEnabled));
    } catch (_) {
      // Ignore storage quota or sandbox errors
    }
  }

  function formatNumber(n) {
    return n.toLocaleString("en-US");
  }

  function updateScoreDisplay(animate) {
    const digits = String(state.score);
    const padLen = Math.max(0, 5 - digits.length);
    scoreGhost.textContent = "0".repeat(padLen);
    scoreLive.textContent = digits;

    bestReadout.textContent = formatNumber(state.best);
    streakMeta.textContent = "TOTAL " + formatNumber(state.total);

    if (animate) {
      scoreReadout.classList.add("is-bumped");
      clearTimeout(state.bumpTimer);
      state.bumpTimer = setTimeout(() => {
        scoreReadout.classList.remove("is-bumped");
      }, 70);
    }
  }

  function updateMilestones(justCrossedThreshold) {
    markPips.forEach((pip, index) => {
      const threshold = MILESTONES[index];
      pip.classList.remove("level-1", "level-2", "level-3", "level-4", "level-5", "is-fresh");
      if (state.total >= threshold) {
        pip.classList.add("level-" + (index + 1));
        if (justCrossedThreshold === threshold) {
          pip.classList.add("is-fresh");
          setTimeout(() => pip.classList.remove("is-fresh"), 280);
        }
      }
    });
  }

  function buildSequencerDOM() {
    sequencerStrip.innerHTML = "";
    for (let i = 0; i < 16; i++) {
      const col = document.createElement("div");
      col.className = "seq-col" + (i % 4 === 0 ? " is-downbeat" : "");

      const track = document.createElement("div");
      track.className = "seq-bar-track";

      const bar = document.createElement("div");
      bar.className = "seq-bar";
      bar.style.height = "20%";

      const pip = document.createElement("div");
      pip.className = "seq-pip";

      track.appendChild(bar);
      col.appendChild(track);
      col.appendChild(pip);
      sequencerStrip.appendChild(col);
    }
  }

  function renderSequencer(activeStepIndex) {
    const bank = audio.getBank(state.bankId);
    const totalNotes = bank.notes.length;
    const pageStart = activeStepIndex >= 0
      ? Math.floor((activeStepIndex % totalNotes) / 16) * 16
      : 0;
    const pageNotes = bank.notes.slice(pageStart, pageStart + 16);

    // Map frequencies to normalized 22%–100% bar heights
    const freqs = pageNotes.map((n) => audio.getNoteFrequency(n));
    const minF = Math.min(...freqs);
    const maxF = Math.max(...freqs);
    const span = Math.max(1, maxF - minF);

    const activeInPage = activeStepIndex >= 0 ? (activeStepIndex % totalNotes) - pageStart : -1;
    const cols = sequencerStrip.children;

    for (let i = 0; i < 16; i++) {
      const col = cols[i];
      if (!col) continue;
      const bar = col.querySelector(".seq-bar");
      const norm = (freqs[i] - minF) / span;
      const pct = Math.round(22 + norm * 78);
      bar.style.height = pct + "%";

      col.classList.toggle("is-active", i === activeInPage);
      col.classList.toggle("is-played", activeInPage >= 0 && i < activeInPage);
    }
  }

  function selectBank(bankId, silent) {
    if (!window.TACK_BANKS[bankId]) return;
    state.bankId = bankId;
    state.step = 0;

    const bank = audio.getBank(bankId);
    bankMeta.textContent = bank.code + " · " + bank.name + " · " + bank.subtitle;

    bankButtons.forEach((btn) => {
      const selected = btn.dataset.bank === bankId;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-checked", String(selected));
    });

    renderSequencer(-1);
    saveState();

    if (!silent) {
      audio.playSwitchClick();
    }
  }

  function updateSoundButton() {
    audio.setEnabled(state.soundEnabled);
    btnSound.classList.toggle("is-active", state.soundEnabled);
    btnSound.setAttribute("aria-pressed", String(state.soundEnabled));
  }

  function computeTPS(now) {
    const windowMs = 1500;
    while (state.tapTimestamps.length > 0 && now - state.tapTimestamps[0] > windowMs) {
      state.tapTimestamps.shift();
    }
    return state.tapTimestamps.length / (windowMs / 1000);
  }

  function triggerTack() {
    const now = performance.now();
    state.tapTimestamps.push(now);
    const tps = computeTPS(now);

    const prevTotal = state.total;
    state.score += 1;
    state.total += 1;
    if (state.score > state.best) {
      state.best = state.score;
    }

    const playedStep = state.step;
    const noteName = audio.playStep(state.bankId, playedStep, tps);
    state.step += 1;

    // Milestone chime check
    let crossed = null;
    for (const m of MILESTONES) {
      if (prevTotal < m && state.total >= m) {
        crossed = m;
        audio.playMilestoneChime(state.bankId);
        break;
      }
    }
    if (!crossed && state.score > 0 && state.score % 100 === 0) {
      audio.playMilestoneChime(state.bankId);
    }

    // Visual updates
    noteReadout.textContent = noteName;
    tpsReadout.textContent = tps.toFixed(1);
    updateScoreDisplay(true);
    renderSequencer(playedStep);
    updateMilestones(crossed);

    powerLed.classList.add("is-lit");
    clearTimeout(state.ledTimer);
    state.ledTimer = setTimeout(() => {
      powerLed.classList.remove("is-lit");
    }, 95);

    saveState();
  }

  function resetSession() {
    audio.playSwitchClick();
    state.score = 0;
    state.step = 0;
    state.tapTimestamps.length = 0;
    noteReadout.textContent = "--";
    tpsReadout.textContent = "0.0";
    updateScoreDisplay(false);
    renderSequencer(-1);
  }

  // Spacebar + shortcut keys
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      if (e.repeat) return;
      state.isSpaceDown = true;
      spaceKeycap.classList.add("is-pressed");
      triggerTack();
      return;
    }

    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key >= "1" && e.key <= "4") {
      const idx = Number.parseInt(e.key, 10) - 1;
      selectBank(BANK_ORDER[idx], false);
    } else if (e.key === "m" || e.key === "M") {
      state.soundEnabled = !state.soundEnabled;
      updateSoundButton();
      saveState();
    } else if (e.key === "r" || e.key === "R") {
      resetSession();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      state.isSpaceDown = false;
      spaceKeycap.classList.remove("is-pressed");
    }
  });

  window.addEventListener("blur", () => {
    state.isSpaceDown = false;
    spaceKeycap.classList.remove("is-pressed");
  });

  // Zero-latency mouse / touch input on the sculpted spacebar
  spaceKeycap.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    spaceKeycap.classList.add("is-pressed");
    triggerTack();
  });

  const releasePointer = () => {
    if (!state.isSpaceDown) {
      spaceKeycap.classList.remove("is-pressed");
    }
  };
  spaceKeycap.addEventListener("pointerup", releasePointer);
  spaceKeycap.addEventListener("pointercancel", releasePointer);
  spaceKeycap.addEventListener("pointerleave", releasePointer);

  // Prevent spacebar button double-firing via click after keydown
  spaceKeycap.addEventListener("click", (e) => {
    e.preventDefault();
  });

  // Bank buttons
  bankButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      selectBank(btn.dataset.bank, false);
      btn.blur();
    });
  });

  // Utility switches
  btnSound.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    updateSoundButton();
    if (state.soundEnabled) {
      audio.playSwitchClick();
    }
    saveState();
    btnSound.blur();
  });

  btnReset.addEventListener("click", () => {
    resetSession();
    btnReset.blur();
  });

  // Smooth TPS decay when user pauses tapping
  setInterval(() => {
    const tps = computeTPS(performance.now());
    tpsReadout.textContent = tps.toFixed(1);
  }, 150);

  // Boot
  buildSequencerDOM();
  updateSoundButton();
  selectBank(state.bankId, true);
  updateScoreDisplay(false);
  updateMilestones(null);
})();
