# DESIGN.md: Gym Log

Gym Log is a dark, one-handed training log for iPhone. People use it between sets, sweaty and in a hurry. Every screen is a calm near-black list with big numbers and exactly one orange thing to tap. Colour is a signal and never decoration:
- orange means "do this";
- green means better;
- rose means worse;
- amber means "check this".

Code: `tokens.css` (every value) and `components.css` (every component as plain CSS classes).
Visual reference: open `gym-log-mockup.html` in a browser. It is a working prototype at 390 × 844.

## Principles
- **One action per screen.** Each screen has exactly one solid accent fill: *Start workout*, *Finish* or *Save*. Everything else is a secondary button, a list row or a plain text button. On screens where sets are ticked, the ticked-set check also uses the accent fill.
- **Lists, not cards.** Content sits in grouped lists (`.list`) on `surface` with hairline dividers. There are no floating cards and no shadows anywhere. Depth comes from the surface ladder: `canvas → surface → surface-raised → surface-high`.
- **Numbers first.** Weights, reps, times and paces are the content. Use the `numeric-*` styles with `font-variant-numeric: tabular-nums`.
- **Thumb reach.** Everything you can tap is at least 44 px in both directions. Primary actions sit at the bottom, full width, above the tab bar (`.action-bar`).
- **Undo, not confirm.** Deleting a set, an exercise or a session happens immediately and shows the Undo toast for 5 s. Never ask "Are you sure?".

## Colour
| Role | Token |
|---|---|
| Page | `canvas` #07080A |
| Grouped lists, set table, history rows, tab bar | `surface` #101113 |
| Sheets, toasts, inputs, active filter segment | `surface-raised` #18191B |
| Number-pad keys, pressed rows | `surface-high` #222326 |
| Dividers | `hairline` #2A2C2E · `hairline-strong` white 16 % |
| Primary text, all numbers | `ink` #F4F4F6 |
| Sentences | `body` #CDCDCD |
| Metadata, units, Previous column | `mute` #9C9C9D |
| Disabled and placeholder digits only | `ash` #6A6B6C |

`accent` #FF7A1A is the single brand colour.
- **Use it only for:** the primary button, the ticked-set check, the active tab, the rest-timer progress and the focus ring.
- **Text on accent:** `on-accent` #0B0B0C, never white.
- **Pressed:** `accent-pressed` #E0660F.

Status colours carry meaning only, and always come with a glyph:
- `better` #59D499 with ▲ or PR: heavier, more reps, faster pace, or lower HR at the same pace.
- `worse` #FF5C72 with ▼: the opposite.
- `warn` #FFC533 with ⚠: warnings that never block saving:
  - pace outside 2:30–12:00 /km;
  - HR outside 40–220;
  - partial swim laps;
  - legs warning;
  - repeated scale reading.
- `danger` (same value as `worse`): the trash button when pressed, the swipe-to-delete action and Remove exercise.
- Tinted fills (`*-soft`, 15 %) go only behind text in their matching colour.

## Type
The system font only: SF Pro on iPhone, Segoe UI or system-ui elsewhere. There are no web fonts.

| Style | Spec | Use |
|---|---|---|
| large-title | 32 / 700 | once per tab (Train, History, Progress, Body) |
| title | 22 / 700 | sheets, reports, "Gym Log" name |
| headline | 17 / 600 | exercise names, row titles |
| body | 17 / 400 | advice, notes |
| subhead | 15 / 400 | row second line |
| footnote | 13 / 400 | helper text |
| caption | 12 / 600 UPPERCASE +.06em | column headers (SET · PREVIOUS · KG · REPS), section labels |
| numeric-xl | 48 / 700 | rest timer full view, report hero figure, Progress hero |
| numeric-lg | 28 / 600 | number-pad display, weekly totals |
| numeric-md | 17 / 600 | tables, rows |

Formats:
- **Dates:** "Thu 10 Dec" everywhere, whatever the phone's language.
- **Durations:** h:mm:ss.
- **Paces:** m:ss /km or m:ss /100 m.

