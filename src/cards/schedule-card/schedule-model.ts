// Pure time logic for paul-schedule-card: minutes since midnight, clamping a period between
// its neighbours, and finding room for a new one. No DOM, no hass.

export const DAY = 24 * 60;
/** An end time stored as 23:59 is shown and handled as midnight (24:00). */
const END_OF_DAY = '23:59';

/** "HH:MM[:SS]" → minutes since midnight, with 23:59 as 1440 when `isEnd`. NaN if not a time. */
export function parseTime(value: string | undefined, isEnd = false): number {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value ?? '');
  if (!m) return NaN;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  if (mins < 0 || mins >= DAY) return NaN;
  return isEnd && `${m[1].padStart(2, '0')}:${m[2]}` >= END_OF_DAY ? DAY : mins;
}

/** Minutes → "HH:MM" for display (1440 → "24:00"). */
export function formatTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Minutes → the "HH:MM:SS" input_datetime.set_datetime wants (1440 → 23:59:00). */
export function toEntityTime(mins: number): string {
  return mins >= DAY ? `${END_OF_DAY}:00` : `${formatTime(mins)}:00`;
}

export interface Span { start: number; end: number }

/** The free space around period `self` among `others` (enabled periods of the same row). */
export function bounds(self: Span, others: Span[]): { min: number; max: number } {
  let min = 0;
  let max = DAY;
  for (const o of others) {
    if (o.end <= self.start) min = Math.max(min, o.end);
    else if (o.start >= self.end) max = Math.min(max, o.start);
  }
  return { min, max };
}

const snap = (mins: number, step: number) => Math.round(mins / step) * step;

/** Start after one −/+ press: snapped to the step, kept clear of the neighbour before and
 *  at least one step before the end. */
export function stepStart(self: Span, others: Span[], delta: number, step: number): number {
  const { min } = bounds(self, others);
  return Math.min(Math.max(snap(self.start + delta, step), min), self.end - step);
}

/** End after one −/+ press: snapped to the step, at least one step after the start and
 *  clear of the neighbour after (or midnight). */
export function stepEnd(self: Span, others: Span[], delta: number, step: number): number {
  const { max } = bounds(self, others);
  return Math.max(Math.min(snap(self.end + delta, step), max), self.start + step);
}

/** Where a new period goes: an hour (or less, to fit) in the first gap of at least two
 *  steps after the last period, else the first such gap from midnight. null if full. */
export function freeSlot(used: Span[], step: number, length = 60): Span | null {
  const sorted = [...used].sort((a, b) => a.start - b.start);
  const gaps: Span[] = [];
  let cursor = 0;
  for (const s of sorted) {
    if (s.start > cursor) gaps.push({ start: cursor, end: s.start });
    cursor = Math.max(cursor, s.end);
  }
  if (cursor < DAY) gaps.push({ start: cursor, end: DAY });
  const fits = gaps.filter((g) => g.end - g.start >= 2 * step);
  if (!fits.length) return null;
  const last = sorted.length ? sorted[sorted.length - 1].end : 7 * 60;
  const gap = fits.find((g) => g.end - 2 * step >= last) ?? fits[0];
  const start = Math.max(gap.start, Math.min(snap(last, step), gap.end - 2 * step));
  return { start, end: Math.min(start + length, gap.end) };
}

/** mon … sun for a Date (JavaScript's 0 = Sunday). */
export function dayCode(date: Date): string {
  return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][date.getDay()];
}
