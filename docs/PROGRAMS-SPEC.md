# Spec: sticky workout bar + Programs

Status: agreed with the owner on 15 Dec 2026. This is the source of truth for the update. If the code disagrees with this file, ask before changing either.

Two features ship in this update:

- **A. Sticky workout bar.** The date, timer and sets count stay visible while you scroll a long workout.
- **B. Programs.** A library of ready-made programs, an active program with a "Next up" session, workout templates, and your own programs. You can change anything.

The built-in library is already written: `data/programs.json` (10 programs, 30 sessions, 130 exercises). `tools/validate-programs.mjs` checks it.

---

## 0. What the best apps do (research summary)

| App | How programs work | What we copy |
|---|---|---|
| **Hevy** | "Explore" library of 26 programs, filtered by level, goal and equipment. Saving a program creates a folder of routines. You can reorder, replace and remove exercises in a routine. Its live widget shows duration, the current set count and the rest timer. | Library → save → routines; replace exercise; a bar that always shows duration and sets |
| **Boostcamp** | More than 100 named programs (nSuns, GZCLP, Reddit PPL, PHUL…). You pick one, show up and follow it; the app tells you the next session and handles progression. | An *active program* with "Next up", and following known, credited programs |
| **Strong** | Bring-your-own templates, kept simple and fast. | Save any workout as a template |
| **StrongLifts** | One program family, with the A/B rotation handled for you. | Rotation that moves on when you finish a session |

Owner's choices: **core gym splits, stretch & mobility, and programs for runners and golfers** · Programs is a **row under Log cardio** · an **active program that you can change**, with **Save as new template** and **Create my own program** · the sticky bar shows **date + timer + sets done/total**.

---

## A. Sticky workout bar

### What it shows
```
┌───────────────────────────────────────────────┐
│ Tue 15 Dec      42:17          14 / 22 sets    │  ← 44–52 px high, solid background
└━━━━━━━━━━━━━━━━━━━━━━━━━━──────────────────────┘  ← 2 px orange progress line (done / total)
```
- **Date**: the workout's date in the app's format ("Tue 15 Dec"), the same everywhere.
- **Timer**: time since the workout started. `m:ss` under one hour, `h:mm:ss` after. `font-variant-numeric: tabular-nums` so it doesn't jiggle.
- **Sets**: `done / total sets`. *Done* = ticked sets. *Total* = every set row in the workout, ticked or not.
- **Progress line**: 2 px, orange accent, width = done / total. It's the only colour on the bar.
- If the current workout header has controls (Finish, ⋯, close), they move **into** this bar so they're always reachable. Don't show the same information twice.

