# paul-control-card

## Purpose
One device on one card (a switched socket, a car charger, floor heating): what it's doing and the everyday controls (switch, override and Resume schedule, boost), with its settings (⚙) and details (i) in pop-ups made by `paul-popup-card`.

## Config Schema
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `name` | string | yes | — | |
| `icon` | string | no | `mdi:heating-coil` (heating) or `mdi:power-socket-uk` | |
| `color` | CSS colour | no | `--state-climate-heat-color` (heating) or `--state-switch-on-color` | Set as `--control-color` |
| `layout` | `large` \| `compact` | no | `large` | |
| `entity` | entity ID | one of `entity`, `temperature`, `boost` | — | Switched by the big switch |
| `status` | entity ID | no | — | Its state is the status text |
| `schedule` | entity ID | no | — | On = Schedule badge, off = Manual |
| `scheduled` | entity ID | no | — | On while the schedule wants `entity` on |
| `readings` | list of `{ entity, name?, icon? }` | no | — | |
| `device_status` | `{ entity, good?, warn?, bad? }` | no | — | A coloured pill |
| `temperature`, `target`, `active` | entity IDs | no | — | Heating |
| `boost` | timer entity ID | no | — | Heating |
| `boost_target` | input_number entity ID | no | — | Heating |
| `boost_name` | string | no | `Boost 1 h` | |
| `settings`, `details` | `{ title?, sections? \| cards?, max_columns? }` | no | — | Pop-up contents |

It's heating when `temperature` or `boost` is given, otherwise a switch. No visual editor; `getStubConfig` returns a socket.

## Rendering Behavior
- `ha-card` filling its cell, with an inner flex column (12px padding, 10px gaps; compact 10/12px, 8px), so the layout doesn't depend on `ha-card`'s own display. `getGridOptions`: 12 columns (min 6), 3 rows large, 2 compact.
- Header: a 40px round icon, grey (15% secondary tint), or `--control-color` on a 22% tint while on (switch: `entity` on; heating: `active` on or boosting). The name (1rem, 600, ellipsised). Under it a mode badge, if `schedule` is given (Schedule: `mdi:calendar-clock`, info colour on a 20% tint; Manual: `mdi:hand-back-right`, grey), then the status text (`status`'s state, else On/Off for a switch), left out when it equals the badge. Then 40px round (i) (`mdi:information-outline`, "Details") and ⚙ (`mdi:cog`, "Settings") buttons, each only with its pop-up.
- Values: numbers rounded to 0.1 (heating to 1 decimal) with the unit (no space before °); `W` of 1000 or more as `x.x kW`; unavailable/unknown as —.
- Switch, large: a row with the first reading big (2.1rem, 600) and the device status pill beside it, its name (default Power) under it in small capitals, then ` · name value` for each other reading; the 104×48 pill switch (knob left and "Off" when off; `--control-color`, knob right and "On" in white when on) at the right. While overriding, under it an amber strip (14% warning tint, `mdi:hand-back-right`, "Overriding the schedule") with a **Resume schedule** button.
- Switch, compact: the 84×40 switch on the second row, indented 52px, after chips (icon, value, nowrap) for the first two readings, fewer when the status pill or Resume needs the room (1 with either, none with both), the pill, then a spacer and **Resume** (amber) while overriding.
- Overriding: `schedule` on, `scheduled` known, and the switch (as shown) differing from `scheduled`.
- Heating, large: the room temperature big, "Room · target **x**" under it, then the boost row. Compact: just the boost row (indented 52px); the status reads "room ↑ target°" (plus " · Boost" while boosting) while on, else "room · status".
- Boost row: a 48px button (40 compact) filling the width, a 16% tint of `--control-color` with the rocket and `boost_name`; while the timer is `active`, solid with white text, `mdi:close` and "Boosting" plus the time left from `finishes_at` ("42 min left", "1 h left", "1 h 5 min left"; compact "42 min"), from `Date.now()`, re-rendered every 30s. Beside it a stepper: − , the boost target (1 decimal, unit small), +.
- Device status pill: 8px dot and the text; green (`--success-color`) for `good`, amber (`--warning-color`, text too) for `warn`, red (`--error-color`, text too) for `bad` (default `unavailable`, `unknown`, `Faulted`, `Unavailable`), grey otherwise. Text: "Offline" for unavailable, "Unknown" for unknown, else the state with a space between a lowercase and a capital letter ("SuspendedEV" → "Suspended EV"); `title` the raw state.

## Interaction
- Switch: `<domain>.turn_on`/`turn_off` on `entity`; the new state shows at once and is kept for 4s or until HA reports it.
- Resume schedule: `turn_on` or `turn_off` on `entity` to match `scheduled`, shown at once likewise.
- Boost: `timer.start`, or `timer.cancel` while active. −/+: `input_number.set_value` to the current value ± its `step` (default 0.5), rounded to the step, within `min`/`max`; the new value shows for 4s so quick presses add up.
- ⚙ and (i): `open()` on a `paul-popup-card` child made with `show_row: false`, title `settings.title` or "Name · Settings" / "Name · Details", and the pop-up's sections or cards. The children get `hass` on every update.

## Validation (`setConfig()`)
- `name` a non-empty string; one of `entity`, `temperature`, `boost`; `layout` `large` or `compact`.

## Source files
- `src/cards/control-card/control-card.ts`
- `src/cards/control-card/types.ts`