## Spacing, shape, size
- **Spacing:** 4 · 8 · 12 · **16** (screen margin and row padding) · **24** (between exercise blocks) · 32 · **48** (clears the sticky button or tab bar).
- **Radius:**
  - xs 4: badges;
  - sm 6: set cells and the check;
  - md 8: buttons and keys;
  - lg 10: grouped lists and toasts;
  - xl 16: top corners of sheets;
  - full: filter segments and the rest-timer pill.
- **Sizes:** tap-min 44, row 52, button 50, tab bar 56, numpad key 56.

## Layout
- **Tabs:** four in the tab bar, Train · History · Progress · Body. Settings opens from a gear at the top right of Train.
- **Columns:** one column at 390 px with 16 px side margins. The only thing that scrolls sideways is a filter row.
- **Sheets:** Log cardio, the exercise ⋯ menu and the number pad open as bottom sheets. They use `surface-raised` with xl top corners and a grab handle.
- **Bottom stack**, from top to bottom: toast (floating), action bar, rest timer, tab bar.

## States
- **Pressed:** the fill steps one notch up the ladder (`surface → surface-high`, `surface-high → hairline`), or `accent → accent-pressed`. There is no scale and no bounce.
- **Focus:** 2 px `focus` ring with a 2 px offset.
- **Disabled:** text turns `ash`; the fill stays the same and opacity is not used.
- **Motion:** 150–200 ms ease-out for sheets and toasts only. Respect Reduce Motion.

## Voice
- Short, plain and imperative: "Add 2.5 kg", "Add reps", "Drop 10 %", "Set removed · Undo".
- Second person, no exclamation marks and no emoji. The glyphs ▲ ▼ ✓ ⚠ ⋯ are allowed.
- Calm, like a coach: "This was harder than easy; slow down next time."

## Icons
- Line icons at 24 px with a 1.5 px stroke (SF Symbols style), inlined as SVG. The mockup uses Phosphor Regular, which matches.
- Colour is `mute` when inactive and `accent` for the active tab.
- Run, Swim and Golf each get one line icon in History.

## Don't
- Add a second accent, gradients, glows or drop shadows.
- Use orange for status, or green or red for actions.
- Put white text on orange.
- Wrap content in rounded cards with coloured left borders.
- Use confirm dialogs for deletes.

---

## Screens

### Train home (`js/screen-train.js`)
1. Header row: `Fri 11 Dec` (footnote, mute), plus a gear `.btn-icon` at the right that opens Settings.
2. `Train` large-title.
3. `.list` with three rows (icon, headline, subhead, chevron):
   - **Log cardio** (Run · Swim · Golf);
   - **Repeat last session** (Push · Tue 8 Dec · 4 exercises);
   - **Paste from notes**.
4. `THIS WEEK` section label, then a `.list` with:
   - the session count (numeric-lg) and "2 gym · 1 run · 2:41:00";
   - hard sets per muscle: label, a 4 px bar (`body` on `hairline`) and the count;
   - a muscle under 10 sets turns `warn` with ⚠, plus a `.warn-note` row.
5. `LAST SESSION` `.list` row: "Push · Tue 8 Dec", the stats subhead, a `.badge.better` "▲ 2 PR" and a chevron.
6. `.action-bar` with **Start workout** (`.btn-primary`).

### Live workout
- Header: a footnote with a timer icon and `Fri 11 Dec · 0:23:14` (ticks every second), then the session name in large-title.
- **Each exercise block**, 24 px apart:
  - headline name, footnote meta `Per side · Chest · Rest 1:30`, and a ⋯ `.btn-icon`;
  - the `.set-table` with a header row `SET · PREVIOUS · KG · REPS · ✓`;
  - rows on the grid `26px 1fr 62px 50px 44px 44px`.
