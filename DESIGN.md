# Design rules

The design spec now lives in **[design/DESIGN.md](design/DESIGN.md)**, with its tokens (`design/tokens.css`), component classes (`design/components.css`) and the clickable mockup (`design/gym-log-mockup.html`). The app's own stylesheet, `css/app.css`, uses the same tokens and class names. Screenshots of the app at 390 × 844 are in `design/screenshots/`.

## In short

- **Dark only.** Canvas `#07080A`, surfaces `#101113` / `#18191B` / `#222326`, hairlines `#2A2C2E`.
- **Text**: ink `#F4F4F6`, body `#CDCDCD`, mute `#9C9C9D`, ash `#6A6B6C` (placeholders and disabled only).
- **One accent fill per screen**, orange `#FF7A1A`: the main action (Start workout, Finish, Save, Log weigh-in). The only other orange is the tick on a done set, the active tab and the rest timer.
- **Status colours**, used for nothing else and always with ▲ ▼ ⚠ or a word: better `#59D499`, worse / delete `#FF5C72`, warning `#FFC533`.
- **Grouped lists** (`.list`) on `surface`, radius 10, hairline dividers. No shadows, gradients or cards, with two exceptions: the **Next up** card on Train and the **Active program** card on Programs.
- **Sticky workout bar**: during a workout the date, timer and sets done / total stay pinned at the top (canvas background, a 2 px progress line in the accent like the rest timer; the only orange on that bar).
- **Charts** never use the accent: the main series is an `ink` line, the secondary one `mute` dots; hairline grid, scale on the right.
- **Icons**: inline SVG line icons (Phosphor Regular, MIT), 24 px, in `js/icons.js`. No web fonts and no CDN, so the app works offline.
- **Bottom stack**: the action bar sits above the rest timer, which sits above the tab bar. The number pad has no backdrop so the row being edited stays visible.

## Where the app differs from the mockup

The handoff said to change visuals only, so a few things keep the app's existing behaviour:

- **Swipe to delete** deletes straight away with an Undo toast (the mockup's swipe reveals a Delete button first).
- **Body's ±150 kcal rule** keeps the app's rule (weekly average up or down more than 0.2 kg two weeks running), coloured as the mockup shows.
- **Progress › Cardio** also keeps a Golf filter and a pace trend chart, and **Progress** keeps the exercise picker (tap the caption above the big number) as well as the All exercises list.
- **Log cardio** fields still open the number pad when tapped.
- **The cardio report** opens as a sheet after saving a new activity, as in the mockup. It is still a full page when opened from History.
