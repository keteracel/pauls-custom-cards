import { LitElement, html, css, nothing, type CSSResultGroup } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import type { HomeAssistant } from 'custom-card-helpers';
import type { ScheduleCardConfig, SchedulePeriodConfig, ScheduleRowConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';
import {
  DAY, parseTime, formatTime, toEntityTime, stepStart, stepEnd, freeSlot, dayCode, type Span,
} from './schedule-model.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const ENTITY = /^[a-z_]+\.[a-z0-9_]+$/;
/** How long a value we've just sent is shown before HA confirms it. */
const PENDING_MS = 5000;

interface Period {
  index: number;
  cfg: SchedulePeriodConfig;
  enabled: boolean;
  start: number;
  end: number;
  temperature?: number;
  valid: boolean;
}

@customElement('paul-schedule-card')
export class ScheduleCard extends LitElement {

  @property({ attribute: false })
  public hass?: HomeAssistant;

  @state()
  private _config!: ScheduleCardConfig;

  /** The open editor: row and period index. */
  @state()
  private _selected?: { row: number; period: number };

  /** Values sent to HA but not yet reported back, so quick presses build on each other. */
  @state()
  private _pending: Record<string, { value: string; until: number }> = {};

  /** The mode chooser is open. */
  @state()
  private _choosing = false;

  private _clock?: number;

  /** The timeline's width in px, so a block only shows its temperature where it fits. */
  @state()
  private _trackWidth = 0;

  private _resize?: ResizeObserver;

  public static getStubConfig(): ScheduleCardConfig {
    const p = (g: string, i: number) => ({
      enabled: `input_boolean.${g}_${i}_on`,
      start: `input_datetime.${g}_${i}_start`,
      end: `input_datetime.${g}_${i}_end`,
      temperature: `input_number.${g}_${i}_temperature`,
    });
    return {
      type: 'custom:paul-schedule-card',
      rows: [
        { name: 'Weekdays', days: ['mon', 'tue', 'wed', 'thu', 'fri'], periods: [p('weekday', 1), p('weekday', 2)] },
        { name: 'Weekend', days: ['sat', 'sun'], periods: [p('weekend', 1), p('weekend', 2)] },
      ],
    };
  }

  public getGridOptions(): GridOptions {
    return { columns: 12, rows: 'auto', min_columns: 6 };
  }

  public getCardSize(): number {
    return 2 + (this._config ? this._visibleRows().length : 0);
  }

  /** The current mode option (undefined without a mode, or while it's unavailable). */
  private _mode(): string | undefined {
    if (!this._config.mode) return undefined;
    const v = this._value(this._config.mode);
    return v === undefined || v === 'unavailable' || v === 'unknown' ? undefined : v;
  }

  /** [config index, row] of the rows to show: those without `modes`, and with a mode, those for it. */
  private _visibleRows(): [number, ScheduleRowConfig][] {
    const mode = this._mode();
    return this._config.rows
      .map((row, r) => [r, row] as [number, ScheduleRowConfig])
      .filter(([, row]) => !row.modes || !this._config.mode || (mode !== undefined && row.modes.includes(mode)));
  }

  /** Minutes since midnight (local) of sun.sun's next dawn and dusk. */
  private _sunTimes(): { dawn: number; dusk: number } | undefined {
    const a = this.hass?.states['sun.sun']?.attributes as Record<string, unknown> | undefined;
    const mins = (v: unknown) => {
      const d = typeof v === 'string' ? new Date(v) : undefined;
      return d && !Number.isNaN(d.getTime()) ? d.getHours() * 60 + d.getMinutes() : NaN;
    };
    const dawn = mins(a?.next_dawn);
    const dusk = mins(a?.next_dusk);
    return Number.isFinite(dawn) && Number.isFinite(dusk) ? { dawn, dusk } : undefined;
  }

  private _chooseMode(option: string): void {
    const mode = this._config.mode;
    if (!mode) return;
    this._send(mode, option, mode.split('.')[0], 'select_option', { option });
    this._choosing = false;
  }

  public setConfig(config: ScheduleCardConfig): void {
    if (!Array.isArray(config.rows) || !config.rows.length) {
      throw new Error('[paul-schedule-card] rows must be a list, e.g. [{ name: Weekdays, periods: [...] }].');
    }
    if (config.mode_picker != null && !['cog', 'select'].includes(config.mode_picker)) {
      throw new Error('[paul-schedule-card] mode_picker is cog or select.');
    }
    if (config.mode != null && (!ENTITY.test(config.mode) || !/^(input_select|select)\./.test(config.mode))) {
      throw new Error('[paul-schedule-card] mode must be an input_select or select.');
    }
    config.rows.forEach((row, r) => {
      if (!row || typeof row.name !== 'string') throw new Error(`[paul-schedule-card] rows[${r}] needs a name.`);
      if (row.modes != null && !(Array.isArray(row.modes) && row.modes.every((m) => typeof m === 'string'))) {
        throw new Error(`[paul-schedule-card] rows[${r}].modes must be a list of the mode's options.`);
      }
      if (row.sun != null) {
        if (row.sun !== 'day' && row.sun !== 'night') throw new Error(`[paul-schedule-card] rows[${r}].sun must be day or night.`);
        if (row.periods != null) throw new Error(`[paul-schedule-card] rows[${r}]: a sun row has no periods.`);
      } else if (!Array.isArray(row.periods) || !row.periods.length) {
        throw new Error(`[paul-schedule-card] rows[${r}] needs a list of periods (or sun: day / night).`);
      }
      for (const d of row.days ?? []) {
        if (!DAYS.includes(d)) throw new Error(`[paul-schedule-card] rows[${r}].days: "${d}" isn't one of ${DAYS.join(', ')}.`);
      }
      (row.periods ?? []).forEach((p, i) => {
        for (const key of ['enabled', 'start', 'end'] as const) {
          if (typeof p?.[key] !== 'string' || !ENTITY.test(p[key])) {
            throw new Error(`[paul-schedule-card] rows[${r}].periods[${i}].${key} must be an entity ID.`);
          }
        }
        for (const key of ['start', 'end'] as const) {
          if (!p[key].startsWith('input_datetime.')) {
            throw new Error(`[paul-schedule-card] rows[${r}].periods[${i}].${key} must be an input_datetime.`);
          }
        }
        if (p.temperature != null && (!ENTITY.test(p.temperature) || !/^(input_number|number)\./.test(p.temperature))) {
          throw new Error(`[paul-schedule-card] rows[${r}].periods[${i}].temperature must be an input_number or number.`);
        }
      });
    });
    if (config.step_minutes != null && !(Number.isInteger(config.step_minutes) && config.step_minutes > 0 && 60 % config.step_minutes === 0)) {
      throw new Error('[paul-schedule-card] step_minutes must divide an hour, e.g. 5, 10, 15 or 30.');
    }
    this._config = config;
    this._selected = undefined;
    this._choosing = false;
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    // Moves the "now" line along.
    this._clock = window.setInterval(() => this.requestUpdate(), 60_000);
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearInterval(this._clock);
    this._resize?.disconnect();
    this._resize = undefined;
  }

  protected override updated(): void {
    // The editor is a modal <dialog>: drawn above the whole page, so the card keeps its
    // height wherever it is. Open it while a period is selected.
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog.popup');
    if (dialog) {
      const want = !!this._selected || this._choosing;
      if (want && !dialog.open) dialog.showModal?.();
      else if (!want && dialog.open) dialog.close();
    }
    const track = this.renderRoot.querySelector('.track');
    if (track && !this._resize && typeof ResizeObserver !== 'undefined') {
      this._resize = new ResizeObserver(([e]) => { this._trackWidth = e.contentRect.width; });
      this._resize.observe(track);
    }
  }

  private get _step(): number {
    return this._config.step_minutes ?? 15;
  }

  /** An entity's state, or the value we've just sent it while HA catches up. */
  private _value(entityId: string): string | undefined {
    const actual = this.hass?.states[entityId]?.state;
    const pending = this._pending[entityId];
    if (pending && pending.until > Date.now() && pending.value !== actual) return pending.value;
    return actual;
  }

  private _periods(row: ScheduleRowConfig): Period[] {
    return (row.periods ?? []).map((cfg, index) => {
      const start = parseTime(this._value(cfg.start));
      const end = parseTime(this._value(cfg.end), true);
      const t = cfg.temperature ? Number(this._value(cfg.temperature)) : undefined;
      return {
        index, cfg,
        enabled: this._value(cfg.enabled) === 'on',
        start, end,
        temperature: t !== undefined && Number.isFinite(t) ? t : undefined,
        valid: Number.isFinite(start) && Number.isFinite(end) && end > start,
      };
    });
  }

  private _send(entityId: string, value: string, domain: string, service: string, data: Record<string, unknown>): void {
    this._pending = { ...this._pending, [entityId]: { value, until: Date.now() + PENDING_MS } };
    this.hass?.callService(domain, service, { entity_id: entityId, ...data })
      ?.catch?.(() => {
        const { [entityId]: _, ...rest } = this._pending;
        this._pending = rest;
      });
  }

  private _setTime(entityId: string, mins: number): void {
    const time = toEntityTime(mins);
    this._send(entityId, time, 'input_datetime', 'set_datetime', { time });
  }

  private _setOn(entityId: string, on: boolean): void {
    this._send(entityId, on ? 'on' : 'off', 'homeassistant', on ? 'turn_on' : 'turn_off', {});
  }

  private _others(periods: Period[], self: Period): Span[] {
    return periods.filter((p) => p !== self && p.enabled && p.valid);
  }

  private _stepTime(row: number, period: number, which: 'start' | 'end', delta: number): void {
    const periods = this._periods(this._config.rows[row]);
    const p = periods[period];
    if (!p?.valid) return;
    const others = this._others(periods, p);
    if (which === 'start') this._setTime(p.cfg.start, stepStart(p, others, delta, this._step));
    else this._setTime(p.cfg.end, stepEnd(p, others, delta, this._step));
  }

  private _stepTemperature(row: number, period: number, dir: 1 | -1): void {
    const cfg = this._config.rows[row].periods?.[period];
    if (!cfg) return;
    const entity = cfg.temperature ? this.hass?.states[cfg.temperature] : undefined;
    if (!cfg.temperature || !entity) return;
    const a = entity.attributes as Record<string, unknown>;
    const step = Number(a.step) || 0.5;
    const min = Number.isFinite(Number(a.min)) ? Number(a.min) : -Infinity;
    const max = Number.isFinite(Number(a.max)) ? Number(a.max) : Infinity;
    const cur = Number(this._value(cfg.temperature));
    if (!Number.isFinite(cur)) return;
    const next = Math.min(max, Math.max(min, Math.round((cur + dir * step) / step) * step));
    const value = Number(next.toFixed(3));
    const domain = cfg.temperature.split('.')[0];
    this._send(cfg.temperature, String(value), domain, 'set_value', { value });
  }

  private _add(row: number): void {
    const periods = this._periods(this._config.rows[row]);
    const free = periods.find((p) => !p.enabled);
    const slot = freeSlot(periods.filter((p) => p.enabled && p.valid), this._step);
    if (!free || !slot) return;
    this._setTime(free.cfg.start, slot.start);
    this._setTime(free.cfg.end, slot.end);
    this._setOn(free.cfg.enabled, true);
    this._selected = { row, period: free.index };
  }

  private _delete(row: number, period: number): void {
    const cfg = this._config.rows[row].periods?.[period];
    if (cfg) this._setOn(cfg.enabled, false);
    this._selected = undefined;
  }

  private _select(row: number, period: number): void {
    const same = this._selected?.row === row && this._selected?.period === period;
    this._selected = same ? undefined : { row, period };
  }

  private _unit(cfg: SchedulePeriodConfig): string {
    const u = cfg.temperature ? this.hass?.states[cfg.temperature]?.attributes.unit_of_measurement : undefined;
    return typeof u === 'string' ? u : '';
  }

  private _formatTemp(t: number | undefined, cfg: SchedulePeriodConfig, short = false): string {
    if (t === undefined) return '';
    const unit = this._unit(cfg);
    const n = Number.isInteger(t) ? String(t) : t.toFixed(1);
    if (short) return `${n}°`;
    return unit ? `${n} ${unit}` : n;
  }

  protected render() {
    if (!this._config) return nothing;
    const now = new Date();
    const today = dayCode(now);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const color = this._config.color ?? 'var(--state-climate-heat-color, #ff8100)';
    const sel = this._selected;
    const rows = this._visibleRows();

    return html`
      <ha-card style=${styleMap({ '--schedule-color': color })}>
        ${this._config.title ? html`<div class="title">${this._config.title}</div>` : nothing}
        ${this._config.mode && this._config.mode_picker === 'select' ? this._renderSelect() : nothing}
        <div class="grid">
          <div></div>
          <div class="axis">
            ${[0, 6, 12, 18, 24].map((h) => html`<span style=${styleMap({ left: `${(h / 24) * 100}%` })}>${String(h).padStart(2, '0')}</span>`)}
          </div>
          ${this._config.mode && this._config.mode_picker !== 'select'
            ? html`<button class="cog" title="Change the schedule" aria-label="Change the schedule" @click=${() => { this._choosing = true; }}><ha-icon icon="mdi:cog"></ha-icon></button>`
            : html`<div></div>`}
          ${rows.length
            ? rows.map(([r, row]) => (row.sun ? this._renderSunRow(row, today, nowMins) : this._renderRow(row, r, today, nowMins)))
            : html`<div></div><div class="track empty">Schedule unavailable</div><div></div>`}
        </div>
      </ha-card>
      <dialog
        class="popup"
        style=${styleMap({ '--schedule-color': color })}
        aria-label=${this._choosing ? 'Change the schedule' : 'Edit period'}
        @close=${() => { this._selected = undefined; this._choosing = false; }}
        @click=${(e: Event) => { if (e.target === e.currentTarget) { this._selected = undefined; this._choosing = false; } }}
      >${this._choosing ? this._renderChooser() : sel ? this._renderEditor(sel.row, sel.period) : nothing}</dialog>
    `;
  }

  private _renderRow(row: ScheduleRowConfig, r: number, today: string, nowMins: number) {
    const periods = this._periods(row);
    const isToday = row.days?.includes(today) ?? false;
    const canAdd = periods.some((p) => !p.enabled) && !!freeSlot(periods.filter((p) => p.enabled && p.valid), this._step);
    return html`
      <div class="label ${isToday ? 'today' : ''}">${row.name}</div>
      <div class="track">
        ${[6, 12, 18].map((h) => html`<span class="tick" style=${styleMap({ left: `${(h / 24) * 100}%` })}></span>`)}
        ${periods.filter((p) => p.enabled && p.valid).map((p) => {
          const selected = this._selected?.row === r && this._selected?.period === p.index;
          const width = ((p.end - p.start) / DAY) * 100;
          const label = `${row.name}, ${formatTime(p.start)} to ${formatTime(p.end)}${p.temperature !== undefined ? `, ${this._formatTemp(p.temperature, p.cfg)}` : ''}`;
          return html`<button
            class="block ${selected ? 'selected' : ''}"
            style=${styleMap({ left: `${(p.start / DAY) * 100}%`, width: `${width}%` })}
            title=${label}
            aria-label=${label}
            aria-pressed=${selected ? 'true' : 'false'}
            @click=${() => this._select(r, p.index)}
          >${this._fits(this._formatTemp(p.temperature, p.cfg, true), width) ? this._formatTemp(p.temperature, p.cfg, true) : ''}</button>`;
        })}
        ${isToday ? html`<span class="now" style=${styleMap({ left: `${(nowMins / DAY) * 100}%` })}></span>` : nothing}
      </div>
      <button class="add" title="Add a period" aria-label=${`Add a period to ${row.name}`} ?disabled=${!canAdd} @click=${() => this._add(r)}>
        <ha-icon icon="mdi:plus"></ha-icon>
      </button>
    `;
  }

  /** A read-only row from sun.sun: dawn to dusk (`day`) or dusk to dawn (`night`). */
  private _renderSunRow(row: ScheduleRowConfig, today: string, nowMins: number) {
    const t = this._sunTimes();
    const isToday = row.days ? row.days.includes(today) : true;
    const spans: { start: number; end: number; text: string; title: string }[] = !t ? []
      : row.sun === 'day'
        ? [{ start: t.dawn, end: t.dusk, text: `${formatTime(t.dawn)}–${formatTime(t.dusk)}`, title: `On at dawn, ${formatTime(t.dawn)}, off at dusk, ${formatTime(t.dusk)}` }]
        : [
          { start: 0, end: t.dawn, text: `to ${formatTime(t.dawn)}`, title: `On until dawn, ${formatTime(t.dawn)}` },
          { start: t.dusk, end: DAY, text: `from ${formatTime(t.dusk)}`, title: `On from dusk, ${formatTime(t.dusk)}` },
        ];
    return html`
      <div class="label ${isToday ? 'today' : ''}">${row.name}</div>
      <div class="track" title=${t ? spans.map((s) => s.title).join('; ') : 'Dawn and dusk times unavailable'}>
        ${[6, 12, 18].map((h) => html`<span class="tick" style=${styleMap({ left: `${(h / 24) * 100}%` })}></span>`)}
        ${spans.filter((s) => s.end > s.start).map((s) => {
          const width = ((s.end - s.start) / DAY) * 100;
          return html`<span class="block sun" role="img" aria-label=${s.title}
            style=${styleMap({ left: `${(s.start / DAY) * 100}%`, width: `${width}%` })}>${this._fits(s.text, width) ? s.text : ''}</span>`;
        })}
        ${!t ? html`<span class="empty">Dawn and dusk unavailable</span>` : nothing}
        ${isToday ? html`<span class="now" style=${styleMap({ left: `${(nowMins / DAY) * 100}%` })}></span>` : nothing}
      </div>
      <div></div>
    `;
  }

  /** `mode_picker: select`: the mode's options as a drop-down above the timetable. */
  private _renderSelect() {
    const mode = this._config.mode!;
    const options = (this.hass?.states[mode]?.attributes.options as string[] | undefined) ?? [];
    const current = this._mode();
    return html`<label class="mode-select">
      <span>${this._config.mode_name ?? 'Schedule'}</span>
      <span class="select-wrap">
        <select aria-label=${this._config.mode_name ?? 'Schedule'} ?disabled=${!options.length}
          @change=${(e: Event) => this._chooseMode((e.target as HTMLSelectElement).value)}>
          ${current === undefined ? html`<option value="" selected disabled>Unavailable</option>` : nothing}
          ${options.map((o) => html`<option value=${o} ?selected=${o === current}>${o}</option>`)}
        </select>
        <ha-icon icon="mdi:menu-down"></ha-icon>
      </span>
    </label>`;
  }

  /** The ⚙'s chooser: the mode entity's options, the current one ticked. */
  private _renderChooser() {
    const mode = this._config.mode;
    const options = mode ? this.hass?.states[mode]?.attributes.options : undefined;
    const current = this._mode();
    return html`
      <div class="editor">
        <div class="ehead">
          <span>Schedule</span>
          <button class="close" aria-label="Close" @click=${() => { this._choosing = false; }}><ha-icon icon="mdi:close"></ha-icon></button>
        </div>
        <div class="options" role="radiogroup" aria-label="Schedule">
          ${Array.isArray(options) && options.length
            ? options.map((o) => html`<button class="option ${o === current ? 'current' : ''}" role="radio"
                aria-checked=${o === current ? 'true' : 'false'} @click=${() => this._chooseMode(String(o))}>
                <span>${o}</span>${o === current ? html`<ha-icon icon="mdi:check"></ha-icon>` : nothing}
              </button>`)
            : html`<span class="slabel">The schedule's options aren't available.</span>`}
        </div>
      </div>
    `;
  }

  /** Whether `text` fits in a block `widthPct` of the timeline wide (about 6px a character at 0.75rem). */
  private _fits(text: string, widthPct: number): boolean {
    const px = (widthPct / 100) * (this._trackWidth || 300);
    return text.length > 0 && px >= text.length * 6 + 4;
  }

  private _stepper(label: string, value: string, minus: () => void, plus: () => void, disabled = false) {
    return html`
      <div class="stepper">
        <span class="slabel">${label}</span>
        <button class="sbtn" aria-label=${`${label} down`} ?disabled=${disabled} @click=${minus}><ha-icon icon="mdi:minus"></ha-icon></button>
        <span class="svalue">${value}</span>
        <button class="sbtn" aria-label=${`${label} up`} ?disabled=${disabled} @click=${plus}><ha-icon icon="mdi:plus"></ha-icon></button>
      </div>
    `;
  }

  /** The row's timeline in the popup, so the period can be seen moving among its neighbours. */
  private _renderPreview(row: ScheduleRowConfig, selected: number) {
    return html`
      <div class="track preview" aria-hidden="true">
        ${[6, 12, 18].map((h) => html`<span class="tick" style=${styleMap({ left: `${(h / 24) * 100}%` })}></span>`)}
        ${this._periods(row).filter((p) => p.enabled && p.valid).map((p) => html`<span
          class="block ${p.index === selected ? 'selected' : ''}"
          style=${styleMap({ left: `${(p.start / DAY) * 100}%`, width: `${((p.end - p.start) / DAY) * 100}%` })}
        ></span>`)}
      </div>
    `;
  }

  private _renderEditor(r: number, i: number) {
    const row = this._config.rows[r];
    const p = this._periods(row)[i];
    if (!p || !p.enabled) return nothing;
    const step = this._step;
    return html`
      <div class="editor">
        <div class="ehead">
          <span>${row.name} · ${p.valid ? `${formatTime(p.start)}–${formatTime(p.end)}` : 'times unavailable'}</span>
          <button class="close" aria-label="Close" @click=${() => { this._selected = undefined; }}><ha-icon icon="mdi:close"></ha-icon></button>
        </div>
        ${this._renderPreview(row, i)}
        ${this._stepper('Start', p.valid ? formatTime(p.start) : '—', () => this._stepTime(r, i, 'start', -step), () => this._stepTime(r, i, 'start', step), !p.valid)}
        ${this._stepper('End', p.valid ? formatTime(p.end) : '—', () => this._stepTime(r, i, 'end', -step), () => this._stepTime(r, i, 'end', step), !p.valid)}
        ${p.cfg.temperature
          ? this._stepper('Temperature', p.temperature !== undefined ? this._formatTemp(p.temperature, p.cfg) : '—',
              () => this._stepTemperature(r, i, -1), () => this._stepTemperature(r, i, 1), p.temperature === undefined)
          : nothing}
        <button class="delete" @click=${() => this._delete(r, i)}><ha-icon icon="mdi:delete-outline"></ha-icon>Delete period</button>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host { display: block; }
      ha-card { padding: 12px 12px 14px; box-sizing: border-box; }
      .title { font-size: 1rem; font-weight: 500; color: var(--primary-text-color); margin: 0 0 8px 2px; }
      .grid {
        display: grid;
        grid-template-columns: auto 1fr 40px;
        align-items: center;
        column-gap: 10px;
        row-gap: 8px;
      }
      .axis { position: relative; height: 14px; font-size: 0.7rem; color: var(--secondary-text-color); }
      .axis span { position: absolute; transform: translateX(-50%); }
      .axis span:first-child { transform: none; }
      .axis span:last-child { transform: translateX(-100%); }
      .label { font-size: 0.85rem; font-weight: 500; color: var(--secondary-text-color); white-space: nowrap; }
      .label.today { color: var(--primary-text-color); }
      .track {
        position: relative;
        height: 40px;
        border-radius: 8px;
        background: color-mix(in srgb, var(--primary-text-color) 7%, transparent);
        overflow: hidden;
      }
      .tick { position: absolute; top: 0; bottom: 0; width: 1px; background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); }
      .block {
        position: absolute;
        top: 4px;
        bottom: 4px;
        min-width: 6px;
        padding: 0;
        border: none;
        border-radius: 6px;
        background: color-mix(in srgb, var(--schedule-color) 75%, transparent);
        color: #fff;
        font: inherit;
        font-size: 0.75rem;
        font-weight: 600;
        cursor: pointer;
        overflow: hidden;
        white-space: nowrap;
        -webkit-tap-highlight-color: transparent;
      }
      /* Taller invisible touch target than the block itself. */
      .block::before { content: ''; position: absolute; inset: -4px 0; }
      .block.selected { background: var(--schedule-color); box-shadow: 0 0 0 2px var(--primary-text-color); }
      .block:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 1px; }
      .now { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--primary-text-color); opacity: 0.85; pointer-events: none; }
      .add, .sbtn, .close {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        padding: 0;
        border: none;
        border-radius: 50%;
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);
        color: var(--primary-text-color);
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .add:disabled, .sbtn:disabled { opacity: 0.35; cursor: default; }
      /* On the hour axis, above the + buttons; negative margins keep the axis row short. */
      .mode-select {
        display: flex; align-items: center; gap: 12px; margin: 0 0 12px;
        font-size: .9rem; color: var(--secondary-text-color);
      }
      .select-wrap { position: relative; flex: 1; max-width: 280px; }
      .mode-select select {
        width: 100%; height: 40px; padding: 0 36px 0 12px; border-radius: 10px; appearance: none;
        font: inherit; font-size: .95rem; font-weight: 600; cursor: pointer;
        color: var(--primary-text-color);
        background: color-mix(in srgb, var(--secondary-text-color) 12%, var(--card-background-color, #fff));
        border: 1px solid var(--divider-color, rgba(255, 255, 255, 0.12));
      }
      .mode-select select:focus-visible { outline: 2px solid var(--schedule-color); outline-offset: 1px; }
      .mode-select option { color: var(--primary-text-color); background: var(--card-background-color, #fff); }
      .select-wrap ha-icon { position: absolute; right: 8px; top: 8px; pointer-events: none; color: var(--secondary-text-color); }
      .cog {
        display: flex; align-items: center; justify-content: center;
        justify-self: center;
        width: 32px; height: 32px; margin: -9px 0;
        padding: 0; border: none; border-radius: 50%;
        background: none; color: var(--secondary-text-color);
        cursor: pointer; -webkit-tap-highlight-color: transparent;
      }
      .cog:hover, .cog:focus-visible { color: var(--primary-text-color); background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .block.sun { display: flex; align-items: center; justify-content: center; cursor: default; }
      .block.sun::before { content: none; }
      .empty { display: flex; align-items: center; justify-content: center; height: 100%; font-size: 0.8rem; color: var(--secondary-text-color); }
      .track.empty { display: flex; align-items: center; justify-content: center; font-size: 0.8rem; color: var(--secondary-text-color); }
      .options { display: flex; flex-direction: column; gap: 6px; }
      .option {
        display: flex; align-items: center; justify-content: space-between;
        min-height: 48px; padding: 0 14px;
        border: 1px solid color-mix(in srgb, var(--primary-text-color) 12%, transparent);
        border-radius: 10px;
        background: none; color: var(--primary-text-color);
        font: inherit; font-size: 0.95rem; text-align: left; cursor: pointer;
      }
      .option.current { border-color: var(--schedule-color); background: color-mix(in srgb, var(--schedule-color) 15%, transparent); font-weight: 500; }
      dialog.popup {
        width: min(380px, calc(100vw - 32px));
        max-height: calc(100vh - 32px);
        padding: 0;
        border: 1px solid color-mix(in srgb, var(--schedule-color) 35%, transparent);
        border-radius: var(--ha-card-border-radius, 12px);
        background: var(--card-background-color, var(--ha-card-background, #1c1c1e));
        color: var(--primary-text-color);
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
        overflow: auto;
      }
      dialog.popup::backdrop { background: rgba(0, 0, 0, 0.55); }
      .editor {
        padding: 12px 14px 14px;
        background: color-mix(in srgb, var(--schedule-color) 8%, transparent);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .track.preview { height: 24px; border-radius: 6px; }
      .track.preview .block { top: 3px; bottom: 3px; border-radius: 4px; cursor: default; }
      .ehead { display: flex; align-items: center; justify-content: space-between; font-weight: 500; color: var(--primary-text-color); }
      .close { width: 32px; height: 32px; background: none; }
      .stepper { display: grid; grid-template-columns: 1fr 44px 96px 44px; align-items: center; gap: 6px; }
      .slabel { color: var(--secondary-text-color); font-size: 0.9rem; }
      .sbtn { width: 44px; height: 44px; }
      .svalue { text-align: center; font-size: 1.1rem; font-weight: 500; color: var(--primary-text-color); font-variant-numeric: tabular-nums; }
      .delete {
        align-self: flex-start;
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 2px;
        padding: 8px 12px 8px 8px;
        border: none;
        border-radius: 18px;
        background: none;
        color: var(--error-color, #db4437);
        font: inherit;
        font-size: 0.9rem;
        cursor: pointer;
      }
      ha-icon { --mdc-icon-size: 20px; }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-schedule-card': ScheduleCard;
  }
}