- **Previous column:** mute, shown as `82.5 × 6`. Per-side lifts show `2×30 × 10`.
- **kg / reps cells** (`.set-cell`):
  - tapping opens the number pad;
  - the cell being edited gets `.is-editing` (focus ring);
  - empty values show `—` in `ash`.
- **Check** (`.check`):
  - unticked: an `ash` ✓ on `surface-high`;
  - ticked: `aria-pressed="true"`, accent fill with an `on-accent` ✓;
  - ticking starts the rest timer.
- **Trash** (`.trash`): `ash`; `danger` on a `worse-soft` fill while pressed. Swiping left does the same.
- **Per-side line** under the table: `Heaviest: 2 × 30 kg (≈ 60 kg)`.
- **+ Add set** (`.btn-text`) copies the last set's values. **Add exercise** is a `.btn-secondary`.
- `.action-bar` with **Finish** (`.btn-primary`).

### Number pad (`.sheet.numpad`, no backdrop)
- Handle, then a header: `Bench press · Set 3` (subhead) and a **Done** text button.
- Steppers row: `−2.5 | display (numeric-lg + unit) | +2.5`. The step is the weight step setting for kg and 1 for reps.
- Keys in a 3 × 4 grid: 1–9, `.` (disabled for reps), 0 and backspace.
- The first key press replaces the value; later presses append. After a stepper press, the next key replaces again.
- `.btn-primary` label: **Next: reps**, then **Next set**, then **Done**.
- While the pad is open, pad the content by about 480 px so the row being edited can scroll above the sheet.

### Rest timer (`.rest-timer` / `.rest-pill`)
- A slim pill above the tab bar while a set's rest runs. It shows the timer icon (accent), "Rest", `1:24` (numeric-md) and "+15 s", with **Skip** at the right.
- The `accent-soft` progress fill shrinks with the remaining time.
- Tapping the pill adds 15 s.
- At 0 it shows "Rest over" for 3 s, then hides.

### Exercise ⋯ menu (`.sheet` + `.sheet-backdrop`)
- Handle, then the exercise name in title.
- `REST TIMER` label, then a `.seg` with 1:00 · 1:30 · 2:00 · 3:00.
- `.list` with Move up, Move down and Exercise settings. Move up is disabled (`ash`) on the first exercise and Move down on the last.
- A separate `.list` with **Remove exercise** (`.list-row.danger`). It removes immediately and shows the Undo toast.

### Undo toast (`.toast`)
- Messages: "Set removed", "Bench press removed", "Workout saved · 12 sets".
- **Undo** in accent text puts things back in the same place with the same values.
- It closes itself after 5 s.
- It sits 8 px above whatever is lowest: the tab bar, action bar, rest timer or number pad.

### Progress › Strength (`js/screen-progress.js`)
- `Progress` large-title, then a `.seg`: **Strength** | Cardio.
- Caption `ESTIMATED 1RM · BENCH PRESS`, then the hero `96.3` (numeric-xl) with `kg` (mute).
- `.badge.better` `▲ 6.2 kg since 16 Jun` (or `.badge.worse` with ▼).
- `.filter-row`: 3M · 6M · 1Y.
- **Chart** in a `.list` container, SVG:
  - `ink` 2 px line for estimated 1RM (Epley `w × (1 + r/30)`);
  - `mute` 2.3 px dots for the heaviest set;
  - `hairline` gridlines with `mute` labels on the right and months along the bottom;
  - the last point is a 4.5 px `ink` dot with a `surface` ring;
  - legend underneath.
- `RECORDS` `.list`: Heaviest set and Best estimated 1RM, each with its value (numeric-md) and date (footnote).
- `RECENT SESSIONS` `.list`: date, top set (mute), e1RM, and a ▲/▼ `.delta`.
- `ALL EXERCISES` `.list`: name and group, a 64 × 24 sparkline (13 weeks), and e1RM with its ▲/▼ change. Tapping a row selects that exercise and scrolls to the top. The selected row is on `surface-raised`.

