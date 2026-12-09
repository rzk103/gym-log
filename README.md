# Gym Log

A mobile-first web app (PWA) to log gym workouts, get a session report, and track progress and body weight.
Plain HTML + CSS + JavaScript: no backend, no build step, no dependencies. It works offline and installs on your phone's home screen.

## Features

- **Paste notes** (main feature): paste your Notes-app session, check the preview, fix anything orange or red, then save.
- **Quick log**: pick an exercise, see last time's numbers, adjust with − / +, then tap *Add set*. The steppers start at last session's weight and reps.
- **Session report**: sets × reps × weight, volume vs your previous session (↑ / = / ↓), PRs (heaviest, most reps at a weight, Epley e1RM), double-progression advice, sets per muscle group, a weekly check, and **Copy report** for your AI coach.
- **Progress**: chart of top-set weight and estimated 1RM per exercise, plus a table.
- **History**: every session, with edit and delete.
- **Body weight**: daily weigh-in, 7-day average vs last week, the ±150 kcal rule and a warning when the scale repeats the same reading.
- **Library**: exercises grouped by muscle, each with an editable rep range, bar weight and extra names. Settings and JSON backup live on the same screen.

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

This runs 52 tests with Node 18+ and no installs: your example lines and many variants for the parser, plus volume, PRs, progression, weekly check, the body-weight rule and the report text.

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
3. In the repo, go to **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
4. After about a minute your app is live at `https://<your-username>.github.io/gym-log/`.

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
- **Back up regularly**: Library → Backup → **Export JSON** (on a phone this opens the share sheet, so you can save to Files or Drive). **Import JSON** restores a backup and replaces the current data.
- On iPhone, Safari may clear data for websites you haven't visited in a while. The home-screen app is exempt from that, which is one more reason to install it (and to keep backups).

## Updating the app

After changing any file, bump `CACHE` in `sw.js` (e.g. `gym-log-v2`) and redeploy. Phones pick up the new version on the next launch or the one after.

## Choices made (all easy to change)

- **Bar weights**: Smith machine 15 kg and hex bar 20 kg by default. **Set yours** in Library → tap the exercise. Totals everywhere, history included, use the current bar weight.
- **Hard sets**: every logged set counts. Don't log warm-ups, or the weekly count will be inflated.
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

- **Equipment**: *Brachi (hammer)* and *Dumbbell curl* are set as dumbbell exercises, so they get "next dumbbell up". Change the equipment of any exercise in the Library.
- **Calorie rule**: compares 7-day averages over the last 3 weeks and needs at least 3 weigh-ins in each week. Below that it says "not enough data".

## Files

```
index.html             app shell + bottom tab bar
manifest.webmanifest   PWA manifest (name, icons, colours)
sw.js                  service worker (offline cache)
css/app.css            dark, phone-first styles
js/app.js              UI: screens, routing, events
js/parser.js           notes parser + fuzzy exercise matching
js/stats.js            loads, volume, PRs, progression, weekly check, body weight
js/report.js           session report + copyable text
js/chart.js            small SVG line chart with tap tooltip
js/store.js            localStorage, backup export/import
js/library.js          default exercise library
js/util.js             dates, formatting helpers
icons/                 app icons
tests/                 node:test unit tests
```
