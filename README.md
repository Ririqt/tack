# TACK

A one-key instrument. Every tap plays the next note of a melody, and if you keep an even beat a band joins in.

Open `index.html` in a browser to play. There is nothing to install or build.

## How to play

The game opens on a menu. SHOW ME HOW is a short lesson: a small thumbtack plays first, then points at what to press while you try it. JUST PLAY goes straight to the instrument. The big key picks the marked one, which is the lesson on your first visit and playing after that. MENU brings it back.

Tap the big key with the space bar, Enter, a mouse or a finger. A ring on the key shows when: it closes on a circle, and you tap as they meet. The guide starts at an easy pace for each song, waits if you miss a beat, and follows you if you settle on another speed. The GUIDE button turns it off. After a few even taps you hear a bass, then drums, chords and harmony; all four are in after about 30. Slips cost you little, but a real muddle sends the band away, and so does a pause. The needle on the display shows whether each tap came early or late.

Tapping like this is never judged. For a grade, press REC. Your next tap starts the take, the melody plays through once, and one last tap lands on the closing chord. PLAY lets you hear the take again. If you haven't recorded that melody since opening the page, it plays your saved best.

The grade is for evenness, and speed doesn't count towards it. An average of 95 or more is an S, 88 an A, 78 a B, 62 a C, and anything lower a D. Your best grade for each song is shown in the song list.

SONGS lists the categories on the display. Pick one to see its songs, then pick a song, or start tapping to go back to the one you had.

| Key | What it does |
| --- | --- |
| `Space` or `Enter` | Tap |
| `S` | Open or close the song list |
| `1` to `9` | Choose one of the first nine songs straight away |
| `R` | Record a take. During a take, start it over; before its first tap, leave recording |
| `P` | Play the take back, or stop it |
| `C` | Clear the count and start the melody again |
| `M` | Sound on or off |
| `G` | Guide on or off |
| `H` | Open the menu |
| `Esc` | Close the menu or the song list, or leave the lesson, recording or playback |

`Tab` reaches every button, and in the song list the up and down arrows, `Home` and `End` move, right opens a category, left goes back to the categories, and `Enter` picks. The big key also takes presses from screen readers, switches and voice control.

## Songs

There are 31 songs in 7 categories.

| | Song | | Notes |
| --- | --- | --- | --- |
| | **Chill** | | |
| 1 | Sunny | F maj9 | 64 |
| 2 | Lo-fi | Eb maj9 | 64 |
| 3 | Rainy Window | G minor | 64 |
| 4 | Stargazing | D maj9 | 64 |
| | **Pop** | | |
| 5 | Pocket | C pop | 64 |
| 6 | Neon Nights | A minor | 128 |
| 7 | Summer Crush | G major | 128 |
| 8 | Slow Dance | C ballad | 96 |
| 9 | City Lights | D minor | 128 |
| 10 | Confetti | D dance | 128 |
| | **Classical** | | |
| 11 | Prelude in C | Bach | 288 |
| 12 | Für Elise | Beethoven | 132 |
| 13 | Moonlight | Beethoven | 96 |
| 14 | Canon in D | Pachelbel | 96 |
| 15 | Bumblebee | Rimsky-Korsakov | 128 |
| 16 | Ode to Joy | Beethoven | 128 |
| 17 | Turkish March | Mozart | 192 |
| 18 | Mountain King | Grieg | 128 |
| 19 | Minuet in G | Petzold | 192 |
| 20 | Jesu, Joy | Bach | 72 |
| 21 | Can-Can | Offenbach | 64 |
| 22 | La donna è mobile | Verdi | 144 |
| 23 | Swan Lake | Tchaikovsky | 64 |
| | **Party** | | |
| 24 | Happy Birthday | Hill | 96 |
| 25 | Jingle Bells | Pierpont | 128 |
| 26 | Auld Lang Syne | Scottish | 128 |
| 27 | When the Saints | Spiritual | 64 |
| 28 | Jolly Good Fellow | Traditional | 120 |
| | **K-Pop** | | |
| 29 | Heart Switch | K-pop style | 128 |
| | **Latin** | | |
| 30 | Playa Luna | Latin style | 128 |
| | **Kids** | | |
| 31 | Twinkle Twinkle | Lullaby | 96 |

The chill, pop, K-pop and Latin songs were written for TACK. The classical, party and kids songs are old enough to be free of copyright, and most of them are excerpts; the Bach prelude is complete, with each figure played once where Bach repeats it. Where a tune holds a long note, soft notes from the chord fill the taps in between.

To add a song, add an entry to `SONGS` in `melodies.js` with the `kind` it belongs to. The list, the numbering and the tests pick it up. A new entry in `KINDS` makes a new category. The game is public, so use tunes you wrote or ones that are free of copyright.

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