### Progress › Cardio (`js/progress-cardio.js`)
- The same header and `.seg`, with **Cardio** selected.
- `THIS WEEK` `.list`: one row each for Run, Swim and Golf.
  - Each row has its type icon, a subhead (`8.2 km · 0:44:16`, or "None yet") and the count (numeric-md) on the right.
  - A count of 0 is shown in `ash`.
- `.filter-row`: Run · Swim.
- Caption `AVERAGE PACE · LAST 4 WEEKS`, then the hero `5:31` (numeric-xl) with its unit `/km` or `/100 m`.
- Change badge `▲ 0:09 faster than the 4 weeks before`:
  - `.badge.better` when faster, `.badge.worse` with ▼ when slower;
  - neutral (`surface-high` / `body`) when the same or when there isn't enough data.
- Bar chart in a `.list` container: kilometres (or metres) per week for 8 weeks, labelled by the Monday of each week.
  - The current week ("Now") is an `ink` bar; earlier weeks are `surface-high`; empty weeks are a 2 px `hairline` stub.
  - The value sits above each bar.
- `RUNS` / `SWIMS` table, with header `DATE · KM · /KM · HR` or `DATE · M · /100 · SWOLF`.
  - Each row: date and session type (or pool length), then the three numbers.
  - The HR of an Easy run over 150 is shown in `warn`.

### History (`js/screen-history.js`)
- `History` large-title, then a `.filter-row`: All · Gym · Run · Swim · Golf.
  - Active pill: `surface-high` with `ink` text. Inactive: `surface` with `mute`.
- Gym and cardio share one timeline, newest first, grouped by Monday-to-Sunday week.
  - Week heading row: caption (`THIS WEEK`, `LAST WEEK`, then `23–29 NOV`) on the left, and a footnote count (`3 sessions`) on the right.
  - Each week is one `.list`.
- Row (60 px):
  - a 36 px `surface-high` icon tile (barbell, run, swim or golf);
  - a headline title (`Push`, `Run · Easy`, `Swim`, `Golf · 18 holes`);
  - a one-line subhead:
    - Gym: `52 min · 14 sets · 5,960 kg`
    - Run: `8.2 km · 5:24 /km · 146 bpm`
    - Swim: `1,500 m · 2:09 /100 m · SWOLF 38`
    - Golf: `Walked · 4:05:00 · 12,840 steps`
  - on the right: the date (footnote), with an optional badge underneath:
    - `▲ 2 PR` better;
    - `⚠ HR` warn, for an Easy run over 150 bpm;
    - `⚠ Laps` warn, for a partial swim lap.
- **Swipe left** reveals an 88 px `danger` "Delete" action, with the trash icon and `on-accent` text.
  - Release past 40 px and the row stays open; release before that and it snaps back. The snap uses `transform` over 180 ms ease-out.
  - Tapping Delete removes the session immediately and shows the toast "Session removed · Undo".
  - Only one row is open at a time. Tapping anywhere else closes it.
- Under the last week, a footnote: "Swipe a session left to delete it."
- Empty filter: centred subhead "No golf sessions yet."

### Log cardio (`js/screen-cardio.js`): a tall sheet (`.sheet.tall`, top at 58 px, with backdrop)
- Header: **Cancel** (text button, left) and "Log cardio" (headline, centred). Below it, a `.seg` with icons: Run · Swim · Golf.
- The body scrolls. The footer is fixed: any warnings, then **Save** (`.btn-primary`, the only accent fill).
- Every row is a `<label>` row on `.list`: the label on the left and a right-aligned, borderless input (numeric-md, `ink`, `ash` placeholder) with its unit in `mute`.
- `WHEN`:
  - Date: "Fri 11 Dec", today by default;
  - Start time: `<input type=time>`, now by default;
  - **Duration** `h:mm:ss`. It is the only required field. Its helper line reads "Required", then shows the parsed `h:mm:ss`. If Save is tapped without it, the helper turns `warn`: "Add a duration to save".
