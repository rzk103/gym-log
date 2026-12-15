# Gym Log: project summary

A record of everything built in this project, from the first version to Programs and the sticky workout bar.

- **Live app:** https://rzk103.github.io/gym-log/
- **Code:** https://github.com/rzk103/gym-log (branch `main`)
- **Tech:** plain HTML, CSS and JavaScript. No backend, no build step and no dependencies. It works offline as a PWA you install on your phone.

---

## 1. Timeline

| # | Commit | What happened |
|---|---|---|
| 1 | `7888681` | **First version.** Paste parser for workout notes, quick log, session reports, progress charts, body weight. |
| 2 | `634e8ae`, `d74bcd8` | **Deploy to GitHub Pages.** Every push to `main` runs the tests, then publishes the site. |
| 3 | `8ea731c` | **Redesign.** Four tabs (Train · History · Progress · Body), dark look with one orange accent, number pad, rest timer, swipe to delete with Undo. Data upgraded to storage version 2, with a backup copy. |
| 4 | `2c3e017` | **Fix: blank screen after an update.** The phone could mix old and new cached files. Each version now keeps its own complete copy, and a "Reload app" rescue button was added. |
| 5 | — | **Question answered:** a friend who opens the link cannot see your data. It is stored only on your phone. |
| 6 | `68d4dd1` | **Cardio + set deletion + clean JSON export.** Running, swimming and golf; delete sets everywhere; export file for an AI coach. Data upgraded to storage version 3. |
| 7 | `37146d8` | This summary file. |
| 8 | `ea39e35` | **Exercise types + rest timer sounds.** Bodyweight × reps (BW, +kg, assisted) and timed holds (stopwatch on the row), with their own parser rules, PRs, advice, volume / time under tension and charts. Six built-in end-of-rest sounds or your own file, volume, vibrate, 10 s warning, default rest per exercise type. Data upgraded to storage version 4. See the README sections *Exercise types* and *Rest timer sound*. |
| 9 | `43fa7aa` | **New look from the design handoff.** Every screen moved onto the handoff's tokens and components (`design/`): new colours, grouped lists, line icons, the rest timer as a pill above the tab bar, the number pad without a backdrop, History with week groups and badges, Progress with a big number, records, recent sessions and an All exercises list with sparklines, Progress › Cardio with an average-pace hero and weekly bars, Body with the calorie-rule row and a Log weigh-in bar. Data, storage keys and the export file are unchanged. |
| 10 | branch `feature/programs-sticky-bar` | **Sticky workout bar + Programs.** A bar pinned to the top of a live workout (date, timer, sets done / total, progress line). Programs: a built-in library (`data/programs.json`: PPL, PHUL, Bro split, Arnold, three stretch / mobility plans, Runner's strength, Hybrid 3 lifts + 3 runs; Golf mobility hidden for now), an active program with a Next up card, workouts with targets, AMRAP, a suggested-weight chip, Replace exercise and a countdown for prescribed holds, the "You changed this session" sheet, templates (My workouts), your own programs (builder + Customize), mobility sessions kept out of strength numbers with their own History filter and report. Data upgraded to storage version 5 (backup `gymlog.backup.preV5`); export `schemaVersion: 3`. See the README section *Programs*. |

---

## 2. What the app does

### Train
- **Start workout**: add exercises (or start from one of your templates), then log sets in a *Set · Previous · kg · Reps · ✓* table.
  - A bar pinned to the top shows the date, the timer and sets done / total while you scroll.
  - Weights and reps start from last session's numbers.
  - Numbers are typed on the app's number pad, which has ± steppers.
  - Ticking a set starts the rest timer (90 s by default, per-exercise setting). Tap the timer for +15 s.
  - Per-side lifts show the total, e.g. "2 × 30 (≈ 70 kg)".
- **Log cardio**: Run, Swim or Golf (see section 3).
- **Programs**: built-in plans and your own, an active program with a *Next up* card, templates (*My workouts*). See the README section *Programs*.
- **Repeat last session** and **Paste from notes**: paste a Notes-app workout, check it in the preview, then save.

### Removing sets and exercises (live workout, paste preview, edit saved workout)
- Every set has a **trash button** (grey, red when pressed). Swiping left also deletes.
- There's **no confirm dialog**: a toast says "Set removed · Undo" for 5 s, and Undo puts the set back in the same place with the same values.
- Sets renumber after a delete. Deleting the last set leaves the exercise with one empty row. Ticked sets can be deleted.
- Each exercise's **⋯ menu** has: rest timer length, Move up / Move down, Exercise settings and Remove exercise (with Undo).
- Editing a saved workout updates its report, PRs and charts.

### Session report
- Duration, sets, volume and PRs.
- Per exercise: best set, ▲/▼ against last time, a PR badge and advice (*Add 2.5 kg*, *Add reps*, *Drop 10 %*).
- This week: gym and cardio together, hard sets per muscle group, legs warning.
- **Copy report**: copies a text version for your AI coach.

### History
- Gym and cardio in **one timeline**, grouped by week, with a type icon.
- Filter: **All · Gym · Mobility · Run · Swim · Golf**.
- Swipe to delete, with Undo.

### Progress
- **Strength**: heaviest set and estimated 1RM per exercise over time.
- **Cardio**:
  - this week's summary;
  - runs: pace, distance, average heart rate and km per week;
  - swims: pace per 100 m, distance and SWOLF.

### Body
- Morning weigh-in, 7-day average against last week, the ±150 kcal rule, and a warning when the scale repeats the same reading.

### Settings
- Exercise library, default rest time, weight steps and profile.
- **Data**:
  - **Export** saves `gym-log-YYYY-MM-DD.json`;
  - **Import** works with old and new files;
  - **Copy from before the update** saves the copy of your data made before the last update.

---

## 3. Cardio (added in the last update)

The log is a bottom sheet with **Run · Swim · Golf**. Only the duration is required, so it takes under 30 s.

| | Fields |
|---|---|
| **All** | Date (today by default) · **Start time** (now by default; set it to your watch's start time) · Duration h:mm:ss · Avg / max HR · Calories · RPE 1–10 · Notes |
| **Run** | Distance km · Easy / Tempo / Intervals / Long · Intervals: reps × distance or time, plus rest · Cadence, stride · **Pace /km and km/h worked out for you** |
| **Swim** | Distance m · Pool 25 / 50 m (remembered) · Style · Strokes, SWOLF · **Laps and pace /100 m worked out for you** |
| **Golf** | 9 / 18 holes · Walked or cart · Steps |

**Warnings (they never block saving):**
- pace faster than 2:30 or slower than 12:00 per km;
- heart rate outside 40–220;
- a swim that isn't a whole number of laps.

**After saving:**
- a report comparing pace, distance and average HR with your last activity of the same type (▲▼, green better, red worse);
- **easy-run check**: an Easy run with average HR over 150 shows "This was harder than easy; slow down next time";
- **weekly flag**: a hard run (Tempo, Intervals or RPE ≥ 8) on the day before squats or hex bar deadlift.

---

## 4. Export file (for the AI coach)

Settings → Export → `gym-log-YYYY-MM-DD.json`. The file begins with a `fieldGuide` that explains every field.

```jsonc
{
  "schemaVersion": 3,
  "exportedAt": "2026-12-10T18:30:00+01:00",
  "timeZone": "Europe/Paris",
  "fieldGuide": { ... },
  "gymSessions": [ { "id", "date", "startLocal", "endLocal", "createdLocal",
                     "entries": [ { "exId", "exercise", "sets": [ { "w": 72.5, "r": 10 } ] } ] } ],
  "bodyWeight": [ { "date", "kg" } ],
  "cardio": [ {
    "id", "type": "run", "startLocal": "2026-12-03T17:57",
    "durationSec", "avgHr", "maxHr", "calories", "rpe", "notes",
    "run":  { "distanceKm", "sessionType", "intervals", "cadenceSpm", "strideCm", "paceSecPerKm", "speedKmh" },
    "swim": null,
    "golf": null
  } ],
  "exercises": [ ... ], "templates": [ ... ], "programs": [ ... ], "activeProgram": null,
  "profile": { ... }, "settings": { ... }, "workoutInProgress": null
}
```

Since Programs (version 3), each gym session also has `kind` (gym | mobility), `programRef` (which program / session or template it came from, or null), `programName` and `sessionName`; cardio has `programRef`. Built-in programs are referenced, not copied. Version 2 files still import.

Rules:
- Only the sub-object that matches `type` is filled; the other two are `null`.
- Empty optional fields are `null`, and numbers are numbers, not strings.
- All times are local, ISO 8601.

How to use it: send the JSON together with your Huawei Health screenshots. The coach matches each activity by **date + start time**.

---

## 5. Your data is safe

- Everything is stored **only on your phone** (browser storage for this site). Nothing is uploaded, and nobody else can see it from the link.
- Each update converts data **in place under the same key** (`gymlog.v1`), and first keeps an untouched copy:
  - `gymlog.backup.preV2`: before the redesign;
  - `gymlog.backup.preV3`: before the Cardio update;
  - `gymlog.backup.preV4`: before exercise types;
  - `gymlog.backup.preV5`: before Programs.
- Each upgrade was tested by installing the old version with real data, deploying the new one and checking the data afterwards. Results: no data lost, the unfinished workout kept, no blank screen.
- **Habit to keep:** export a backup now and then (Settings → Export) and save it to Files or Drive. On iPhone, install the app to the home screen so Safari doesn't clear its data.

---

## 6. Testing

| Kind | Result |
|---|---|
| Unit tests (`npm test`) | **109 pass**: notes parser (incl. bodyweight and timed lines), stats, upgrades (v1 → v4, v3 → v4), pace / laps maths, warnings, export ↔ import round trip, set deletion and Undo, editing a saved workout updates its report, stopwatch, bodyweight volume / PRs / advice |
| End-to-end at iPhone size | **59 checks pass**: logging, rest timer, paste and fix, edit, delete + Undo, log a run, export, import, offline, no console errors |
| Sounds (browser) | each sound previewed and rendered offline (silent = no output); a 5 s test rest plays the chosen sound at 5.0 s; 10 s warning; own file saved, played after a reload, removed |
| Screenshots at 390 × 844 | All new screens checked against the design rules; the US date format and a repeated message were fixed |
| Upgrade test | Previous live version → new version: data kept, backup made |
| Programs update | Unit tests (incl. the program library validator, the v4 → v5 upgrade on real data with a workout in progress, rotation, the "You changed" buttons, mobility exclusions, export v3 / import v2 + v3) and end-to-end flows at 390 × 844 for every case in the spec, offline included. Counts are in the pull request. |

---

## 7. Decisions made along the way

- **DESIGN.md** didn't exist, so it was written from the redesign rules:
  - colours: dark background, one orange accent; green/red only for better/worse; amber for warnings;
  - layout: lists, not cards; 8-pt spacing; system font;
  - interaction: 44px tap targets; delete with Undo instead of confirm dialogs.
- **Duration** is the only required cardio field.
- **"Squats or hex bar"** means any exercise with *squat* or *hex* in its name.
- **Version numbers:** the export file is `schemaVersion: 3`, while the data on the phone has its own storage version (now 5). The two can change separately.
- **Programs spec vs the app:** the spec was written from an older summary, so the app keeps what already existed: storage version 5 (not 4) with backup `preV5`, the exercise `kind` field (not a new `mode`), timed sets stored as `{t, w}` and exported as `durationSec`. Program exercises are matched to yours by name and by *Other names*. The countdown ▶ is only for holds a program or template prescribes. Golf work is on hold: the Golf mobility program is hidden (the file is unchanged).
- **Extra fields in the export:** `timeZone`, `fieldGuide`, `exercises`, `profile`, `settings`, `workoutInProgress`, and the exercise name on each gym entry, so the file explains itself.
- **Dates** show as "Thu 10 Dec" everywhere, whatever the phone's language.

---

## 8. How updates reach your phone

1. A change is pushed to `main` on GitHub.
2. GitHub runs the tests, then publishes the site (about a minute).
3. The next time you open the app, it switches to the new version.
4. If it ever shows a blank screen, tap **Reload app**. That reinstalls the app files and never touches your data.

---

## 9. Files

```
DESIGN.md              design rules (short)
design/                design handoff: spec, tokens, components, mockup, screenshots
README.md              full user + developer guide
index.html             app shell (tabs, rest timer bar, toasts, sheets)
sw.js                  offline cache (one copy per version)
css/app.css            all styles and design tokens
js/screen-*.js         one file per screen (train, paste, history, cardio, progress, body, settings, programs, template, program-edit)
js/programs.js         program library, Next up, catalog → your exercises
data/programs.json     built-in programs (read-only)
docs/                  Programs spec
js/sets-ui.js          shared set table with delete / Undo / ⋯ menu
js/cardio.js           cardio maths and checks
js/progress-cardio.js  Progress → Cardio
js/week-ui.js          weekly gym + cardio summary
js/store.js            storage, upgrades, export / import
js/parser.js           notes parser
js/stats.js, report.js PRs, progression, weekly check, reports
tests/                 unit tests + real-data fixtures
```
