# Paul's Custom Cards

Custom Lovelace cards for Home Assistant.

## Cards

### Paul's Gauge Card (`paul-gauge-card`)

A full-bleed background colour card that reflects the current state of a sensor. The entire card background changes colour based on configurable value levels, each with its own icon and colour. Supports both discrete (flat colour per level) and gradient (colour interpolated from the sensor's actual value) modes.

### Paul's Wind Card (`paul-wind-card`)

A compass card showing wind **direction** (a rotating needle) and **speed** (in the centre), with optional secondary readouts for gust/maximum speed, average speed, and average direction (drawn as a second, dimmed needle). Direction can be driven by a degrees sensor or a cardinal string (`N`, `NNE`, …).

### Paul's Wind History Card (`paul-wind-history-card`)

Wind over the last day, like a weather station's app: wind speed as a line over the gusts as a filled area, with the strongest gust pinned, the latest gust pinned and the average gust as a dashed line; and wind direction as dots on an N–E–S–W–N axis. Hover or tap for the values at that time. It reads Home Assistant's history itself, so it needs no other card.

### Paul's Link Card (`paul-link-card`)

A one-row card with an icon and a title that takes you somewhere when tapped — another dashboard, another view, or any other Home Assistant action.

### Paul's Pager Card (`paul-pager-card`)

Tall, thin arrow buttons on the left and right edges of the screen that step through a set of views, like pages. Swiping left or right on a touchscreen does the same. Made for wall-mounted touchscreens.

### Paul's Redirect Card (`paul-redirect-card`)

An invisible card for your default dashboard. When Home Assistant is opened on a wide screen, it goes to another dashboard instead, so phones get a phone layout and desktops a desktop one.

### Paul's Camera Rotator Card (`paul-camera-rotator-card`)

Shows a list of cameras one at a time, moving to the next every few seconds, with dots to jump to one. Tap the picture for that camera's live view.

### Paul's Toggle Card (`paul-toggle-card`)

An on/off switch where both states have their own label, colour and icon, for settings that are a choice between two modes rather than on and off, such as red **Heating** and blue **Cooling**.

### Paul's Schedule Card (`paul-schedule-card`)

A simple timetable editor. Each row (say **Weekdays** and **Weekend**) is a day's timeline with its periods drawn as blocks showing their temperature. Tap a block to change its start, end and temperature with −/+ buttons in a pop-up, or delete it; **+** adds a period. Optionally a ⚙ picks what kind of schedule it is, such as every day, weekdays and weekend, or dawn to dusk. The periods are kept in ordinary helpers, so anyone can change them, not only admins.

### Paul's Pet Card (`paul-pet-card`)

A pet's feeds, such as **AM** and **PM**, as big buttons. Tap one when you've fed the pet and it turns green with your name and the time; it's clear again the next day, and turns amber if it isn't done by a time you set. Tap a fed one to see who fed it, with **Undo** for a mistaken tap.

### Paul's Treatment Card (`paul-treatment-card`)

Jobs that come round every so often, such as flea treatments (monthly) and worming tablets (every 6 months): who did each last, when, and how long until it's due again, amber when it's close and red when it's due. Tap a row to record it (**Given now**) or undo the last one.

### Paul's Pop-up Card (`paul-popup-card`)

A row (say **Details**) that opens a pop-up holding any other cards: all the readings and graphs behind a simple card, without leaving the page. The pop-up lays its cards out like a sections dashboard, side by side on a wide screen and filling the screen on a phone. Close it with ✕, Escape or a tap outside.

### Paul's Control Card (`paul-control-card`)

One device on one card, such as a switched socket, a car charger or floor heating: what it's doing now, and the things you do every day. A switch shows its reading and a big **On/Off**; switched by hand against its schedule, it says so, with **Resume schedule**. Heating shows the room temperature and target, and **Boost** with its temperature's −/+. A device's own status, such as a charger's **Charging** or **Suspended EV**, shows as a green, amber or red pill. ⚙ opens its settings (its schedule) and (i) its details, each a pop-up of any cards. Large or compact, to suit the space.

## Installation

Install from Home Assistant's built-in [Marketplace](https://www.home-assistant.io/integrations/marketplace/) (Home Assistant 2026.11 or later). Go to **Settings → Marketplace → Add from link**, enter `keteracel/pauls-custom-cards` (type **Dashboard**), install **Paul's Custom Cards**, and hard-reload your browser. Updates then appear under **Settings → Updates**.

For manual installs, updating, rolling back, troubleshooting and removal, see the **[Installation and update guide](INSTALL.md)**.

## Dashboard layout

All cards work in sections dashboards (Home Assistant's default) and can be resized in the editor like built-in cards. Default sizes:

| Card | Width (of 12 columns) | Height |
|---|---|---|
| Gauge | 6 (minimum 4) | 3 rows |
| Wind | 12 (minimum 6) | fits the compass |
| Wind history | 12 (minimum 6) | fits the charts (about 4 rows with direction, 3 without), or fills a set number of rows |
| Flow | full width (minimum 6) | fits the diagram |
| Link | 6 (minimum 3) | 1 row |
| Pager | full width | takes no space; the arrows sit on the screen edges |
| Redirect | full width | takes no space |
| Camera rotator | 12 (minimum 6) | fits the picture (16:9 by default) |
| Toggle | 6 (minimum 4) | 1 row |
| Schedule | 12 (minimum 6) | fits the rows (the editor is a pop-up) |
| Pet | 6 (minimum 4) | fits the buttons |
| Treatment | 12 (minimum 6) | fits the rows |
| Pop-up | 12 (minimum 3) | 1 row (the cards are in a pop-up) |
| Control | 12 (minimum 6) | 3 rows large, 2 compact |

To change a card's size in YAML, add `grid_options`, for example `grid_options: { columns: 4 }`.

## Usage

### Gauge Card

```yaml
type: custom:paul-gauge-card
entity: sensor.living_room_temperature
color_mode: gradient   # or 'distinct'
show_name: true
show_unit: true
levels:
  - min: 0
    max: 18
    icon: mdi:thermometer-low
    color: "#2196f3"
    label: Cold
  - min: 18
    max: 25
    icon: mdi:thermometer
    color: "#4caf50"
    label: Comfortable
  - min: 25
    max: 50
    icon: mdi:thermometer-high
    color: "#f44336"
    label: Hot
```

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `entity` | string | **required** | Entity ID of a numeric sensor |
| `levels` | list | **required** | One or more level definitions (see below) |
| `scale` | number \| entity ID | — | When set, level `min`/`max` are percentages of this value. Use an entity such as an `input_number` helper to adjust many gauges at once. See [Scale levels from a helper](#scale-levels-from-a-helper) |
| `color_mode` | `distinct` \| `gradient` | `distinct` | `distinct` shows a flat colour per level; `gradient` interpolates between level colours based on the exact sensor value |
| `name` | string | entity friendly name | Override the display name |
| `unit` | string | entity unit | Override the unit of measurement |
| `invert` | boolean | `false` | Flip the value's sign, e.g. `-1` → `1` and `1` → `-1`. Useful for sensors where negative means export or discharge. Levels and colours use the inverted value |
| `clamp_negative` | boolean | `false` | Show values below zero as `0`. Useful for sensors that dip slightly negative, e.g. solar power reading `-2 W` at night. Levels and colours use the `0`. Applied after `invert` |
| `show_name` | boolean | `true` | Show the name below the value |
| `show_unit` | boolean | `true` | Show the unit next to the value |
| `unit_position` | `after` \| `before` | `after` | Put the unit after the value (`21.50 °C`) or before it (`£2.35`), e.g. for currencies. A negative value shows as `-£1.20` |
| `tap_action` | [action](https://www.home-assistant.io/dashboards/actions/#tap-action) | `{ action: more-info }` | What a tap does. Defaults to opening the entity's more-info dialog (with its history graph). Set `{ action: none }` for a passive, non-clickable gauge. Also supports `navigate`, `url`, etc. |

#### Scale levels from a helper

Set `scale` and each level's `min` and `max` become **percentages** of it. Point `scale` at a [Number helper](https://www.home-assistant.io/integrations/input_number/) and you can move every gauge's levels at once, from the UI, without editing any YAML:

```yaml
type: custom:paul-gauge-card
entity: sensor.electricity_spend_today
scale: input_number.high_electricity_spend   # e.g. 6.0, or a plain number
levels:                                      # min/max are % of scale
  - { min: 0,   max: 50,  icon: mdi:lightning-bolt, color: "var(--success-color, #4caf50)" }        # £0–3
  - { min: 50,  max: 100, icon: mdi:lightning-bolt, color: "var(--warning-color, #ff9800)" }        # £3–6
  - { min: 100, max: 200, icon: mdi:lightning-bolt-circle, color: "var(--error-color, #f44336)" }   # £6+
```

Change the helper to `7` and the levels become £0–3.50, £3.50–7 and £7+ on every gauge that uses it. `scale` can be any entity with a numeric state above 0 (a helper, template sensor, …). If that entity is unavailable, the gauge still shows the value but no level colour.

#### Level options

| Option | Type | Required | Description |
|--------|------|----------|-------------|
| `min` | number | yes | Lower bound of this level (inclusive) |
| `max` | number | yes | Upper bound of this level (exclusive) |
| `icon` | string | yes | MDI icon name, e.g. `mdi:thermometer-high` |
| `color` | string | yes | CSS colour. Theme colours work too, e.g. `var(--success-color, #4caf50)`, so the gauge follows your Home Assistant theme. In `gradient` mode use hex, `rgb()`, or a theme variable that resolves to one of those |
| `label` | string | no | Optional label (not currently displayed) |

> **Tip:** Levels do not need to be contiguous. Values in a gap between levels will display using the level immediately below the gap.

#### Tap to see history

By default, tapping the gauge opens Home Assistant's more-info dialog for the entity — which includes its history graph. Customise or disable it with `tap_action`:

```yaml
type: custom:paul-gauge-card
entity: sensor.living_room_temperature
tap_action:
  action: more-info      # the default; or 'navigate' / 'url' / 'none'
levels: [...]
```

#### Preset library

Don't want to hand-craft levels? See the **[gauge preset library](specs/cards/gauge-presets.md)** for ready-made, copy-paste `levels` configs covering common sensors — ambient temperature, humidity, CO₂, illuminance, solar production, battery, UV index, tank level, Wi-Fi signal, and more.

### Wind Card

```yaml
type: custom:paul-wind-card
title: Wind
speed_entity: sensor.wind_speed
direction_entity: sensor.wind_bearing   # degrees (0–360) or a cardinal string (N, NNE, …)
gust_entity: sensor.wind_gust                    # optional
average_speed_entity: sensor.wind_speed_avg      # optional
average_direction_entity: sensor.wind_bearing_avg # optional
```

The card has a visual editor — no YAML editing needed for normal use.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `speed_entity` | string | **required** | Numeric wind-speed sensor |
| `direction_entity` | string | **required** | Direction in degrees (0–360) or a cardinal string (`N`, `NNE`, …) |
| `gust_entity` | string | — | Max / gust speed — shown as a "Gust" readout |
| `average_speed_entity` | string | — | Shown as an "Avg" readout |
| `average_direction_entity` | string | — | Drawn as a second, dimmed needle plus an "Avg dir" readout |
| `title` | string | — | Card header |
| `unit` | string | speed entity's unit | Override the speed unit label |
| `decimals` | number | `1` | Speed decimal places (0–10) |
| `show_cardinal` | boolean | `true` | Show N/E/S/W labels on the compass |
| `direction_from` | boolean | `true` | `true` = needle points where the wind comes **from** (meteorological); `false` = points downwind |


### Wind History Card

```yaml
type: custom:paul-wind-history-card
speed_entity: sensor.wind_speed
gust_entity: sensor.wind_gust
direction_entity: sensor.wind_direction   # degrees (0–360)
```

- The history is put into 5-minute buckets (for 24 hours; about 288 across any span): the speed is the bucket's time-weighted average, the gust its strongest, and the direction the circular average of the readings in force. A sensor that records only changes is handled, since each value counts until the next.
- Speed chart: gusts as a filled area, speed as a line, a dashed line at the average gust, and pins on the strongest gust and the latest. Without a gust sensor, the pins and average follow the speed.
- Direction chart: a dot per bucket on an N–E–S–W–N axis. Calm buckets (speed 0 throughout) are left out.
- It fetches the history when it appears and every 5 minutes. If the history can't be loaded, it says so.
- In a sections dashboard, give it a number of `rows` (`grid_options: { rows: 9 }`) and the charts grow to fill that height, the speed chart taking a little more than half; without one they're a fixed size.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `speed_entity` | entity | — | Wind speed sensor (a line) |
| `gust_entity` | entity | — | Gust sensor (a filled area, with its strongest, latest and average marked) |
| `direction_entity` | entity | — | Wind direction in degrees (dots); adds the second chart |
| `hours` | number | `24` | Hours of history, 1–168 |
| `title` | text | none | Heading inside the card |
| `speed_color` | colour | amber | Speed line and direction dots |
| `gust_color` | colour | light blue | Gust area and the latest pin |

Give at least one of the three entities. Configure it in YAML; there's no visual editor.
### Link Card

```yaml
type: custom:paul-link-card
title: Energy
icon: mdi:lightning-bolt
tap_action:
  action: navigate
  navigation_path: /dashboard-energy/0   # another dashboard, or /lovelace/kitchen for a view
```

The card has a visual editor — pick **Navigate** as the tap action and enter the path.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `title` | string | **required** | Text shown next to the icon |
| `icon` | string | `mdi:link-variant` | MDI icon, e.g. `mdi:sofa` |
| `color` | string | theme primary colour | Icon colour. Theme colours work too, e.g. `var(--accent-color)` |
| `show_arrow` | boolean | `true` | Show a chevron on the right of clickable cards |
| `tap_action` | [action](https://www.home-assistant.io/dashboards/actions/#tap-action) | `{ action: none }` | What a tap does. Usually `navigate` with a `navigation_path`; `url`, `more-info`, `perform-action` etc. also work. Without one the card is a plain label |

> **Tip:** To find a dashboard's path, open it and copy everything after your Home Assistant address, e.g. `/dashboard-energy/0` from `http://homeassistant.local:8123/dashboard-energy/0`.

### Pager Card

Put the same card on every page, listing the pages in order. It works out where you are, and hides the left arrow on the first page and the right arrow on the last.

```yaml
type: custom:paul-pager-card
pages:
  - /dashboard-wall/weather-now
  - /dashboard-wall/weather-trends
  - /dashboard-wall/weather-rain
  - /dashboard-wall/weather-sun
```

Make each page a [subview](https://www.home-assistant.io/dashboards/views/#subview) so the header shows a back arrow to the main view.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `pages` | list of paths | — | The pages in order. Needed unless you set `previous` and/or `next` |
| `previous` | path | from `pages` | Where the left arrow (and swiping right) goes. Overrides `pages` |
| `next` | path | from `pages` | Where the right arrow (and swiping left) goes. Overrides `pages` |
| `swipe` | boolean | `true` | Turn pages by swiping left or right. Swipes that start on sliders, charts or dialogs are ignored |
| `offset_top` | number | below the header | Distance in pixels from the top of the screen to the arrows. Use `0` when the header is hidden (kiosk mode) |

The card has a visual editor for `previous`, `next`, `swipe` and `offset_top`; use the code editor for `pages`.
### Redirect Card

Put it on your default dashboard (anywhere; it takes no space) and point it at the dashboard wide screens should get:

```yaml
type: custom:paul-redirect-card
navigation_path: /dashboard-desktop
```

It redirects only when all of these are true, so it never fights you:

- Home Assistant was opened at its root (`https://<your-ha>/`), which is what a browser, bookmark or login lands on. Choosing the dashboard from the sidebar, or a link straight to it, never redirects.
- The screen matches `media_query` (by default at least 1024px wide, like HA's own "desktop" size).
- It hasn't already decided since the page was loaded, so coming back to the dashboard later stays put. Typing the address again, a bookmark or a new tab is a new page load and redirects again. Reloading doesn't, as the address is then the dashboard's own.

The redirect replaces the history entry, so Back doesn't return to the default dashboard.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `navigation_path` | path | — | Where to go, e.g. `/dashboard-desktop` (required) |
| `media_query` | CSS media query | `(min-width: 1024px)` | Screens that are redirected, e.g. `(min-width: 1300px)` to leave smaller laptops alone |

The card has a visual editor for both options. In the editor's preview it shows a short summary instead of redirecting.

### Camera Rotator Card

```yaml
type: custom:paul-camera-rotator-card
interval: 10
entities:
  - camera.front_door
  - entity: camera.drive_main
    name: Drive
```

Each camera is shown with Home Assistant's own picture card, so snapshots refresh and tapping opens the camera as usual. The next camera loads behind the current one and fades in once its picture is ready. Unavailable cameras are skipped (their dot is dimmed). The rotation pauses while the card is off screen or the browser tab is hidden, and tapping a dot restarts the timer.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `entities` | list | — | The cameras, in order: `camera.*` IDs, or `{ entity, name }` to rename one (required) |
| `interval` | number | `10` | Seconds each camera is shown (3 or more) |
| `camera_view` | `auto` or `live` | `auto` | `auto` shows snapshots, refreshed about every 10 seconds. `live` streams the camera on screen; a new stream starts at every change, so use a longer `interval` |
| `aspect_ratio` | text | `16:9` | Shape of the picture, e.g. `4:3` |
| `show_name` | boolean | `true` | The camera's name along the bottom |

The card has a visual editor for every option; use the code editor to rename cameras.

### Toggle Card

```yaml
type: custom:paul-toggle-card
entity: input_boolean.cooling_mode
name: Heating / cooling
off: { label: Heating, color: "#a3192d", icon: mdi:radiator }
on: { label: Cooling, color: "#1d5fa8", icon: mdi:snowflake }
```

Tapping the switch turns the entity on or off (`homeassistant.turn_on` / `turn_off`, so it works for input booleans, switches, lights and fans). The new state shows straight away, then follows Home Assistant. Tapping the rest of the card opens the entity's details. While the entity is unavailable the switch is greyed out and does nothing.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `entity` | entity ID | — | The on/off entity (required) |
| `name` | text | the entity's name | Card title |
| `icon` | icon | the entity's icon | Icon for both states, unless a state sets its own |
| `off` | map | `{ label: Off }`, grey | The off state: `label`, `color` (any CSS colour), `icon` |
| `on` | map | `{ label: On }`, the theme's switch colour | The on state: `label`, `color`, `icon` |

The card has a visual editor for every option.

### Schedule Card

```yaml
type: custom:paul-schedule-card
rows:
  - name: Weekdays
    days: [mon, tue, wed, thu, fri]
    periods:
      - enabled: input_boolean.heating_weekday_1_on
        start: input_datetime.heating_weekday_1_start
        end: input_datetime.heating_weekday_1_end
        temperature: input_number.heating_weekday_1_temperature
      - enabled: input_boolean.heating_weekday_2_on
        start: input_datetime.heating_weekday_2_start
        end: input_datetime.heating_weekday_2_end
        temperature: input_number.heating_weekday_2_temperature
  - name: Weekend
    days: [sat, sun]
    periods:
      - enabled: input_boolean.heating_weekend_1_on
        start: input_datetime.heating_weekend_1_start
        end: input_datetime.heating_weekend_1_end
        temperature: input_number.heating_weekend_1_temperature
```

Each period is four helpers you create (Settings → Devices & services → Helpers): a toggle for whether it's used, two time-only date/time helpers for its start and end, and a number for its temperature. Give each row as many periods as it may need; unused ones are switched off and don't show.

The card only stores the timetable. Something else acts on it, such as a template sensor that works out the target temperature from the helpers, used by an automation or thermostat.

- Tap a block to open its editor in a pop-up over the page (so the card stays the same height wherever it sits), with the row's timeline at the top to show the period among its neighbours. A tap outside, ✕ or Escape closes it. −/+ move the start and end by `step_minutes` and the temperature by its helper's step (within its minimum and maximum). Every press saves straight away.
- A period can't overlap its neighbours or cross midnight; an end of 23:59 is midnight (shown as 24:00).
- **+** switches on the row's first unused period, an hour long after the last one (or wherever there's room), and opens its pop-up. **Delete period** switches it off.
- Today's row is highlighted, with a line at the current time.

#### A choice of schedule (`mode`)

Give `mode` an input_select (or select) whose options are kinds of schedule, and tag rows with the `modes` they belong to. The card shows only the current option's rows (rows without `modes` always show), and a ⚙ on the hour axis opens a chooser of the options, the current one ticked; choosing one calls `select_option`. A `sun` row has no periods: it draws today's dawn to dusk (`sun: day`) or dusk to dawn (`sun: night`) from `sun.sun`, read-only, with no **+**.

```yaml
type: custom:paul-schedule-card
mode: input_select.socket_plant_light_follows   # Every day / Weekdays and weekend / Dawn to dusk / Dusk to dawn
rows:
  - { name: Every day, modes: [Every day], days: [mon, tue, wed, thu, fri, sat, sun], periods: [...] }
  - { name: Weekdays, modes: [Weekdays and weekend], days: [mon, tue, wed, thu, fri], periods: [...] }
  - { name: Weekend, modes: [Weekdays and weekend], days: [sat, sun], periods: [...] }
  - { name: Dawn to dusk, modes: [Dawn to dusk], sun: day }
  - { name: Dusk to dawn, modes: [Dusk to dawn], sun: night }
```

As with the periods, the card only shows and sets the choice: something else (a template sensor and automation) follows it.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `rows` | list | — | Required. Each row: `name`, optional `days` (`mon` … `sun`) and `modes`, and `periods` or `sun` (`day` or `night`) |
| `rows[].periods[]` | map | — | `enabled` (on/off entity), `start` and `end` (input_datetime, time only), optional `temperature` (input_number or number) |
| `title` | text | none | Heading inside the card |
| `mode` | entity | none | input_select or select choosing the kind of schedule: adds the ⚙ and shows only the rows whose `modes` include its state |
| `mode_picker` | `cog` \| `select` | `cog` | How `mode` is picked: the ⚙ and its chooser, or a drop-down above the timetable (better in a settings pop-up, such as the Control Card's) |
| `mode_name` | text | `Schedule` | The drop-down's label |
| `step_minutes` | number | `15` | Minutes per −/+ press for start and end; must divide an hour |
| `color` | colour | the theme's heating colour | Colour of the blocks and editor |

Configure it in YAML; there's no visual editor.

### Pet Card and Treatment Card

```yaml
type: custom:paul-pet-card
name: Biscuit
icon: mdi:cat
feeds:
  - { name: AM, entity: input_text.pet_biscuit_am, late_after: "09:00" }
  - { name: PM, entity: input_text.pet_biscuit_pm, late_after: "19:00" }
```

```yaml
type: custom:paul-treatment-card
title: Flea & worming
treatments:
  - { name: Biscuit · Flea, entity: input_text.pet_biscuit_flea, every_months: 1, icon: mdi:bug }
  - { name: Biscuit · Worming, entity: input_text.pet_biscuit_worming, every_months: 6, icon: mdi:pill }
```

Each feed and treatment is a **Text** helper you create (Settings → Devices & services → Helpers), with a maximum length of 255. The cards write who did it and when into it as a little JSON record, so anyone can use them, not only admins, and the helper's history is a log of every feed. Don't type into the helper yourself.

- **Who** is the person linked to the logged-in user (Settings → People), or the user's own name. A shared login, such as a wall display's, records its own name.
- A feed counts as done if it was recorded today; at midnight it's clear again. Not done by `late_after` turns it amber.
- A treatment is due `every_months` (31 Jan + 1 month is the end of February) or `every_days` after the day it was last given. It turns amber `due_soon_days` before, and red on the day and after. Never recorded counts as due.
- Undo puts back the record before (one level), so a mistaken **Given now** doesn't lose the last real date.

#### Pet Card options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `name` | text | — | Required. The pet's name |
| `icon` | icon | `mdi:paw` | Shown beside the name |
| `feeds` | list | — | Required. Each: `name` (button label), `entity` (input_text), optional `late_after` ("HH:MM") |

#### Treatment Card options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `treatments` | list | — | Required. Each: `name`, `entity` (input_text), `every_months` or `every_days`, optional `icon` (default `mdi:medication`) |
| `title` | text | none | Heading inside the card |
| `due_soon_days` | number | `3` | Days before it's due to show it amber |

Configure them in YAML; there's no visual editor.

### Pop-up Card

```yaml
type: custom:paul-popup-card
name: Details
icon: mdi:chart-line
title: Floor heating
sections:
  - cards:
      - { type: tile, entity: sensor.floor_temperature, grid_options: { columns: 6 } }
      - { type: tile, entity: sensor.heater_power, grid_options: { columns: 6 } }
  - cards:
      - type: history-graph
        hours_to_show: 48
        entities: [sensor.room_temperature, sensor.floor_temperature]
```

The pop-up's contents are ordinary cards, made only when it's first opened. Each section is a 12-column grid like a dashboard section: a card's `grid_options` set its width (`columns`) and height (`rows`, 56px each plus an 8px gap), and without them it takes its usual size. Sections sit side by side while each can be at least 320px wide (up to `max_columns`), so a phone shows one column. On a screen under 600px wide the pop-up fills it.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `name` | text | — | Required. The row's label |
| `icon` | icon | `mdi:information-outline` | Shown beside the name |
| `color` | CSS colour | `--primary-color` | The icon's colour |
| `title` | text | `name` | The pop-up's heading |
| `sections` | list | — | Each `{ cards: [...] }`, laid out like a dashboard section |
| `cards` | list | — | Instead of `sections`, for a single section |
| `max_columns` | number | `3` | Most sections side by side |
| `show_row` | boolean | `true` | `false` shows no row: another card opens the pop-up (the Control Card does this for ⚙ and (i)) |

Configure it in YAML; there's no visual editor.

### Control Card

A switched socket with a schedule, and the charger's status:

```yaml
type: custom:paul-control-card
name: Car charger
icon: mdi:ev-station
layout: large                       # or compact
entity: input_boolean.ev_charge_wanted
status: sensor.socket_car_charger_status            # "On until 05:30", "Override until 23:00"
schedule: input_boolean.socket_car_charger_schedule
scheduled: binary_sensor.socket_car_charger_scheduled
readings:
  - { entity: sensor.ev_charging_power, name: Power, icon: mdi:flash }
  - { entity: sensor.charger_energy_session, name: This charge, icon: mdi:battery-charging }
device_status:
  entity: sensor.charger_status_connector
  good: [Charging]
  warn: [SuspendedEV, SuspendedEVSE]
settings:
  cards:
    - { type: tile, entity: input_boolean.socket_car_charger_schedule, name: Use schedule, features: [{ type: toggle }] }
    - { type: custom:paul-schedule-card, mode: input_select.socket_car_charger_follows, mode_picker: select, rows: [...] }
details:
  cards:
    - { type: history-graph, entities: [sensor.ev_charging_power], hours_to_show: 24 }
```

Floor heating with a boost:

```yaml
type: custom:paul-control-card
name: Floor heating
icon: mdi:heating-coil
status: sensor.floor_heating_now                    # "Heating to 21.0 °C"
schedule: input_boolean.floor_heating_schedule_on
temperature: sensor.bathroom_temperature
target: sensor.floor_heating_target
active: binary_sensor.floor_heating_demand
boost: timer.floor_heating_boost
boost_target: input_number.floor_heating_boost_target
settings: { cards: [...] }
details: { sections: [...] }
```

- **Header:** the icon (coloured while on or heating), the name, a **Schedule** or **Manual** badge from `schedule`, and `status`'s text. (i) opens `details` and ⚙ opens `settings`, each a pop-up laid out like the Pop-up Card's (`title`, `sections` or `cards`, `max_columns`); either is left out if not given.
- **A switch** (`entity`): the first reading big (the rest after its label), and a big On/Off that switches `entity`. Watts from 1000 show as kW.
- **Override:** with `schedule` on, when `entity` differs from `scheduled` (on while the schedule wants it on), an amber **Overriding the schedule** strip with **Resume schedule**, which sets `entity` to what the schedule wants now. Whatever ends the override at the schedule's next change is up to your automations.
- **Heating** (`temperature` or `boost`): the room temperature big with its `target`; **Boost 1 h** (`boost_name`) starts and cancels the `boost` timer, and −/+ step `boost_target` by its own step, within its min and max. While boosting the button is solid, with the time left.
- **`device_status`:** the entity's state as a pill: green if in `good`, amber in `warn`, red in `bad` (default Faulted, unavailable, unknown), grey otherwise. "SuspendedEV" reads "Suspended EV", unavailable reads "Offline".
- **Compact** (`layout: compact`): two rows. Readings are chips beside the switch, the status pill takes the second chip's place (and the first's while overriding), and Resume is a button. Heating's status leads with the room and target while heating, "20.5°C ↑ 21.0°", and the room temperature otherwise.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `name` | text | — | Required |
| `icon` | icon | socket or heating coil | |
| `color` | CSS colour | switch-on or heat colour | The icon, switch and boost when on |
| `layout` | `large` \| `compact` | `large` | 3 rows or 2 |
| `entity` | entity | — | What the big switch switches |
| `status` | entity | — | Text of what it's doing now |
| `schedule` | entity | — | Use schedule (input_boolean): the Schedule/Manual badge |
| `scheduled` | entity | — | On while the schedule wants it on: overrides and Resume |
| `readings` | list | — | `{ entity, name, icon }`; the first is big |
| `device_status` | map | — | `{ entity, good, warn, bad }`: a coloured status pill |
| `temperature` | entity | — | Heating: the room temperature |
| `target` | entity | — | Heating: the target |
| `active` | entity | — | Heating: on while heating (colours the icon, ↑ in compact) |
| `boost` | entity | — | Heating: the boost timer |
| `boost_target` | entity | — | Heating: the boost temperature (input_number), with −/+ |
| `boost_name` | text | `Boost 1 h` | The boost button's text |
| `settings` | map | — | The ⚙ pop-up: `title`, `sections` or `cards`, `max_columns` |
| `details` | map | — | The (i) pop-up, likewise |

It needs `entity`, or `temperature` or `boost`. Configure it in YAML; there's no visual editor.
