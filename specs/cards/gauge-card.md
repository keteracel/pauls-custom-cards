# Paul's Gauge Card — Reference Spec

Reference spec for what `paul-gauge-card` (`src/cards/gauge-card/`) is supposed to do, so behavior isn't lost across sessions. This describes current, already-implemented behavior — not a plan.

## Purpose
Displays a single numeric sensor value with a full-bleed background card whose color dynamically changes based on configurable value ranges ("levels"). Used for at-a-glance temperature/humidity/etc. monitoring with visual thresholds. Renders as a centered vertical stack: icon → large value → optional name, all on a colored background.

## Config Schema
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `entity` | string | yes | — | Sensor entity ID |
| `name` | string | no | entity friendly name | Override display name |
| `unit` | string | no | entity's `unit_of_measurement` | Override unit suffix |
| `decimals` | number | no | `2` | Decimal places shown; always padded, e.g. 21.50 |
| `invert` | boolean | no | `false` | Flip the value's sign (-1 → 1, 1 → -1). Applied before display, level matching and gradient colour, so `levels` are written for the inverted value. `-0` shows as `0`. |
| `clamp_negative` | boolean | no | `false` | Show values below zero as `0`, after `invert`. Level matching and gradient colour use the clamped `0`. |
| `show_name` | boolean | no | `true` | Show name below value |
| `show_unit` | boolean | no | `true` | Show the unit |
| `unit_position` | `'after' \| 'before'` | no | `'after'` | Unit after the value (`21.50 °C`, with a small gap) or before it (`£2.35`). Before the value, a leading minus stays in front of the unit (`-£1.20`). Applies to non-numeric states too |
| `color_mode` | `'distinct' \| 'gradient'` | no | `'distinct'` | distinct = flat color per level; gradient = interpolate between consecutive level colors based on value position |
| `tap_action` | `ActionConfig` | no | `{ action: 'more-info' }` | HA-standard action config. Default opens the entity's more-info dialog (with history graph). `{ action: 'none' }` makes the card a passive, non-clickable display. Also supports `navigate`, `url`, etc. |
| `scale` | number \| entity ID | no | — | When set, every level's `min`/`max` is a percentage of the scale (`50` with scale `6` → `3`). An entity ID uses that entity's state, so one `input_number` helper can drive many gauges |
| `levels` | `GaugeLevelConfig[]` | yes, ≥1 | — | See below |

`GaugeLevelConfig`:
| Field | Type | Required | Notes |
|---|---|---|---|
| `min` | number | yes | Lower bound, inclusive |
| `max` | number | yes | Upper bound, exclusive |
| `icon` | string | yes | MDI icon name |
| `color` | string | yes | Any CSS color in distinct mode. Gradient mode needs a mixable color: `#RGB`, `#RRGGBB`, `rgb()`, or a theme variable such as `var(--success-color, #4caf50)` that resolves to one of those |
| `label` | string | no | Not currently rendered anywhere |

## Editor (`gauge-card-editor.ts`)
Exposes via `ha-form`: entity selector, name text input, color_mode dropdown, show_name/show_unit toggles, a unit_position dropdown, a Scale section (entity picker for `input_number`/`number`/`sensor`, or a fixed number; the entity wins if both are set; both empty removes `scale`), a `tap_action` picker (HA `ui_action` selector, default more-info), plus a per-level editor (min/max/icon/color/label with add/remove). Nothing requires hand-editing YAML for normal use — this card's editor is comprehensive, unlike Flow Card's.

## Rendering Behavior
- Levels sorted ascending by `min` once at `setConfig()` and cached.
- **Scale**: with `scale` set, each render multiplies the cached levels' `min`/`max` by `scale / 100` (order is preserved because the scale is > 0). An entity scale whose state is missing, non-numeric or ≤ 0 gives no levels: the value still shows, with the default card background and the help icon, like a non-numeric state. `shouldUpdate` also re-renders when the scale entity changes.
- Value lookup: level where `value >= min && value < max`; if the value falls in a gap between levels, returns the level with the highest `max` below the value (avoids unintuitive jumps to the wrong level).
- Color: `distinct` → level's static color. `gradient` → RGB-interpolate between current level's color and the next level's color, normalized by `(value - min) / (max - min)`. `var(--name, fallback)` colors are resolved against the card's computed style at render time, so gradients follow the active HA theme.
- Stub config (`getStubConfig`) uses theme colors: `var(--info-color)`, `var(--success-color)`, `var(--error-color)`, each with its old hex as fallback.
- Numeric values are formatted with metric suffix notation: `k`/`M`/`B`/`T` at 1e3/1e6/1e9/1e12, using the largest tier whose threshold is ≤ the absolute value. If rounding the scaled value to `decimals` places pushes it up to the next tier (e.g. 999999.999 → "1000.00k"), the value is promoted to the next larger tier and reformatted. Sign is preserved (e.g. "-45.60k"), except that a negative value that rounds to zero shows without it (`-0.001` → "0.00"). Level matching and color computation always use the raw, unformatted value.
- States are parsed with `Number()` and must be finite to be formatted — partially-numeric states (timestamps, "45 W") and `Infinity` display raw and get no level color, rather than a misleading scaled number.
- Missing/non-numeric entity state → shows a help icon with "Entity not found" (this error card is never clickable).
- Skips re-render if the watched entity's state hasn't changed (perf).
- **Tap**: unless `tap_action.action === 'none'`, the `ha-card` gets `role="button"`, `tabindex="0"`, a pointer cursor, and a focus-visible outline; click and Enter/Space (Space's default scroll prevented) call `handleAction(this, hass, config, 'tap')` from `custom-card-helpers`, which dispatches the standard HA action (more-info fires `hass-more-info` for `entity`).
- **Sections dashboards** (`getGridOptions`): 6 columns × 3 rows by default; minimum 4 columns × 3 rows. The card fills its cell (`height: 100%`), so the level colour covers the whole tile. Below 150px wide (a container query on `ha-card`), the padding, icon and text shrink so values like `15.60 °C` still fit at 4 columns.

## Validation (`setConfig()`)
- `entity` required; `levels` must have ≥1 entry; every level's `min`/`max` must be finite numbers with `min < max`.
- `invert` and `clamp_negative`, when set, must be booleans.
- `unit_position`, when set, must be `'before'` or `'after'`.
- `scale`, when set, must be a finite number above 0 or a string containing a `.` (an entity ID).
- Levels may be negative or span zero. The editor passes a level with `min >= max` straight through (no silent revert), so `setConfig` shows the error until the other bound is changed.
- `decimals`, when set, must be an integer 0–100 (`toFixed`'s limit); `null`/`undefined` (e.g. a cleared editor field) falls back to the default of 2.
- `tap_action`, when set, must be an object with a string `action`; unset falls back to `{ action: 'more-info' }`.
- In gradient mode, a color that can't be parsed (after resolving `var(--…)`) falls back to the level's flat color with a console warning.

## Source files
- `src/cards/gauge-card/gauge-card.ts`
- `src/cards/gauge-card/gauge-card-editor.ts`
- `src/cards/gauge-card/types.ts`

## Presets
Copy-paste `levels` configs for common sensor types live in [`gauge-presets.md`](./gauge-presets.md) (docs-only — no shipped module or editor dropdown).
