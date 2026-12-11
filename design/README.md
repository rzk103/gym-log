# Gym Log: design handoff for Claude Code

## What's inside
| File | What it is |
|---|---|
| `DESIGN.md` | The design rules and a spec for each screen. Claude Code should treat this as the source of truth. |
| `tokens.css` | Every colour, font size, spacing, radius and size, as CSS variables. |
| `components.css` | Button, ListRow, SetTable, NumberPad, RestTimer, SegmentedFilter, StatusBadge, TabBar, Toast and Sheet, as plain CSS classes. |
| `gym-log-mockup.html` | A working prototype that runs on its own. Open it in a browser to see and try every state. |

## How to use it
1. Copy this folder into the root of your `gym-log` repo as `design/`.
2. Open Claude Code in the repo and paste this:

```
Read design/DESIGN.md, design/tokens.css and design/components.css.
Open design/gym-log-mockup.html to see the target look.

Restyle the app to match it:
- Replace the tokens at the top of css/app.css with design/tokens.css.
- Add the component classes from design/components.css. Move the existing markup in
  index.html and js/screen-*.js / js/sets-ui.js onto those classes.
- Screens, in order: Train home, Live workout (set table, number pad, rest timer),
  exercise ⋯ menu + Undo toast, History (filters, week groups, swipe to delete),
  Log cardio sheet + cardio report, Progress › Strength, Progress › Cardio,
  Body (weigh-in pad, ±150 kcal rule, repeated-reading warning).
- Change visuals only. Keep the data model, storage keys (gymlog.v1),
  export format and all behaviour exactly as they are.
- Icons: inline SVG line icons, 24px, 1.5px stroke. No web fonts, no CDN,
  so the app still works offline. Bump the sw.js cache version.
- Run npm test and the E2E checks. Update screenshots at 390 × 844.
```
