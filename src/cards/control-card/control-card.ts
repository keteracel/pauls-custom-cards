import { LitElement, html, css, nothing, type CSSResultGroup, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { ref } from 'lit/directives/ref.js';
import type { HomeAssistant } from 'custom-card-helpers';
import type { ControlCardConfig, ControlPopupConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';
import '../popup-card/popup-card.js';
import type { PopupCard } from '../popup-card/popup-card.js';

const ON = new Set(['on', 'open', 'heat', 'heating', 'active', 'true']);
/** How long a switch we've just pressed shows its new state before HA confirms it. */
const PENDING_MS = 4000;

type Entity = { state: string; attributes: Record<string, unknown> };

/**
 * One device on one card: what it's doing now, and the things you do every day (switch it,
 * override the schedule and resume it, boost). ⚙ opens its settings (the schedule) and (i)
 * its details, each a pop-up of any cards.
 */
@customElement('paul-control-card')
export class ControlCard extends LitElement {

  @property({ attribute: false })
  public hass?: HomeAssistant;

  @state()
  private _config!: ControlCardConfig;

  /** A switch state we've asked for, shown until HA reports it (or PENDING_MS). */
  @state()
  private _pending?: { state: string; until: number };

  /** A boost temperature we've asked for, so quick −/+ presses add up. */
  @state()
  private _pendingTarget?: { value: number; until: number };

  /** Ticks each minute while boosting, so the time left counts down. */
  @state()
  private _now = Date.now();

  private _clock?: number;

  public static getStubConfig(): ControlCardConfig {
    return { type: 'custom:paul-control-card', name: 'Socket', icon: 'mdi:power-socket-uk', entity: 'switch.socket' };
  }

  public getGridOptions(): GridOptions {
    const compact = this._config?.layout === 'compact';
    return { columns: 12, rows: compact ? 2 : 3, min_columns: 6 };
  }

  public setConfig(config: ControlCardConfig): void {
    if (!config || typeof config.name !== 'string' || !config.name) throw new Error('[paul-control-card] name is required.');
    if (!config.entity && !config.temperature && !config.boost) {
      throw new Error('[paul-control-card] give an entity to switch, or a temperature and boost for heating.');
    }
    if (config.layout && !['large', 'compact'].includes(config.layout)) throw new Error('[paul-control-card] layout is large or compact.');
    this._config = config;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._clock = window.setInterval(() => { this._now = Date.now(); }, 30_000);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearInterval(this._clock);
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has('hass') && this.hass) {
      this.renderRoot.querySelectorAll<PopupCard>('paul-popup-card').forEach((p) => { p.hass = this.hass; });
    }
  }

  private _e(id?: string): Entity | undefined {
    return id ? (this.hass?.states[id] as Entity | undefined) : undefined;
  }

  private _isOn(id?: string): boolean {
    const s = this._e(id)?.state;
    return !!s && ON.has(s);
  }

  /** The switch's state, or the one we've just asked for. */
  private _switchOn(): boolean {
    const p = this._pending;
    const real = this._e(this._config.entity)?.state;
    if (p && Date.now() < p.until && real !== p.state) return p.state === 'on';
    return real === 'on';
  }

  private _fmt(id?: string, digits?: number): string {
    const e = this._e(id);
    if (!e) return '—';
    if (['unavailable', 'unknown'].includes(e.state)) return '—';
    const n = Number(e.state);
    const unit = (e.attributes.unit_of_measurement as string | undefined) ?? '';
    if (Number.isNaN(n)) return e.state;
    if (unit === 'W' && Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)} kW`;
    const text = digits === undefined ? String(Math.round(n * 10) / 10) : n.toFixed(digits);
    return unit ? `${text}${unit.startsWith('°') ? '' : ' '}${unit}` : text;
  }

  private _call(domain: string, service: string, entityId: string, data: Record<string, unknown> = {}): void {
    void this.hass?.callService(domain, service, { entity_id: entityId, ...data });
  }

  private _toggle(): void {
    const id = this._config.entity;
    if (!id) return;
    const next = this._switchOn() ? 'off' : 'on';
    this._pending = { state: next, until: Date.now() + PENDING_MS };
    this._call(id.split('.')[0], next === 'on' ? 'turn_on' : 'turn_off', id);
    window.setTimeout(() => this.requestUpdate(), PENDING_MS + 50);
  }

  /** Back to what the schedule wants now. */
  private _resume(): void {
    const id = this._config.entity;
    if (!id) return;
    const want = this._isOn(this._config.scheduled) ? 'on' : 'off';
    this._pending = { state: want, until: Date.now() + PENDING_MS };
    this._call(id.split('.')[0], want === 'on' ? 'turn_on' : 'turn_off', id);
  }

  /** The device status pill: its text ("SuspendedEV" → "Suspended EV") and colour. */
  private _deviceStatus() {
    const d = this._config.device_status;
    if (!d) return nothing;
    const raw = this._e(d.entity)?.state ?? 'unavailable';
    const bad = d.bad ?? ['unavailable', 'unknown', 'Faulted', 'Unavailable'];
    const level = bad.includes(raw) || (!d.bad && ['unavailable', 'unknown'].includes(raw)) ? 'bad'
      : d.warn?.includes(raw) ? 'warn' : d.good?.includes(raw) ? 'good' : 'plain';
    const text = raw === 'unavailable' ? 'Offline' : raw === 'unknown' ? 'Unknown'
      : raw.replace(/([a-z])([A-Z])/g, '$1 $2');
    return html`<span class="device-status ${level}" title=${raw}><span class="dot"></span>${text}</span>`;
  }

  private _boosting(): boolean {
    return this._e(this._config.boost)?.state === 'active';
  }

  private _boostLeft(short = false): string {
    const ends = this._e(this._config.boost)?.attributes.finishes_at as string | undefined;
    if (!ends) return '';
    const mins = Math.max(0, Math.ceil((Date.parse(ends) - this._now) / 60_000));
    const left = mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`;
    return short ? left : `${left} left`;
  }

  private _boostTap(): void {
    const id = this._config.boost;
    if (id) this._call('timer', this._boosting() ? 'cancel' : 'start', id);
  }

  private _boostValue(): number | undefined {
    const p = this._pendingTarget;
    if (p && Date.now() < p.until) return p.value;
    const n = Number(this._e(this._config.boost_target)?.state);
    return Number.isNaN(n) ? undefined : n;
  }

  private _step(dir: 1 | -1): void {
    const id = this._config.boost_target;
    const e = this._e(id);
    const cur = this._boostValue();
    if (!id || !e || cur === undefined) return;
    const a = e.attributes as { step?: number; min?: number; max?: number };
    const step = Number(a.step) || 0.5;
    const next = Math.min(Number(a.max ?? 99), Math.max(Number(a.min ?? 0), Math.round((cur + dir * step) / step) * step));
    this._pendingTarget = { value: next, until: Date.now() + PENDING_MS };
    this._call('input_number', 'set_value', id, { value: next });
  }

  private _open(which: 'settings' | 'details'): void {
    this.renderRoot.querySelector<PopupCard>(`paul-popup-card.${which}`)?.open();
  }

  private _popup(which: 'settings' | 'details', cfg?: ControlPopupConfig) {
    if (!cfg) return nothing;
    const title = cfg.title ?? `${this._config.name} · ${which === 'settings' ? 'Settings' : 'Details'}`;
    const popupCfg = {
      type: 'custom:paul-popup-card', name: title, title, show_row: false,
      ...(cfg.sections ? { sections: cfg.sections } : { cards: cfg.cards }),
      ...(cfg.max_columns ? { max_columns: cfg.max_columns } : {}),
    };
    return html`<paul-popup-card class=${which} .hass=${this.hass}
      ${ref((el) => { if (el && (el as PopupCard & { _cfgKey?: string })._cfgKey !== JSON.stringify(popupCfg)) {
        (el as PopupCard & { _cfgKey?: string })._cfgKey = JSON.stringify(popupCfg);
        (el as PopupCard).setConfig(popupCfg as never);
      } })}></paul-popup-card>`;
  }

  protected render() {
    if (!this._config) return nothing;
    const c = this._config;
    const compact = c.layout === 'compact';
    const heating = !!(c.boost || c.temperature);
    const on = heating ? this._isOn(c.active) || this._boosting() : this._switchOn();
    const scheduleOn = c.schedule ? this._isOn(c.schedule) : undefined;
    const overriding = !!(c.entity && scheduleOn && c.scheduled && this._e(c.scheduled)
      && this._switchOn() !== this._isOn(c.scheduled));
    let status = this._e(c.status)?.state ?? (c.entity ? (this._switchOn() ? 'On' : 'Off') : '');
    // Compact heating has no reading row: the room temperature leads the status.
    // While heating it's the room and target, ↑ for heating: "20.5°C ↑ 21.0°".
    if (compact && heating && c.temperature) {
      const target = c.target ? this._e(c.target) : undefined;
      const t = target && !Number.isNaN(Number(target.state)) ? `${Number(target.state).toFixed(1)}°` : undefined;
      status = on && t ? `${this._fmt(c.temperature, 1)} ↑ ${t}${this._boosting() ? ' · Boost' : ''}`
        : `${this._fmt(c.temperature, 1)}${status ? ` · ${status}` : ''}`;
    }
    const mode = scheduleOn === undefined ? '' : scheduleOn ? 'Schedule' : 'Manual';
    const color = c.color ?? (heating ? 'var(--state-climate-heat-color, #ff8100)' : 'var(--state-switch-on-color, var(--primary-color))');

    return html`
      <ha-card class=${[compact ? 'compact' : 'large', on ? 'on' : 'off'].join(' ')} style=${styleMap({ '--control-color': color })}>
        <div class="inner">
        <div class="head">
          <div class="icon"><ha-icon icon=${c.icon ?? (heating ? 'mdi:heating-coil' : 'mdi:power-socket-uk')}></ha-icon></div>
          <div class="titles">
            <div class="name">${c.name}</div>
            <div class="status">
              ${mode ? html`<span class="mode ${scheduleOn ? 'sched' : 'manual'}">
                <ha-icon icon=${scheduleOn ? 'mdi:calendar-clock' : 'mdi:hand-back-right'}></ha-icon>${mode}</span>` : nothing}
              ${status && status !== mode ? html`<span class="text">${status}</span>` : nothing}
            </div>
          </div>
          ${c.details ? html`<button class="round" aria-label="Details" @click=${() => this._open('details')}>
            <ha-icon icon="mdi:information-outline"></ha-icon></button>` : nothing}
          ${c.settings ? html`<button class="round" aria-label="Settings" @click=${() => this._open('settings')}>
            <ha-icon icon="mdi:cog"></ha-icon></button>` : nothing}
        </div>
        ${heating ? this._heatingBody(compact) : this._switchBody(compact, overriding)}
        </div>
      </ha-card>
      ${this._popup('settings', c.settings)}
      ${this._popup('details', c.details)}
    `;
  }

  private _switch() {
    const on = this._switchOn();
    return html`<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked=${on ? 'true' : 'false'}
      aria-label=${`${this._config.name} ${on ? 'on' : 'off'}`} @click=${this._toggle}>
      <span class="knob"></span><span class="label">${on ? 'On' : 'Off'}</span></button>`;
  }

  private _switchBody(compact: boolean, overriding: boolean) {
    const c = this._config;
    const readings = c.readings ?? [];
    const [first, ...rest] = readings;
    const override = overriding ? html`<div class="override">
        <ha-icon icon="mdi:hand-back-right"></ha-icon>
        <span>Overriding the schedule</span>
        <button class="resume" @click=${this._resume}>Resume schedule</button>
      </div>` : nothing;
    if (compact) {
      return html`<div class="row readings-row">
          ${readings.slice(0, overriding && c.device_status ? 0 : overriding || c.device_status ? 1 : 2).map((r) => html`<span class="chip"><ha-icon icon=${r.icon ?? 'mdi:flash'}></ha-icon>${this._fmt(r.entity)}</span>`)}
          ${this._deviceStatus()}
          <span class="spacer"></span>
          ${overriding ? html`<button class="resume" @click=${this._resume}>Resume</button>` : nothing}
          ${c.entity ? this._switch() : nothing}
        </div>`;
    }
    return html`
      <div class="row main">
        <div class="big">
          ${first ? html`<div class="value-row"><span class="value">${this._fmt(first.entity)}</span>${this._deviceStatus()}</div>
            <div class="label">${first.name ?? 'Power'}${rest.map((r) => html` · ${r.name ?? ''} <b>${this._fmt(r.entity)}</b>`)}</div>` : nothing}
        </div>
        ${c.entity ? this._switch() : nothing}
      </div>
      ${override}`;
  }

  private _heatingBody(compact: boolean) {
    const c = this._config;
    const boosting = this._boosting();
    const value = this._boostValue();
    const unit = (this._e(c.boost_target)?.attributes.unit_of_measurement as string | undefined) ?? '°C';
    const boost = c.boost ? html`
      <div class="boost ${boosting ? 'running' : ''}">
        <button class="boost-btn" @click=${this._boostTap}>
          <ha-icon icon=${boosting ? 'mdi:close' : 'mdi:rocket-launch'}></ha-icon>
          <span>${boosting ? html`Boosting <small>${this._boostLeft(compact)}</small>` : (c.boost_name ?? 'Boost 1 h')}</span>
        </button>
        ${c.boost_target ? html`<div class="stepper">
          <button aria-label="Lower boost temperature" @click=${() => this._step(-1)}><ha-icon icon="mdi:minus"></ha-icon></button>
          <span class="set">${value === undefined ? '—' : value.toFixed(1)}<small>${unit}</small></span>
          <button aria-label="Raise boost temperature" @click=${() => this._step(1)}><ha-icon icon="mdi:plus"></ha-icon></button>
        </div>` : nothing}
      </div>` : nothing;
    return html`
      ${c.temperature && !compact ? html`<div class="row main">
        <div class="big">
          <div class="value">${this._fmt(c.temperature, 1)}</div>
          <div class="label">Room${c.target ? html` · target <b>${this._fmt(c.target, 1)}</b>` : nothing}</div>
        </div>
      </div>` : nothing}
      ${boost}`;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host { display: block; height: 100%; }
      ha-card { height: 100%; box-sizing: border-box; overflow: hidden; }
      .inner {
        height: 100%;
        box-sizing: border-box;
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .compact .inner { gap: 8px; padding: 10px 12px; }
      .head { display: flex; align-items: center; gap: 12px; min-width: 0; }
      .icon {
        flex: none; width: 40px; height: 40px; border-radius: 50%;
        display: flex; align-items: center; justify-content: center;
        background: color-mix(in srgb, var(--secondary-text-color) 15%, transparent);
        color: var(--secondary-text-color);
        transition: background-color .2s, color .2s;
      }
      .on .icon { background: color-mix(in srgb, var(--control-color) 22%, transparent); color: var(--control-color); }
      .icon ha-icon { --mdc-icon-size: 22px; }
      .titles { flex: 1; min-width: 0; }
      .name { font-size: 1rem; font-weight: 600; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .status { display: flex; align-items: center; gap: 6px; margin-top: 2px; font-size: .85rem; color: var(--secondary-text-color); min-width: 0; }
      .status .text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .mode {
        flex: none; display: inline-flex; align-items: center; gap: 3px;
        padding: 1px 7px 1px 5px; border-radius: 10px; font-size: .72rem; font-weight: 600;
        background: color-mix(in srgb, var(--secondary-text-color) 15%, transparent);
      }
      .mode.sched { background: color-mix(in srgb, var(--info-color, #039be5) 20%, transparent); color: var(--info-color, #039be5); }
      .mode ha-icon { --mdc-icon-size: 13px; }
      button { font: inherit; color: inherit; cursor: pointer; }
      .round {
        flex: none; width: 40px; height: 40px; border-radius: 50%; border: none; margin: -4px -6px -4px 0;
        background: none; color: var(--secondary-text-color);
        display: flex; align-items: center; justify-content: center;
      }
      .round:hover { background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); color: var(--primary-text-color); }
      .round ha-icon { --mdc-icon-size: 22px; }
      .row { display: flex; align-items: center; gap: 12px; min-width: 0; }
      .main { flex: 1; align-items: center; min-height: 0; }
      .big { flex: 1; min-width: 0; }
      .value-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
      .big .value { font-size: 2.1rem; font-weight: 600; line-height: 1; color: var(--primary-text-color); letter-spacing: -0.5px; }
      .big .label { margin-top: 4px; font-size: .8rem; color: var(--secondary-text-color); text-transform: uppercase; letter-spacing: .6px; }
      .big .label b { color: var(--primary-text-color); font-weight: 600; text-transform: none; letter-spacing: 0; }
      .big .minor { display: flex; gap: 12px; margin-top: 6px; font-size: .8rem; color: var(--secondary-text-color); }
      .big .minor b { color: var(--primary-text-color); font-weight: 600; }

      /* The big switch: a pill with its state written in it. */
      .switch {
        flex: none; position: relative; width: 104px; height: 48px; border-radius: 24px; border: none; padding: 0;
        background: color-mix(in srgb, var(--secondary-text-color) 25%, transparent);
        transition: background-color .2s;
      }
      .switch .knob {
        position: absolute; top: 4px; left: 4px; width: 40px; height: 40px; border-radius: 50%;
        background: var(--card-background-color, #fff); box-shadow: 0 1px 3px rgba(0,0,0,.4);
        transition: left .2s;
      }
      .switch .label { position: absolute; top: 0; bottom: 0; right: 16px; display: flex; align-items: center; font-weight: 700; font-size: .95rem; color: var(--primary-text-color); }
      .switch.on { background: var(--control-color); }
      .switch.on .knob { left: 60px; }
      .switch.on .label { right: auto; left: 18px; color: #fff; }
      .compact .switch { width: 84px; height: 40px; }
      .compact .switch .knob { width: 32px; height: 32px; }
      .compact .switch.on .knob { left: 48px; }
      .compact .switch .label { right: 12px; font-size: .85rem; }
      .compact .switch.on .label { left: 13px; }

      .override {
        display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 10px; border-radius: 10px;
        font-size: .85rem; color: var(--warning-color, #ffa600);
        background: color-mix(in srgb, var(--warning-color, #ffa600) 14%, transparent);
      }
      .override ha-icon { --mdc-icon-size: 18px; }
      .override span { flex: 1; }
      .resume {
        border: none; border-radius: 16px; padding: 6px 12px; font-size: .8rem; font-weight: 600;
        background: var(--card-background-color, #222); color: var(--primary-text-color);
      }
      .compact .resume { background: color-mix(in srgb, var(--warning-color, #ffa600) 18%, transparent); color: var(--warning-color, #ffa600); }
      .readings-row { padding-left: 52px; min-height: 40px; flex-wrap: nowrap; }
      .compact .readings-row { flex: 1; }
      .chip {
        display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px 4px 7px; border-radius: 14px;
        font-size: .85rem; font-weight: 600; color: var(--primary-text-color); white-space: nowrap; flex: none;
        background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent);
      }
      .chip ha-icon { --mdc-icon-size: 16px; color: var(--secondary-text-color); }
      .spacer { flex: 1; }
      .device-status {
        flex: none; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 8px;
        border-radius: 14px; font-size: .82rem; font-weight: 600; white-space: nowrap;
        --s: var(--secondary-text-color);
        color: var(--primary-text-color); background: color-mix(in srgb, var(--s) 16%, transparent);
      }
      .device-status .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--s); }
      .device-status.good { --s: var(--success-color, #43a047); }
      .device-status.warn { --s: var(--warning-color, #ffa600); color: var(--warning-color, #ffa600); }
      .device-status.bad { --s: var(--error-color, #db4437); color: var(--error-color, #db4437); }

      /* Boost: the button, and its temperature with −/+. */
      .boost { display: flex; gap: 8px; min-width: 0; }
      .boost-btn {
        flex: 1; min-width: 0; height: 48px; border: none; border-radius: 12px; padding: 0 14px;
        display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: .95rem;
        background: color-mix(in srgb, var(--control-color) 16%, transparent); color: var(--control-color);
      }
      .boost-btn span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .boost-btn small { font-weight: 500; opacity: .85; margin-left: 4px; }
      .boost.running .boost-btn { background: var(--control-color); color: #fff; }
      .stepper {
        flex: none; display: flex; align-items: center; height: 48px; border-radius: 12px;
        background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent);
      }
      .stepper button { width: 44px; height: 48px; border: none; background: none; display: flex; align-items: center; justify-content: center; color: var(--primary-text-color); border-radius: 12px; }
      .stepper button:hover { background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .stepper .set { min-width: 54px; text-align: center; font-weight: 700; font-size: 1.05rem; }
      .stepper .set small { font-size: .7rem; font-weight: 500; color: var(--secondary-text-color); margin-left: 1px; }
      .compact .boost-btn, .compact .stepper, .compact .stepper button { height: 40px; }
      .compact .boost { padding-left: 52px; }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-control-card': ControlCard;
  }
}
