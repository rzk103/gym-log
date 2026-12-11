# Design rules

Gym Log is a tool you use between sets, one-handed and tired. Every screen must read at a glance and every tap target must be easy to hit. These rules apply to every new screen, cardio included. The tokens live at the top of `css/app.css`.

## Look

- **Dark only.** Background `#0B0B0C`; surfaces `#151517` (sheets, inputs), `#1C1C1F` (buttons, cells) and `#26262A` (pressed, keys); dividers `#1F1F22`.
- **Text**: `#F2F2F3`, secondary `#A1A1A6`, faint `#636368`.
- **One accent, orange `#FF6A1A`**, used for:
  - the primary action on a screen (one per screen);
  - the active tab;
  - PRs and "progress" highlights;
  - the current week in a bar list;
  - chart lines.

  Never use it for decoration.
- **Meaning colours**, used for nothing else:
  - green `#32D74B` = better than last time (▲ or ▼, whichever is the good direction for that measure);
  - red `#FF453A` = worse than last time, or a destructive action (*Delete*);
  - amber `#FFB020` = needs your attention (lines to fix, warnings, the easy-run check, the hard-run-before-legs flag). It always comes with an icon or a text label, never colour alone.
- **No** gradients, glass or blur effects, drop shadows, cards, emoji or illustrations.

## Layout

- **Lists and 1px dividers, not cards.** A row is a label on the left and a value on the right (`.li`, `.kv`, `.fr`, `.field-row`).
- **8-pt spacing** (`--s1` 4 … `--s5` 32). Screen padding is 16px.
- **Section titles**: 13px, uppercase, secondary colour, with an optional right-hand note (`.section-title`).
- **Header**: large left-aligned title, one line of secondary text under it, and a "‹ Back" link above it when the screen has a parent.

## Type

- System font stack (SF Pro on iPhone).
- Sizes:
  - 28–32 for screen titles and big numbers;
  - 17 for body text and row values;
  - 13 for secondary text and labels.
- **Tabular numerals everywhere** (`font-variant-numeric: tabular-nums`) so columns of numbers line up.
- Units are smaller and secondary: **5.02** km, **4:59** /km.
- Dates: "Thu 10 Dec" (en-GB, short), never a locale-dependent 12/10/2026. Times: 24-hour "18:30". Durations: "25:10" or "1:02:05".

## Interaction

- **Tap targets ≥ 44×44** (keys, ticks and set cells are 48).
- **Numbers are typed on the in-app number pad**, never the phone keyboard. It has steppers (±2.5 kg, ±1 rep, ±10 s …) and modes for numbers, durations (hh:mm:ss, typed from the right) and clock times. For bodyweight +kg it adds a **±** key (negative = assisted); the sign of the suggestion is kept while typing and shown ("−15", "Assisted 15 kg").
- **Choices** use segmented controls (`.seg`) for 2–4 exclusive options and chips (`.chip`) for longer lists.
- **Delete without confirmation:**
  - the trash button (grey, red when pressed) or a swipe left;
  - then an *Undo* toast for 5 s that restores the exact item in its exact place.

  Only "Erase all data" and "Import" (which replaces data) ask first.
- **Warn, don't block.** Unlikely values (pace, heart rate, partial laps) show an amber note and still save. A save is blocked only when a required field is missing (duration for cardio; reps for a set with a weight).
- **Bodyweight and timed sets** keep the same table: *+kg* shows "BW" when empty and "−20 / assisted" when negative; timed rows swap *Reps* for *Time* and add a ▶ / ■ stopwatch button (orange while running, the time cell gets an orange outline).
- **Toggles** in settings rows are native checkboxes in the accent colour; volume is a native range slider.
- **Bottom sheets** for anything short-lived: number pad, exercise menu, log cardio. They have a grab bar and a title. Their primary button sits at the bottom, where the thumb is.
- **Icons**: thin line icons (Lucide style, 1.75 stroke), 18–24px, in the text colour. Activity types: dumbbell = gym, footprints = run, waves = swim, flag = golf.

## Charts

- One 2px orange line with 8px dots, a recessive grid and axis labels in faint text. The latest point is labelled.
- Pace and SWOLF are plotted with **faster / lower at the top**, and the chart says so ("faster is higher").
- Reps charts use whole-number ticks; hold charts use m:ss ticks.
- Bars (`.bar-row`): grey track, orange for the current period.