- `RUN`:
  - Distance in km;
  - Session: a `.seg` with Easy · Tempo · Intervals · Long;
  - Pace (/km) and Speed (km/h), worked out for you and shown read-only in `body` labels;
  - footnote: "Pace and speed are worked out for you."
- `SWIM`:
  - Distance in m;
  - Pool: a `.seg` with 25 m · 50 m (remembered);
  - SWOLF;
  - Laps and Pace /100, worked out for you.
- `GOLF`: Holes `.seg` with 9 · 18; Got around `.seg` with Walked · Cart; Steps.
- `HOW IT FELT · OPTIONAL`: Average HR, Max HR, Calories, then Effort (RPE) as a row of 44 px round pills from 1 to 10. The row can scroll sideways.
- `NOTES`: a textarea on `surface`.
- **Warnings** (`.warn-note`, rounded) never block saving:
  - pace outside 2:30–12:00 /km;
  - HR outside 40–220;
  - a swim that isn't a whole number of laps.

### Cardio report (sheet with backdrop, shown after Save)
- Contents, top to bottom:
  - caption `RUN · EASY · FRI 11 DEC`;
  - title "Run saved";
  - the hero figure (numeric-xl): pace `/km` for a run, `/100 m` for a swim, the duration for golf.
- Then `AGAINST YOUR LAST RUN · THU 10 DEC`, and a `.list` with one row per metric:
  - label, with "Last time: 5:24 /km" underneath;
  - the value;
  - a coloured delta: `▲ 0:14 faster` (better) or `▼ 0:04 slower` (worse).
- Metrics compared:
  - Run: Pace, Distance, Average HR. Lower pace and lower HR are better.
  - Swim: Pace, Distance, SWOLF.
  - Golf: Steps, Average HR.
- Notes (`.warn-note`):
  - **Easy-run check**: an Easy run with average HR over 150 shows "This was harder than easy; slow down next time."
  - **Weekly flag**: a hard run (Tempo, Intervals or RPE ≥ 8) on the day before squats or hex bar deadlift.
- **Done** (`.btn-primary`).

### Body (`js/screen-body.js`)
- `Body` large-title, then caption `7-DAY AVERAGE`, then the hero `78.7` (numeric-xl) with `kg`.
- A neutral badge (`surface-high` / `body`): `▼ 0.3 kg vs last week`. Whether a change is good depends on the goal, so the advice row carries the colour.
- **±150 kcal rule** `.list` row. The goal is to lose 0.25–0.5 kg a week.
  - Inside the target: `✓ Keep calories as they are` in `better`.
  - Losing faster than 0.5 kg a week: `⚠ Add 150 kcal a day` in `warn`.
  - Losing slower than 0.25 kg a week, or gaining: `⚠ Cut 150 kcal a day` in `warn`.
  - The second line, in `body`, explains with the numbers.
- **Repeated reading**: if the last 3 readings are identical, a `.warn-note` row appears under the advice: "Same reading 3 days in a row (78.6 kg). Check the scale is on a hard, level floor."
- Once today is logged: a `.list` row "Today · Fri 11 Dec · tap to edit" with the value and a chevron. Tapping it reopens the pad.
- Chart in a `.list` container, 8 weeks: daily weigh-ins as `mute` dots and the 7-day average as an `ink` line. The scale steps by 0.5 kg.
- `RECENT` `.list`: the last 7 days, each with date, kg (numeric-md) and the change from the day before (`+0.2` / `−0.3` / `=`, in `mute`). Daily changes are noise, so they get no status colour.
- `.action-bar`: **Log weigh-in** (`.btn-primary`). It is hidden once today is logged.
- **Weigh-in pad**: the same NumberPad sheet.
  - Title "Morning weigh-in · Fri 11 Dec"; the close button reads **Cancel**.
  - Steppers ±0.1, and `.` is allowed.
  - The primary button is **Save**. Saving shows the toast "Weigh-in saved · 78.4 kg · Undo".
