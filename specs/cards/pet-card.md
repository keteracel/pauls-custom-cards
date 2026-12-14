# Paul's Pet Card and Treatment Card — Reference Spec

Reference spec for what `paul-pet-card` (`src/cards/pet-card/`) and `paul-treatment-card` (`src/cards/treatment-card/`) are supposed to do, so behavior isn't lost across sessions. This describes current, already-implemented behavior — not a plan.

## Purpose
Record who did a household job and when: a pet's daily feeds (AM/PM), and repeating jobs such as flea and worming treatments. Records live in `input_text` helpers, so non-admin users (e.g. the wall display's login) can write them, and their history is a log.

## Records (`src/care-record.ts`)
- Helper state is JSON: `{"by":"Paul Loy","at":"<ISO UTC>","prev":{"by":…,"at":…}}`. Anything else (empty, `unknown`, bad JSON, bad date) is no record.
- Recording (`done`): the new record, with the current one (without its own `prev`) as `prev`. Undo (`undone`): the `prev` record, or empty if none. Only one level is kept, so values stay well under 255 characters.
- `whoAmI`: the `person.*` whose `user_id` is `hass.user.id`, its `friendly_name`; else `hass.user.name`; else "Someone". Buttons show the first word of it.
- Times are compared in the browser's local time. `dueDate`: the day last done, plus `every_months` months (day clamped to the target month's last day) or `every_days` days. `daysUntil` counts whole local days.
- The same rules are in `ha-dashboards`' `shared/ha/pets.yaml` (reminders); keep them in step.

## Shared behavior (`src/care-base.ts`)
- Writes call `input_text.set_value`. A sent value is shown at once until HA reports it (or 5 s pass); a rejected call drops it.
- A helper that's missing or `unavailable` can't be tapped.
- Re-renders every minute (late/due/midnight).
- Details are a native modal `<dialog class="popup">` (`showModal()`), `min(360px, 100vw − 32px)` wide: heading with ✕, a `<dl class="facts">`, and `.actions` buttons. ✕, Escape or a tap on the backdrop closes it.
- Colours (on `:host`, white text ≥ 5.5:1): done `#0e7215`, late/soon `#8f5a00`, due `#a3192d`.

## Pet Card
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `name` | string | yes | — | Header |
| `icon` | icon | no | `mdi:paw` | |
| `feeds` | list | yes | — | Non-empty; each `name`, `entity` (`input_text.*`), optional `late_after` ("HH:MM") |

- Header: icon + name. Feeds: one `button.feed` each, in equal columns, min 72px tall, three lines: icon + feed name; who; time.
- States: **done** (recorded today: green, first name, HH:MM), **late** (not today and now ≥ `late_after`: amber, "Not fed", "due HH:MM"), **waiting** ("Not fed", "by HH:MM" or blank), **unavailable** (disabled, "Unavailable"/"Not found").
- Tap a not-done feed: record it straight away (no pop-up). Tap a done feed: pop-up "Pet · Feed" with Fed by (full name), At ("Today 07:32"), and **Undo: not fed** (restores `prev`, closes).
- `getGridOptions`: 6 columns (min 4), rows `auto`.

## Treatment Card
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `treatments` | list | yes | — | Each `name`, `entity` (`input_text.*`), exactly one of `every_months` / `every_days` (whole number > 0), optional `icon` (`mdi:medication`) |
| `title` | string | no | none | |
| `due_soon_days` | integer ≥ 0 | no | 3 | |

- One `button.row` per treatment: icon circle, name, last line ("Paul · 24 Nov", or "Every 6 months" if never), and a chip: "Due in N days" / "Due tomorrow" (**ok**, or **soon** within `due_soon_days`), "Due today" / "N days overdue" (**due**), "Not recorded" (**due**).
- Under 340px wide (container query) the chip moves under the name.
- Tap a row: pop-up with Last given ("10 Nov 08:15, Frances Loy" or "Not recorded yet"), How often, Next due ("10 Dec (4 days overdue)"), **Given now** (records, closes) and, if there's a record, **Undo last** (restores `prev`, closes).
- `getGridOptions`: 12 columns (min 6), rows `auto`.

## Source files
- `src/care-record.ts`, `src/care-base.ts`
- `src/cards/pet-card/pet-card.ts`, `types.ts`
- `src/cards/treatment-card/treatment-card.ts`, `types.ts`
