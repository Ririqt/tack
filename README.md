# TACK

A tactile spacebar & mouse tapper that turns every tap into the next note of a musical phrase.

## How to play

Open `index.html` in any modern browser—no build step or dependencies required.

- **Spacebar** or **Click / Tap** the keycap to tack and advance the melody
- **Keys `1`–`4`** switch melody banks:
  - `01 · SUNNY` — warm kalimba groove (F maj9)
  - `02 · BACH` — plucked Prelude in C Major (BWV 846)
  - `03 · LO-FI` — dusty electric piano chords (Eb maj9)
  - `04 · POCKET` — upbeat analog synth-pop riff (C major)
- **`M`** toggles sound
- **`R`** resets the current session counter (your all-time best and lifetime total stay saved in `localStorage`)

## Features

- Zero-dependency Web Audio API synthesizer with mechanical keyswitch transient, bass pulse on downbeats, filtered tape-slap echo, and dynamic percussion when your tapping tempo climbs
- Key-repeat protection so every recorded tack is a real press
- Live 16-step pitch sequencer, taps-per-second (TPS) meter, and milestone pips
