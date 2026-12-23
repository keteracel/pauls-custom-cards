# Paul's Schedule Card — Reference Spec

Reference spec for what `paul-schedule-card` (`src/cards/schedule-card/`) is supposed to do, so behavior isn't lost across sessions. This describes current, already-implemented behavior — not a plan.

## Purpose
A simple timetable editor for a heating schedule (or any on/off schedule) kept in ordinary helpers, so non-admin users (e.g. a wall display's login) can change it; HA's own schedule helper can only be edited by admins. Rows are day groups (e.g. weekdays, weekend), each with a fixed number of periods.

## Config Schema
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `rows` | list | yes | — | At least one |
| `rows[].name` | string | yes | — | Row label |
| `rows[].days` | list of `mon`…`sun` | no | none | Today's row gets the bright label and a "now" line |
| `rows[].periods` | list | yes, unless `sun` | — | At least one |
| `rows[].sun` | `day` or `night` | no | none | A read-only row from `sun.sun` instead of periods (none allowed) |
| `rows[].modes` | list of strings | no | none | With `mode`: the options this row shows for |
| `rows[].periods[].enabled` | entity ID | yes | — | Any on/off entity |
| `rows[].periods[].start` / `end` | entity ID | yes | — | Must be `input_datetime.*` (time only) |
| `rows[].periods[].temperature` | entity ID | no | — | `input_number.*` or `number.*` |
| `title` | string | no | none | Heading inside the card |
| `mode` | entity ID | no | none | `input_select.*` or `select.*`: the kind of schedule |
| `mode_picker` | `cog` \| `select` | no | `cog` | How the mode is picked |
| `mode_name` | string | no | `Schedule` | The drop-down's label |
| `step_minutes` | integer | no | 15 | Must divide 60 |
| `color` | CSS colour | no | `var(--state-climate-heat-color, #ff8100)` | Set as `--schedule-color` |

No visual editor (YAML only); `getStubConfig` returns a two-row example.

## Rendering Behavior
- Grid of three columns: row label, timeline, 40px round **+** button. An axis above the timelines labels 00, 06, 12, 18, 24; faint ticks at 6, 12 and 18.
- Timeline: 40px tall, rounded, faint background. Each enabled period with valid times is a `button.block` positioned by start/end (% of the day), 75% of the colour (full colour with a 2px outline when selected), with `aria-label` "Row, HH:MM to HH:MM, T unit". It shows "T°" only if that fits at about 6px a character plus 4px, using the timeline width from a `ResizeObserver` (300px assumed before the first measurement).
- A row whose `days` include today shows its label in the primary text colour and a 2px "now" line, moved every minute.
- Editor: a native modal `<dialog class="popup">` (`showModal()`, so it's in the top layer above the whole page and the card's height never changes), `min(380px, 100vw − 32px)` wide, card background, a border and 8% tint in the colour, 55% black backdrop. Inside: heading "Row · HH:MM–HH:MM" with a close button; a 24px read-only preview of the row's timeline with the period outlined; steppers (label, 44px − button, value, 44px + button) for Start, End and (if configured) Temperature; a red **Delete period** button.
- With `mode`: only rows without `modes`, or whose `modes` include the mode's state, render (none if it's unavailable, then a "Schedule unavailable" track). A 32px `button.cog` (`mdi:cog`, secondary text colour) sits in the axis row's third column with −9px vertical margins, so the axis row stays short. Without `mode` that cell is empty and every row renders.
- Sun row: label as usual (today-highlighted unless `days` excludes today), a timeline of read-only `span.block.sun` blocks from `sun.sun`'s `next_dawn`/`next_dusk` as local time of day: `day` one block dawn→dusk labelled "HH:MM–HH:MM"; `night` two, 00:00→dawn "to HH:MM" and dusk→24:00 "from HH:MM" (labels only where they fit). No **+** (an empty cell). Without the times: "Dawn and dusk unavailable".
- `mode_picker: select`: no ⚙ (the axis row's third cell is empty); above the grid, a row with `mode_name` (secondary text) and a native `<select>` (40px, at most 280px wide, 10px radius, a 12% tint, bold, an `mdi:menu-down` over its right end) listing the mode's `options` with the current one selected ("Unavailable", disabled, when there's no current one). Choosing one calls `select_option`.
- Chooser: the same `<dialog class="popup">`, heading "Schedule" with ✕, then a radio group of 48px option buttons (the mode entity's `options`), the current one with the colour's border, a 15% tint and a check.
- `getGridOptions`: 12 columns (min 6), rows `auto`; `getCardSize` 2 + the number of rows shown.

## Times (`schedule-model.ts`)
- `parseTime`: "HH:MM[:SS]" → minutes; for an end, 23:59 or later is 1440 (midnight). `formatTime`: 1440 → "24:00". `toEntityTime`: 1440 → "23:59:00".
- `stepStart` / `stepEnd`: snap `value ± step` to the step grid, then clamp: the start between the previous enabled period's end (or 00:00) and `end − step`; the end between `start + step` and the next enabled period's start (or 24:00). So periods never overlap or cross midnight.
- `freeSlot`: gaps between enabled periods of at least two steps; the first that can start at or after the last period's end, else the first; an hour long (less if the gap is shorter), starting at the last end (or 07:00 with none). null when there's no room.

## Interaction
- Tapping a block opens its editor pop-up. ✕, Escape (the dialog's `close`), or a tap on the backdrop (a click whose target is the dialog itself) closes it; taps inside don't. The dialog opens and closes in `updated()` to follow `_selected`.
- −/+ on Start/End call `input_datetime.set_datetime` with `time`; on Temperature, `<domain>.set_value` stepping by the entity's `step` (default 0.5) within its `min`/`max`. Each press saves straight away.
- Sent values are shown at once and used as the base for the next press until HA reports them (or 5s pass); a rejected call drops them.
- The ⚙ opens the chooser; an option calls `<domain>.select_option` with `option` (shown at once, as other sent values) and closes it. ✕, Escape and the backdrop close it too.
- **+** (disabled when the row has no unused period or no room): sets the first unused period's start/end to `freeSlot`, turns its `enabled` on (`homeassistant.turn_on`), and opens its pop-up. **Delete period** turns `enabled` off and closes the pop-up.

## Validation (`setConfig()`)
- `rows` a non-empty list; each row a `name` and non-empty `periods`, or `sun` (`day`/`night`) and no `periods`; `days` only `mon`…`sun`; `modes` a list of strings.
- `mode`, when given, `input_select.*` or `select.*`; `mode_picker` `cog` or `select`.
- `enabled`, `start`, `end` must be entity IDs; `start`/`end` must be `input_datetime.*`; `temperature`, when given, `input_number.*` or `number.*`.
- `step_minutes`, when given, a positive integer dividing 60.

## Source files
- `src/cards/schedule-card/schedule-card.ts` (card)
- `src/cards/schedule-card/schedule-model.ts` (time logic)
- `src/cards/schedule-card/types.ts`
