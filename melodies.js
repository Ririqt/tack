/* TACK-01 melodies
 * Tunes written out bar by bar with their bass, chords, harmony and
 * drums, then unfolded once on load into one step per tap.
 *
 * How the strings read:
 *   F4 A4        one note per tap
 *   (E4)+G#4     struck together; the last one is the tune
 *   (C4)         soft
 *   .            the tune holds: a soft note of the chord fills in under it
 *   F2 C2        bass and held harmony share the bar equally
 *   A3 C4 / E4   a slash does the same for chords
 *   -            nothing new here
 * Lists shorter than the tune start over from the top.
 *
 * To add a song, add an entry to SONGS with the `kind` it belongs to. It
 * then shows up in that category, and a new entry in KINDS makes a new one.
 */
(function (root) {
  "use strict";

  const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const HIGHEST = 88; // E6; anything above is thin on small speakers

  function noteToMidi(name) {
    const [, letter, sign, octave] = /^([A-G])([#b]?)(\d)$/.exec(name);
    const shift = sign === "#" ? 1 : sign === "b" ? -1 : 0;
    return 12 * (Number(octave) + 1) + SEMITONES[letter] + shift;
  }

  /** The categories, in the order they are shown. */
  // `pace`: ms from tap to tap in the guide. A song can have its own.
  const KINDS = [
    { id: "chill", name: "Chill", pace: 440 },
    { id: "pop", name: "Pop", pace: 400 },
    { id: "classical", name: "Classical", pace: 420 },
    { id: "party", name: "Party", pace: 400 },
    { id: "kpop", name: "K-Pop", pace: 400 },
    { id: "latin", name: "Latin", pace: 420 },
    { id: "kids", name: "Kids", pace: 460 },
  ];

  // Harmony is either written out as long notes, or found from `tune`, the
  // pitch at every tap, in one of these ways.

  /** The tune in another octave, folded back where that would be too high. */
  const octave = (shift) => (tune) => (i) =>
    tune[i] === null ? null : tune[i] + shift > HIGHEST ? tune[i] - shift : tune[i] + shift;

  /** The tune again, `delay` taps later, resting where the two would rub. */
  const follow = (delay) => (tune) => (i) => {
    const answer = tune[(i - delay + tune.length) % tune.length];
    return Math.abs(answer - tune[i]) === 1 ? null : answer;
  };

  /** A second singer: the chord's nearest note a third or more below the tune. */
  const beneath = (tune, chords) => (i) => {
    if (tune[i] === null) return null;
    if (!chords[i]) return tune[i] - 12;
    const gaps = chords[i].map((midi) => (((tune[i] - midi) % 12) + 12) % 12);
    return tune[i] - Math.min(...gaps.map((gap) => (gap < 3 ? gap + 12 : gap)));
  };

  // The prelude is written as figures; each plays its last three notes twice.
  const PRELUDE = [
    "C4 E4 G4 C5 E5", "C4 D4 A4 D5 F5", "B3 D4 G4 D5 F5", "C4 E4 G4 C5 E5",
    "C4 E4 A4 E5 A5", "C4 D4 F#4 A4 D5", "B3 D4 G4 D5 G5", "B3 C4 E4 G4 C5",
    "A3 C4 E4 G4 C5", "D3 A3 D4 F#4 C5", "G3 B3 D4 G4 B4", "G3 Bb3 E4 G4 C#5",
    "F3 A3 D4 A4 D5", "F3 Ab3 D4 F4 B4", "E3 G3 C4 G4 C5", "E3 F3 A3 C4 F4",
    "D3 F3 A3 C4 F4", "G2 D3 G3 B3 F4", "C3 E3 G3 C4 E4", "C3 G3 Bb3 C4 E4",
    "F2 F3 A3 C4 E4", "F#2 C3 A3 C4 Eb4", "Ab2 F3 B3 C4 D4", "G2 F3 G3 B3 D4",
    "G2 E3 G3 C4 E4", "G2 D3 G3 C4 F4", "G2 D3 G3 B3 F4", "G2 Eb3 A3 C4 F#4",
    "G2 E3 G3 C4 G4", "G2 D3 G3 C4 F4", "G2 D3 G3 B3 F4", "C2 C3 G3 Bb3 E4",
  ];
  const figure = (notes) => `${notes} ${notes.split(" ").slice(2).join(" ")}`;

  const SONGS = [
    {
      id: "sunny", kind: "chill", title: "Sunny", subtitle: "F maj9",
      voice: "kalimba", kit: "shaker", bar: 8, pulse: 4,
      tune: [
        "F4 A4 C5 E5 D5 C5 A4 G4",
        "D4 F4 A4 C5 E5 C5 A4 F4",
        "Bb4 D5 F5 A4 C5 D5 C5 A4",
        "G4 C5 D5 E5 G5 E5 D5 C5",
        "D5 F5 A5 F5 D5 Bb4 C5 D5",
        "C5 E5 G5 E5 C5 A4 Bb4 C5",
        "Bb4 D5 F5 D5 Bb4 G4 A4 Bb4",
        "G4 C5 F5 E5 D5 C5 Bb4 G4",
      ],
      bass: ["F2 C2", "D2 A2", "Bb1 F2", "C2 G2", "Bb1 F2", "A1 E2", "G2 D2", "C2 C2"],
      chords: [
        "A3 C4 G4", "A3 C4 F4", "Bb3 D4 F4", "Bb3 C4 E4 G4",
        "Bb3 D4 F4", "A3 C4 E4 G4", "Bb3 D4 F4 G4", "Bb3 C4 F4 / Bb3 C4 E4",
      ],
      harmony: ["C5", "C5", "D5", "E5", "F5", "E5", "D5", "C5 E5"],
      drums: ["K...k...", "..s...s.", "HhhhHhhh"],
      ending: { tune: "F4+A4+C5+F5", bass: "F2", chord: "A3 C4 F4", harmony: "F5", drums: "KH" },
    },
    {
      id: "bach", kind: "classical", title: "Prelude in C", subtitle: "Bach",
      voice: "string", kit: "brush", bar: 8, pulse: 4,
      tune: [
        ...PRELUDE.map(figure),
        "C2 C3 F3 A3 C4 F4 C4 A3", "C4 A3 F3 A3 F3 D3 F3 D3",
        "C2 B2 G4 B4 D5 F5 D5 B4", "D5 B4 G4 B4 D4 F4 E4 D4",
      ],
      bass: [
        "C3", "C3", "B2", "C3", "C3", "C3", "B2", "B2", "A2", "D2", "G2", "G2",
        "F2", "F2", "E2", "E2", "D2", "G1", "C2", "C2", "F1", "F#1", "Ab1", "G1",
        "G1", "G1", "G1", "G1", "G1", "G1", "G1", "C2", "C2", "C2", "C2", "C2",
      ],
      chords: [
        "G3 C4 E4", "A3 D4 F4", "G3 D4 F4", "G3 C4 E4", "A3 C4 E4", "A3 D4 F#4",
        "G3 D4 G4", "G3 C4 E4", "G3 C4 E4", "F#3 A3 C4", "G3 B3 D4", "G3 Bb3 C#4 E4",
        "A3 D4 F4", "Ab3 B3 D4 F4", "G3 C4 E4", "F3 A3 C4", "F3 A3 C4", "F3 G3 B3 D4",
        "E3 G3 C4", "E3 G3 Bb3 C4", "A3 C4 E4", "A3 C4 Eb4", "F3 B3 D4", "F3 G3 B3 D4",
        "E3 G3 C4", "F3 G3 C4", "F3 G3 B3 D4", "F#3 A3 C4 Eb4", "G3 C4 E4", "F3 G3 C4",
        "F3 G3 B3 D4", "G3 Bb3 C4 E4", "F3 A3 C4", "F3 A3 D4", "F3 G3 B3 D4", "F3 G3 B3 D4",
      ],
      // The top note of each figure, held.
      harmony: [...PRELUDE.map((notes) => notes.split(" ")[4]), "F4", "F4", "F4", "D4"],
      drums: ["K.......", "....s...", "..h...h."],
      ending: { tune: "C2+C3+E4+G4+C5", bass: "C2", chord: "E3 G3 C4", harmony: "E4", drums: "K" },
    },
    {
      id: "lofi", kind: "chill", title: "Lo-fi", subtitle: "Eb maj9",
      voice: "piano", kit: "dusty", bar: 8, pulse: 4,
      tune: [
        "Eb4 G4 Bb4 D5 F5 D5 Bb4 G4",
        "C4 Eb4 G4 Bb4 D5 Bb4 G4 F4",
        "F4 Ab4 C5 Eb5 G5 Eb5 C5 Ab4",
        "Bb3 D4 Ab4 C5 G5 F5 D5 Bb4",
        "Eb5 C5 G4 C5 Eb5 G5 Bb5 G5",
        "F5 D5 Bb4 D5 F5 D5 Bb4 G4",
        "Eb5 C5 Ab4 C5 Eb5 G5 F5 Eb5",
        "D5 Bb4 Ab4 Bb4 C5 D5 F5 D5",
      ],
      bass: [
        "Eb2 - - - - - D2 -", "C2 - - C2 - - - -", "F2 - - - - - C2 -", "Bb1 - - Bb1 - - - -",
        "Ab2 - - - - - Ab2 -", "G2 - - G2 - - - -", "F2 - - - - - F2 -", "Bb1 - - Bb1 - - D2 -",
      ],
      chords: [
        "G3 Bb3 F4", "G3 Bb3 Eb4", "Ab3 C4 Eb4 G4", "Ab3 C4 D4 G4",
        "G3 Bb3 C4 Eb4", "G3 Bb3 D4 F4", "Ab3 C4 Eb4 G4", "Ab3 C4 D4 F4",
      ],
      harmony: ["G5", "Bb5", "C6", "D6", "Eb6", "D6", "C6", "Bb5"],
      drums: ["K.....k.k..k....", "....S...", "h.h.h.hh"],
      ending: { tune: "Eb4+G4+Bb4+D5", bass: "Eb2", chord: "G3 Bb3 F4", harmony: "G5", drums: "KH" },
    },
    {
      id: "pocket", kind: "pop", title: "Pocket", subtitle: "C pop",
      voice: "pulse", kit: "pop", bar: 8, pulse: 4,
      tune: [
        "C5 G4 E4 G4 C5 D5 E5 G5",
        "B4 G4 D4 G4 B4 C5 D5 B4",
        "A4 E4 C4 E4 A4 B4 C5 E5",
        "F4 A4 C5 F5 G5 F5 D5 B4",
        "A5 F5 C5 F5 A5 G5 F5 E5",
        "G5 D5 B4 D5 G5 F5 E5 D5",
        "E5 B4 G4 B4 E5 D5 C5 B4",
        "A4 C5 E5 A5 G5 F5 D5 B4",
      ],
      bass: [
        "C2 - - C2 - - C2 -", "G2 - - G2 - - G2 -", "A2 - - A2 - - A2 -", "F2 - - - G2 - G2 -",
        "F2 - - F2 - - F2 -", "G2 - - G2 - - G2 -", "E2 - - E2 - - E2 -", "A2 - - - G2 - G2 -",
      ],
      chords: [
        "G3 C4 E4", "G3 B3 D4", "A3 C4 E4", "A3 C4 F4 / G3 B3 D4 F4",
        "A3 C4 F4", "G3 B3 D4", "G3 B3 E4", "A3 C4 E4 / G3 B3 D4 F4",
      ],
      harmony: ["G5", "G5", "A5", "A5 B5", "C6", "B5", "G5", "A5 B5"],
      drums: ["K.k.K.k.", "..S...S.", ".h.h.h.h"],
      ending: { tune: "C5+E5+G5", bass: "C2", chord: "G3 C4 E4", harmony: "C6", drums: "KSH" },
    },
    {
      id: "elise", kind: "classical", title: "Für Elise", subtitle: "Beethoven",
      voice: "musicbox", kit: "brush", bar: 6, pulse: 6, pickup: "E5 D#5",
      tune: [
        "E5 D#5 E5 B4 D5 C5", "A4 E3 A3 C4 E4 A4", "B4 E3 G#3 E4 G#4 B4", "C5 E3 A3 E4 E5 D#5",
        "E5 D#5 E5 B4 D5 C5", "A4 E3 A3 C4 E4 A4", "B4 E3 G#3 E4 C5 B4", "A4 E3 A3 B4 C5 D5",
        "E5 G3 C4 G4 F5 E5", "D5 G3 B3 F4 E5 D5", "C5 E3 A3 E4 D5 C5", "B4 E3 E4 E4 E5 E4",
        "E5 E5 E6 D#5 E5 D#5", "E5 D#5 E5 D#5 E5 D#5",
        "E5 D#5 E5 B4 D5 C5", "A4 E3 A3 C4 E4 A4", "B4 E3 G#3 E4 G#4 B4", "C5 E3 A3 E4 E5 D#5",
        "E5 D#5 E5 B4 D5 C5", "A4 E3 A3 C4 E4 A4", "B4 E3 G#3 E4 C5 B4", "A4 E3 A3 (C4)",
      ],
      // The left hand rests wherever the opening phrase plays alone.
      bass: [
        "-", "A2", "E2", "A2", "-", "A2", "E2", "A2", "C3", "G2", "A2",
        "E2", "-", "-", "-", "A2", "E2", "A2", "-", "A2", "E2", "A2",
      ],
      chords: [
        "-", "A3 C4 E4", "G#3 B3 E4", "A3 C4 E4", "-", "A3 C4 E4", "G#3 B3 E4", "A3 C4 E4",
        "G3 C4 E4", "G3 B3 D4", "A3 C4 E4", "G#3 B3 E4", "-", "-", "-", "A3 C4 E4",
        "G#3 B3 E4", "A3 C4 E4", "-", "A3 C4 E4", "G#3 B3 E4", "A3 C4 E4",
      ],
      harmony: octave(12),
      drums: ["K.....", "..s.s."],
      ending: { tune: "A3+C4+E4+A4", bass: "A2", chord: "A3 C4 E4", harmony: "A5", drums: "K" },
    },
    {
      id: "moon", kind: "classical", title: "Moonlight", subtitle: "Beethoven",
      voice: "felt", kit: "brush", bar: 12, pulse: 3,
      tune: [
        "G#3 C#4 E4 G#3 C#4 E4 G#3 C#4 E4 G#3 C#4 E4",
        "G#3 C#4 E4 G#3 C#4 E4 G#3 C#4 E4 G#3 C#4 E4",
        "A3 C#4 E4 A3 C#4 E4 A3 D4 F#4 A3 D4 F#4",
        "G#3 C4 F#4 G#3 C#4 E4 G#3 C#4 D#4 F#3 C4 D#4",
        "E3 G#3 C#4 G#3 C#4 E4 G#3 C#4 E4 (G#3)+G#4 C#4 (E4)+G#4",
        "(G#3)+G#4 D#4 F#4 G#3 D#4 F#4 G#3 D#4 F#4 (G#3)+G#4 D#4 (F#4)+G#4",
        "(G#3)+G#4 C#4 E4 G#3 C#4 E4 (A3)+A4 C#4 F#4 A3 C#4 F#4",
        "(G#3)+G#4 B3 E4 G#3 B3 E4 (A3)+F#4 B3 D#4 (A3)+B4 B3 D#4",
      ],
      bass: ["C#2", "B1", "A1 F#1", "G#1 G#1", "C#2", "C2", "C#2 F#1", "B1 B1"],
      chords: [
        "G#3 C#4 E4", "G#3 C#4 E4", "A3 C#4 E4 / A3 D4 F#4",
        "G#3 C4 F#4 / G#3 C#4 E4 / G#3 C#4 D#4 / F#3 C4 D#4",
        "G#3 C#4 E4", "G#3 D#4 F#4", "G#3 C#4 E4 / A3 C#4 F#4", "G#3 B3 E4 / A3 B3 D#4 F#4",
      ],
      harmony: ["E5", "E5", "E5 F#5", "F#5 E5 D#5 D#5", "E5", "F#5", "E5 F#5", "E5 D#5"],
      drums: ["K.....k.....", "...s.....s.."],
      ending: { tune: "G#3+B3+E4", bass: "E2", chord: "G#3 B3 E4", harmony: "E5", drums: "K" },
    },
    {
      id: "canon", kind: "classical", title: "Canon in D", subtitle: "Pachelbel",
      voice: "harp", kit: "brush", bar: 8, pulse: 4,
      tune: [
        "F#5 D5 A4 D5 E5 C#5 A4 C#5", "D5 B4 F#4 B4 C#5 A4 F#4 A4",
        "B4 G4 D4 G4 A4 F#4 D4 F#4", "B4 G4 D4 G4 C#5 A4 E4 A4",
        "D5 C#5 D5 D4 C#4 A4 E4 F#4", "D4 D5 C#5 B4 C#5 F#5 A5 B5",
        "G5 F#5 E5 G5 F#5 E5 D5 C#5", "B4 A4 G4 F#4 E4 G4 F#4 E4",
        "D4 E4 F#4 G4 A4 E4 A4 G4", "F#4 B4 A4 G4 A4 G4 F#4 E4",
        "D4 B3 B4 C#5 D5 C#5 B4 A4", "G4 F#4 E4 B4 A4 B4 A4 G4",
      ],
      bass: ["D2 A2", "B2 F#2", "G2 D2", "G2 A2"],
      chords: [
        "A3 D4 F#4 / A3 C#4 E4", "F#3 B3 D4 / F#3 A3 C#4",
        "G3 B3 D4 / F#3 A3 D4", "G3 B3 D4 / E3 A3 C#4",
      ],
      harmony: follow(32), // one round of the eight chords
      drums: ["K.....k.", "....s...", "h.h.h.h."],
      ending: { tune: "F#4+A4+D5", bass: "D2", chord: "A3 D4 F#4", harmony: "F#5", drums: "K" },
    },
    {
      id: "bee", kind: "classical", title: "Bumblebee", subtitle: "Rimsky-Korsakov",
      pace: 300, voice: "buzz", kit: "train", bar: 8, pulse: 4,
      tune: [
        "E6 D#6 D6 C#6 D6 C#6 C6 B5", "C6 B5 A#5 A5 G#5 G5 F#5 F5",
        "E5 D#5 D5 C#5 D5 C#5 C5 B4", "C5 B4 A#4 A4 G#4 G4 F#4 F4",
        "E4 D#4 D4 C#4 D4 C#4 C4 B3", "E4 D#4 D4 C#4 D4 C#4 C4 B3",
        "E4 D#4 D4 C#4 C4 F4 E4 D#4", "E4 D#4 D4 C#4 F4 F#4 G4 G#4",
        "A4 G#4 G4 F#4 G4 F#4 F4 E4", "A4 G#4 G4 F#4 G4 F#4 F4 E4",
        "A4 G#4 G4 F#4 F4 Bb4 A4 G#4", "A4 G#4 G4 F#4 F4 F#4 G4 G#4",
        "A4 Bb4 A4 G#4 A4 Bb4 A4 G#4", "A4 G#4 G4 F#4 G#4 A4 A#4 B4",
        "C5 C#5 D5 D#5 E5 F5 F#5 G5", "G#5 A5 A#5 B5 C6 C#6 D6 D#6",
      ],
      bass: [
        "A2 E2", "A2 E2", "A2 E2", "E2 B1", "A2 E2", "A2 E2", "A2 E2", "A2 E2",
        "D2 A2", "D2 A2", "D2 A2", "D2 E2", "E2 B1", "E2 B1", "A2 E2", "E2 B1",
      ],
      chords: [
        "A3 C4 E4", "A3 C4 E4", "A3 C4 E4", "G#3 B3 D4 E4",
        "A3 C4 E4", "A3 C4 E4", "A3 C4 E4", "A3 C4 E4 / G#3 B3 D4 E4",
        "A3 D4 F4", "A3 D4 F4", "A3 D4 F4", "A3 D4 F4 / G#3 B3 D4 E4",
        "G#3 B3 D4 E4", "G#3 B3 D4 E4", "A3 C4 E4", "G#3 B3 D4 E4",
      ],
      harmony: octave(-12),
      drums: ["K...k...", "..S...S.", "hhhhhhhh"],
      ending: { tune: "A5+C6+E6", bass: "A2", chord: "A3 C4 E4", harmony: "A4", drums: "KSH" },
    },
    {
      id: "rain", kind: "chill", title: "Rainy Window", subtitle: "G minor",
      voice: "felt", kit: "dusty", bar: 8, pulse: 4,
      tune: [
        "G4 Bb4 D5 F5 . D5 C5 Bb4", "G4 Bb4 D5 G5 . F5 D5 Bb4", "F4 Bb4 D5 F5 . D5 C5 .", "A4 C5 F5 . C5 A4 G4 F4",
        "G4 Bb4 D5 A5 . G5 F5 D5", "Eb5 . G5 F5 . D5 Bb4 .", "C5 Eb5 G5 . F5 Eb5 D5 C5", "A4 C5 D5 . F#5 . D5 .",
      ],
      bass: [
        "G2 - - - - - D2 -", "Eb2 - - - - - Bb2 -", "Bb1 - - - - - F2 -", "F2 - - - - - C2 -", "G2 - - - - - D2 -",
        "Eb2 - - - - - Bb2 -", "C2 - - - - - G2 -", "D2 - - - - - D2 -",
      ],
      chords: [
        "G3 Bb3 D4 F4", "G3 Bb3 Eb4", "F3 Bb3 D4", "F3 A3 C4", "G3 Bb3 D4 F4", "G3 Bb3 Eb4", "G3 Bb3 C4 Eb4",
        "F#3 A3 C4 D4",
      ],
      harmony: beneath,
      drums: ["K.....k.k..k....", "....S...", "h.h.h.hh"],
      ending: { tune: "G4+Bb4+D5", bass: "G2", chord: "G3 Bb3 D4", harmony: "G5", drums: "KH" },
    },
    {
      id: "stars", kind: "chill", title: "Stargazing", subtitle: "D maj9",
      voice: "harp", kit: "brush", bar: 8, pulse: 4,
      tune: [
        "F#4 A4 D5 E5 F#5 . E5 D5", "F#4 A4 B4 D5 F#5 . D5 B4", "G4 B4 D5 F#5 A5 . F#5 D5",
        "E4 A4 C#5 E5 . D5 C#5 B4", "A4 D5 F#5 A5 . F#5 E5 D5", "A4 C#5 E5 F#5 . E5 C#5 A4",
        "B4 D5 G5 B5 . A5 G5 D5", "C#5 E5 A5 . G5 E5 C#5 A4",
      ],
      bass: ["D2 A2", "B1 F#2", "G2 D2", "A1 E2", "D2 A2", "F#2 C#2", "G2 D2", "A1 E2"],
      chords: [
        "F#3 A3 D4 E4", "F#3 A3 B3 D4", "G3 B3 D4", "E3 A3 C#4", "F#3 A3 D4 E4", "F#3 A3 C#4", "G3 B3 D4",
        "G3 A3 C#4 E4",
      ],
      harmony: octave(12),
      drums: ["K.....k.", "....s...", "h.h.h.h."],
      ending: { tune: "F#4+A4+D5+F#5", bass: "D2", chord: "F#3 A3 D4", harmony: "F#5", drums: "K" },
    },
    {
      id: "neon", kind: "pop", title: "Neon Nights", subtitle: "A minor",
      voice: "pulse", kit: "pop", bar: 8, pulse: 4,
      tune: [
        "A4 . E5 . D5 C5 D5 .", "C5 . A4 . C5 D5 E5 .", "G5 . E5 . D5 C5 D5 .", "B4 . D5 . G4 A4 B4 .",
        "A4 . E5 . D5 C5 D5 .", "C5 . A4 . C5 D5 E5 .", "G5 . A5 . G5 E5 D5 .", "D5 E5 D5 B4 G4 . B4 .",
        "A5 . A5 G5 . E5 . C5", "B4 . D5 . G5 . D5 .", "E5 . E5 D5 . C5 . A4", "G4 . C5 . E5 . D5 .",
        "A5 . A5 G5 . E5 . C5", "D5 . E5 . D5 . B4 .", "A4 . C5 . E5 . A5 .", "G#5 . E5 . B4 . G#4 .",
      ],
      bass: [
        "A2 - A2 - A2 - A2 -", "F2 - F2 - F2 - F2 -", "C2 - C2 - C2 - C2 -", "G2 - G2 - G2 - G2 -",
        "A2 - A2 - A2 - A2 -", "F2 - F2 - F2 - F2 -", "C2 - C2 - C2 - C2 -", "G2 - G2 - G2 - G2 -",
        "F2 - F2 - F2 - F2 -", "G2 - G2 - G2 - G2 -", "A2 - A2 - A2 - A2 -", "C2 - C2 - C2 - C2 -",
        "F2 - F2 - F2 - F2 -", "G2 - G2 - G2 - G2 -", "A2 - A2 - A2 - A2 -", "E2 - E2 - E2 - E2 -",
      ],
      chords: [
        "A3 C4 E4", "A3 C4 F4", "G3 C4 E4", "G3 B3 D4", "A3 C4 E4", "A3 C4 F4", "G3 C4 E4", "G3 B3 D4", "A3 C4 F4",
        "G3 B3 D4", "A3 C4 E4", "G3 C4 E4", "A3 C4 F4", "G3 B3 D4", "A3 C4 E4", "G#3 B3 E4",
      ],
      harmony: beneath,
      drums: ["K.k.K.k.", "..S...S.", ".h.h.h.h"],
      ending: { tune: "A4+C5+E5+A5", bass: "A2", chord: "A3 C4 E4", harmony: "E5", drums: "KSH" },
    },
    {
      id: "crush", kind: "pop", title: "Summer Crush", subtitle: "G major",
      voice: "kalimba", kit: "pop", bar: 8, pulse: 4,
      tune: [
        "B4 D5 . D5 . E5 D5 B4", "A4 . . A4 B4 A4 F#4 .", "G4 B4 . B4 . D5 B4 G4", "E4 . . G4 A4 . B4 .",
        "B4 D5 . D5 . E5 D5 B4", "A4 . . D5 E5 D5 A4 .", "G5 . F#5 . E5 . D5 .", "E5 . D5 . C5 . B4 .",
        "E5 . E5 . G5 . E5 D5", "D5 . F#4 . A4 . D5 .", "B4 . D5 . G5 . D5 .", "B4 . E5 . G4 . B4 .",
        "E5 . E5 . G5 . E5 D5", "F#5 . A5 . F#5 . D5 .", "G5 . D5 . B4 . D5 .", "A4 . F#4 . D4 . A4 .",
      ],
      bass: [
        "G2 - - G2 - - G2 -", "D2 - - D2 - - D2 -", "E2 - - E2 - - E2 -", "C2 - - C2 - - C2 -",
        "G2 - - G2 - - G2 -", "D2 - - D2 - - D2 -", "E2 - - E2 - - E2 -", "C2 - - C2 - - C2 -",
        "C2 - - C2 - - C2 -", "D2 - - D2 - - D2 -", "G2 - - G2 - - G2 -", "E2 - - E2 - - E2 -",
        "C2 - - C2 - - C2 -", "D2 - - D2 - - D2 -", "G2 - - G2 - - G2 -", "D2 - - D2 - - D2 -",
      ],
      chords: [
        "G3 B3 D4", "F#3 A3 D4", "G3 B3 E4", "G3 C4 E4", "G3 B3 D4", "F#3 A3 D4", "G3 B3 E4", "G3 C4 E4",
        "G3 C4 E4", "F#3 A3 D4", "G3 B3 D4", "G3 B3 E4", "G3 C4 E4", "F#3 A3 D4", "G3 B3 D4", "F#3 A3 C4 D4",
      ],
      harmony: beneath,
      drums: ["K..k..k.", "....S...", "h.h.h.h."],
      ending: { tune: "G4+B4+D5+G5", bass: "G2", chord: "G3 B3 D4", harmony: "D5", drums: "KSH" },
    },
    {
      id: "slow", kind: "pop", title: "Slow Dance", subtitle: "C ballad",
      pace: 440, voice: "piano", kit: "brush", bar: 12, pulse: 3,
      tune: [
        "E5 . . D5 . C5 G4 . . . . .", "C5 . . B4 . A4 E4 . . . . .", "A4 . . C5 . F5 E5 . . D5 . .",
        "D5 . . B4 . G4 D5 . . . . .", "E5 . . D5 . C5 G5 . . . . .", "E5 . . C5 . A4 C5 . . . . .",
        "F5 . E5 D5 . C5 A4 . . C5 . .", "B4 . . D5 . B4 G4 . . . . .",
      ],
      bass: ["C2 G2", "A2 E2", "F2 C2", "G2 D2"],
      chords: ["G3 C4 E4", "A3 C4 E4", "A3 C4 F4", "G3 B3 D4"],
      harmony: beneath,
      drums: ["K.....k.....", "...s.....s.."],
      ending: { tune: "G4+C5+E5", bass: "C2", chord: "G3 C4 E4", harmony: "G5", drums: "K" },
    },
    {
      id: "city", kind: "pop", title: "City Lights", subtitle: "D minor",
      voice: "piano", kit: "pop", bar: 8, pulse: 4,
      tune: [
        "D5 . F5 D5 . C5 A4 .", "B4 . D5 B4 . A4 G4 .", "D5 . F5 D5 . F5 G5 .", "A5 G5 F5 D5 . B4 G4 .",
        "F5 . D5 . Bb4 . D5 .", "E5 . C5 . G4 . C5 .", "C5 . E5 . A5 . G5 .", "F5 E5 D5 C5 D5 . . .",
        "D5 . D5 F5 . F5 . D5", "E5 . E5 G5 . G5 . E5", "C5 . C5 E5 . E5 . C5", "A4 . D5 . F5 . A5 .",
        "D5 . D5 F5 . F5 . D5", "G5 . E5 . C5 . E5 .", "F5 . D5 . A4 . D5 .", "C#5 . E5 . G5 . E5 .",
      ],
      bass: [
        "D2 - - D2 - - D2 -", "G2 - - G2 - - G2 -", "D2 - - D2 - - D2 -", "G2 - - G2 - - G2 -",
        "Bb1 - - Bb1 - - Bb1 -", "C2 - - C2 - - C2 -", "A2 - - A2 - - A2 -", "D2 - - D2 - - D2 -",
        "Bb1 - - Bb1 - - Bb1 -", "C2 - - C2 - - C2 -", "A2 - - A2 - - A2 -", "D2 - - D2 - - D2 -",
        "Bb1 - - Bb1 - - Bb1 -", "C2 - - C2 - - C2 -", "D2 - - D2 - - D2 -", "A2 - - A2 - - A2 -",
      ],
      chords: [
        "A3 C4 D4 F4", "G3 B3 D4 F4", "A3 C4 D4 F4", "G3 B3 D4 F4", "F3 Bb3 D4", "G3 C4 E4", "A3 C4 E4",
        "A3 D4 F4", "F3 Bb3 D4", "G3 C4 E4", "A3 C4 E4", "A3 D4 F4", "F3 Bb3 D4", "G3 C4 E4", "A3 D4 F4",
        "G3 A3 C#4 E4",
      ],
      harmony: beneath,
      drums: ["K..k..k.", "..S...S.", "hhhhhhhh"],
      ending: { tune: "D5+F5+A5", bass: "D2", chord: "A3 D4 F4", harmony: "F5", drums: "KSH" },
    },
    {
      id: "confetti", kind: "pop", title: "Confetti", subtitle: "D dance",
      voice: "musicbox", kit: "pop", bar: 8, pulse: 4,
      tune: [
        "F#5 . F#5 . E5 . D5 .", "E5 . E5 . C#5 . A4 .", "D5 . D5 . F#5 . B5 .", "A5 . G5 . F#5 . D5 .",
        "F#5 F#5 . F#5 E5 . D5 .", "E5 E5 . E5 A5 . C#5 .", "D5 E5 F#5 . B4 . D5 .", "G5 . F#5 . E5 . D5 .",
        "B5 . A5 . G5 . D5 .", "C#5 . E5 . A5 . E5 .", "A5 . F#5 . C#5 . F#5 .", "D5 . F#5 . B5 . F#5 .",
        "G5 . G5 . A5 . B5 .", "A5 . E5 . C#5 . E5 .", "D5 . F#5 . A5 . F#5 .", "E5 . C#5 . A4 . C#5 .",
      ],
      bass: [
        "D2 - D2 - D2 - D2 -", "A2 - A2 - A2 - A2 -", "B1 - B1 - B1 - B1 -", "G2 - G2 - G2 - G2 -",
        "D2 - D2 - D2 - D2 -", "A2 - A2 - A2 - A2 -", "B1 - B1 - B1 - B1 -", "G2 - G2 - G2 - G2 -",
        "G2 - G2 - G2 - G2 -", "A2 - A2 - A2 - A2 -", "F#2 - F#2 - F#2 - F#2 -", "B1 - B1 - B1 - B1 -",
        "G2 - G2 - G2 - G2 -", "A2 - A2 - A2 - A2 -", "D2 - D2 - D2 - D2 -", "A2 - A2 - A2 - A2 -",
      ],
      chords: [
        "F#3 A3 D4", "E3 A3 C#4", "F#3 B3 D4", "G3 B3 D4", "F#3 A3 D4", "E3 A3 C#4", "F#3 B3 D4", "G3 B3 D4",
        "G3 B3 D4", "E3 A3 C#4", "F#3 A3 C#4", "F#3 B3 D4", "G3 B3 D4", "E3 A3 C#4", "F#3 A3 D4", "E3 A3 C#4",
      ],
      harmony: octave(-12),
      drums: ["K.K.K.K.", "..S...S.", ".h.h.h.h"],
      ending: { tune: "F#4+A4+D5", bass: "D2", chord: "F#3 A3 D4", harmony: "F#5", drums: "KSH" },
    },
    {
      id: "joy", kind: "classical", title: "Ode to Joy", subtitle: "Beethoven",
      voice: "string", kit: "brush", bar: 8, pulse: 4,
      tune: [
        "B4 . B4 . C5 . D5 .", "D5 . C5 . B4 . A4 .", "G4 . G4 . A4 . B4 .", "B4 . . A4 A4 . . .",
        "B4 . B4 . C5 . D5 .", "D5 . C5 . B4 . A4 .", "G4 . G4 . A4 . B4 .", "A4 . . G4 G4 . . .",
        "A4 . A4 . B4 . G4 .", "A4 . B4 C5 B4 . G4 .", "A4 . B4 C5 B4 . A4 .", "G4 . A4 . D4 . . .",
        "B4 . B4 . C5 . D5 .", "D5 . C5 . B4 . A4 .", "G4 . G4 . A4 . B4 .", "A4 . . G4 G4 . . .",
      ],
      bass: [
        "G2", "D2", "E2", "G2 D2", "G2", "D2", "E2", "D2 G2", "D2", "D2 G2", "D2 E2", "A2 D2", "G2", "D2", "E2",
        "D2 G2",
      ],
      chords: [
        "G3 B3 D4", "F#3 A3 D4", "G3 B3 E4", "G3 B3 D4 / F#3 A3 D4", "G3 B3 D4", "F#3 A3 D4", "G3 B3 E4",
        "F#3 A3 C4 D4 / G3 B3 D4", "F#3 A3 C4 D4", "F#3 A3 D4 / G3 B3 D4", "F#3 A3 D4 / G#3 B3 E4",
        "G3 A3 C#4 E4 / F#3 A3 D4", "G3 B3 D4", "F#3 A3 D4", "G3 B3 E4", "G3 B3 D4 / F#3 A3 D4", "G3 B3 D4",
        "F#3 A3 D4", "G3 B3 E4", "F#3 A3 C4 D4 / G3 B3 D4",
      ],
      harmony: beneath,
      drums: ["K.s.K.s.", "..h...h."],
      ending: { tune: "G3+B3+D4+G4", bass: "G2", chord: "G3 B3 D4", harmony: "D5", drums: "KH" },
    },
    {
      id: "turkish", kind: "classical", title: "Turkish March", subtitle: "Mozart",
      pace: 360, voice: "piano", kit: "train", bar: 8, pulse: 4, pickup: "B4 A4 G#4 A4",
      tune: [
        "C5 . . . D5 C5 B4 C5", "E5 . . . F5 E5 D#5 E5", "B5 A5 G#5 A5 B5 A5 G#5 A5", "C6 . . . A5 . C6 .",
        "B5 . A5 . G5 . A5 .", "B5 . A5 . G5 . A5 .", "B5 . A5 . G5 . F#5 .", "E5 . . . E5 . F5 .",
        "G5 . G5 . A5 G5 F5 E5", "D5 . . . E5 . F5 .", "G5 . G5 . A5 G5 F5 E5", "D5 . . . C5 . D5 .",
        "E5 . E5 . F5 E5 D5 C5", "B4 . . . C5 . D5 .", "E5 . E5 . F5 E5 D5 C5", "B4 . . . B4 A4 G#4 A4",
        "C5 . . . D5 C5 B4 C5", "E5 . . . F5 E5 D#5 E5", "B5 A5 G#5 A5 B5 A5 G#5 A5", "C6 . . . A5 . B5 .",
        "C6 . B5 . A5 . G#5 .", "A5 . E5 . F5 . D5 .", "C5 . . . B4 . . .", "A4 . . .",
      ],
      bass: [
        "A2", "A2", "A2", "A2", "E2", "E2", "E2 B1", "E2", "C2", "G2", "C2", "G2", "A2", "E2", "A2", "E2", "A2",
        "A2", "A2", "F2", "E2", "A2 D2", "E2", "A2",
      ],
      chords: [
        "A3 C4 E4", "A3 C4 E4", "A3 C4 E4", "A3 C4 E4", "G3 B3 E4", "G3 B3 E4", "G3 B3 E4 / F#3 A3 B3 D#4",
        "G3 B3 E4", "G3 C4 E4", "G3 B3 D4 F4", "G3 C4 E4", "G3 B3 D4 F4", "A3 C4 E4", "G#3 B3 E4", "A3 C4 E4",
        "G#3 B3 E4", "A3 C4 E4", "A3 C4 E4", "A3 C4 E4", "A3 C4 F4", "A3 C4 E4", "A3 C4 E4 / A3 D4 F4",
        "A3 C4 E4 / G#3 B3 D4 E4", "A3 C4 E4",
      ],
      harmony: beneath,
      drums: ["K...K...", "..s...s."],
      ending: { tune: "A4+C5+E5+A5", bass: "A2", chord: "A3 C4 E4", harmony: "E5", drums: "KSH" },
    },
    {
      id: "king", kind: "classical", title: "Mountain King", subtitle: "Grieg",
      pace: 380, voice: "pulse", kit: "train", bar: 8, pulse: 4,
      tune: [
        "B3 C#4 D4 E4 F#4 D4 F#4 .", "F4 C#4 F4 . E4 C4 E4 .", "B3 C#4 D4 E4 F#4 D4 F#4 B4",
        "A4 F#4 D4 F#4 A4 . . .", "B4 C#5 D5 E5 F#5 D5 F#5 .", "F5 C#5 F5 . E5 C5 E5 .",
        "B4 C#5 D5 E5 F#5 D5 F#5 B5", "A5 F#5 D5 F#5 A5 . . .", "F#4 G#4 A#4 B4 C#5 A#4 C#5 .",
        "D5 A#4 D5 . C#5 A#4 C#5 .", "F#4 G#4 A#4 B4 C#5 A#4 C#5 .", "D5 A#4 D5 . C#5 . . .",
        "B4 C#5 D5 E5 F#5 D5 F#5 .", "F5 C#5 F5 . E5 C5 E5 .", "B4 C#5 D5 E5 F#5 D5 F#5 B5",
        "A5 F#5 D5 F#5 A5 . . .",
      ],
      bass: [
        "B1 F#2", "C#2 C2", "B1 F#2", "D2 A2", "B1 F#2", "C#2 C2", "B1 F#2", "D2 A2", "F#2 C#2", "F#2 C#2",
        "F#2 C#2", "F#2 C#2", "B1 F#2", "C#2 C2", "B1 F#2", "D2 A2",
      ],
      chords: [
        "F#3 B3 D4", "F3 G#3 C#4 / E3 G3 C4", "F#3 B3 D4", "F#3 A3 D4", "F#3 B3 D4", "F3 G#3 C#4 / E3 G3 C4",
        "F#3 B3 D4", "F#3 A3 D4", "F#3 A#3 C#4", "F#3 B3 D4 / F#3 A#3 C#4", "F#3 A#3 C#4",
        "F#3 B3 D4 / F#3 A#3 C#4", "F#3 B3 D4", "F3 G#3 C#4 / E3 G3 C4", "F#3 B3 D4", "F#3 A3 D4",
      ],
      harmony: octave(12),
      drums: ["K...K...", "..S...S.", "hhhhhhhh"],
      ending: { tune: "F#4+B4+D5", bass: "B1", chord: "F#3 B3 D4", harmony: "F#5", drums: "KSH" },
    },
    {
      id: "minuet", kind: "classical", title: "Minuet in G", subtitle: "Petzold",
      voice: "harp", kit: "brush", bar: 6, pulse: 6,
      tune: [
        "D5 . G4 A4 B4 C5", "D5 . G4 . G4 .", "E5 . C5 D5 E5 F#5", "G5 . G4 . G4 .", "C5 . D5 C5 B4 A4",
        "B4 . C5 B4 A4 G4", "F#4 . G4 A4 B4 G4", "A4 . . . . .", "D5 . G4 A4 B4 C5", "D5 . G4 . G4 .",
        "E5 . C5 D5 E5 F#5", "G5 . G4 . G4 .", "C5 . D5 C5 B4 A4", "B4 . C5 B4 A4 G4", "A4 . B4 A4 G4 F#4",
        "G4 . . . . .", "B5 . G5 A5 B5 G5", "A5 . D5 E5 F#5 D5", "G5 . E5 F#5 G5 D5", "C#5 . B4 C#5 A4 .",
        "A4 B4 C#5 D5 E5 F#5", "G5 . F#5 . E5 .", "F#5 . A4 . C#5 .", "D5 . . . . .", "D5 . G4 F#4 G4 .",
        "E5 . G4 F#4 G4 .", "D5 . C5 . B4 .", "A4 G4 F#4 G4 A4 .", "D4 E4 F#4 G4 A4 B4", "C5 . B4 . A4 .",
        "B4 D5 G4 . F#4 .", "G4 . . . . .",
      ],
      bass: [
        "G2", "G2", "C2", "G2", "A2", "G2", "D2", "D2", "G2", "G2", "C2", "G2", "A2", "G2", "D2", "G2", "G2", "D2",
        "E2", "A2", "A2", "A2", "D2 D2 A2", "D2", "G2", "C2", "G2", "D2", "D2", "D2", "G2 G2 D2", "G2",
      ],
      chords: [
        "G3 B3 D4", "G3 B3 D4", "G3 C4 E4", "G3 B3 D4", "A3 C4 E4", "G3 B3 D4", "F#3 A3 D4", "F#3 A3 D4",
        "G3 B3 D4", "G3 B3 D4", "G3 C4 E4", "G3 B3 D4", "A3 C4 E4", "G3 B3 D4", "F#3 A3 C4 D4", "G3 B3 D4",
        "G3 B3 D4", "F#3 A3 D4", "G3 B3 E4", "E3 A3 C#4", "E3 A3 C#4", "G3 A3 C#4 E4",
        "F#3 A3 D4 / F#3 A3 D4 / G3 A3 C#4 E4", "F#3 A3 D4", "G3 B3 D4", "G3 C4 E4", "G3 B3 D4", "F#3 A3 D4",
        "F#3 A3 D4", "F#3 A3 C4 D4", "G3 B3 D4 / G3 B3 D4 / F#3 A3 C4 D4", "G3 B3 D4",
      ],
      harmony: octave(12),
      drums: ["K.....", "..s.s."],
      ending: { tune: "G3+B3+D4+G4", bass: "G2", chord: "G3 B3 D4", harmony: "D5", drums: "K" },
    },
    {
      id: "jesu", kind: "classical", title: "Jesu, Joy", subtitle: "Bach",
      voice: "felt", kit: "brush", bar: 9, pulse: 3, pickup: "G4 A4 B4 D5 C5 C5 E5 D5",
      tune: [
        "D5 G5 F#5 G5 D5 B4 G4 A4 B4", "C5 D5 E5 D5 C5 B4 A4 B4 G4", "F#4 G4 A4 D4 F#4 A4 C5 B4 A4",
        "B4 G4 A4 B4 D5 C5 C5 E5 D5", "D5 G5 F#5 G5 D5 B4 G4 A4 B4", "E5 D5 C5 B4 A4 G4 D4 G4 F#4",
        "G4 B4 D5 G5 D5 B4 G4 . .", ".",
      ],
      bass: ["G2 G2 E2", "A2 G2 E2", "D2 D2 D2", "G2 G2 C2", "G2 G2 E2", "C2 G2 D2", "G2", "G2"],
      chords: [
        "G3 B3 D4", "A3 C4 E4 / G3 B3 D4 / G3 B3 E4", "F#3 A3 D4 / F#3 A3 D4 / F#3 A3 C4 D4",
        "G3 B3 D4 / G3 B3 D4 / G3 C4 E4", "G3 B3 D4", "G3 C4 E4 / G3 B3 D4 / F#3 A3 C4 D4", "G3 B3 D4", "G3 B3 D4",
      ],
      harmony: beneath,
      drums: ["K........", "...s..s.."],
      ending: { tune: "G4+B4+D5+G5", bass: "G2", chord: "G3 B3 D4", harmony: "D5", drums: "K" },
    },
    {
      id: "cancan", kind: "classical", title: "Can-Can", subtitle: "Offenbach",
      pace: 340, voice: "buzz", kit: "train", bar: 8, pulse: 4,
      tune: [
        "C5 . . . D5 F5 E5 D5", "G5 . G5 . G5 A5 E5 F5", "D5 . D5 . D5 F5 E5 D5", "C5 C6 B5 A5 G5 F5 E5 D5",
        "C5 . . . D5 F5 E5 D5", "G5 . G5 . G5 A5 E5 F5", "D5 . D5 . D5 F5 E5 D5", "C5 . G4 . C5 . . .",
      ],
      bass: ["C2 G2", "C2 G2", "G2 D2", "C2 G2"],
      chords: ["G3 C4 E4", "G3 C4 E4", "G3 B3 D4 F4", "G3 C4 E4"],
      harmony: beneath,
      drums: ["K...K...", "..S...S.", "hhhhhhhh"],
      ending: { tune: "C5+E5+G5+C6", bass: "C2", chord: "G3 C4 E4", harmony: "G5", drums: "KSH" },
    },
    {
      id: "donna", kind: "classical", title: "La donna è mobile", subtitle: "Verdi",
      voice: "musicbox", kit: "brush", bar: 6, pulse: 6,
      tune: [
        "D5 . D5 . D5 .", "F5 Eb5 C5 . . .", "C5 . C5 . C5 .", "Eb5 D5 Bb4 . . .", "D5 . C5 . Bb4 .",
        "Bb4 A4 A4 . . .", "C5 . Bb4 . G4 .", "G4 F4 F4 . . .", "D5 . D5 . D5 .", "F5 Eb5 C5 . . .",
        "C5 . C5 . C5 .", "Eb5 D5 Bb4 . . .", "D5 . C5 . Bb4 .", "Bb4 A4 A4 . . .", "C5 . Bb4 . G4 .",
        "G4 F4 F4 . . .", "C5 D5 C5 . C5 .", "A4 . F4 . . .", "D5 Eb5 D5 . D5 .", "Bb4 . G4 . . .",
        "F5 G5 F5 . F5 .", "Bb4 . . . F5 .", "Eb5 . D5 . C5 .", "Bb4 . . . . .",
      ],
      bass: [
        "Bb1", "F2", "F2", "Bb1", "Bb1", "F2", "F2", "Bb1", "Bb1", "F2", "F2", "Bb1", "Bb1", "F2", "F2", "Bb1",
        "C2", "F2", "D2", "G2", "A2", "Bb1", "F2", "Bb1",
      ],
      chords: [
        "F3 Bb3 D4", "F3 A3 C4 Eb4", "F3 A3 C4 Eb4", "F3 Bb3 D4", "F3 Bb3 D4", "F3 A3 C4 Eb4", "F3 A3 C4 Eb4",
        "F3 Bb3 D4", "F3 Bb3 D4", "F3 A3 C4 Eb4", "F3 A3 C4 Eb4", "F3 Bb3 D4", "F3 Bb3 D4", "F3 A3 C4 Eb4",
        "F3 A3 C4 Eb4", "F3 Bb3 D4", "Eb3 G3 C4", "F3 A3 C4", "F#3 A3 D4", "G3 Bb3 D4", "F3 A3 C4 Eb4",
        "F3 Bb3 D4", "F3 A3 C4 Eb4", "F3 Bb3 D4",
      ],
      harmony: beneath,
      drums: ["K.....", "..s.s."],
      ending: { tune: "F4+Bb4+D5", bass: "Bb1", chord: "F3 Bb3 D4", harmony: "F5", drums: "KH" },
    },
    {
      id: "swan", kind: "classical", title: "Swan Lake", subtitle: "Tchaikovsky",
      voice: "string", kit: "brush", bar: 8, pulse: 4,
      tune: [
        "F#5 . . . B4 C#5 D5 E5", "F#5 . . D5 F#5 . . D5", "F#5 . . B4 D5 B4 G4 D5", "B4 . . . . E5 D5 C#5",
        "F#5 . . . B4 C#5 D5 E5", "F#5 . . D5 F#5 . . D5", "F#5 . . B4 D5 B4 G4 D5", "B4 . . . . . . .",
      ],
      bass: ["B1 F#2", "B1 F#2", "B1 G2", "E2 F#2", "B1 F#2", "B1 F#2", "B1 G2", "B1"],
      chords: [
        "F#3 B3 D4", "F#3 B3 D4", "F#3 B3 D4 / G3 B3 D4", "G3 B3 E4 / F#3 A#3 C#4 E4", "F#3 B3 D4", "F#3 B3 D4",
        "F#3 B3 D4 / G3 B3 D4", "F#3 B3 D4",
      ],
      harmony: beneath,
      drums: ["K.....k.", "....s..."],
      ending: { tune: "B2+F#3+D4+B4", bass: "B1", chord: "F#3 B3 D4", harmony: "F#5", drums: "K" },
    },
    {
      id: "birthday", kind: "party", title: "Happy Birthday", subtitle: "Hill",
      voice: "musicbox", kit: "shaker", bar: 6, pulse: 6, pickup: "C4 C4",
      tune: [
        "D4 . C4 . F4 .", "E4 . . . C4 C4", "D4 . C4 . G4 .", "F4 . . . C4 C4", "C5 . A4 . F4 .",
        "E4 . D4 . Bb4 Bb4", "A4 . F4 . G4 .", "F4 . . . C5 C5", "D5 . C5 . F5 .", "E5 . . . C5 C5",
        "D5 . C5 . G5 .", "F5 . . . C5 C5", "C6 . A5 . F5 .", "E5 . D5 . Bb5 Bb5", "A5 . F5 . G5 .", "F5 . . .",
      ],
      bass: ["F2", "C2", "C2", "F2", "F2", "Bb1", "F2 F2 C2", "F2"],
      chords: [
        "A3 C4 F4", "G3 Bb3 C4 E4", "G3 Bb3 C4 E4", "A3 C4 F4", "A3 C4 F4", "F3 Bb3 D4",
        "A3 C4 F4 / A3 C4 F4 / G3 Bb3 C4 E4", "A3 C4 F4",
      ],
      harmony: beneath,
      drums: ["K.....", "..s.s."],
      ending: { tune: "F4+A4+C5+F5", bass: "F2", chord: "A3 C4 F4", harmony: "C5", drums: "KSH" },
    },
    {
      id: "jingle", kind: "party", title: "Jingle Bells", subtitle: "Pierpont",
      voice: "kalimba", kit: "shaker", bar: 8, pulse: 4,
      tune: [
        "B4 . B4 . B4 . . .", "B4 . B4 . B4 . . .", "B4 . D5 . G4 . . A4", "B4 . . . . . . .",
        "C5 . C5 . C5 . . C5", "C5 . B4 . B4 . B4 B4", "B4 . A4 . A4 . B4 .", "A4 . . . D5 . . .",
        "B4 . B4 . B4 . . .", "B4 . B4 . B4 . . .", "B4 . D5 . G4 . . A4", "B4 . . . . . . .",
        "C5 . C5 . C5 . . C5", "C5 . B4 . B4 . B4 B4", "D5 . D5 . C5 . A4 .", "G4 . . . . . . .",
      ],
      bass: [
        "G2 D2", "G2 D2", "G2 D2", "G2 D2", "C2 G2", "G2 D2", "A2 E2", "D2 A2", "G2 D2", "G2 D2", "G2 D2", "G2 D2",
        "C2 G2", "G2 D2", "D2 A2", "G2 D2",
      ],
      chords: [
        "G3 B3 D4", "G3 B3 D4", "G3 B3 D4", "G3 B3 D4", "G3 C4 E4", "G3 B3 D4", "G3 A3 C#4 E4", "F#3 A3 D4",
        "G3 B3 D4", "G3 B3 D4", "G3 B3 D4", "G3 B3 D4", "G3 C4 E4", "G3 B3 D4", "F#3 A3 C4 D4", "G3 B3 D4",
      ],
      harmony: beneath,
      drums: ["K...K...", "..s...s.", "h.h.h.h."],
      ending: { tune: "G4+B4+D5+G5", bass: "G2", chord: "G3 B3 D4", harmony: "D5", drums: "KSH" },
    },
    {
      id: "auld", kind: "party", title: "Auld Lang Syne", subtitle: "Scottish",
      pace: 440, voice: "piano", kit: "brush", bar: 8, pulse: 4, pickup: "C4 .",
      tune: [
        "F4 . . F4 F4 . A4 .", "G4 . . F4 G4 . A4 .", "F4 . . F4 A4 . C5 .", "D5 . . . . . D5 .",
        "C5 . . A4 A4 . F4 .", "G4 . . F4 G4 . A4 .", "F4 . . D4 D4 . C4 .", "F4 . . . . . D5 .",
        "C5 . . A4 A4 . F4 .", "G4 . . F4 G4 . D5 .", "C5 . . A4 A4 . C5 .", "D5 . . . . . D5 .",
        "C5 . . A4 A4 . F4 .", "G4 . . F4 G4 . A4 .", "F4 . . D4 D4 . C4 .", "F4 . . . . .",
      ],
      bass: ["F2", "C2", "F2", "Bb1", "F2", "C2", "Bb1 C2", "F2"],
      chords: [
        "A3 C4 F4", "G3 Bb3 C4 E4", "A3 C4 F4", "F3 Bb3 D4", "A3 C4 F4", "G3 Bb3 C4 E4",
        "F3 Bb3 D4 / G3 Bb3 C4 E4", "A3 C4 F4",
      ],
      harmony: beneath,
      drums: ["K...k...", "....s..."],
      ending: { tune: "F4+A4+C5+F5", bass: "F2", chord: "A3 C4 F4", harmony: "C5", drums: "KH" },
    },
    {
      id: "saints", kind: "party", title: "When the Saints", subtitle: "Spiritual",
      voice: "pulse", kit: "pop", bar: 8, pulse: 4, pickup: "F4 A4 Bb4",
      tune: [
        "C5 . . . . F4 A4 Bb4", "C5 . . . . F4 A4 Bb4", "C5 . A4 . F4 . A4 .", "G4 . . . . A4 A4 G4",
        "F4 . . F4 A4 . C5 C5", "Bb4 . . . . . A4 Bb4", "C5 . A4 . F4 . G4 .", "F4 . . . .",
      ],
      bass: ["F2 C2", "F2 C2", "F2 C2", "C2 G2", "F2 A2", "Bb1 F2", "F2 C2", "F2 C2"],
      chords: [
        "A3 C4 F4", "A3 C4 F4", "A3 C4 F4", "G3 Bb3 C4 E4", "F3 A3 C4 Eb4", "F3 Bb3 D4", "A3 C4 F4 / G3 Bb3 C4 E4",
        "A3 C4 F4",
      ],
      harmony: beneath,
      drums: ["K...K...", "..S...S.", ".h.h.h.h"],
      ending: { tune: "F4+A4+C5+F5", bass: "F2", chord: "A3 C4 F4", harmony: "C5", drums: "KSH" },
    },
    {
      id: "jolly", kind: "party", title: "Jolly Good Fellow", subtitle: "Traditional",
      voice: "buzz", kit: "train", bar: 6, pulse: 6, pickup: "B4",
      tune: [
        "B4 . B4 B4 A4 B4", "C5 . . B4 . B4", "A4 . A4 A4 G4 A4", "B4 . . G4 . A4", "B4 . B4 B4 A4 B4",
        "C5 . . E5 . E5", "D5 D5 D5 C5 . A4", "G4 . . . . D5", "D5 . B4 E5 . E5", "D5 . . . . D5",
        "D5 . B4 E5 . E5", "D5 . . . . B4", "B4 . B4 B4 A4 B4", "C5 . . B4 . B4", "A4 . A4 A4 G4 A4",
        "B4 . . G4 . A4", "B4 . B4 B4 A4 B4", "C5 . . E5 . E5", "D5 D5 D5 C5 . A4", "G4 . . . .",
      ],
      bass: [
        "G2", "C2 G2", "D2", "G2", "G2", "C2", "G2 D2", "G2", "G2 C2", "G2", "G2 C2", "G2", "G2", "C2 G2", "D2",
        "G2", "G2", "C2", "G2 D2", "G2",
      ],
      chords: [
        "G3 B3 D4", "G3 C4 E4 / G3 B3 D4", "F#3 A3 C4 D4", "G3 B3 D4", "G3 B3 D4", "G3 C4 E4",
        "G3 B3 D4 / F#3 A3 C4 D4", "G3 B3 D4", "G3 B3 D4 / G3 C4 E4", "G3 B3 D4",
        "G3 B3 D4 / G3 C4 E4", "G3 B3 D4", "G3 B3 D4", "G3 C4 E4 / G3 B3 D4", "F#3 A3 C4 D4", "G3 B3 D4", "G3 B3 D4",
        "G3 C4 E4", "G3 B3 D4 / F#3 A3 C4 D4", "G3 B3 D4",
      ],
      harmony: octave(-12),
      drums: ["K..k..", "...s.."],
      ending: { tune: "G4+B4+D5+G5", bass: "G2", chord: "G3 B3 D4", harmony: "D5", drums: "KSH" },
    },
    {
      id: "heart", kind: "kpop", title: "Heart Switch", subtitle: "K-pop style",
      voice: "pulse", kit: "pop", bar: 8, pulse: 4,
      tune: [
        "F5 F5 . D5 F5 . G5 .", "E5 . C5 . G4 . C5 .", "E5 E5 . C5 E5 . F5 .", "D5 . A4 . F4 . A4 .",
        "D5 D5 . F5 Bb5 . A5 .", "G5 . E5 . C5 . E5 .", "A5 . G5 E5 . C5 A4 .", "D5 . F5 . A5 . . .",
        "Bb5 . A5 . F5 D5 . F5", "G5 . G5 E5 . C5 . E5", "A5 . G5 . E5 C5 . E5", "F5 . F5 D5 . A4 . D5",
        "Bb4 D5 F5 . Bb4 D5 F5 .", "C5 E5 G5 . C5 E5 G5 .", "E5 . A5 . E5 . C5 .", "A5 . F5 . C5 . F5 .",
      ],
      bass: [
        "Bb1 - Bb1 - Bb1 - Bb1 -", "C2 - C2 - C2 - C2 -", "A2 - A2 - A2 - A2 -", "D2 - D2 - D2 - D2 -",
        "Bb1 - Bb1 - Bb1 - Bb1 -", "C2 - C2 - C2 - C2 -", "A2 - A2 - A2 - A2 -", "D2 - D2 - D2 - D2 -",
        "Bb1 - Bb1 - Bb1 - Bb1 -", "C2 - C2 - C2 - C2 -", "A2 - A2 - A2 - A2 -", "D2 - D2 - D2 - D2 -",
        "Bb1 - Bb1 - Bb1 - Bb1 -", "C2 - C2 - C2 - C2 -", "A2 - A2 - A2 - A2 -", "F2 - F2 - F2 - F2 -",
      ],
      chords: [
        "F3 Bb3 D4", "G3 C4 E4", "A3 C4 E4", "A3 D4 F4",
        "F3 Bb3 D4", "G3 C4 E4", "A3 C4 E4", "A3 D4 F4",
        "F3 Bb3 D4", "G3 C4 E4", "A3 C4 E4", "A3 D4 F4",
        "F3 Bb3 D4", "G3 C4 E4", "A3 C4 E4", "A3 C4 F4",
      ],
      harmony: beneath,
      drums: ["K.k.K.k.", "..S...S.", "h.hhh.hh"],
      ending: { tune: "F4+A4+C5+F5", bass: "F2", chord: "A3 C4 F4", harmony: "C5", drums: "KSH" },
    },
    {
      id: "playa", kind: "latin", title: "Playa Luna", subtitle: "Latin style",
      voice: "string", kit: "shaker", bar: 8, pulse: 4,
      tune: [
        "E5 . C5 E5 . D5 C5 .", "D5 . A4 D5 . F5 E5 .", "D5 . B4 D5 . C5 B4 .", "G4 . C5 E5 . . . .",
        "A5 . F5 A5 . G5 F5 .", "F5 . D5 F5 . E5 D5 .", "E5 . B4 G#4 . B4 D5 .", "C5 . B4 A4 . . . .",
        "A4 D5 . F5 A5 . F5 .", "G5 . F5 D5 . B4 G4 .", "G4 C5 . E5 G5 . E5 .", "F5 . E5 C5 . A4 F4 .",
        "F4 A4 . D5 F5 . D5 .", "E5 . D5 C5 . A4 E4 .", "E4 G#4 . B4 E5 . D5 .", "C5 B4 . G#4 A4 . . .",
      ],
      bass: [
        "A2 - - A2 - - A2 -", "D2 - - D2 - - D2 -", "G2 - - G2 - - G2 -", "C2 - - C2 - - C2 -",
        "F2 - - F2 - - F2 -", "D2 - - D2 - - D2 -", "E2 - - E2 - - E2 -", "A2 - - A2 - - A2 -",
        "D2 - - D2 - - D2 -", "G2 - - G2 - - G2 -", "C2 - - C2 - - C2 -", "F2 - - F2 - - F2 -",
        "D2 - - D2 - - D2 -", "A2 - - A2 - - A2 -", "E2 - - E2 - - E2 -", "A2 - - A2 - - A2 -",
      ],
      chords: [
        "A3 C4 E4", "A3 D4 F4", "G3 B3 D4", "G3 C4 E4",
        "A3 C4 F4", "A3 D4 F4", "G#3 B3 D4 E4", "A3 C4 E4",
        "A3 D4 F4", "G3 B3 D4", "G3 C4 E4", "A3 C4 F4",
        "A3 D4 F4", "A3 C4 E4", "G#3 B3 D4 E4", "A3 C4 E4",
      ],
      harmony: beneath,
      drums: ["K...K...", "...s..s.", "h.h.h.h."],
      ending: { tune: "A2+E3+C4+A4", bass: "A2", chord: "A3 C4 E4", harmony: "E5", drums: "KSH" },
    },
    {
      id: "twinkle", kind: "kids", title: "Twinkle Twinkle", subtitle: "Lullaby", pace: 640,
      voice: "musicbox", kit: "shaker", bar: 8, pulse: 4,
      tune: [
        "C5 C5 G5 G5 A5 A5 G5 .", "F5 F5 E5 E5 D5 D5 C5 .", "G5 G5 F5 F5 E5 E5 D5 .", "G5 G5 F5 F5 E5 E5 D5 .",
        "C5 C5 G5 G5 A5 A5 G5 .", "F5 F5 E5 E5 D5 D5 C5 .", "C5 C5 G5 G5 A5 A5 G5 .", "F5 F5 E5 E5 D5 D5 C5 .",
        "G5 G5 F5 F5 E5 E5 D5 .", "G5 G5 F5 F5 E5 E5 D5 .", "C5 C5 G5 G5 A5 A5 G5 .", "F5 F5 E5 E5 D5 D5 C5 .",
      ],
      bass: [
        "C2 C2 F2 C2", "F2 C2 G2 C2", "C2 F2 C2 G2", "C2 F2 C2 G2",
        "C2 C2 F2 C2", "F2 C2 G2 C2",
      ],
      chords: [
        "G3 C4 E4 / G3 C4 E4 / A3 C4 F4 / G3 C4 E4", "A3 C4 F4 / G3 C4 E4 / G3 B3 D4 / G3 C4 E4", "G3 C4 E4 / A3 C4 F4 / G3 C4 E4 / G3 B3 D4", "G3 C4 E4 / A3 C4 F4 / G3 C4 E4 / G3 B3 D4",
        "G3 C4 E4 / G3 C4 E4 / A3 C4 F4 / G3 C4 E4", "A3 C4 F4 / G3 C4 E4 / G3 B3 D4 / G3 C4 E4",
      ],
      harmony: beneath,
      drums: ["K...k...", "..s...s."],
      ending: { tune: "C4+E4+G4+C5", bass: "C2", chord: "G3 C4 E4", harmony: "G4", drums: "KSH" },
    },
  ];

  // ---- Unfolding

  const words = (text) => text.trim().split(/\s+/);

  function readTap(text) {
    return text.split("+").map((part) => {
      const name = part.replace(/[()]/g, "");
      return { midi: noteToMidi(name), name, soft: name !== part };
    });
  }

  /** Shares `length` taps equally between the parts; "-" keeps the last one going. */
  function share(parts, start, length) {
    const size = length / parts.length;
    const events = [];
    parts.forEach((part, n) => {
      const text = part.trim();
      if (text !== "-") events.push({ at: start + n * size, hold: size, text });
      else if (events.length) events[events.length - 1].hold += size;
    });
    return events;
  }

  /** What fills in while the tune holds: the chord at that tap, broken up, kept below the tune. */
  function fillIn(tune, sounding) {
    let above = null; // the note being held
    let held = 0;
    return tune.map((text, i) => {
      if (text !== ".") {
        above = readTap(text).pop();
        held = 0;
        return readTap(text);
      }
      const names = words(sounding(i));
      let name = names[[0, 2, 1, 2][held++ % 4]];
      while (above && noteToMidi(name) >= above.midi) name = name.replace(/\d/, (octave) => octave - 1);
      return [{ midi: noteToMidi(name), name, soft: true }];
    });
  }

  function unfold(song, index) {
    const pickup = song.pickup ? words(song.pickup).length : 0;
    const tune = words([song.pickup || "", ...song.tune].join(" "));
    const taps = fillIn(tune, (i) => {
      const bar = Math.max(0, Math.floor((i - pickup) / song.bar));
      const chords = song.chords[bar % song.chords.length].split("/");
      return chords[Math.floor((Math.max(0, i - pickup) % song.bar) * chords.length / song.bar)];
    });
    const steps = taps.map((notes, i) => ({
      notes,
      label: notes[notes.length - 1].name,
      bass: null,
      chord: null,
      harmony: null,
      drums: i < pickup ? "" : song.drums.map((line) => line[(i - pickup) % line.length]).join("").replace(/\./g, ""),
      downbeat: (i - pickup) % song.pulse === 0,
    }));

    /** Lays a list of bars over the tune, one entry per bar, starting over as needed. */
    function lay(part, bars, split, read) {
      const count = Math.ceil((steps.length - pickup) / song.bar);
      for (let bar = 0; bar < count; bar++) {
        const events = share(split(bars[bar % bars.length]), pickup + bar * song.bar, song.bar);
        for (const { at, hold, text } of events) {
          if (at < steps.length) steps[at][part] = { midi: read(text), hold: Math.min(hold, steps.length - at) };
        }
      }
    }
    const readChord = (text) => words(text).map(noteToMidi);
    lay("bass", song.bass, words, noteToMidi);
    lay("chord", song.chords, (bar) => bar.split("/"), readChord);

    if (Array.isArray(song.harmony)) {
      lay("harmony", song.harmony, words, noteToMidi);
    } else {
      let chord = null;
      const chords = steps.map((step) => (chord = step.chord ? step.chord.midi : chord));
      const find = song.harmony(steps.map(({ label }, i) => (tune[i] === "." ? null : noteToMidi(label))), chords);
      steps.forEach((step, i) => {
        const midi = find(i);
        if (midi === null) return;
        const rest = tune.slice(i + 1).findIndex((text) => text !== ".");
        step.harmony = { midi, hold: rest < 0 ? tune.length - i : rest + 1 };
      });
    }

    const { bass, chord, harmony, drums } = song.ending;
    const notes = readTap(song.ending.tune);
    return {
      id: song.id,
      kind: song.kind,
      pace: song.pace || KINDS.find(({ id }) => id === song.kind).pace,
      code: String(index + 1).padStart(2, "0"),
      title: song.title,
      subtitle: song.subtitle,
      voice: song.voice,
      kit: song.kit,
      page: song.bar === 8 ? 16 : 12,
      steps,
      ending: {
        notes,
        label: notes[notes.length - 1].name,
        bass: { midi: noteToMidi(bass), hold: song.bar },
        chord: { midi: readChord(chord), hold: song.bar },
        harmony: { midi: noteToMidi(harmony), hold: song.bar },
        drums,
        downbeat: true,
      },
    };
  }

  // Numbered category by category, as the list shows them.
  const kinds = KINDS.filter(({ id }) => SONGS.some(({ kind }) => kind === id));
  const melodies = kinds.flatMap(({ id }) => SONGS.filter(({ kind }) => kind === id)).map(unfold);
  const findMelody = (id) => melodies.find((melody) => melody.id === id) || melodies[0];

  root.Tack = Object.assign(root.Tack || {}, { kinds, melodies, findMelody, noteToMidi });
  if (typeof module === "object" && module.exports) module.exports = { kinds, melodies, findMelody, noteToMidi };
})(typeof window === "object" ? window : globalThis);
