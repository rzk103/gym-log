# Gym Log

A mobile-first web app (PWA) to log gym workouts, get a session report, and track progress and body weight.
Plain HTML + CSS + JavaScript: no backend, no build step, no dependencies. It works offline and installs on your phone's home screen.

## Features

Four tabs: **Train · History · Progress · Body**. Settings and the exercise library open from the icon at the top of Train.

- **Train**: tap *Start workout*, add exercises from the picker, then log each set in a *Set · Previous · kg · Reps · ✓* table.
  - The kg and reps start at last session's numbers. Tap *Previous* to copy that set in.
  - Tap a kg or reps cell to open the number pad, which has ±2.5 and ±1 steppers. *Next* moves from kg to reps, then completes the set.
  - Tick a set and a rest timer appears above the tab bar: 90 s by default, adjustable per exercise from its ⋯ menu. Tap the timer for +15 s, or *Skip*. It vibrates (Android) and beeps when time is up.
  - Per-side lifts are entered per side and show the total, e.g. "2 × 30 (≈ 70 kg)".
  - Swipe a set or an exercise left to delete it; an *Undo* toast appears instead of a confirm dialog.
  - *Finish* saves the ticked sets and opens the report.
- **Paste from notes**: paste your Notes-app session and tap *Preview*. Lines it couldn't fully read are amber; tap one to fix it, then *Save*.
- **Repeat last session**: starts a workout with the same exercises and set counts.
- **Session report**:
  - header with duration, sets, volume and PRs;
  - one row per exercise: best set, ▲ / ▼ / = vs last time, PR badge, and short advice (*Add 2.5 kg*, *Add reps*, *Drop 10 %*); tap a row for details;
  - this week so far: training days, hard sets per muscle group against an 8–12 target, and a legs warning;
  - **Copy report** for your AI coach.
- **History**: sessions grouped by week, newest first. Tap one for its report, with *Edit* and *Delete* at the bottom. Swipe left to delete.
- **Progress**: per exercise, the heaviest set and estimated 1RM (Epley) over time, plus the list of sessions.
- **Body**: morning weigh-in, 7-day average vs last week, the ±150 kcal rule and a warning when the scale repeats the same reading.
- **Settings**: exercise library (rep ranges, bar weight, equipment, rest time, other names), default rest, weight steps, profile and JSON backup.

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
- **Back up regularly**: Train → settings icon → Backup → **Export backup** (on a phone this opens the share sheet, so you can save to Files or Drive). **Import backup** restores one and replaces the current data; you can undo it right after.
- **Upgrading from the first version**: your data stays under the same storage key and is converted in place the first time the new version opens. A workout in progress carries over with its sets already ticked. An untouched copy of the old data is also kept on the phone; *Settings → Copy from before the update* saves it as a file. Backups exported from the first version can still be imported.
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
js/screen-*.js         one file per screen: train, paste, history (+ report), progress, body, settings
js/workout.js          workout in progress: suggestions, ticking sets, finishing
js/editor.js           preview / edit table rows → saved entries
js/numpad.js           bottom-sheet number pad
js/rest.js             rest timer
js/swipe.js            swipe-to-delete
js/ui.js, icons.js     headers, exercise picker, file saving, line icons
js/parser.js           notes parser + fuzzy exercise matching
js/stats.js            loads, volume, PRs, progression, weekly check, body weight
js/report.js           session report + copyable text
js/chart.js            small SVG line chart with tap tooltip
js/store.js            localStorage, data upgrades, backup export/import
js/library.js          default exercise library
js/util.js             dates, formatting helpers
icons/                 app icons
tests/                 node:test unit tests
```
