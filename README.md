# Gym Log

A mobile-first web app (PWA) to log gym workouts and cardio (running, swimming, golf), get a session report, track progress and body weight, and export everything as one clean JSON file for an AI coach.
Plain HTML + CSS + JavaScript: no backend, no build step, no dependencies. It works offline and installs on your phone's home screen.

## Look

The app follows the design handoff in `design/` (spec, tokens, components, clickable mockup). Screenshots at 390 × 844 are in `design/screenshots/`. See `DESIGN.md` for the short version and the few places where the app keeps its own behaviour.

## Features

Four tabs: **Train · History · Progress · Body**. Settings and the exercise library open from the icon at the top of Train.

- **Train**: tap *Start workout*, add exercises from the picker, then log each set in a *Set · Previous · kg · Reps · ✓* table.
  - The kg and reps start at last session's numbers. Tap *Previous* to copy that set in.
  - Tap a kg or reps cell to open the number pad, which has ±2.5 and ±1 steppers. *Next* moves from kg to reps, then completes the set.
  - Tick a set and a rest timer appears above the tab bar: 2 min for heavy compounds, 1 min for isolation and timed holds by default (Settings → Rest timer), or the exercise's own rest from its ⋯ menu. Tap the timer for +15 s, or *Skip*. When time is up it plays the sound you chose and vibrates (Android).
  - Per-side lifts are entered per side and show the total, e.g. "2 × 30 (≈ 70 kg)".
  - **Bodyweight exercises** (pull-ups, dips…) have *+kg* and *Reps*. Leave +kg empty for bodyweight only ("BW × 8"); type the belt weight ("BW +10 × 6"); for an assisted machine or band use the **±** key on the number pad ("Assisted 20 × 8").
  - **Timed holds** (plank, dead hang…) have *+kg* and *Time*. Tap ▶ on the row to start a stopwatch and ■ to stop it: the time is filled in, then tick ✓. You can also tap the time and type it (m:ss). "Each side" exercises (side plank) log the time per side.
  - Delete a set with its trash button or by swiping it left; no confirm dialog. An *Undo* toast stays for 5 s and puts the set back in the same place with the same values. Sets renumber. Deleting the last set leaves one empty row. Ticked sets can be deleted too.
  - Each exercise's **⋯** menu has: rest timer length, *Move up* / *Move down*, *Exercise settings* and *Remove exercise* (with Undo).
  - *Finish* saves the ticked sets and opens the report.
