// Records for paul-pet-card and paul-treatment-card: who did a job and when, kept as JSON
// in an input_text helper so any user (not only admins) can write it, e.g.
//   {"by":"Paul Loy","at":"2026-12-14T07:32:05.000Z","prev":{"by":"Frances Loy","at":"…"}}
// `prev` is the record before, so a mistaken tap can be undone without losing it.
import type { HomeAssistant } from 'custom-card-helpers';

export interface CareRecord {
  by: string;
  /** When it was done (ISO 8601). */
  at: Date;
  prev?: CareRecord;
}

const isDate = (d: Date) => Number.isFinite(d.getTime());

/** Parses a helper's state; anything that isn't a record (empty, unknown, …) is none. */
export function parseRecord(state: string | undefined): CareRecord | undefined {
  if (!state || !state.startsWith('{')) return undefined;
  try {
    return fromJson(JSON.parse(state));
  } catch {
    return undefined;
  }
}

function fromJson(v: unknown): CareRecord | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const at = new Date(String(o.at));
  if (typeof o.by !== 'string' || !isDate(at)) return undefined;
  const prev = fromJson(o.prev);
  return prev ? { by: o.by, at, prev } : { by: o.by, at };
}

/** The helper value for a record. Only one earlier record is kept, so it stays short. */
export function recordValue(r: CareRecord | undefined): string {
  if (!r) return '';
  const one = (x: CareRecord) => ({ by: x.by, at: x.at.toISOString() });
  return JSON.stringify(r.prev ? { ...one(r), prev: one(r.prev) } : one(r));
}

/** A new record on top of the current one. */
export const done = (by: string, at: Date, current: CareRecord | undefined): CareRecord =>
  current ? { by, at, prev: { by: current.by, at: current.at } } : { by, at };

/** The record before (none if this was the first). */
export const undone = (current: CareRecord | undefined): CareRecord | undefined => current?.prev;

/**
 * Who's logged in: their person's name (the person whose user is this login), else the
 * login's own name.
 */
export function whoAmI(hass: HomeAssistant | undefined): string {
  const user = (hass as unknown as { user?: { id?: string; name?: string } })?.user;
  const person = Object.values(hass?.states ?? {}).find((s) =>
    s.entity_id.startsWith('person.') && user?.id && s.attributes.user_id === user.id);
  const name = person?.attributes.friendly_name ?? user?.name;
  return typeof name === 'string' && name.trim() ? name.trim() : 'Someone';
}

export const firstName = (name: string) => name.split(/\s+/)[0] || name;

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** The day `months` months after `d`, kept to the end of a shorter month (31 Jan + 1 → 28/29 Feb). */
export function addMonths(d: Date, months: number): Date {
  const m = d.getMonth() + months;
  const last = new Date(d.getFullYear(), m + 1, 0).getDate();
  return new Date(d.getFullYear(), m, Math.min(d.getDate(), last));
}

export interface Every { months?: number; days?: number }

/** The day it's next due: `every` after the day it was last done. */
export function dueDate(last: Date, every: Every): Date {
  const day = startOfDay(last);
  if (every.months) return addMonths(day, every.months);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + (every.days ?? 0));
}

/** Whole days from today to `d` (negative when it's past). */
export const daysUntil = (d: Date, now: Date) =>
  Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / 864e5);

export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** "3 Nov", or "3 Nov 2025" when it isn't this year. */
export function shortDate(d: Date, now: Date, locale?: string): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(locale || 'en-GB', opts);
}

/** "Today 07:32", "Yesterday 18:05" or "3 Nov 07:32". */
export function when(d: Date, now: Date, locale?: string): string {
  const days = daysUntil(d, now);
  const day = days === 0 ? 'Today' : days === -1 ? 'Yesterday' : shortDate(d, now, locale);
  return `${day} ${hhmm(d)}`;
}

/** "HH:MM[:SS]" → minutes after midnight, or NaN. */
export function parseTime(s: string | undefined): number {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s ?? '');
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

export const ENTITY = /^[a-z_]+\.[a-z0-9_]+$/;
