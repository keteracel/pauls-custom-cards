// Pure logic for paul-wind-history-card: turning HA's recorded state changes into evenly
// spaced buckets, and the chart's scales. No DOM, no hass.

/** A recorded state: its value and when it took effect (ms since the epoch). */
export interface Sample { t: number; v: number }

export interface Bucket {
  /** Bucket start (ms). */
  t: number;
  /** Time-weighted mean speed over the bucket. */
  speed?: number;
  /** Strongest gust in force during the bucket. */
  gust?: number;
  /** Typical direction during the bucket (circular mean of the values in force), 0–360. */
  dir?: number;
  /** Whether the wind was calm (speed 0) for the whole bucket. */
  calm?: boolean;
}

/** HA's minimal history response for one entity → numeric samples, oldest first. */
export function toSamples(rows: { s: string; lu?: number; lc?: number }[] | undefined): Sample[] {
  const out: Sample[] = [];
  for (const r of rows ?? []) {
    const v = Number(r.s);
    const at = r.lu ?? r.lc;
    if (r.s === '' || r.s == null || !Number.isFinite(v) || at == null) continue;
    out.push({ t: at * 1000, v });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** The values a step function of `samples` takes during [from, to), with how long each lasts. */
function spans(samples: Sample[], from: number, to: number): { v: number; ms: number }[] {
  const res: { v: number; ms: number }[] = [];
  let i = 0;
  while (i < samples.length && samples[i].t <= from) i++;
  // The value in force at `from` is the last sample at or before it.
  let cur = i > 0 ? samples[i - 1].v : undefined;
  let at = from;
  for (; i < samples.length && samples[i].t < to; i++) {
    if (cur !== undefined && samples[i].t > at) res.push({ v: cur, ms: samples[i].t - at });
    cur = samples[i].v;
    at = Math.max(at, samples[i].t);
  }
  if (cur !== undefined && to > at) res.push({ v: cur, ms: to - at });
  return res;
}

const rad = (d: number) => (d * Math.PI) / 180;

/** Circular mean of directions in degrees, 0–360 (undefined if they cancel out). */
export function meanDirection(dirs: number[]): number | undefined {
  if (!dirs.length) return undefined;
  let x = 0;
  let y = 0;
  for (const d of dirs) { x += Math.cos(rad(d)); y += Math.sin(rad(d)); }
  if (Math.hypot(x, y) < 1e-9) return undefined;
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Buckets of `stepMs` from `start` to `end`. */
export function bucketize(
  start: number, end: number, stepMs: number,
  speed: Sample[], gust: Sample[], dir: Sample[],
): Bucket[] {
  const out: Bucket[] = [];
  for (let t = start; t < end; t += stepMs) {
    const to = Math.min(t + stepMs, end);
    const b: Bucket = { t };
    const s = spans(speed, t, to);
    if (s.length) {
      const ms = s.reduce((a, x) => a + x.ms, 0);
      b.speed = s.reduce((a, x) => a + x.v * x.ms, 0) / ms;
      b.calm = s.every((x) => x.v === 0);
    }
    const g = spans(gust, t, to);
    if (g.length) b.gust = Math.max(...g.map((x) => x.v));
    const d = spans(dir, t, to);
    if (d.length) b.dir = meanDirection(d.map((x) => x.v));
    out.push(b);
  }
  return out;
}

/** Time-weighted mean of a step function over [from, to) (undefined without data). */
export function timeMean(samples: Sample[], from: number, to: number): number | undefined {
  const s = spans(samples, from, to);
  const ms = s.reduce((a, x) => a + x.ms, 0);
  return ms ? s.reduce((a, x) => a + x.v * x.ms, 0) / ms : undefined;
}

/** A round axis maximum at or above `max` and its tick step: 1, 2 or 5 × 10ⁿ, 3–6 ticks. */
export function niceScale(max: number): { max: number; step: number } {
  if (!(max > 0)) return { max: 1, step: 0.5 };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  return { max: Math.ceil(max / step - 1e-9) * step, step };
}

/** Times (ms) for the x axis: whole hours every `everyHours`, inside [start, end]. */
export function hourTicks(start: number, end: number, everyHours: number): number[] {
  const d = new Date(start);
  d.setMinutes(0, 0, 0);
  if (d.getTime() < start) d.setHours(d.getHours() + 1);
  while (d.getHours() % everyHours !== 0) d.setHours(d.getHours() + 1);
  const out: number[] = [];
  for (; d.getTime() <= end; d.setHours(d.getHours() + everyHours)) out.push(d.getTime());
  return out;
}

/** "HH:MM" in local time. */
export function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** 8-point compass name for a direction in degrees. */
export function compass(deg: number): string {
  return POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
