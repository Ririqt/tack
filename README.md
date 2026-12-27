# TACK

A one-key instrument. Every tap plays the next note of a melody, and if you keep an even beat a band joins in.

Open `index.html` in a browser to play. There is nothing to install or build.

## How to play

The game opens on a menu. SHOW ME HOW is a short lesson: a small thumbtack plays first, then points at what to press while you try it. JUST PLAY goes straight to the instrument. The big key picks the marked one, which is the lesson on your first visit and playing after that. MENU brings it back.

Tap the big key with the space bar, Enter, a mouse or a finger. You set the speed and TACK follows it. After a few even taps you hear a bass, then drums, chords and harmony; all four are in after about 30. A small slip won't cost you the band, but several in a row will, and so will a pause. The needle on the display shows whether each tap came early or late.

Tapping like this is never judged. For a grade, press REC. Your next tap starts the take, the melody plays through once, and one last tap lands on the closing chord. PLAY lets you hear the take again. If you haven't recorded that melody since opening the page, it plays your saved best.

The grade is for evenness, and speed doesn't count towards it. An average of 95 or more is an S, 88 an A, 78 a B, 62 a C, and anything lower a D. Your best grade for each song is shown in the song list.

SONGS opens that list on the display. Scroll to a song and pick it, or start tapping to go back to the one you had.

| Key | What it does |
| --- | --- |
| `Space` or `Enter` | Tap |
| `S` | Open or close the song list |
| `1` to `9` | Choose one of the first nine songs straight away |
| `R` | Record a take. During a take, start it over; before its first tap, leave recording |
| `P` | Play the take back, or stop it |
| `C` | Clear the count and start the melody again |
| `M` | Sound on or off |
| `H` | Open the menu |
| `Esc` | Close the menu or the song list, or leave the lesson, recording or playback |

`Tab` reaches every button, and in the song list the arrow keys, `Home` and `End` move while `Enter` picks. The big key also takes presses from screen readers, switches and voice control.

## Melodies

| | Melody | Sound | Notes |
| --- | --- | --- | --- |
| 1 | Sunny, in F | Kalimba | 64 |
| 2 | Prelude in C, Bach (BWV 846) | Plucked string | 288 |
| 3 | Lo-fi, in E flat | Electric piano | 64 |
| 4 | Pocket, in C | Synth | 64 |
| 5 | Für Elise, Beethoven | Music box | 132 |
| 6 | Moonlight Sonata, Beethoven | Felt piano | 96 |
| 7 | Canon in D, Pachelbel | Harp | 96 |
| 8 | Flight of the Bumblebee, Rimsky-Korsakov | Buzzing synth | 128 |

The prelude is complete, with each figure played once where Bach repeats it. The other classical pieces are excerpts.

## Phones

If a phone makes no sound, turn up its media volume while the game is open, and check that SND is lit. On an iPhone older than iOS 16.4, the silent switch also mutes the game.

When TACK is served from a website, the browser keeps a copy and the game opens without a connection from the second visit on. You can also add it to your home screen.

Totals, best takes and settings stay in the browser you play in.

## Working on it

| File | What is in it |
| --- | --- |
| `groove.js` | Following the beat, the band's entrances and grades |
| `melodies.js` | The songs, written out as notes. A song added to `SONGS` appears in the list by itself |
| `audio.js` | All sound, made in the browser with Web Audio |
| `store.js` | Saved progress |
| `buddy.js` | The thumbtack character, drawn in pixels |
| `app.js` | Keys, buttons, display, recording, playback, the menu and the lesson |
| `sw.js` | Playing offline. A new file has to be added to its list |

The rules, melodies and saved progress are tested with Node 21 or newer:

```bash
npm test
```

The browser tests play the real page in Chromium and need [Playwright](https://playwright.dev). They are skipped if it isn't installed.

```bash
npm install --no-save playwright && npx playwright install chromium
```

```bash
npm run test:browser
```

The fonts, IBM Plex Mono and Space Grotesk, come under the SIL Open Font License. Their licences are in `assets/fonts/`.
