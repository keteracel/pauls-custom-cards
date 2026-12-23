# Paul's Pop-up Card — Reference Spec

Reference spec for what `paul-popup-card` (`src/cards/popup-card/`) is supposed to do, so behavior isn't lost across sessions. This describes current, already-implemented behavior — not a plan.

## Purpose
A row that opens a pop-up holding any other cards, e.g. all the readings and graphs behind a simple card. Home Assistant has no built-in pop-up for arbitrary cards (browser_mod and Bubble Card add one), and this needs no integration, so it works for non-admin users such as a wall display's login.

## Config Schema
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `name` | string | yes | — | The row's label |
| `icon` | string | no | `mdi:information-outline` | |
| `color` | CSS colour | no | `--primary-color` | Set as `--popup-color` on the icon |
| `title` | string | no | `name` | The pop-up's heading and `aria-label` |
| `sections` | list of `{ cards }` | one of these | — | Each section's `cards` a non-empty list of card configs with a `type` |
| `cards` | list | one of these | — | A single section; not with `sections` |
| `max_columns` | integer ≥ 1 | no | 3 | Most sections side by side |
| `show_row` | boolean | no | `true` | `false`: no row, opened by `open()` |

No visual editor (YAML only); `getStubConfig` returns one markdown card.

## Rendering Behavior
- `show_row: false`: no row; the host gets a `no-row` attribute (height 0), and the pop-up opens only from `open()`, the public method another card calls (e.g. `paul-control-card`'s ⚙ and (i)).
- The row: `ha-card` (role `button`, `tabindex` 0, `aria-haspopup="dialog"`), at least 56px tall, filling its cell. A 36px round icon (20% tint of the colour), the name (0.95rem, 500, ellipsised), and an `mdi:arrow-expand` hint. Hover tints the card 4%. `getGridOptions`: 12 columns (min 3), 1 row.
- The pop-up: a native modal `<dialog class="popup">` (`showModal()`, top layer), `min(1200px, 100vw − 48px)` wide, at most `100dvh − 48px` tall, primary background, a divider-coloured border, 60% black backdrop. Under 600px wide it fills the screen (`100vw × 100dvh`, no border or radius), padded by the `safe-area-inset-*` values so the header and ✕ stay clear of the status bar and notch (the HA iPhone app draws under them). The dialog itself takes focus on opening (`autofocus`), not the close button.
- Header: the title (1.15rem) and a 44px round ✕. Body: scrolls; a grid of `--popup-columns` equal columns, 16px apart, aligned to the top.
- Columns: from the body's width (a `ResizeObserver`): as many as fit at 320px each with 8px gaps, at least 1, at most `max_columns` and the number of sections.
- Each section: a 12-column grid, 8px gaps, rows at least 56px. A card's cell spans its `grid_options.columns` (`full` = 12), else the card's own `getGridOptions().columns`, else 12 (clamped 1–12). A numeric `rows` (from `grid_options`, else the card's own) spans that many rows and fixes the cell's height to `rows × 56 + (rows − 1) × 8` px.

## Cards
- Made on first opening (not before, so hidden graphs cost nothing), then kept until the config changes. While they're being made, the body shows "Loading…".
- In Home Assistant they're made with `window.loadCardHelpers().createCardElement`, so any card type works and a bad config shows HA's error card. Without it (the testbed), a `custom:` card is made directly (waiting up to 3s for it to be defined, then `setConfig`), and any other type shows a placeholder "`<type>` card (needs Home Assistant)"; a failure shows its message.
- Every card gets `hass` when made and on every update.
- Cards are only in the DOM while the pop-up is open, so history graphs and cameras stop updating when it's closed.

## Interaction
- A tap on the row, Enter or Space opens it.
- ✕, Escape (the dialog's `close`), or a tap on the backdrop (a click whose target is the dialog itself) closes it; taps inside don't.

## Validation (`setConfig()`)
- `name` a non-empty string; `sections` or `cards`, not both; every section's `cards` a non-empty list; every card an object with a string `type`; `max_columns`, when given, a whole number ≥ 1.

## Source files
- `src/cards/popup-card/popup-card.ts` (card)
- `src/cards/popup-card/types.ts`
