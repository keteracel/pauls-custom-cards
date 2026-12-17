# Paul's Wind History Card — Reference Spec

Reference spec for what `paul-wind-history-card` (`src/cards/wind-history-card/`) is supposed to do, so behavior isn't lost across sessions. This describes current, already-implemented behavior — not a plan.

## Purpose
Wind over the last day in the style of a weather station's app (Ecowitt): speed and gusts on one chart, direction as a scatter on another, from Home Assistant's recorded history, with no third-party chart card.

## Config Schema
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `speed_entity` | entity ID | one of the three | — | Drawn as a line |
| `gust_entity` | entity ID | one of the three | — | Drawn as a filled area; the markers follow it |
| `direction_entity` | entity ID | one of the three | — | Degrees 0–360; adds the direction chart |
| `hours` | number | no | 24 | 1–168 |
| `title` | string | no | none | Heading inside the card |
| `speed_color` | CSS colour | no | `#fdd835` | `--speed-color`: speed line, direction dots, legend |
| `gust_color` | CSS colour | no | `#29b6f6` | `--gust-color`: gust area (45% fill, 80% stroke), latest pin |

No visual editor; `getStubConfig` uses `sensor.wind_speed`, `sensor.wind_gust`, `sensor.wind_direction`.

## Data (`wind-history-model.ts`)
- One `history/history_during_period` call (`hass.callWS`) for the configured entities, `start_time` = now − `hours`, `end_time` = now, `minimal_response`, `no_attributes`, `significant_changes_only: false`. Fetched on first render with `hass`, again every 5 minutes, and on `setConfig`. Failure → "Couldn't load the wind history: <message>." Before data → "Loading the wind history…".
- `toSamples`: rows `{ s, lu | lc }` (seconds) → `{ t ms, v }`, non-numeric states dropped, sorted.
- Buckets: step = span / 288 rounded to whole minutes (minimum 1 minute; 5 minutes for 24 hours). Each value lasts until the next sample (a step function). Per bucket: `speed` time-weighted mean, `calm` if every speed in force is 0, `gust` the maximum in force, `dir` the circular mean (unweighted) of the directions in force (undefined if they cancel).
- `niceScale`: y maximum rounded up to a multiple of a 1/2/5×10ⁿ step about a quarter of the maximum. `hourTicks`: whole local hours every N hours, N the smallest of 1, 2, 3, 4, 6, 8, 12, 24 giving at least 60px between labels.

## Rendering Behavior
- Charts fill the card's width (a `ResizeObserver` on `.charts`; 360px assumed before). Plot padding: left 30 (y labels), right 16, top 34 (pins), bottom 22 (times).
- Each chart has a legend row: a readout on the left (the hovered bucket, else the unit on the speed chart) and keys on the right ("Wind speed" line, "Gust" area, "Wind direction" dot).
- Speed chart (170px; shown with a speed or gust entity): horizontal grid lines and y labels at the scale's steps; the gust area (closed to 0) and the speed line through bucket midpoints, broken where a bucket has no data. A dashed line at the average gust (time-weighted over the span; without a gust entity, the mean of the speed buckets) labelled "average X.X" at its left end. Pins (a 26px teardrop with the value, point on the data): orange `#ff7043` on the strongest bucket, gust colour on the latest bucket (left out if it's the strongest).
- Direction chart (150px): grid lines and labels N (0°), E, S, W, N (360°) bottom to top; a 2.6px dot per bucket with a direction that isn't calm.
- Times along the bottom of both as "HH:00". Values shown with one decimal.
- Filling: when the config's `grid_options.rows` is a number, the host gets a `fill` attribute (`height: 100%`, and its `ha-card`), a `ResizeObserver` on the host measures its height, and the charts share it: the height less 18 (padding), 26 (title, if any), 18 per legend and 10 between the charts; with both charts, 56% (at least 100px) to speed and the rest (at least 80px) to direction. Otherwise the charts are 170 and 150px.
- `getGridOptions`: 12 columns (min 6), rows `auto`.

## Interaction
- Pointer move or down over either chart picks the bucket under it: both readouts show "HH:MM · speed X.X, gust X.X unit" and "HH:MM · NW (315°)" (or "calm"), and a cursor line is drawn on both. Leaving clears it. `touch-action: pan-y`, so the page still scrolls.

## Validation (`setConfig()`)
- At least one of `speed_entity`, `gust_entity`, `direction_entity`; each given must be an entity ID.
- `hours`, when given, 1–168.

## Source files
- `src/cards/wind-history-card/wind-history-card.ts` (card)
- `src/cards/wind-history-card/wind-history-model.ts` (history → buckets, scales)
- `src/cards/wind-history-card/types.ts`
