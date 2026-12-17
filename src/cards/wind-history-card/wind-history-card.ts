import { LitElement, html, svg, css, nothing, type CSSResultGroup, type SVGTemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import type { HomeAssistant } from 'custom-card-helpers';
import type { WindHistoryCardConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';
import {
  bucketize, toSamples, timeMean, niceScale, hourTicks, clock, compass, type Bucket, type Sample,
} from './wind-history-model.js';

const ENTITY = /^[a-z_]+\.[a-z0-9_]+$/;
/** About this many buckets across the chart, whatever the span. */
const BUCKETS = 288;
/** How often the history is fetched again. */
const REFRESH_MS = 5 * 60_000;
const SPEED_H = 170;
const DIR_H = 150;
/** Room around the plot: left for the y labels, top for the pins, bottom for the times. */
const PAD = { l: 30, r: 16, t: 34, b: 22 };

type HistoryRows = Record<string, { s: string; lu?: number; lc?: number }[]>;

@customElement('paul-wind-history-card')
export class WindHistoryCard extends LitElement {

  @property({ attribute: false })
  public hass?: HomeAssistant;

  @state()
  private _config!: WindHistoryCardConfig;

  @state()
  private _buckets: Bucket[] = [];

  @state()
  private _gustSamples: Sample[] = [];

  @state()
  private _range?: { start: number; end: number };

  @state()
  private _error?: string;

  /** The bucket under the pointer, for the readout. */
  @state()
  private _hover?: number;

  @state()
  private _width = 0;

  /** The card's height when it fills a fixed-height grid cell. */
  @state()
  private _height = 0;

  private _timer?: number;
  private _resize?: ResizeObserver;
  private _loading = false;
  private _loaded = 0;

  public static getStubConfig(): WindHistoryCardConfig {
    return {
      type: 'custom:paul-wind-history-card',
      speed_entity: 'sensor.wind_speed',
      gust_entity: 'sensor.wind_gust',
      direction_entity: 'sensor.wind_direction',
    };
  }

  public getGridOptions(): GridOptions {
    return { columns: 12, rows: 'auto', min_columns: 6 };
  }

  public getCardSize(): number {
    return (this._hasSpeedChart() ? 4 : 0) + (this._config?.direction_entity ? 3 : 0) + 1;
  }

  public setConfig(config: WindHistoryCardConfig): void {
    const ids = ['speed_entity', 'gust_entity', 'direction_entity'] as const;
    for (const k of ids) {
      if (config[k] != null && (typeof config[k] !== 'string' || !ENTITY.test(config[k] as string))) {
        throw new Error(`[paul-wind-history-card] ${k} must be an entity ID.`);
      }
    }
    if (!ids.some((k) => config[k])) {
      throw new Error('[paul-wind-history-card] give at least one of speed_entity, gust_entity and direction_entity.');
    }
    if (config.hours != null && !(Number.isFinite(config.hours) && config.hours >= 1 && config.hours <= 168)) {
      throw new Error('[paul-wind-history-card] hours must be between 1 and 168.');
    }
    this._config = config;
    this._buckets = [];
    this._loaded = 0;
    if (this.isConnected) this._load();
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    this._timer = window.setInterval(() => this._load(), REFRESH_MS);
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearInterval(this._timer);
    this._resize?.disconnect();
    this._resize = undefined;
  }

  protected override updated(): void {
    if (this.hass && this._config && !this._loaded && !this._loading) this._load();
    this.toggleAttribute('fill', this._fill);
    const body = this.renderRoot.querySelector('.charts');
    if (body && !this._resize && typeof ResizeObserver !== 'undefined') {
      this._resize = new ResizeObserver((entries) => {
        for (const e of entries) {
          if (e.target === this) this._height = Math.round(e.contentRect.height);
          else this._width = Math.round(e.contentRect.width);
        }
      });
      this._resize.observe(body);
      this._resize.observe(this);
    }
  }

  /** Whether the dashboard gave the card a fixed number of rows to fill. */
  private get _fill(): boolean {
    return typeof this._config?.grid_options?.rows === 'number';
  }

  /** [speed chart, direction chart] heights in px: fixed, or shared out to fill the cell. */
  private _heights(): [number, number] {
    const both = this._hasSpeedChart() && !!this._config.direction_entity;
    if (!this._fill || !this._height) return [SPEED_H, DIR_H];
    // ha-card padding (18), a title (26), a legend per chart (18) and the gap between them (10).
    const charts = (this._hasSpeedChart() ? 1 : 0) + (this._config.direction_entity ? 1 : 0);
    const room = this._height - 18 - (this._config.title ? 26 : 0) - charts * 18 - (both ? 10 : 0) - 2;
    if (!both) return [Math.max(100, room), Math.max(80, room)];
    const speed = Math.max(100, Math.round(room * 0.56));
    return [speed, Math.max(80, room - speed)];
  }

  private _hasSpeedChart(): boolean {
    return !!(this._config?.speed_entity || this._config?.gust_entity);
  }

  private async _load(): Promise<void> {
    const hass = this.hass as (HomeAssistant & { callWS?: <T>(msg: Record<string, unknown>) => Promise<T> }) | undefined;
    if (!hass?.callWS || !this._config || this._loading) return;
    const { speed_entity: sp, gust_entity: gu, direction_entity: di } = this._config;
    const ids = [sp, gu, di].filter((x): x is string => !!x);
    const end = Date.now();
    const start = end - (this._config.hours ?? 24) * 3_600_000;
    this._loading = true;
    try {
      const rows = await hass.callWS<HistoryRows>({
        type: 'history/history_during_period',
        start_time: new Date(start).toISOString(),
        end_time: new Date(end).toISOString(),
        entity_ids: ids,
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      });
      const speed = toSamples(sp ? rows[sp] : undefined);
      const gust = toSamples(gu ? rows[gu] : undefined);
      const dir = toSamples(di ? rows[di] : undefined);
      const step = Math.max(60_000, Math.round((end - start) / BUCKETS / 60_000) * 60_000);
      this._buckets = bucketize(start, end, step, speed, gust, dir);
      this._gustSamples = gust;
      this._range = { start, end };
      this._error = undefined;
      this._loaded = end;
    } catch (e) {
      this._error = `Couldn't load the wind history${e instanceof Error && e.message ? `: ${e.message}` : ''}.`;
      this._loaded = end;
    } finally {
      this._loading = false;
    }
  }

  private _unit(): string {
    const id = this._config.gust_entity ?? this._config.speed_entity;
    const u = id ? this.hass?.states[id]?.attributes.unit_of_measurement : undefined;
    return typeof u === 'string' ? u : '';
  }

  private _fmt(v: number | undefined): string {
    return v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(1);
  }

  /** x in px for a time, within the plot. */
  private _x(t: number, w: number): number {
    const r = this._range!;
    return PAD.l + ((t - r.start) / (r.end - r.start)) * (w - PAD.l - PAD.r);
  }

  private _onPointer(e: PointerEvent): void {
    const el = e.currentTarget as SVGElement;
    const box = el.getBoundingClientRect();
    const w = this._width || box.width;
    const frac = (e.clientX - box.left - PAD.l) / (w - PAD.l - PAD.r);
    if (frac < 0 || frac > 1 || !this._buckets.length) { this._hover = undefined; return; }
    this._hover = Math.min(this._buckets.length - 1, Math.max(0, Math.floor(frac * this._buckets.length)));
  }

  protected render() {
    if (!this._config) return nothing;
    const c = this._config;
    const speedColor = c.speed_color ?? '#fdd835';
    const gustColor = c.gust_color ?? '#29b6f6';
    const ready = !!this._range && this._buckets.length > 0;
    return html`
      <ha-card style=${styleMap({ '--speed-color': speedColor, '--gust-color': gustColor })}>
        ${c.title ? html`<div class="title">${c.title}</div>` : nothing}
        <div class="charts">
          ${this._error ? html`<div class="msg">${this._error}</div>`
            : !ready ? html`<div class="msg">Loading the wind history…</div>`
            : html`
              ${this._hasSpeedChart() ? this._renderSpeed() : nothing}
              ${c.direction_entity ? this._renderDirection() : nothing}
            `}
        </div>
      </ha-card>
    `;
  }

  private _legend(items: { label: string; kind: 'line' | 'area' | 'dot' }[], readout: string) {
    return html`
      <div class="legend">
        <span class="readout">${readout}</span>
        ${items.map((i) => html`<span class="key"><span class="swatch ${i.kind}"></span>${i.label}</span>`)}
      </div>
    `;
  }

  private _xAxis(w: number, h: number): SVGTemplateResult {
    const r = this._range!;
    const plotW = w - PAD.l - PAD.r;
    const hours = (r.end - r.start) / 3_600_000;
    // Labels about 60px apart, on whole hours.
    const every = [1, 2, 3, 4, 6, 8, 12, 24].find((n) => (plotW / hours) * n >= 60) ?? 24;
    return svg`
      <line class="axis" x1=${PAD.l} x2=${w - PAD.r} y1=${h - PAD.b} y2=${h - PAD.b}></line>
      ${hourTicks(r.start, r.end, every).map((t) => svg`
        <line class="tick" x1=${this._x(t, w)} x2=${this._x(t, w)} y1=${h - PAD.b} y2=${h - PAD.b + 4}></line>
        <text class="tlabel" x=${this._x(t, w)} y=${h - 5} text-anchor="middle">${clock(t)}</text>
      `)}
    `;
  }

  private _pin(x: number, y: number, text: string, cls: string): SVGTemplateResult {
    // A teardrop marker whose point sits on (x, y).
    return svg`
      <g class="pin ${cls}" transform=${`translate(${x} ${y})`}>
        <path d="M0 0 C -4 -7 -13 -12 -13 -21 A 13 13 0 1 1 13 -21 C 13 -12 4 -7 0 0 Z"></path>
        <text x="0" y="-17" text-anchor="middle">${text}</text>
      </g>
    `;
  }

  private _renderSpeed() {
    const w = this._width || 360;
    const h = this._heights()[0];
    const b = this._buckets;
    const r = this._range!;
    const plotH = h - PAD.t - PAD.b;
    const gusts = b.map((x) => x.gust).filter((v): v is number => v !== undefined);
    const speeds = b.map((x) => x.speed).filter((v): v is number => v !== undefined);
    const top = Math.max(0, ...gusts, ...speeds);
    const scale = niceScale(top);
    const y = (v: number) => PAD.t + plotH - (v / scale.max) * plotH;
    const step = b.length > 1 ? b[1].t - b[0].t : 60_000;
    const mid = (x: Bucket) => this._x(Math.min(x.t + step / 2, r.end), w);

    // Gust as a filled area (gaps where there's no data), speed as a line over it.
    const path = (key: 'gust' | 'speed', close: boolean) => {
      let d = '';
      let run: [number, number][] = [];
      const flush = () => {
        if (!run.length) return;
        d += `M${run.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join(' L')}`;
        if (close) d += ` L${run[run.length - 1][0].toFixed(1)} ${y(0).toFixed(1)} L${run[0][0].toFixed(1)} ${y(0).toFixed(1)} Z`;
        d += ' ';
        run = [];
      };
      for (const x of b) {
        const v = x[key];
        if (v === undefined) flush();
        else run.push([mid(x), y(v)]);
      }
      flush();
      return d.trim();
    };

    // Markers follow the gusts (or the speed, without a gust sensor), as in the Ecowitt app:
    // the strongest, the average (dashed) and the latest.
    const key: 'gust' | 'speed' = this._config.gust_entity ? 'gust' : 'speed';
    const marked = b.filter((x) => x[key] !== undefined);
    const maxB = marked.reduce<Bucket | undefined>((m, x) => (!m || (x[key] as number) > (m[key] as number) ? x : m), undefined);
    const last = marked[marked.length - 1];
    const avg = key === 'gust'
      ? timeMean(this._gustSamples, r.start, r.end)
      : (speeds.length ? speeds.reduce((a, v) => a + v, 0) / speeds.length : undefined);
    const ticks: number[] = [];
    for (let v = 0; v <= scale.max + 1e-9; v += scale.step) ticks.push(Number(v.toFixed(6)));

    const hb = this._hover !== undefined ? b[this._hover] : undefined;
    const unit = this._unit();
    const readout = hb
      ? `${clock(hb.t)} · ${this._config.speed_entity ? `speed ${this._fmt(hb.speed)}` : ''}${this._config.speed_entity && this._config.gust_entity ? ', ' : ''}${this._config.gust_entity ? `gust ${this._fmt(hb.gust)}` : ''} ${unit}`
      : unit ? `${unit}` : '';
    const legend = [
      ...(this._config.speed_entity ? [{ label: 'Wind speed', kind: 'line' as const }] : []),
      ...(this._config.gust_entity ? [{ label: 'Gust', kind: 'area' as const }] : []),
    ];
    const aria = `Wind over the last ${Math.round((r.end - r.start) / 3_600_000)} hours: strongest ${key} ${this._fmt(maxB?.[key])}, average ${this._fmt(avg)}, latest ${this._fmt(last?.[key])} ${unit}`;

    return html`
      <div class="chart speed">
        ${this._legend(legend, readout)}
        <svg width=${w} height=${h} viewBox=${`0 0 ${w} ${h}`} role="img" aria-label=${aria}
          @pointermove=${(e: PointerEvent) => this._onPointer(e)}
          @pointerdown=${(e: PointerEvent) => this._onPointer(e)}
          @pointerleave=${() => { this._hover = undefined; }}>
          ${ticks.map((v) => svg`
            <line class="grid" x1=${PAD.l} x2=${w - PAD.r} y1=${y(v)} y2=${y(v)}></line>
            <text class="ylabel" x=${PAD.l - 6} y=${y(v) + 4} text-anchor="end">${Number.isInteger(scale.step) ? v : v.toFixed(1)}</text>
          `)}
          ${this._config.gust_entity ? svg`<path class="gust-area" d=${path('gust', true)}></path>` : nothing}
          ${this._config.speed_entity ? svg`<path class="speed-line" d=${path('speed', false)}></path>` : nothing}
          ${avg !== undefined ? svg`
            <line class="avg" x1=${PAD.l} x2=${w - PAD.r} y1=${y(avg)} y2=${y(avg)}></line>
            <text class="avglabel" x=${PAD.l + 4} y=${y(avg) - 4}>average ${this._fmt(avg)}</text>
          ` : nothing}
          ${this._xAxis(w, h)}
          ${hb ? svg`<line class="cursor" x1=${mid(hb)} x2=${mid(hb)} y1=${PAD.t} y2=${h - PAD.b}></line>` : nothing}
          ${maxB ? this._pin(mid(maxB), y(maxB[key] as number), this._fmt(maxB[key]), 'max') : nothing}
          ${last && last !== maxB ? this._pin(mid(last), y(last[key] as number), this._fmt(last[key]), 'latest') : nothing}
        </svg>
      </div>
    `;
  }

  private _renderDirection() {
    const w = this._width || 360;
    const h = this._heights()[1];
    const b = this._buckets;
    const plotH = h - 12 - PAD.b;
    const y = (deg: number) => 12 + plotH - (deg / 360) * plotH;
    // Calm buckets have no meaningful direction, so they're left out.
    const dots = b.filter((x) => x.dir !== undefined && !x.calm);
    const step = b.length > 1 ? b[1].t - b[0].t : 60_000;
    const mid = (x: Bucket) => this._x(Math.min(x.t + step / 2, this._range!.end), w);
    const hb = this._hover !== undefined ? b[this._hover] : undefined;
    const readout = hb ? `${clock(hb.t)} · ${hb.dir !== undefined && !hb.calm ? `${compass(hb.dir)} (${Math.round(hb.dir)}°)` : 'calm'}` : '';
    return html`
      <div class="chart direction">
        ${this._legend([{ label: 'Wind direction', kind: 'dot' }], readout)}
        <svg width=${w} height=${h} viewBox=${`0 0 ${w} ${h}`} role="img" aria-label="Wind direction over time"
          @pointermove=${(e: PointerEvent) => this._onPointer(e)}
          @pointerdown=${(e: PointerEvent) => this._onPointer(e)}
          @pointerleave=${() => { this._hover = undefined; }}>
          ${[[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W'], [360, 'N']].map(([deg, label]) => svg`
            <line class="grid" x1=${PAD.l} x2=${w - PAD.r} y1=${y(deg as number)} y2=${y(deg as number)}></line>
            <text class="ylabel" x=${PAD.l - 6} y=${y(deg as number) + 4} text-anchor="end">${label}</text>
          `)}
          ${dots.map((x) => svg`<circle class="dot" cx=${mid(x)} cy=${y(x.dir as number)} r="2.6"></circle>`)}
          ${this._xAxis(w, h)}
          ${hb ? svg`<line class="cursor" x1=${mid(hb)} x2=${mid(hb)} y1="12" y2=${h - PAD.b}></line>` : nothing}
        </svg>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host { display: block; }
      /* Filling a fixed-height grid cell: the charts share out its height. */
      :host([fill]) { height: 100%; }
      :host([fill]) ha-card { height: 100%; }
      ha-card { padding: 10px 8px 8px; box-sizing: border-box; overflow: hidden; }
      .title { font-size: 1rem; font-weight: 500; color: var(--primary-text-color); margin: 0 0 6px 8px; }
      .charts { display: flex; flex-direction: column; gap: 10px; min-height: 60px; }
      .msg { padding: 24px 8px; text-align: center; color: var(--secondary-text-color); font-size: 0.9rem; }
      .chart svg { display: block; touch-action: pan-y; }
      .legend { display: flex; align-items: center; gap: 14px; padding: 0 8px 0 ${PAD.l}px; font-size: 0.8rem; color: var(--secondary-text-color); min-height: 18px; }
      .readout { flex: 1; color: var(--primary-text-color); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .key { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
      .swatch { display: inline-block; }
      .swatch.line { width: 18px; height: 3px; border-radius: 2px; background: var(--speed-color); }
      .swatch.area { width: 14px; height: 10px; border-radius: 2px; background: color-mix(in srgb, var(--gust-color) 55%, transparent); border-top: 2px solid var(--gust-color); }
      .swatch.dot { width: 9px; height: 9px; border-radius: 50%; background: var(--speed-color); }
      .grid { stroke: color-mix(in srgb, var(--primary-text-color) 10%, transparent); stroke-width: 1; }
      .axis { stroke: color-mix(in srgb, var(--primary-text-color) 35%, transparent); stroke-width: 1; }
      .tick { stroke: color-mix(in srgb, var(--primary-text-color) 35%, transparent); }
      .ylabel, .tlabel, .avglabel { fill: var(--secondary-text-color); font-size: 11px; font-family: inherit; stroke: none; }
      .avglabel { fill: var(--primary-text-color); paint-order: stroke; stroke: var(--card-background-color, #1c1c1e); stroke-width: 3px; }
      .gust-area { fill: color-mix(in srgb, var(--gust-color) 45%, transparent); stroke: color-mix(in srgb, var(--gust-color) 80%, transparent); stroke-width: 1; stroke-linejoin: round; }
      .speed-line { fill: none; stroke: var(--speed-color); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
      .avg { stroke: color-mix(in srgb, var(--primary-text-color) 65%, transparent); stroke-width: 1.2; stroke-dasharray: 6 5; }
      .dot { fill: var(--speed-color); opacity: 0.9; }
      .cursor { stroke: var(--primary-text-color); stroke-width: 1; opacity: 0.5; pointer-events: none; }
      .pin path { stroke: none; }
      .pin.max path { fill: #ff7043; }
      .pin.latest path { fill: var(--gust-color); }
      .pin text { fill: #fff; stroke: none; font-size: 11px; font-weight: 600; font-family: inherit; }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-wind-history-card': WindHistoryCard;
  }
}
