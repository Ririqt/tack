/* TACK-01 Web Audio Melody Engine
 * Zero-dependency synthesizer with mechanical switch transient,
 * subtle tape slap delay, bass pulse, and 4 handcrafted melodies.
 */

(function (global) {
  "use strict";

  const NOTE_FREQS = {
    Bb1: 58.27, B1: 61.74,
    C2: 65.41, D2: 73.42, Eb2: 77.78, E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0, Bb2: 116.54, B2: 123.47,
    A1: 55.0,
    B3: 246.94, Bb3: 233.08,
    C4: 261.63, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, "F#4": 369.99, G4: 392.0, Ab4: 415.3, A4: 440.0, Bb4: 466.16, B4: 493.88,
    C5: 523.25, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, G5: 783.99, Ab5: 830.61, A5: 880.0, Bb5: 932.33, B5: 987.77
  };

  const BANKS = {
    sunny: {
      id: "sunny",
      code: "01",
      name: "SUNNY",
      subtitle: "F MAJ9",
      voice: "kalimba",
      notes: [
        "F4", "A4", "C5", "E5", "D5", "C5", "A4", "G4",
        "D4", "F4", "A4", "C5", "E5", "C5", "A4", "F4",
        "Bb4", "D5", "F5", "A4", "C5", "D5", "C5", "A4",
        "G4", "C5", "D5", "E5", "G5", "E5", "D5", "C5"
      ],
      bass: [
        "F2", "F2", "D2", "D2",
        "Bb1", "Bb1", "C2", "C2"
      ],
      chime: ["F5", "A5", "C5"]
    },
    bach: {
      id: "bach",
      code: "02",
      name: "BACH",
      subtitle: "BWV 846",
      voice: "pluck",
      notes: [
        "C4", "E4", "G4", "C5", "E5", "G4", "C5", "E5",
        "C4", "D4", "A4", "D5", "F5", "A4", "D5", "F5",
        "B3", "D4", "G4", "D5", "F5", "G4", "D5", "F5",
        "C4", "E4", "G4", "C5", "E5", "G4", "C5", "E5",
        "C4", "E4", "A4", "E5", "A5", "A4", "E5", "A5",
        "C4", "D4", "F#4", "A4", "D5", "F#4", "A4", "D5",
        "B3", "D4", "G4", "D5", "G5", "G4", "D5", "G5",
        "B3", "D4", "F4", "G4", "D5", "F4", "B4", "D5"
      ],
      bass: [
        "C2", "C2", "C2", "C2",
        "B1", "B1", "C2", "C2",
        "C2", "C2", "C2", "C2",
        "B1", "B1", "G2", "G2"
      ],
      chime: ["C5", "E5", "G5"]
    },
    lofi: {
      id: "lofi",
      code: "03",
      name: "LO-FI",
      subtitle: "EB MAJ9",
      voice: "rhodes",
      notes: [
        "Eb4", "G4", "Bb4", "D5", "F5", "D5", "Bb4", "G4",
        "C4", "Eb4", "G4", "Bb4", "D5", "Bb4", "G4", "F4",
        "F4", "Ab4", "C5", "Eb5", "G5", "Eb5", "C5", "Ab4",
        "Bb3", "D4", "Ab4", "C5", "G5", "F5", "D5", "Bb4"
      ],
      bass: [
        "Eb2", "Eb2", "C2", "C2",
        "F2", "F2", "Bb1", "Bb1"
      ],
      chime: ["Eb5", "G5", "Bb5"]
    },
    pocket: {
      id: "pocket",
      code: "04",
      name: "POCKET",
      subtitle: "C POP",
      voice: "arcade",
      notes: [
        "C5", "G4", "E4", "G4", "C5", "D5", "E5", "G5",
        "B4", "G4", "D4", "G4", "B4", "C5", "D5", "B4",
        "A4", "E4", "C4", "E4", "A4", "B4", "C5", "E5",
        "F4", "A4", "C5", "F5", "G5", "F5", "D5", "B4"
      ],
      bass: [
        "C2", "C2", "G2", "G2",
        "A1", "A1", "F2", "G2"
      ],
      chime: ["C5", "G5", "E5"]
    }
  };

  class TackAudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.delayInput = null;
      this.noiseBuffer = null;
      this.enabled = true;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return false;

        this.ctx = new AudioCtx();

        // Master limiter + output chain
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.14;

        this.master = this.ctx.createGain();
        this.master.gain.value = 0.82;
        this.master.connect(compressor);
        compressor.connect(this.ctx.destination);

        // Warm filtered tape-slap echo send
        this.delayInput = this.ctx.createGain();
        this.delayInput.gain.value = 0.2;

        const delay = this.ctx.createDelay(0.5);
        delay.delayTime.value = 0.185;

        const feedback = this.ctx.createGain();
        feedback.gain.value = 0.24;

        const delayFilter = this.ctx.createBiquadFilter();
        delayFilter.type = "lowpass";
        delayFilter.frequency.value = 2400;

        this.delayInput.connect(delay);
        delay.connect(delayFilter);
        delayFilter.connect(this.master);
        delayFilter.connect(feedback);
        feedback.connect(delay);

        // Short white-noise buffer for mechanical switch click + subtle hat
        const sampleCount = Math.floor(this.ctx.sampleRate * 0.06);
        this.noiseBuffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.22));
        }
      }

      if (this.ctx.state === "suspended") {
        this.ctx.resume();
      }
      return true;
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
    }

    getBank(bankId) {
      return BANKS[bankId] || BANKS.sunny;
    }

    getNoteFrequency(noteName) {
      return NOTE_FREQS[noteName] || 440;
    }

    playTackTransient(now) {
      // Crisp mechanical keycap switch click + subtle low thock
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2600;
      bp.Q.value = 1.6;

      const clickGain = this.ctx.createGain();
      clickGain.gain.setValueAtTime(0.16, now);
      clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.016);

      click.connect(bp);
      bp.connect(clickGain);
      clickGain.connect(this.master);
      click.start(now);
      click.stop(now + 0.02);

      const thock = this.ctx.createOscillator();
      thock.type = "sine";
      thock.frequency.setValueAtTime(175, now);
      thock.frequency.exponentialRampToValueAtTime(62, now + 0.026);

      const thockGain = this.ctx.createGain();
      thockGain.gain.setValueAtTime(0.14, now);
      thockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

      thock.connect(thockGain);
      thockGain.connect(this.master);
      thock.start(now);
      thock.stop(now + 0.034);
    }

    playBassPulse(freq, now) {
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);

      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(340, now);
      lp.frequency.exponentialRampToValueAtTime(150, now + 0.24);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.master);

      osc.start(now);
      osc.stop(now + 0.36);
    }

    playBrushHat(now) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 6800;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(this.master);
      src.start(now);
      src.stop(now + 0.038);
    }

    playVoice(voice, freq, now, energy) {
      if (voice === "kalimba") {
        // Warm wooden kalimba / marimba tone
        const osc1 = this.ctx.createOscillator();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(freq, now);

        const osc2 = this.ctx.createOscillator();
        osc2.type = "triangle";
        osc2.frequency.setValueAtTime(freq * 2, now);

        const tine = this.ctx.createOscillator();
        tine.type = "sine";
        tine.frequency.setValueAtTime(freq * 3.98, now);

        const g1 = this.ctx.createGain();
        g1.gain.setValueAtTime(0.001, now);
        g1.gain.linearRampToValueAtTime(0.32, now + 0.005);
        g1.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

        const g2 = this.ctx.createGain();
        g2.gain.setValueAtTime(0.001, now);
        g2.gain.linearRampToValueAtTime(0.09 + energy * 0.04, now + 0.004);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

        const gTine = this.ctx.createGain();
        gTine.gain.setValueAtTime(0.055, now);
        gTine.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

        osc1.connect(g1);
        osc2.connect(g2);
        tine.connect(gTine);

        g1.connect(this.master);
        g1.connect(this.delayInput);
        g2.connect(this.master);
        gTine.connect(this.master);

        osc1.start(now);
        osc2.start(now);
        tine.start(now);
        osc1.stop(now + 0.46);
        osc2.stop(now + 0.14);
        tine.stop(now + 0.03);
        return;
      }

      if (voice === "pluck") {
        // Acoustic harp / baroque plucked harpsichord hybrid
        const osc1 = this.ctx.createOscillator();
        osc1.type = "sawtooth";
        osc1.frequency.setValueAtTime(freq, now);

        const osc2 = this.ctx.createOscillator();
        osc2.type = "triangle";
        osc2.frequency.setValueAtTime(freq * 1.002, now);

        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.Q.value = 1.4;
        filter.frequency.setValueAtTime(Math.min(4800, freq * (5.2 + energy * 2.5)), now);
        filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.35), now + 0.28);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.24, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        gain.connect(this.delayInput);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.55);
        osc2.stop(now + 0.55);
        return;
      }

      if (voice === "rhodes") {
        // Warm FM Rhodes electric piano
        const carrier = this.ctx.createOscillator();
        carrier.type = "sine";
        carrier.frequency.setValueAtTime(freq, now);

        const mod = this.ctx.createOscillator();
        mod.type = "sine";
        mod.frequency.setValueAtTime(freq * 3, now);

        const modGain = this.ctx.createGain();
        modGain.gain.setValueAtTime(freq * (0.65 + energy * 0.45), now);
        modGain.gain.exponentialRampToValueAtTime(0.5, now + 0.14);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);

        const warmSub = this.ctx.createOscillator();
        warmSub.type = "triangle";
        warmSub.frequency.setValueAtTime(freq, now);

        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(2200, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.28, now + 0.007);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

        const subGain = this.ctx.createGain();
        subGain.gain.setValueAtTime(0.09, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        carrier.connect(lp);
        warmSub.connect(subGain);
        subGain.connect(lp);
        lp.connect(gain);
        gain.connect(this.master);
        gain.connect(this.delayInput);

        carrier.start(now);
        mod.start(now);
        warmSub.start(now);
        carrier.stop(now + 0.65);
        mod.stop(now + 0.2);
        warmSub.stop(now + 0.5);
        return;
      }

      // "arcade" — crisp, cheerful analog synth-pop pluck
      const osc1 = this.ctx.createOscillator();
      osc1.type = "square";
      osc1.frequency.setValueAtTime(freq, now);

      const osc2 = this.ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 0.997, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 2.0;
      filter.frequency.setValueAtTime(3200 + energy * 1400, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.16);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      gain.connect(this.delayInput);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.3);
      osc2.stop(now + 0.3);
    }

    playStep(bankId, stepIndex, tps) {
      const bank = this.getBank(bankId);
      const noteName = bank.notes[stepIndex % bank.notes.length];
      if (!this.enabled) return noteName;
      if (!this.ensureContext()) return noteName;

      const now = this.ctx.currentTime;
      const freq = this.getNoteFrequency(noteName);
      const energy = Math.min(1, tps / 8);

      // 1. Tactile keyswitch transient
      this.playTackTransient(now);

      // 2. Melodic voice
      this.playVoice(bank.voice, freq, now, energy);

      // 3. Harmonic bass pulse every 4 taps
      if (stepIndex % 4 === 0 && bank.bass.length > 0) {
        const bassIdx = Math.floor((stepIndex % bank.notes.length) / 4) % bank.bass.length;
        const bassFreq = this.getNoteFrequency(bank.bass[bassIdx]);
        this.playBassPulse(bassFreq, now);
      }

      // 4. Groove companions as tapping speed picks up
      if (tps >= 3.2 && stepIndex % 2 === 1) {
        this.playBrushHat(now);
      }

      if (tps >= 5.5 && stepIndex % 8 === 4) {
        // Subtle octave harmonic sparkle on fast groove
        const shimmer = this.ctx.createOscillator();
        shimmer.type = "sine";
        shimmer.frequency.setValueAtTime(freq * 2, now);
        const sGain = this.ctx.createGain();
        sGain.gain.setValueAtTime(0.001, now);
        sGain.gain.linearRampToValueAtTime(0.055, now + 0.006);
        sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        shimmer.connect(sGain);
        sGain.connect(this.delayInput);
        shimmer.start(now);
        shimmer.stop(now + 0.26);
      }

      return noteName;
    }

    playMilestoneChime(bankId) {
      if (!this.enabled || !this.ensureContext()) return;
      const bank = this.getBank(bankId);
      const now = this.ctx.currentTime;
      bank.chime.forEach((note, idx) => {
        const start = now + idx * 0.055;
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(this.getNoteFrequency(note), start);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.09, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);

        osc.connect(gain);
        gain.connect(this.master);
        gain.connect(this.delayInput);
        osc.start(start);
        osc.stop(start + 0.58);
      });
    }

    playSwitchClick() {
      if (!this.enabled || !this.ensureContext()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.018);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.024);
    }
  }

  global.TACK_BANKS = BANKS;
  global.TackAudioEngine = TackAudioEngine;
})(window);
