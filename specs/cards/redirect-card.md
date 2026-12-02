# Paul's Redirect Card — Reference Spec

Reference spec for what `paul-redirect-card` (`src/cards/redirect-card/`) is supposed to do, so behavior isn't lost across sessions. This describes current, already-implemented behavior — not a plan.

## Purpose
Device-appropriate default dashboards. Home Assistant has one default dashboard per user (or system-wide), whatever the device. This card goes on the default dashboard (e.g. a phone layout) and, when HA is opened on a wide screen, navigates to another dashboard (e.g. a desktop layout).

## Config Schema
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `navigation_path` | string | yes | — | Must start with `/` |
| `media_query` | string | no | `(min-width: 1024px)` | Checked with `window.matchMedia` |

## Editor (`redirect-card-editor.ts`)
`ha-form`: `navigation_path` (text, required), `media_query` (text). An empty `media_query` is removed from the config. A hint explains when it redirects.

## Behavior
- Draws nothing in its grid cell (`getGridOptions`: full width, rows `auto`; `getCardSize` 0). In the card editor's preview (`preview` property) it shows a small `ha-card` summary and never redirects.
- Decides once per card instance, a frame after connecting (HA sets `preview` after connecting). The result is kept on the element as `decision`: `redirect`, `narrow`, `not-landing` or `already-handled`.
- Redirects only when all hold (`decide()`, exported):
  - The page was loaded at `/` (the path of the `PerformanceNavigationTiming` entry, so in-app navigation since doesn't count). HA's root shows the default dashboard; a browser, bookmark or login lands there. Opening the dashboard from the sidebar or by its own URL is a deliberate choice and isn't overridden.
  - `media_query` matches.
  - Nothing has decided for this `navigation_path` since the page was loaded (a module-level set, filled on the first non-preview decision). So in-app visits to the dashboard later stay put, while typing the address, a bookmark or a new tab is a new page load and redirects again. A reload doesn't land on `/`: HA rewrites the address to the default dashboard's path on load. Not `sessionStorage`, which survives typing the address in the same tab and so stopped that from redirecting.
- Navigates with `custom-card-helpers`' `navigate` with `replace: true`, so Back doesn't return to the default dashboard.

## Validation (`setConfig()`)
- `navigation_path` must be a string starting with `/`.
- `media_query`, when given, must be a non-empty string.

## Source files
- `src/cards/redirect-card/redirect-card.ts` (card, exports `decide`, `landingPath`, `DEFAULT_MEDIA_QUERY`)
- `src/cards/redirect-card/redirect-card-editor.ts`
- `src/cards/redirect-card/types.ts`