- **Paste from notes**: paste your Notes-app session and tap *Preview*. It shows the same set table as a live workout, so you can type, add, delete and move sets and exercises. Exercises it couldn't fully read are amber, with what to fix. Tap the name to choose or create the exercise, then *Save*.
- **Log cardio** (next to *Start workout*): see [Cardio](#cardio) below.
- **Repeat last session**: starts a workout with the same exercises and set counts.
- **Session report**:
  - header with duration, sets, volume and PRs;
  - one row per exercise: best set, ▲ / ▼ / = vs last time, PR badge, and short advice (*Add 2.5 kg*, *Add reps*, *Drop 10 %*); tap a row for details;
  - this week so far: training days, hard sets per muscle group against an 8–12 target, and a legs warning;
  - **Copy report** for your AI coach.
- **History**: gym sessions and cardio in one timeline, grouped by week, newest first, each with a type icon. Filter *All · Gym · Run · Swim · Golf*. Tap one for its report, with *Edit* and *Delete* at the bottom. Swipe left to delete. Editing a saved workout (same table as above) updates its report, PRs and charts.
- **Progress**: *Strength* shows, per exercise, the heaviest set and estimated 1RM (Epley) over time. *Cardio* shows this week's summary, then for runs: pace, distance, avg heart rate and km per week; for swims: pace /100 m, distance and SWOLF.
- **Body**: morning weigh-in, 7-day average vs last week, the ±150 kcal rule and a warning when the scale repeats the same reading.
- **Settings**: exercise library (type, rep range or target hold, bar weight, equipment, rest time, other names), **Rest timer**, weight steps, profile, and **Data**: *Export* (`gym-log-YYYY-MM-DD.json`), *Import*, *Copy from before the update*.

## Exercise types

Every exercise has a type (Settings → Exercises → tap one → *Type*). Existing exercises are *Weight × reps*, so nothing changes for them.

| Type | Set row | Shown as | Pre-loaded |
|---|---|---|---|
| Weight × reps | kg + reps | `70 × 10` | the original library |
| Bodyweight × reps | +kg (optional, negative = assisted) + reps | `BW × 8`, `BW +10 × 6`, `Assisted 20 × 8` | Pull-up, Chin-up, Dips, Push-up, Hanging knee raise |
| Timed hold | +kg (optional) + time (m:ss), stopwatch | `0:45`, `+10 kg · 0:45` | Plank, Side plank (each side), Dead hang, Hollow hold |

New exercises (from the picker's *New exercise* or Settings) get a type too.

- **Progression**:
  - Bodyweight: target 5–12 reps. Every set at 12 → *Add 2.5 kg*, or *Reduce assistance by 5 kg* if assisted. Under the range two sessions in a row → 2.5 kg less, or 5 kg more assistance.
  - Timed: target 0:30–1:00 (editable). Every hold at the top → *Add 10 s*, or add weight / a harder variation. Under the range two sessions in a row → *Easier variation*.
- **PRs**: bodyweight → most reps, most added weight, least assistance. Timed → longest hold (and most added weight).
- **Volume**: bodyweight sets count (your latest body weight on that day + added kg) × reps. Timed sets show **time under tension** instead of volume, and are not counted as hard sets per muscle group.
- **Progress charts**: bodyweight → best reps per session, plus added weight when you used any. Timed → best hold.

## Rest timer sound

*Settings → Rest timer*:
- default rest per type: heavy compounds, isolation, timed holds. An exercise's own rest (⋯ menu) comes first. Whether a lift counts as compound is set on the exercise (*Default rest*);
- the end-of-rest sound: Soft chime, Double beep, Bell, Wood block, Rising tone, Silent, each with ▶ to preview. They're generated in the browser (Web Audio), no audio files;
- **My own sound**: pick an audio file (MP3, M4A, WAV, under 3 MB). It's stored on the phone (IndexedDB), not in the export;
- volume, *Vibrate* (Android only, iPhone browsers can't vibrate) and *Warning beep at 10 s left*;
- **Test with a 5 s rest** runs the timer and plays your sound at the end.

iPhone notes: sound is unlocked on your first tap in the app. On iOS 17+ the app asks to play even with the silent switch on; older iOS follows the silent switch. A web app can't play a sound while the phone is locked or Safari is in the background; the timer is still right when you come back.

## Cardio

*Train → Log cardio* opens a sheet. Pick **Run · Swim · Golf**. Every number is typed on the number pad. Only the duration is required; it takes well under 30 s.

- **All types**:
  - date (today by default);
  - **start time** (now by default; set it to the start shown on your watch, so a coach can match it to the Huawei Health screenshot);
  - duration h:mm:ss;
  - avg / max heart rate, calories, RPE 1–10 and notes (all optional).
- **Run**:
  - distance in km;
  - Easy / Tempo / Intervals / Long;
  - for intervals: reps × distance or time, plus rest;
  - under *More details*: cadence and stride;
  - pace (min:ss /km) and speed (km/h) are worked out as you type.
- **Swim**:
  - distance in m;
  - pool 25 / 50 m (remembered);
  - main style;
  - under *More details*: strokes and SWOLF;
  - laps and pace /100 m are worked out as you type.
- **Golf**: 9 / 18 holes, walked or cart, steps.
- **Checks** warn but never block:
  - pace faster than 2:30 or slower than 12:00 /km;
  - heart rate outside 40–220, or max below avg;
  - swim distance that isn't a whole number of laps.

After saving you get a **report** with:
- the key numbers;
- a comparison with your last activity of the same type (pace, distance, avg HR; ▲▼ green when better, red when worse);
- this week's gym + cardio load.

An *Easy* run with avg HR above 150 shows: "This was harder than easy; slow down next time".

**Weekly view** (on reports and Progress → Cardio):
- gym sessions and cardio together: count, minutes, km / m / holes per type;
- a flag when a hard run (Tempo, Intervals or RPE ≥ 8) falls on the day before a workout with squats or hex bar deadlift.

## Export format (for the AI coach)

*Settings → Export* saves `gym-log-YYYY-MM-DD.json`. The file explains itself: it starts with a `fieldGuide` that describes every field.

```jsonc
{
  "schemaVersion": 2,
  "app": "gym-log",
  "exportedAt": "2026-12-10T18:30:00+01:00",   // local time with UTC offset
  "timeZone": "Europe/Paris",
  "fieldGuide": { ... },
  "gymSessions": [ { "id", "date": "2026-12-08", "startLocal": "2026-12-08T17:05:00", "endLocal", "createdLocal",
                     "entries": [ { "exId": "lat-machine", "exercise": "Lat machine",
                                    "kind": "weight_reps",          // weight_reps | bodyweight_reps | timed
                                    "eachSide": null,               // timed only: true = time per side
                                    "sets": [ { "w": 72.5, "r": 10 } ] } ] } ],   // per-side lifts: "side": 30
                     // bodyweight_reps sets: { "reps": 8, "addedKg": null }   (+10 belt, -20 assisted)
                     // timed sets:           { "durationSec": 45, "addedKg": null }
  "bodyWeight": [ { "date": "2026-12-09", "kg": 71.2 } ],
  "cardio": [ {
    "id", "type": "run",                  // run | swim | golf
    "startLocal": "2026-12-03T17:57",     // local time, as on the watch
    "durationSec": 905, "avgHr": 158, "maxHr": 171, "calories": 200, "rpe": 7, "notes": null,
    "run":  { "distanceKm": 3.03, "sessionType": "easy",   // easy | tempo | intervals | long
              "intervals": null,                          // { reps, repDistanceM, repTimeSec, restSec } for intervals
              "cadenceSpm": 162, "strideCm": 123, "paceSecPerKm": 299, "speedKmh": 12.05 },
    "swim": null,   // { distanceM, poolLengthM, laps, style, strokes, swolf, paceSecPer100m }
    "golf": null    // { holes, walked, steps }
  } ],
  "exercises": [ ... ], "profile": { ... }, "settings": { ... }, "workoutInProgress": null
}
```

Rules:
- only the sub-object matching `type` is filled; the other two are `null`;
- every empty optional field is `null`;
- numbers are numbers, not strings;
- all times are local, ISO 8601.

*Import* reads this format, the previous backup format and the very first version's files.

## How to write your notes

The parser is forgiving: French and English, typos, `,` or `.` for decimals, and any of `→ -> : - = /` as separators.

| You write | It reads |
|---|---|
| `Lat machine : 70 → 10, 10, 8` | 70 kg, sets of 10, 10, 8 |
| `Smith squat: 2×30 → 8, 8, 7` | 30 kg plates **per side** (total = 2 × 30 + bar) |
| `Hex bar 2x20 6 6 6` | 20 kg per side, 6, 6, 6 |
| `Incline bench press 26kg 3x10` | 26 kg, 3 sets of 10 |
| `Brachi 22,5 : 12 10 9` | 22.5 kg |
| `Triceps extension cable 15 x 12 / 11 / 10` | 15 kg, 12, 11, 10 |
| `Lat machine 70x10, 75x8, 80x6` | pyramid: a different weight on each set |
| `Leg curl 3 séries de 12 à 40kg` / `Leg ext 10 10 8 @ 45` | weight written after the reps |
| `Smith squat 30 par côté : 8 8 7` / `30/side` | explicit per side |
| `Lundi 07/12` on its own line | session date (day/month) |
| `Lat machine` on one line, `70 → 10 10 8` on the next | both lines are joined |
| `Pull-ups: 8, 7, 6` | bodyweight, 8, 7, 6 |
| `Pull ups +5kg: 6 5 5` | bodyweight +5 kg |
| `Chin-ups assisted 20: 8, 8` | assisted 20 kg (stored as −20) |
| `Plank: 45s, 40s, 0:35` | holds of 0:45, 0:40, 0:35 |
| `Plank 1:00 x3` | three holds of 1:00 |
| `Side plank 30s each` | 0:30 per side |

Times can be written `45s`, `45`, `0:45` or `1:00`; for a timed exercise a bare number is seconds. An unknown exercise written with times (`Wall sit 1:30`) is created as a timed hold.

How a few edge cases are handled:
- For Smith squat and hex bar, a plain number (`Smith squat 30 → 8 8 7`) is read as kg **per side**.
- `2×N` before the reps means plates per side. `3x10` after a weight means 3 sets of 10.
- A comma is read as a decimal only in `N,5`, `N,25`, `N,75` and `N,0` (so `22,5` = 22.5, but `10,10,8` = reps).
- Lines with no numbers (like "Séance push") are listed as ignored. Lines it can't fully read are flagged in red or orange in the preview.
- Exercise names are matched loosely to your library (typos and French names included). To teach it your own names, add them under *Other names* on an exercise.

## Run it locally

ES modules and the service worker need a local web server (opening `index.html` directly from disk won't work).

```bash
cd gym-log
```

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080. If you have Node.js instead: `npx serve -l 8080 .`

To try it on your phone over Wi-Fi, open `http://<your-computer-ip>:8080`. The app works there, but offline mode and installing need HTTPS, so use one of the free deploys below for the real thing.

### Tests

```bash
npm test
```

This runs 64 tests with Node 18+ and no installs:
- your example lines and many variants for the parser;
- volume, PRs, progression, weekly check, the body-weight rule and the report text;
- the data upgrade from the first version, run on a real copy of v1 data (`tests/fixtures/v1-localStorage.json`);
- the workout logic: suggestions, ticking sets, finishing.

## Deploy for free

### Option A: GitHub Pages

1. Create a new **public** repository on GitHub, e.g. `gym-log`.
2. Push this folder:
   ```bash
   cd gym-log
   ```
   ```bash
   git remote add origin https://github.com/<your-username>/gym-log.git
   ```
   ```bash
   git push -u origin main
   ```
   (Without git: on the repo page, use *Add file → Upload files*, drag in everything inside `gym-log/`, then commit.)
3. In the repo, go to **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Every push to `main` runs the tests, then deploys (`.github/workflows/pages.yml`). After about a minute the app is live at `https://<your-username>.github.io/gym-log/`.

All paths are relative, so the app works from a sub-folder like `/gym-log/`.

### Option B: Netlify Drop (no account setup, no git)

1. Go to https://app.netlify.com/drop.
2. Drag the whole `gym-log` folder onto the page.
3. You get an `https://….netlify.app` URL right away. Create a free account to keep it permanently and to rename it.

## Install it on your phone

- **iPhone (Safari)**: open the URL, tap **Share → Add to Home Screen**.
- **Android (Chrome)**: open the URL, tap **⋮ → Install app** (or *Add to Home screen*).

It then opens full-screen, works with no signal, and keeps its data.

## Your data & backups

- Everything is saved **only on your phone**, in the browser's localStorage for this site. Nothing is sent anywhere.
- Data belongs to the URL: the GitHub Pages copy and a Netlify copy have separate data. Pick one URL and stick with it.
- **Back up regularly**: Train → settings icon → Data → **Export** (on a phone this opens the share sheet, so you can save to Files or Drive). **Import backup** restores one and replaces the current data; you can undo it right after.
- **Updates never lose data**: your data stays under the same storage key (`gymlog.v1`) and is converted in place the first time a new version opens. A workout in progress carries over. Before each conversion an untouched copy is kept on the phone (`gymlog.backup.preV2`, `gymlog.backup.preV3`, …); *Settings → Copy from before the update* saves the latest one as a file. Old backup files can still be imported.
- On iPhone, Safari may clear data for websites you haven't visited in a while. The home-screen app is exempt from that, which is one more reason to install it (and to keep backups).

## Updating the app

Push to `main`. The deploy stamps the commit id into `sw.js`, so every deploy is a new offline version and you don't need to bump anything by hand. Each version keeps its own complete copy of the app, so a phone never mixes old and new files.

A phone switches to the new version the next time the app opens: right away if you haven't touched the screen yet, otherwise as soon as the app goes to the background. If the app ever fails to start, it shows a **Reload app** button. That button downloads a fresh copy of the app's files and never touches your saved data.

When testing locally (no deploy), bump `VERSION` in `sw.js` after changing files.

## Choices made (all easy to change)

- **Bar weights**: Smith machine 15 kg and hex bar 20 kg by default. **Set yours** in Settings → Exercises → tap the exercise. Totals everywhere, history included, use the current bar weight.
- **Hard sets**: every saved set counts. Don't log warm-ups, or the weekly count will be inflated.
- **Unticked sets** are not saved when you finish a workout; *Finish* tells you how many there are first.
- **Two workouts on the same day** count as one training day in the weekly check.
- **Week**: Monday to Sunday. "So far" is shown while the week is still in progress.
- **Cardio**: duration is the only required field. Empty notes export as `null`. Pace and speed are rounded to the second and to 0.01 km/h. "Hard run" means Tempo, Intervals or RPE ≥ 8. "Leg-heavy" means any exercise with *squat* or *hex* in its name.
- **Export vs storage version**: the export file is `schemaVersion: 2` (the exercise types only added fields). The data stored on the phone has its own version (now 4), so the two can change separately.
- **Upgrade to exercise types (storage v4)**: the 9 bodyweight/timed exercises are added to your library, except when you already have one with the same name (e.g. your own "Pull ups"). Such an exercise becomes *Bodyweight × reps* only if none of its sets had a weight; otherwise it stays as it was. If you had changed the old single *Default rest*, it's kept for compounds and isolation.
- **Stopwatch**: the time on the row updates every second; the start time is saved, so it survives a reload. Stopping it doesn't tick the set, so you can fix the time first.
- **Double progression**:
  - *Add weight* when every set at the working (heaviest) weight hits the top of the range.
  - *Drop 10 %* when most working sets are under the bottom of the range two sessions in a row.
  - Otherwise *Add reps*.
  - Increments:

    | Lift | Increment |
    |---|---|
    | Smith squat | +2.5 kg per side |
    | Hex bar, while under 40 kg per side | +5 kg per side |
    | Hex bar, 40 kg per side and up | +2.5 kg per side |
    | Machines, cables, barbell | +2.5 kg |
    | Dumbbells | next dumbbell up (+2.5 kg; change in Settings) |

- **Equipment**: *Brachi (hammer)* and *Dumbbell curl* are set as dumbbell exercises, so they get "next dumbbell up". Change the equipment of any exercise in Settings → Exercises.
- **Calorie rule**: compares 7-day averages over the last 3 weeks and needs at least 3 weigh-ins in each week. Below that it says "not enough data".

## Files

```
index.html             app shell: tab bar, rest timer bar, toast, bottom sheet
manifest.webmanifest   PWA manifest (name, icons, colours)
sw.js                  service worker (offline cache)
css/app.css            design tokens and all styles
js/app.js              routing between screens
js/core.js             shared state, event wiring, sheets, toasts, undo
js/screen-*.js         one file per screen: train, paste, history (+ report), cardio (log sheet + report), progress, body, settings
js/sets-ui.js          set table shared by the live workout, paste preview and edit screen (delete, undo, ⋯ menu)
js/week-ui.js          "This week" gym + cardio summary and the hard-run flag
js/progress-cardio.js  Progress → Cardio
js/cardio.js           cardio maths: pace, speed, laps, checks, comparisons, weekly load
js/workout.js          workout in progress: suggestions, ticking sets, finishing
js/editor.js           paste preview / edit: exercises with sets → saved entries
js/numpad.js           bottom-sheet number pad (numbers, durations, clock times)
js/rest.js             rest timer (+ 10 s warning, test rest)
js/sound.js            rest sounds (Web Audio synths), iPhone audio unlock, your own sound (IndexedDB)
js/swipe.js            swipe-to-delete
js/ui.js, icons.js     headers, exercise picker, file saving, line icons (Phosphor Regular, MIT, inlined)
js/parser.js           notes parser + fuzzy exercise matching
js/stats.js            loads, volume, PRs, progression, weekly check, body weight
js/report.js           session report + copyable text
js/chart.js            small SVG line chart (ink line, mute dots) with tap tooltip
js/store.js            localStorage, data upgrades, backup export/import
js/library.js          default exercise library, exercise types, rest groups
js/util.js             dates, formatting helpers
icons/                 app icons
tests/                 node:test unit tests (+ fixtures of real stored data)
DESIGN.md              design rules (short), pointing to design/
design/                design handoff: DESIGN.md, tokens.css, components.css, gym-log-mockup.html, screenshots/
```