### Behaviour
- Shown only on the **live workout** screen. It isn't used in paste preview or when editing a saved workout.
- Stays pinned to the top while the exercise list scrolls, at any length (test with 10 exercises and 40 sets).
- Use `position: sticky; top: 0` on the real scroll container, plus `padding-top: env(safe-area-inset-top)` if it sits under the status bar. **iOS Safari check:** sticky breaks if an ancestor between the bar and the scroller has `overflow: hidden/auto`. Find the actual scroll container first.
- Work out the elapsed time from the **stored start timestamp** on every tick, never by counting ticks, so it's right after the phone locks or the app goes to the background. Use one `setInterval(…, 1000)`, plus a recompute on `visibilitychange`. Clear it when the workout ends or the screen unmounts.
- The sets count updates straight away on: tick, untick, add set, delete set (trash or swipe), Undo, add or remove exercise, and swap exercise.
- Layering: above the list, below sheets, toasts, the number pad and the rest-timer bar. Nothing may cover it, and it may not cover the first set row once you scroll to the top.
- The rest-timer bar stays where it is and works as it does now. Check that the two never overlap at 390 × 844, with the number pad open and closed.
- Accessibility: the timer is `aria-hidden` (screen readers shouldn't hear it every second). The sets count is in a polite `role="status"` region.

### Acceptance
- [ ] With 8+ exercises, scrolled to the very bottom: date, timer and sets are all visible.
- [ ] Lock the phone for 2 min, then unlock: the timer has moved on by about 2 min.
- [ ] Tick, delete, Undo and add set each update `done / total` straight away.
- [ ] Nothing overlaps at 390 × 844 with the number pad open, with the rest timer running, or with both.
- [ ] A workout started before the update (one already in `workoutInProgress`) shows the right elapsed time.

---

## B. Programs

### B1. Where it lives
Train tab:
```
Start workout
Log cardio
Programs                                   ›     ← new row, same style as the others
  Reddit PPL · Next: Pull B                     ← subtitle when a program is active
Repeat last session
Paste from notes
```
When a program is active, Train also shows a **Next up card** at the top (see B3).

### B2. Programs screen (full screen, opened from the row)
Sections, top to bottom:
1. **Active program**: a card with the name, "Next: Pull B · 6 exercises · ~60 min", **Start** and **⋯** (Skip to next, Choose another day, Edit program, Stop program).
2. **My workouts**: saved templates. Tap one to preview, then Start. ⋯ gives Rename, Edit, Duplicate, Delete (with Undo).
3. **My programs**: programs you made or customized. **+ New program**.
4. **Library**, grouped by `categories` in `programs.json`:
   - Gym splits: Reddit PPL, PHUL, Bro split, Arnold split
   - Stretch & mobility: Post-workout stretch, Lower-body mobility, Upper-body & desk mobility
   - For runners & golfers: Runner's strength, Golf mobility & rotation, Hybrid 3 lifts + 3 runs

   Each row shows the name, `daysPerWeek` (or "Any day"), `minutesPerSession` and `level`. Filter chips at the top: **All · 2–3 d · 4 d · 5–6 d · Mobility**.

### B3. Program detail
- Header: name, goal, level, days per week, minutes. Then `summary`, **How to progress** (`howToProgress` bullets), `warmup` if there is one, `notes`, and **Source** (a credited link, `source.label` → `source.url`).
- **Suggested week**: `week` shown as Mon–Sun chips (rest days dimmed). Hidden when `week` is null.
- **Sessions**: each one expandable to its exercise list, for example "Bench Press · 5 × 5 (last set 5+) · rest 3:00".
- Buttons:
  - **Start program**: makes it the active program at the first entry of `rotation`.
  - **Customize**: forks it into **My programs** as "My Reddit PPL" and opens the editor. The built-in never changes.
  - Per session: **Start this session now** and **Save as template**.

### B4. Active program + "Next up"
State (see the data model): which program, plus `rotationIndex` into `rotation`.
- Train shows: `NEXT UP · Reddit PPL` / **Pull B · Row** / "6 exercises · ~60 min" / **Start**.
  - For a cardio session (Hybrid): "Easy Run · 30–45 min · Easy". **Log run** opens the existing cardio sheet with Run + session type filled in, and the prescription note shown above the fields.
- **Moving on**: when a workout or cardio entry started from program session *X* is saved, `rotationIndex` = (position of X in `rotation`) + 1, wrapping round. So "Choose another day" works naturally.
- **Skip** moves to the next session without logging anything, and shows a toast with Undo.
- **Stop program** sets `activeProgram` to null (toast + Undo). It never deletes history.
- Only one program is active at a time. Starting another replaces it (toast + Undo).
- Weekly summary (report + Progress): "Program: Reddit PPL, 4 of 6 sessions this week". Count training days in `week`, or `daysPerWeek` when `week` is null. When both are null (the mobility and golf programs), show "Program: Golf · 2 sessions this week" with no target.

### B5. Live workout started from a program or template
- The exercises, set rows, rest per exercise, `perSide`, `amrapLast`, `rir` and `note` come from the prescription.
- Under each exercise name, a line shows the target: "4 × 8–12 · rest 1:30 · leave 2 in reserve" plus the note (in a smaller, dim style).
- **Weights**: filled from the last time you did *that exercise* (what the app does now). No history means an empty field.
- **Reps**: filled from the last time you did it if that's inside the range; otherwise from the bottom of the range.
- **AMRAP set**: the last row gets a small "5+" tag. The reps cell is empty, with the target as placeholder.
- **Progress hint**: if the existing advice engine says *Add 2.5 kg* (all sets reached the top of the range last time), show a chip "↑ 2.5 kg suggested". Tapping it adds that to every unticked set of the exercise. It's never applied by itself. Use the program's rep range, not a fixed one, for this check.
- **Rest timer**: the prescription's `rest` beats the exercise's own default for this workout only.
- **Swap exercise**: a new item in the exercise ⋯ menu, **Replace exercise**. The sheet lists first "Similar" exercises (catalog entries with the same `pattern`, plus library exercises in the same muscle group), then a search of the whole exercise library. Replacing keeps the set count and rest but clears weight and reps. If the mode changes (reps ↔ time), the set rows switch columns.
- Everything else works as now: add or remove sets and exercises, reorder, delete with Undo.

### B6. Timed sets (stretches, planks)
- Exercise `mode`: `weight_reps` (default; all existing exercises), `reps` (bodyweight, kg optional) or `time`.
- `time` rows: **Set · Previous · Time · ✓**. The time is typed on the app's number pad as seconds or m:ss, and defaults to the target.
- A **▶** button in the time cell starts a countdown from the target. At 0 it vibrates (`navigator.vibrate` if available) and ticks the set. For `perSide` it counts down twice with a "Switch sides" cue in between.
- `reps` mode with no weight shows "BW". Typing a weight shows "BW + 10".

### B7. When the workout differs from its source
When you **Finish** a workout started from a program session or template, compare its *structure* with the source: exercises added, removed, replaced or reordered, and set counts changed. Weights and reps don't count; changing them is normal training. If the structure changed, show a bottom sheet before the report:

> **You changed this session**
> • Replaced Lat Pulldown → Pull-Up · • Added Face Pull
> [ Update "My PPL" ]  ← if the source is one of *your* programs or templates
> [ Save to my copy of Reddit PPL ]  ← if the source is built-in: fork it, apply the change, make the copy the active program and keep your place
> [ Save as new workout template ]  → asks for a name
> [ Just this once ]  (secondary)

The workout itself is saved in every case. The sheet only decides what happens to the program or template. Nothing is ever changed silently.

### B8. Templates (My workouts)
- Make one from a program session (**Save as template**), from a finished workout (**Save as template** on the report), from the B7 sheet, or from scratch (**+ New workout** opens the editor).
- Editor: name, then exercises with sets, reps (single number or range) or seconds, rest, per side, last-set AMRAP and note. Reorder with Move up / Move down, as now.
- Start a template from My workouts, or from **Start workout → From template**.

### B9. My programs (create or customize)
- **+ New program**: name, then sessions (add, rename, reorder, delete) each built like a template; then the order (`rotation`, by default the order you made the sessions in); an optional suggested week (Mon–Sun chips, each a session or rest); and an optional cardio session (run type, duration range, note).
- **Customize** on a built-in program copies it here with `basedOn` set, and converts catalog keys to your exercise library ids (B11).
- My programs can be edited, duplicated and deleted (Undo). Deleting the active program stops it first.

### B10. Mobility sessions
- A gym session whose exercises are all `kind: "mobility"` is saved with `kind: "mobility"`. Every other gym session is `kind: "gym"`.
- History: a new **Mobility** filter chip (All · Gym · Mobility · Run · Swim · Golf) with its own icon.
- Leave timed sets and mobility exercises **out of** volume, estimated 1RM, PRs, strength charts and **hard sets per muscle group**.
- The weekly flag (a hard run the day before squats or hex bar) **ignores** mobility exercises. "Cossack Squat" must not trigger it.
- Report for a mobility session: duration, how many holds and drills were done out of the total, and no PR or advice blocks.

### B11. Catalog → your exercise library
`programs.json` uses catalog keys (`"bench-press"`). The user data uses library ids (`exId`). They are linked like this:
1. Match on the trimmed, case-insensitive `name`, or any `aliases`, against your library names.
2. No match: create a library exercise with that name, `mode`, a muscle group mapped from `muscles[0]`, and `catalogId`.
3. Do this **lazily**, only when a program session starts or is copied (Customize, Save as template). Never on app load, so the library doesn't fill up with 130 entries.
4. Map catalog muscles (`chest, back, shoulders, biceps, triceps, quads, hamstrings, glutes, calves, core, adductors, mobility`) to the groups `stats.js` already uses. Read the code first; don't invent new groups unless one is clearly missing.
5. Keep the names the app's rules depend on: anything with *squat* or *hex* in its name still counts for the weekly flag (except mobility exercises, see B10).

---

## C. Data

### C1. Built-in library (read-only, ships with the app)
`data/programs.json`: see its `about` field for the format. Load it with `fetch('data/programs.json')`, cache it in memory, and **add it to the sw.js precache list** so it works offline. Bump the cache version as usual (one complete copy per version).

### C2. User data: storage version 3 → 4
Same key `gymlog.v1`. Before upgrading, save an untouched copy to **`gymlog.backup.preV4`** (the same pattern as preV2 and preV3). Upgrade in place:

```jsonc
{
  // …everything that exists today, unchanged…
  "exercises": [ { "...existing": "...", "mode": "weight_reps", "catalogId": null } ],   // mode added, default weight_reps
  "gymSessions": [ { "...existing": "...", "kind": "gym", "programRef": null } ],
  "cardio":      [ { "...existing": "...", "programRef": null } ],
  "templates":   [],
  "programs":    [],          // the user's own programs only. Built-ins stay in programs.json
  "activeProgram": null
}
```
- `programRef`: `{ "source": "builtin" | "user" | "template", "programId": "reddit-ppl", "sessionId": "pull-b" }`, or `null`.
- `templates[]`: `{ id, name, createdLocal, updatedLocal, exercises: [Prescription] }`.
- `programs[]`: `{ id, name, basedOn: "reddit-ppl" | null, daysPerWeek, rotation: [sessionId], week: [sessionId|null ×7] | null, sessions: [Session], createdLocal, updatedLocal }`.
- `Session`: `{ id, name, type: "strength"|"mobility"|"cardio", minutes, exercises?: [Prescription], cardio?: { type: "run", sessionType, durationMin: [a,b], rpe?: [a,b], note? } }`.
- `Prescription`: `{ exId, sets, reps?: n | [min,max], seconds?: n, perSide?: bool, amrapLast?: bool, rir?: n, rest: s, note?: string }`.
- `activeProgram`: `{ source: "builtin"|"user", programId, rotationIndex, startedLocal }`.
- Timed sets: `{ "sec": 30, "w": null, "r": null }`. Check how existing code reads `w` and `r` before choosing nulls; it must not produce NaN in stats.
- **Settings → Data → "Copy from before the update"** now saves `preV4`. Keep the older backups.

### C3. Export `schemaVersion: 3`, import accepts 2 and 3
- New top-level keys: `templates`, `programs`, `activeProgram`.
- `gymSessions[]`: `kind`, `programRef`, `programName`, `sessionName` (names included so the coach file explains itself).
- `cardio[]`: `programRef`.
- `exercises[]`: `mode`.
- Set objects may carry `sec`.
- Update `fieldGuide` for every new field. Built-in programs are **not** exported, only references.
- Import of a v2 file: treat it as having no templates or programs and `programRef: null` everywhere.

---

## D. Design rules (from DESIGN.md, restated)
Dark background and one orange accent · green and red only for better or worse · amber for warnings · lists, not cards (the Next up card and active program card are the only exceptions, and the only new "card" look) · 8-pt spacing · system font · 44 px tap targets · delete with **Undo**, never confirm dialogs · dates like "Tue 15 Dec" everywhere.

---

## E. Tests to add
Unit (`npm test`):
- `validatePrograms()` passes on `data/programs.json` (import it from `tools/validate-programs.mjs`).
- Upgrade v3 → v4: a fixture of real v3 data upgrades with nothing lost, `preV4` is written, and `workoutInProgress` is kept.
- Catalog → library resolution: matches by name and by alias, creates a missing exercise once (not twice), and is case-insensitive.
- Rotation: finishing X moves to X+1, wrapping round; Skip; choosing another day; Undo.
- Structure diff (B7): weight or rep edits → no change; add, remove, replace, reorder or change set count → change.
- Fork: Customize a built-in → copy with `basedOn`, library ids, and the built-in unchanged.
- Stats exclusions: timed and mobility sets are left out of volume, 1RM, PRs and hard sets; the Cossack Squat doesn't trigger the weekly flag.
- Export v3 ↔ import round trip; importing a v2 file still works.
- Sticky bar maths: elapsed formatting (59:59 → 1:00:00); done / total counting after delete and Undo.

End-to-end at iPhone size (390 × 844), add to the existing suite:
- Long workout scrolled to the bottom: the bar is visible, and the timer and sets are right.
- Open Programs → Reddit PPL → Start program → Next up shows Pull A → Start → replace an exercise → finish → "Save to my copy" → My programs shows "My Reddit PPL", active, next = Push A.
- Save a session as a template → start it from Start workout → From template.
- Hybrid: Next up is a run → Log run opens the cardio sheet already filled in.
- Post-workout stretch: ▶ countdown ticks a set; History filter Mobility shows it; no PR block.
- Offline: Programs and the library load with the network off.
- No console errors.

Screenshots at 390 × 844 of every new screen, checked against DESIGN.md.

Upgrade test: install the **current live version** with real data, deploy the new version, and check nothing is lost, `preV4` exists, there's no blank screen, and an unfinished workout survives.

---

## F. Not in this update (ideas for later)
Plate calculator · warm-up set calculator · supersets · RPE per set · automatic deload weeks · muscle heat map · keeping the screen awake during workouts (Wake Lock) · reminders. See the owner's reply before picking any of these up.
