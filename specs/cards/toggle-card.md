# Paul's Toggle Card — Reference Spec

Reference spec for what `paul-toggle-card` (`src/cards/toggle-card/`) is supposed to do, so behavior isn't lost across sessions. This describes current, already-implemented behavior — not a plan.

## Purpose
A switch for a choice between two modes, where "off" is a real state rather than nothing (e.g. heating vs cooling valves). Both states get their own label, colour and icon, so the switch's colour says which mode is on.

## Config Schema
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `entity` | string | yes | — | Must look like an entity ID (`domain.object_id`) |
| `name` | string | no | friendly name, else the entity ID | |
| `icon` | string | no | entity's `icon` attribute, else `mdi:toggle-switch-variant` | Used when the state has no `icon` |
| `off` | `{ label?, color?, icon? }` | no | label `Off`, colour `var(--switch-unchecked-track-color, #8a8f98)` | Must be a map |
| `on` | `{ label?, color?, icon? }` | no | label `On`, colour `var(--switch-checked-color, var(--primary-color, #03a9f4))` | Must be a map |

## Editor (`toggle-card-editor.ts`)
`ha-form`: `entity` (entity selector: input_boolean, switch, light, fan), a grid of `name` + `icon`, then a grid per state of label (text), colour (text) and icon (icon selector). Flattened as `off_label` etc. in the form; empty values are dropped and a state with nothing set is omitted. A hint explains colours and taps.

## Rendering Behavior
- `ha-card` with one row: a 36px round icon (25% tint of the state colour, icon in the colour), name (primary text, 0.95rem) over the state label (0.8rem, state colour mixed 55% with the text colour for contrast), and the switch. `getGridOptions`: 6 columns (min 4), 1 row; `getCardSize` 1.
- `viewOf(state)` (exported): `on`, `off`, or `unavailable` for anything else, including a missing entity.
- The state's colour is set as `--toggle-color` on the card and used by the icon, label and switch track (200ms transitions).
- Switch: a `button` with `role="switch"`, `aria-checked`, `aria-label` "name: label", 56×32px pill in the state colour, 26px white knob with a shadow, left for off and right for on. An invisible `::before` extends the touch target by 12px vertically and 10px horizontally. Focus ring in the primary colour.
- Unavailable/missing: grey (`--disabled-text-color`), label "Unavailable" (or "Not found" with no entity), switch disabled at 50% opacity.

## Interaction
- Clicking the switch calls `homeassistant.turn_on` / `turn_off` for the entity (the opposite of what's shown) and stops propagation. The target state is shown at once (`_pending`) until `hass` reports it or 5s pass; a rejected service call clears it.
- Clicking elsewhere on the row fires `hass-more-info` for the entity.
- A disabled (unavailable) switch does nothing.

## Validation (`setConfig()`)
- `entity` must match `^[a-z_]+\.[a-z0-9_]+$`.
- `on` / `off`, when given, must be maps (not strings or lists).

## Source files
- `src/cards/toggle-card/toggle-card.ts` (card; exports `viewOf`, `DEFAULT_OFF`, `DEFAULT_ON`)
- `src/cards/toggle-card/toggle-card-editor.ts`
- `src/cards/toggle-card/types.ts`
