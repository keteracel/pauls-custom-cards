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
  periods: SchedulePeriodConfig[];
}

export interface ScheduleCardConfig {
  type: string;
  /** Optional heading inside the card. */
  title?: string;
  /** Minutes per −/+ press on start and end (default 15). */
  step_minutes?: number;
  /** Block colour (any CSS colour; default the climate "heat" colour). */
  color?: string;
  rows: ScheduleRowConfig[];
}
