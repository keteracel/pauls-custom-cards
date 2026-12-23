/** One period: its own helpers for on/off, start, end and (optionally) a temperature. */
export interface SchedulePeriodConfig {
  /** On/off entity (input_boolean, switch, …): the period is used while it's on. */
  enabled: string;
  /** input_datetime with a time (no date). */
  start: string;
  /** input_datetime with a time (no date). 23:59 means "until midnight" (shown as 24:00). */
  end: string;
  /** input_number or number: the period's target. Optional, for plain on/off schedules. */
  temperature?: string;
}

export interface ScheduleRowConfig {
  /** Row label, e.g. "Weekdays". */
  name: string;
  /** Days this row applies to (mon … sun): today's row is highlighted with a "now" line. */
  days?: string[];
  /** The row's periods. Not used by a `sun` row. */
  periods?: SchedulePeriodConfig[];
  /** A read-only row from sun.sun instead of periods: `day` is on from dawn to dusk,
   *  `night` from dusk to dawn. */
  sun?: 'day' | 'night';
  /** With the card's `mode`: the mode options this row is shown for. A row without it always shows. */
  modes?: string[];
}

export interface ScheduleCardConfig {
  type: string;
  /** Optional heading inside the card. */
  title?: string;
  /** Minutes per −/+ press on start and end (default 15). */
  step_minutes?: number;
  /** Block colour (any CSS colour; default the climate "heat" colour). */
  color?: string;
  /** An input_select (or select) choosing the schedule's kind, e.g. Every day / Dawn to dusk.
   *  Adds a ⚙ that picks among its options, and shows only the rows for the current one. */
  mode?: string;
  /** How `mode` is picked: `cog` (default), a ⚙ that opens a chooser, or `select`, a
   *  drop-down above the timetable (e.g. in a settings pop-up). */
  mode_picker?: 'cog' | 'select';
  /** The drop-down's label (default "Schedule"). */
  mode_name?: string;
  rows: ScheduleRowConfig[];
}
