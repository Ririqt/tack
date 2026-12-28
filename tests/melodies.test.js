"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { kinds, melodies, findMelody, noteToMidi } = require("../melodies.js");

// Expected notes come from published scores, not from melodies.js: the Bach
// from the MuseScore edition of BWV 846, Für Elise from bars 1 to 22 of WoO 59
// with the second ending, and the canon's runs from the first violin's part.
const OCTAVE = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = { Eb: "D#", Ab: "G#", Bb: "A#" };
const midi = (name) => {
  const [, letter, octave] = /^([A-G][#b]?)(\d)$/.exec(name);
  return OCTAVE.indexOf(FLATS[letter] || letter) + 12 * (Number(octave) + 1);
};
const line = (text) => text.trim().split(/\s+/).map(midi);
const main = (step) => midi(step.label);
const tune = (id) => findMelody(id).steps.map(main);
const every = (check) => {
  for (const melody of melodies) {
    [...melody.steps, melody.ending].forEach((step, i) => check(step, `${melody.id} step ${i}`, melody, i));
  }
};

test("every song is in a category, and they are numbered in that order", () => {
  assert.deepEqual(kinds.map(({ name }) => name), ["Chill", "Pop", "Classical", "Party", "K-Pop", "Latin", "Kids"]);
  assert.deepEqual([...new Set(melodies.map((m) => m.kind))], kinds.map(({ id }) => id));
  assert.equal(new Set(melodies.map((m) => m.id)).size, melodies.length, "no id is used twice");
  melodies.forEach((m, i) => assert.equal(Number(m.code), i + 1));
  const written = require("node:fs").readFileSync(require.resolve("../melodies.js"), "utf8").match(/\bvoice: "/g).length;
  assert.equal(melodies.length, written, "none is left out for having an unknown category");
});

// The notes a tune really sings, without what fills in under the held ones,
// as steps of its major scale: 5 is the fifth, 5+ an octave up, 5- one down.
const sung = (id, tonic) => findMelody(id).steps.filter((step) => !step.notes[step.notes.length - 1].soft)
  .map((step) => {
    const from = main(step) - midi(tonic);
    const degree = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"][((from % 12) + 12) % 12];
    return degree + (from >= 12 ? "+" : from < 0 ? "-" : "");
  });

test("well-known tunes start the way people sing them", () => {
  const known = {
    joy: ["G4", "3 3 4 5 5 4 3 2 1 1 2 3 3 2 2"],
    birthday: ["F4", "5- 5- 6- 5- 1 7- 5- 5- 6- 5- 2 1 5- 5- 5 3 1 7- 6- 4 4 3 1 2 1"],
    jingle: ["G4", "3 3 3 3 3 3 3 5 1 2 3 4 4 4 4 4 3 3 3 3 3 2 2 3 2 5"],
    auld: ["F4", "5- 1 1 1 3 2 1 2 3 1 1 3 5 6"],
    saints: ["F4", "1 3 4 5 1 3 4 5 1 3 4 5 3 1 3 2"],
    jolly: ["G4", "3 3 3 3 2 3 4 3 3 2 2 2 1 2 3 1 2 3 3 3 2 3 4 6 6 5 5 5 4 2 1 5 5 3 6 6 5 5 5 3 6 6 5 3 3 3 3 2 3 4"],
    cancan: ["C5", "1 2 4 3 2 5 5 5 6 3 4 2 2 2 4 3 2 1 1+ 7 6 5 4 3 2 1"],
    minuet: ["G4", "5 1 2 3 4 5 1 1 6 4 5 6 7 1+ 1 1"],
    twinkle: ["C5", "1 1 5 5 6 6 5 4 4 3 3 2 2 1 5 5 4 4 3 3 2 5 5 4 4 3 3 2 1 1 5 5 6 6 5 4 4 3 3 2 2 1"],
  };
  for (const [id, [tonic, tune]] of Object.entries(known)) {
    const steps = tune.split(" ");
    assert.deepEqual(sung(id, tonic).slice(0, steps.length), steps, id);
  }
});

test("la donna e mobile follows the published vocal line", () => {
  // Bars 2 to 9 and 18 to 25, without the grace notes.
  const score = `D5 D5 D5 F5 Eb5 C5 C5 C5 C5 Eb5 D5 Bb4 D5 C5 Bb4 Bb4 A4 A4 C5 Bb4 G4 G4 F4 F4`;
  const notes = findMelody("donna").steps.filter((step) => !step.notes[0].soft).map(main);
  assert.deepEqual(notes.slice(0, 24), line(score));
  assert.deepEqual(notes.slice(24, 48), line(score));
  assert.deepEqual(notes.slice(48), line(`C5 D5 C5 C5 A4 F4 D5 Eb5 D5 D5 Bb4 G4 F5 G5 F5 F5 Bb4 F5 Eb5 D5 C5 Bb4`));
});

test("held notes are filled in softly, below the tune", () => {
  for (const melody of melodies.filter((m) => m.steps.some((step) => step.notes.length === 1 && step.notes[0].soft) && m.id !== "elise")) {
    let tune = null;
    for (const { notes } of melody.steps) {
      const note = notes[notes.length - 1];
      if (!note.soft) tune = note;
      else if (tune) assert.ok(note.midi < tune.midi, `${melody.id}: ${note.name} under ${tune.name}`);
    }
  }
});

test("an unknown melody falls back to the first", () => {
  assert.equal(findMelody("bach").id, "bach");
  for (const id of ["nope", null, undefined, "constructor"]) assert.equal(findMelody(id).id, "sunny");
});

test("note names become pitches", () => {
  const known = { C4: 60, A4: 69, Bb1: 34, "F#4": 66, Eb5: 75, C2: 36, E6: 88, "G#1": 32, B3: 59 };
  for (const [name, pitch] of Object.entries(known)) assert.equal(noteToMidi(name), pitch, name);
});

test("melodies are long enough to be worth playing and fill whole display pages", () => {
  for (const m of melodies) {
    assert.ok(m.steps.length >= 64, m.id);
    assert.equal(m.steps.length % m.page, 0, m.id);
  }
});

test("the first 32 notes of the three originals are unchanged", () => {
  const before = {
    sunny: `F4 A4 C5 E5 D5 C5 A4 G4 D4 F4 A4 C5 E5 C5 A4 F4 Bb4 D5 F5 A4 C5 D5 C5 A4 G4 C5 D5 E5 G5 E5 D5 C5`,
    lofi: `Eb4 G4 Bb4 D5 F5 D5 Bb4 G4 C4 Eb4 G4 Bb4 D5 Bb4 G4 F4 F4 Ab4 C5 Eb5 G5 Eb5 C5 Ab4 Bb3 D4 Ab4 C5 G5 F5 D5 Bb4`,
    pocket: `C5 G4 E4 G4 C5 D5 E5 G5 B4 G4 D4 G4 B4 C5 D5 B4 A4 E4 C4 E4 A4 B4 C5 E5 F4 A4 C5 F5 G5 F5 D5 B4`,
  };
  for (const [id, notes] of Object.entries(before)) assert.deepEqual(tune(id).slice(0, 32), line(notes), id);
});

test("the prelude matches the published score to its final chord", () => {
  const figures = [
    "C4 E4 G4 C5 E5", "C4 D4 A4 D5 F5", "B3 D4 G4 D5 F5", "C4 E4 G4 C5 E5",
    "C4 E4 A4 E5 A5", "C4 D4 F#4 A4 D5", "B3 D4 G4 D5 G5", "B3 C4 E4 G4 C5",
    "A3 C4 E4 G4 C5", "D3 A3 D4 F#4 C5", "G3 B3 D4 G4 B4", "G3 Bb3 E4 G4 C#5",
    "F3 A3 D4 A4 D5", "F3 Ab3 D4 F4 B4", "E3 G3 C4 G4 C5", "E3 F3 A3 C4 F4",
    "D3 F3 A3 C4 F4", "G2 D3 G3 B3 F4", "C3 E3 G3 C4 E4", "C3 G3 Bb3 C4 E4",
    "F2 F3 A3 C4 E4", "F#2 C3 A3 C4 Eb4", "Ab2 F3 B3 C4 D4", "G2 F3 G3 B3 D4",
    "G2 E3 G3 C4 E4", "G2 D3 G3 C4 F4", "G2 D3 G3 B3 F4", "G2 Eb3 A3 C4 F#4",
    "G2 E3 G3 C4 G4", "G2 D3 G3 C4 F4", "G2 D3 G3 B3 F4", "C2 C3 G3 Bb3 E4",
  ];
  const played = tune("bach");
  figures.forEach((figure, bar) => {
    const [a, b, c, d, e] = line(figure);
    assert.deepEqual(played.slice(bar * 8, bar * 8 + 8), [a, b, c, d, e, c, d, e], `bar ${bar + 1}`);
  });
  assert.deepEqual(played.slice(256, 272), line("C2 C3 F3 A3 C4 F4 C4 A3 C4 A3 F3 A3 F3 D3 F3 D3"), "bar 33");
  assert.deepEqual(played.slice(272, 288), line("C2 B2 G4 B4 D5 F5 D5 B4 D5 B4 G4 B4 D4 F4 E4 D4"), "bar 34");
  const last = findMelody("bach").ending;
  assert.deepEqual([...new Set(last.notes.map((n) => n.midi % 12))].sort((a, b) => a - b), [0, 4, 7], "C major");
  assert.equal(last.bass.midi, midi("C2"));
});

test("elise is bars 1 to 22 as one line", () => {
  const score = `
    E5 D#5 E5 D#5 E5 B4 D5 C5 A4 E3 A3 C4 E4 A4 B4 E3 G#3 E4 G#4 B4 C5 E3 A3 E4 E5 D#5 E5 D#5 E5 B4 D5 C5
    A4 E3 A3 C4 E4 A4 B4 E3 G#3 E4 C5 B4 A4 E3 A3 B4 C5 D5 E5 G3 C4 G4 F5 E5 D5 G3 B3 F4 E5 D5 C5 E3 A3 E4
    D5 C5 B4 E3 E4 E4 E5 E4 E5 E5 E6 D#5 E5 D#5 E5 D#5 E5 D#5 E5 D#5 E5 D#5 E5 B4 D5 C5 A4 E3 A3 C4 E4 A4
    B4 E3 G#3 E4 G#4 B4 C5 E3 A3 E4 E5 D#5 E5 D#5 E5 B4 D5 C5 A4 E3 A3 C4 E4 A4 B4 E3 G#3 E4 C5 B4 A4 E3 A3`;
  assert.deepEqual(tune("elise").slice(0, 131), line(score));
});

test("the canon follows its theme, then the first violin's running sixteenths", () => {
  const played = tune("canon");
  const theme = played.slice(0, 32).filter((_, i) => i % 4 === 0);
  assert.deepEqual(theme, line("F#5 E5 D5 C#5 B4 A4 B4 C#5"));
  assert.deepEqual(played.slice(32, 64), line(`
    D5 C#5 D5 D4 C#4 A4 E4 F#4 D4 D5 C#5 B4 C#5 F#5 A5 B5 G5 F#5 E5 G5 F#5 E5 D5 C#5 B4 A4 G4 F#4 E4 G4 F#4 E4`));
  assert.deepEqual(played.slice(64, 96), line(`
    D4 E4 F#4 G4 A4 E4 A4 G4 F#4 B4 A4 G4 A4 G4 F#4 E4 D4 B3 B4 C#5 D5 C#5 B4 A4 G4 F#4 E4 B4 A4 B4 A4 G4`));
});

test("the canon answers itself one round later", () => {
  const { steps } = findMelody("canon");
  const answers = steps.map((step, i) => [step.harmony, steps[(i + 64) % 96]]).filter(([answer]) => answer);
  assert.ok(answers.length >= 84, `${answers.length} of 96 notes answered`);
  for (const [answer, original] of answers) assert.equal(answer.midi, main(original));
});

test("moonlight carries its melody above the triplets", () => {
  const { steps } = findMelody("moon");
  const above = steps.filter((step) => step.notes.length > 1).map(main);
  assert.deepEqual(above, line("G#4 G#4 G#4 G#4 G#4 G#4 A4 G#4 F#4 B4"));
  assert.deepEqual(steps.filter((s) => s.bass).map((s) => s.bass.midi).filter((b, i, all) => b !== all[i - 1]),
    line("C#2 B1 A1 F#1 G#1 C#2 C2 C#2 F#1 B1"));
});

test("the bumblebee moves by semitone nearly all the time", () => {
  const notes = tune("bee");
  const moves = notes.map((note, i) => Math.abs(notes[(i + 1) % notes.length] - note));
  assert.ok(moves.filter((move) => move === 1).length / moves.length >= 0.9);
  assert.equal(notes[0], midi("E6"));
});

test("everything stays in a range that sounds good on small speakers", () => {
  every((step, where) => {
    assert.ok(step.notes.length > 0 && step.label, where);
    for (const note of step.notes) assert.ok(note.midi >= 36 && note.midi <= 88, where);
    if (step.bass) assert.ok(step.bass.midi >= 29 && step.bass.midi <= 48, where);
    if (step.harmony) assert.ok(step.harmony.midi >= 47 && step.harmony.midi <= 88, where);
    if (step.chord) {
      assert.ok(step.chord.midi.length === 3 || step.chord.midi.length === 4, where);
      assert.ok(step.chord.midi.every((note) => note >= 48 && note <= 69), `${where}: ${step.chord.midi}`);
    }
  });
});

test("chords have no rubbing semitones inside them", () => {
  every((step, where) => {
    if (!step.chord) return;
    const { midi: notes } = step.chord;
    notes.slice(1).forEach((note, i) => assert.ok(note - notes[i] >= 2, `${where}: ${notes}`));
  });
});

test("chords fit the note they land with", () => {
  every((step, where) => {
    if (!step.chord) return;
    const under = [...step.chord.midi, ...(step.bass ? [step.bass.midi] : [])];
    const away = Math.min(...under.map((note) => {
      const gap = Math.abs(note - main(step)) % 12;
      return Math.min(gap, 12 - gap);
    }));
    assert.ok(away <= 2, `${where}: ${step.label} over ${under}`);
  });
});

test("harmony never rubs against the melody while it sounds", () => {
  for (const melody of melodies) {
    melody.steps.forEach((step, i) => {
      if (!step.harmony) return;
      for (const later of melody.steps.slice(i, i + step.harmony.hold)) {
        for (const note of later.notes) {
          assert.notEqual(Math.abs(note.midi - step.harmony.midi), 1, `${melody.id} step ${i}`);
        }
      }
    });
  }
});

test("a player who earns a layer hears it within two bars", () => {
  const heard = {
    bass: (step) => step.bass,
    drums: (step) => step.drums,
    chords: (step) => step.chord,
    harmony: (step) => step.harmony,
  };
  const earned = { bass: 6, drums: 12, chords: 20, harmony: 30 }; // taps, playing evenly
  for (const melody of melodies) {
    for (const [layer, from] of Object.entries(earned)) {
      const wait = melody.steps.slice(from - 1).findIndex(heard[layer]);
      assert.ok(wait >= 0 && wait <= 12, `${melody.id} ${layer} takes ${wait} taps`);
    }
  }
});

test("held parts last until their next note, or stop where the score has none", () => {
  for (const melody of melodies) {
    for (const part of ["bass", "chord", "harmony"]) {
      const starts = melody.steps.flatMap((step, i) => (step[part] ? [i] : []));
      starts.forEach((start, n) => {
        const { hold } = melody.steps[start][part];
        const next = starts[n + 1] ?? melody.steps.length;
        assert.ok(hold >= 1 && start + hold <= next, `${melody.id} ${part} at ${start} holds ${hold}`);
      });
    }
  }
  const { steps } = findMelody("elise");
  assert.equal(steps.slice(0, 8).some((step) => step.chord || step.bass), false, "the opening is unaccompanied");
  assert.deepEqual(steps[20].chord.hold, 6, "bar 4 is one chord");
  assert.equal(steps.slice(26, 32).some((step) => step.chord || step.bass), false, "so is its return in bar 5");
});

test("drum letters are ones the band can play", () => {
  every((step, where) => assert.match(step.drums, /^[Kk]?[Ss]?[Hh]?$/, where));
});

test("every melody closes on a full chord with the whole band", () => {
  for (const { id, ending } of melodies) {
    assert.ok(ending.notes.length >= 3, id);
    assert.ok(ending.bass && ending.chord && ending.harmony && ending.drums, id);
  }
});
