# Prompt for Claude Code

> **How to use:** copy the three kit files into the repo first (`data/programs.json`, `docs/PROGRAMS-SPEC.md`, `tools/validate-programs.mjs`), open Claude Code in the `gym-log` folder, and paste everything below the line.

---

You are working on **Gym Log** (`rzk103/gym-log`, branch `main`), my personal workout-tracking PWA. It's live at https://rzk103.github.io/gym-log/ and installed on my iPhone, with months of real training data stored on the phone. Plain HTML, CSS and JavaScript: **no backend, no build step, no dependencies.** Every push to `main` runs the tests and deploys to my phone within about a minute, so treat `main` as production.

## Goal
Ship two features, exactly as described in **`docs/PROGRAMS-SPEC.md`**, which is the source of truth:

1. **Sticky workout bar**: while logging a workout, the **date, the workout timer and "sets done / total"** stay pinned to the top, however far I scroll. Right now they scroll away once I've added a few exercises.
2. **Programs**: a new **Programs** row under **Log cardio** on the Train tab. It opens a library of ready-made programs (PPL, PHUL, Bro split, Arnold split, stretching and mobility, runner's strength, golf mobility, a hybrid lift + run week). I can **start a program** (Train then shows "Next up"), **change anything** (replace exercises, sets, order), **save any session or workout as a template**, and **create my own programs**. The built-in library is already written and validated in **`data/programs.json`**; don't rewrite its content.

## Read first (before you write any code)
1. `docs/PROGRAMS-SPEC.md` (all of it)
2. `DESIGN.md` and `README.md`
3. `data/programs.json` (read the `about` field and one program end to end) and `tools/validate-programs.mjs`
4. The code you'll touch: `index.html`, `sw.js`, `css/app.css`, `js/app.js`, `js/store.js` (storage, upgrades, export/import), `js/workout.js`, `js/screen-train.js`, `js/sets-ui.js`, `js/rest.js`, `js/numpad.js`, `js/editor.js`, `js/library.js`, `js/screen-cardio.js`, `js/screen-history.js`, `js/stats.js`, `js/report.js`, `js/week-ui.js`, `PROJECT-SUMMARY.md`, and the `tests/` folder (`node --test`; see `migration.test.js`, `export.test.js` and `tests/fixtures` for how upgrades and real-data fixtures are tested).

Run `npm test` and `node tools/validate-programs.mjs` once to see where things stand.

## Then plan, and stop
Write a short plan (in chat, not a file):
- which files you'll change or create, and why;
- how the sticky bar fits the current live-workout DOM: **name the actual scroll container**, and say where the rest-timer bar and number pad sit;
- the storage v3 → v4 upgrade, step by step;
- how catalog keys map to the existing exercise library and muscle groups (spec B11);
- anything in the spec that clashes with what the code really does, and your suggested fix;
- your questions, if any.

**Wait for my OK before you implement.**

## Non-negotiable rules
- **Never lose my data.** The upgrade converts in place under the same key `gymlog.v1`, after first writing an untouched copy to `gymlog.backup.preV4`. A `workoutInProgress` started before the update must survive and keep its timer. Import must still accept old export files.
- **No dependencies, no build step, no framework.** Follow the existing module and file patterns: one screen per `js/screen-*.js` file, and shared UI in its own file.
- **Offline:** add every new file (including `data/programs.json`) to the `sw.js` precache, and bump the cache version so each version keeps its own complete copy, as the app does now. "Reload app" must keep working.
- **Design:** follow DESIGN.md: dark, one orange accent, green and red only for better or worse, amber for warnings, lists not cards, 8-pt spacing, system font, 44 px tap targets, **Undo toasts instead of confirm dialogs**, dates as "Tue 15 Dec".
- **Built-in programs are read-only.** Any change to one goes into a copy in "My programs" (spec B3, B7).
- Nothing changes my programs or templates silently. The "You changed this session" sheet (spec B7) asks.
- Timed and mobility sets stay **out of** volume, 1RM, PRs and hard sets. Mobility exercises don't trigger the "hard run before squats or hex bar" flag (spec B10).
- Keep existing behaviour working: paste-from-notes, repeat last session, cardio logging, edit saved workout, swipe delete, Undo, copy report, export.
- Don't change the content of `data/programs.json`. If you find a mistake in it, tell me. If you change its format, update the validator and keep it passing.

## Build it in this order (one commit each, on a branch)
Work on the branch **`feature/programs-sticky-bar`** (it already contains the kit files). If your environment gives you a different branch name, that's fine. **Do not push to `main`.** Push the branch and open a PR when everything passes.

1. **Sticky workout bar** (spec A): small, on its own, easy to test. Commit.
2. **Data layer**: storage v4 upgrade + backup, the library loader, catalog → library mapping, `mode` and timed sets, `programRef`, `kind`, plus unit tests. Commit.
3. **Programs screen + program detail + Programs row on Train** (spec B1–B3). Commit.
4. **Active program**: the Next up card, rotation, Skip and Choose another day, Stop, the weekly "x of y" count, and cardio sessions opening the filled-in cardio sheet (spec B4). Commit.
5. **Live workout from a program or template**: target lines, prefill, AMRAP tag, "↑ 2.5 kg suggested" chip, Replace exercise, timed sets with ▶ countdown (spec B5, B6). Commit.
6. **Finish flow and templates**: the "You changed this session" sheet, Save as template, My workouts, the template editor, Start workout → From template (spec B7, B8). Commit.
7. **My programs**: Customize (fork) and the program builder (spec B9). Commit.
8. **History, stats, report**: Mobility filter and icon, exclusions, mobility report (spec B10). Commit.
9. **Export v3 / import v2+v3**, with `fieldGuide` updated (spec C3). Commit.
10. **Docs**: update README.md (user and developer guide) and add a timeline row to the project summary. Commit.

## Check everything before you say it's done
- `npm test`: every existing test plus the new ones in spec section E. Add `validatePrograms()` to the unit tests.
- `node tools/validate-programs.mjs` passes.
- End-to-end at **390 × 844** (iPhone size): every flow in spec E, no console errors, works offline.
- **Screenshots** at 390 × 844 of: a long workout scrolled to the bottom (bar visible), the Programs screen, a program detail, Next up on Train, the Replace exercise sheet, a timed-set row, the "You changed this session" sheet, the template editor, and the program builder. Check each against DESIGN.md and fix what's off.
- **Upgrade test**: serve the current `main` build, load it with the real-data fixture (with a workout in progress), then switch to the new build. Check that nothing is lost, `gymlog.backup.preV4` exists, the unfinished workout is intact, and there's no blank screen.
- Manual pass at 390 × 844 for the sticky bar: number pad open, rest timer running, both at once. Nothing overlaps.

## When you finish, give me
1. A short summary of what changed, by feature.
2. Test results: unit count, end-to-end count, validator output.
3. The screenshots.
4. Anything you changed from the spec, and why.
5. Anything you're unsure about or would do next.
6. The PR link. **I'll merge it myself**, which deploys it to my phone.
