# Paul's Camera Rotator Card — Reference Spec

Reference spec for what `paul-camera-rotator-card` (`src/cards/camera-rotator-card/`) is supposed to do, so behavior isn't lost across sessions. This describes current, already-implemented behavior — not a plan.

## Purpose
One card that cycles through several cameras, e.g. for a wall display, so a home's cameras fit in the space of one picture.

## Config Schema
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `entities` | (string \| `{ entity, name? }`)[] | yes | — | Non-empty; every entity must start with `camera.` |
| `interval` | number | no | `10` | Seconds per camera, ≥ 3 |
| `camera_view` | `auto` \| `live` | no | `auto` | Passed to HA's picture-entity card |
| `aspect_ratio` | string | no | `16:9` | `W:H` (also `WxH`, `W/H`) |
| `show_name` | boolean | no | `true` | |

## Editor (`camera-rotator-card-editor.ts`)
`ha-form`: `entities` (entity selector, `camera` domain, multiple), then a grid of `interval` (number box, s), `camera_view` (dropdown: Snapshots / Live), `aspect_ratio` (text), `show_name` (toggle). Names given in YAML (`{ entity, name }`) are kept for cameras still in the list. Empty `interval` / `aspect_ratio` are removed. A hint says to rename cameras in the code editor.

## Rendering Behavior
- A `.stage` box with the configured aspect ratio, rounded like a card, clipping its layers. `getGridOptions`: 12 columns (min 6), rows `auto`; `getCardSize` 5.
- Each camera is a layer absolutely filling the stage. In HA it's HA's `picture-entity` card (via `window.loadCardHelpers().createCardElement`) with `camera_view`, `aspect_ratio`, `show_name`, `show_state: false` and `tap_action: more-info`, so HA handles camera tokens, snapshot refresh and streams. Without `loadCardHelpers` (the testbed) it's an `<img>` of the entity's `entity_picture` with the name along the bottom, and a click fires `hass-more-info`.
- Changing camera: the new layer is added transparent, fades in (400ms) after 700ms so its picture has loaded, and older layers are removed when the fade ends. The first camera appears at once. A newer change while one is being created wins (token check).
- Dots (only with 2+ cameras): top-right pill, 8px dots in 24×28px buttons, current one white and larger, unavailable ones dimmed and disabled. `role="tablist"` / `tab`, `aria-label` and `title` = camera name. Clicking one shows that camera and restarts the timer.
- No camera available: an `ha-card` with `mdi:cctv-off` and "Cameras unavailable"; no dots.

## Rotation
- `nextIndex(available, from, step)` (exported): next available index after `from` in direction `step`, wrapping; `from` itself as a last resort; -1 if none.
- A `setTimeout` of `interval` seconds steps forward, rescheduled after every change. It only runs while the card is connected, at least partly on screen (`IntersectionObserver`), the document isn't hidden (`visibilitychange`), and at least two cameras are available.
- On every `hass` update the layers get the new `hass`; if no camera is shown, or the one shown is now unavailable (missing or state `unavailable`), it moves to the next available one.
- `step(1 | -1)` (public) steps manually and restarts the timer. `index` (public) is the camera on screen, -1 for none.
- `setConfig` clears the layers and starts again from the first available camera.

## Validation (`setConfig()`)
- `entities`: non-empty list; each a `camera.*` string or an object whose `entity` is one.
- `interval` a number ≥ 3; `camera_view` `auto` or `live`; `aspect_ratio` like `16:9`.

## Source files
- `src/cards/camera-rotator-card/camera-rotator-card.ts` (card; exports `nextIndex`, `isAvailable`, `normaliseEntities`, `DEFAULT_INTERVAL`, `MIN_INTERVAL`)
- `src/cards/camera-rotator-card/camera-rotator-card-editor.ts`
- `src/cards/camera-rotator-card/types.ts`
