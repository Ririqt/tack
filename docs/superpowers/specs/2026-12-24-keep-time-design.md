# TACK: keep time

Design approved in conversation on 2026-12-24. The request was "improve everything in this tack
game"; the seven numbered items under *What we agreed* are what was put forward and accepted.
Everything under *My calls* was filled in while writing this up and can be changed without
reopening the design.

## Why

TACK looks and feels good, but nothing rewards playing it well, it runs out in minutes, and it is
broken in places on phones. The aim is something people come back to, without losing the calm of
tapping with no right or wrong. So free tapping stays exactly that, and being graded is something
you choose by pressing record.

## What was wrong (measured before the change)

| Finding | Evidence |
| --- | --- |
| Playing well earns nothing | Score is a tap count; BEST is the longest session; the last mark arrives at 750 lifetime taps |
| Melodies run out | Three of four repeat after 32 taps, 8 seconds at 4 taps a second |
| First tap on a touchscreen is silent, the second plays two notes at once | Notes were scheduled on a suspended audio clock, because a touch only counts as a gesture when the finger lifts |
| Sideways on a phone the key is off the screen | At 844x390 the key starts at y=419 |
| Enter, screen readers and switches cannot press the key | The key listened for pointers only; a plain click scored 0 |
| Holding M flips the sound on every key repeat | 9 repeats, 9 flips |
| Screen readers would be flooded | The whole display was a live region: 7 changes per tap, 20 every 3 s while idle |
| Labels are faint, melody names use the wrong font | Contrast 2.4 to 4.0 (4.5 needed), 10px text; buttons fell back to Arial |
| Sound is mono | Left and right identical in an offline render |

## What we agreed

1. **A band joins in.** The player picks the speed. Even tapping brings in bass, drums, chords and
   harmony one by one. Drifting makes them drop away.
2. **Takes.** Record plays the melody through once. The result is a grade for evenness, the speed
   and the best for that melody. The take can be heard back. Free tapping is never judged.
3. **Eight longer melodies.** The four existing ones are extended, with the Bach prelude running to
   its final chord. New: Für Elise, Moonlight Sonata, Canon in D, Flight of the Bumblebee.
4. **Fuller sound.** Stereo, some room, slight variation between taps, a click on key-up.
5. **Phones that work.** The first tap sounds, sideways fits the screen, Android buzzes lightly on
   each tap, and it plays offline.
6. **A clearer device.** Readable labels, a night version that follows the system setting, and one
   green mark per melody that gets stronger as the grade improves.
7. **Playable by anyone**, including with a screen reader, a switch or the Enter key.

It still opens with a double-click and needs nothing installed. No accounts, no online leaderboard.

## Non-goals and anti-goals

- No fixed-tempo metronome, falling notes or fail state.
- No build step, framework, runtime dependency or sampled audio.
- Failure would be: free tapping starts to feel like a test, a tap ever feels late, or the device
  gets so busy that the one big key stops being the obvious thing to press.

## Approaches

- **Extend the existing page (chosen).** Plain scripts loaded in order, all sound still made in the
  browser. The timing rules, the melodies and the saved progress move into small files with no page
  or audio code in them, so they can be tested on their own. Cost: hand-made sounds instead of
  recorded instruments.
- **Framework, bundler and sampled instruments.** More realistic sound, but it needs a build,
  downloads megabytes, and breaks opening by double-click.
- **Fixed-tempo rhythm game.** A familiar formula, but the player would no longer pick the speed,
  every device would need latency calibration, and free play would stop being free.

## How it behaves

**Keeping time.** The game follows the player's own beat. The first tap starts, the second sets the
pace, and every later tap is compared with where the next beat was due. The beat follows gradual
changes of speed, and one late tap is charged about once whether the player recovers to the old beat
or carries on from the late one. A pause of four beats (at least 1.2 s) ends the run and the band
stops.

**The band.** Each tap warms or cools a meter. Tight taps add 1, near ones 0.6; loose taps take 4,
wild ones 8. Bass enters at 4, drums at 10, chords at 18, harmony at 28, and the meter stops at 34,
so one slip from the top costs nothing audible and several in a row strip the band away. The band is
only ever triggered by the player's taps, so it cannot run ahead of them.

**Takes.** Record arms. The first tap starts the take, the melody runs once and the last tap lands on
a closing chord. The result stays on the display. Taps in the first 0.9 s after the end are ignored,
because hands keep going; after that a tap starts another take straight away. Stopping for more than
2.5 s abandons the take and arms again. Pressing record at any point leaves.

**Grades.** Each judged tap scores 100 minus 260 times its error as a fraction of a beat, past the
first 1% (keyboards are that coarse). Below 200 ms a beat counts as 200 ms, so fast playing is not
punished by the keyboard's own timing. Evenness is the average: S from 95, A from 88, B from 78, C
from 62, otherwise D. Simulated players with published amounts of human timing noise land on S for a
professional drummer, A for a practised player, B for a casual one, C for a beginner and D for
mashing.

**Hearing it back.** Playback presses the key by itself, with the recorded timing and the band as it
was. It plays the last take of this visit, or else the saved best. A tap stops it, and so does any
button but SND.

**The marks.** Each melody button carries one mark, empty until graded. The five greens already used
for milestones now mean D, C, B, A, S. The lifetime total stays; the 10/50/150/350/750 milestones go.

**The keys.** Space, Enter, click, tap: tack. `1` to `8`: melody. `R`: record. `P`: play back. `C`:
clear the session count and start the melody again. `M`: sound. `Esc`: leave a take or stop playback.
`R` used to clear; it now records, and clearing moves to `C`, matching the label CLR.

## My calls

- **The canon is a canon.** Its harmony layer is the same line, one round of eight chords behind.
- **Bach plays each half-bar figure once, not twice**, as the game already did, so the whole prelude
  is 288 taps, about a minute. Its bars are checked against a published score.
- **The closing chord belongs to the player.** A take has one more tap than the melody.
- **Space presses a control when that control was reached by keyboard**, because that is what
  keyboard users expect. After a mouse click it goes back to being the big key.
- **No compressor.** The browser's own delays every sound by 6 ms, so a plain limiting curve keeps
  the peaks in check instead.
- **Fonts ship with the game** instead of loading from Google, so it looks right offline.
- **Progress is saved shortly after you stop, not on every tap.** Old totals, melody and sound
  settings carry over.
- **Offline means installed pages and revisits over http(s).** The network is tried first, so a new
  version always shows up.

## Left to the builder

Exact sounds, drum patterns, spacing and motion, within the existing look: warm plastic, grey-green
LCD, vermilion accent, IBM Plex Mono and Space Grotesk.

## How we know it works

- Automated tests cover the timing rules, grades, melody data and saved progress, plus the real page
  in Chromium: first-touch sound under the normal autoplay rule, Enter and assistive clicks, held
  keys, a whole take and its playback, layout at phone, sideways and desktop sizes, and offline.
- Offline audio renders check level, clipping, stereo and the delay from key to sound.
- Not covered here: how it sounds to a person, and real iPhones. Both need a human.
