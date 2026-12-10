import { LitElement, html, css, nothing, type CSSResultGroup, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { fireEvent } from 'custom-card-helpers';
import type { HomeAssistant } from 'custom-card-helpers';
import type { ToggleCardConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';

export const DEFAULT_OFF = { label: 'Off', color: 'var(--switch-unchecked-track-color, #8a8f98)' };
export const DEFAULT_ON = { label: 'On', color: 'var(--switch-checked-color, var(--primary-color, #03a9f4))' };
/** How long a tap shows the new state before HA has confirmed it. */
const PENDING_MS = 5000;

export type ToggleView = 'on' | 'off' | 'unavailable';

/** What to draw for an entity state ('on'/'off'; anything else is unavailable). */
export const viewOf = (state: string | undefined): ToggleView =>
  state === 'on' ? 'on' : state === 'off' ? 'off' : 'unavailable';

@customElement('paul-toggle-card')
export class ToggleCard extends LitElement {

  @property({ attribute: false })
  public hass?: HomeAssistant;

  @state()
  private _config!: ToggleCardConfig;

  /** The state a tap asked for, shown until HA reports it (or PENDING_MS passes). */
  @state()
  private _pending?: 'on' | 'off';

  private _pendingTimer?: number;

  public static async getConfigElement(): Promise<HTMLElement> {
    try {
      await import('./toggle-card-editor.js');
    } catch (err) {
      console.error('[paul-toggle-card] Failed to load config editor:', err);
    }
    return document.createElement('paul-toggle-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): ToggleCardConfig {
    const entity = Object.keys(hass?.states ?? {}).find((id) => /^(input_boolean|switch)\./.test(id)) ?? 'input_boolean.example';
    return { type: 'custom:paul-toggle-card', entity };
  }

  public getGridOptions(): GridOptions {
    return { columns: 6, rows: 1, min_columns: 4, min_rows: 1 };
  }

  public getCardSize(): number {
    return 1;
  }

  public setConfig(config: ToggleCardConfig): void {
    if (typeof config.entity !== 'string' || !/^[a-z_]+\.[a-z0-9_]+$/.test(config.entity)) {
      throw new Error('[paul-toggle-card] entity must be an entity ID, e.g. input_boolean.cooling_mode.');
    }
    for (const key of ['on', 'off'] as const) {
      const s = config[key];
      if (s != null && (typeof s !== 'object' || Array.isArray(s))) {
        throw new Error(`[paul-toggle-card] ${key} must be a map, e.g. { label: Cooling, color: "#1d5fa8" }.`);
      }
    }
    this._config = config;
  }

  protected override updated(changed: PropertyValues): void {
    // HA has caught up with the tap.
    if (changed.has('hass') && this._pending && this._entityState() === this._pending) this._clearPending();
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearPending();
  }

  private _entityState(): string | undefined {
    return this.hass?.states[this._config.entity]?.state;
  }

  private _clearPending(): void {
    window.clearTimeout(this._pendingTimer);
    this._pendingTimer = undefined;
    this._pending = undefined;
  }

  private _toggle(ev: Event): void {
    ev.stopPropagation();
    const view = this._pending ?? viewOf(this._entityState());
    if (!this.hass || view === 'unavailable') return;
    const target = view === 'on' ? 'off' : 'on';
    this._pending = target;
    window.clearTimeout(this._pendingTimer);
    this._pendingTimer = window.setTimeout(() => this._clearPending(), PENDING_MS);
    this.hass.callService('homeassistant', target === 'on' ? 'turn_on' : 'turn_off', { entity_id: this._config.entity })
      ?.catch?.(() => this._clearPending());
  }

  private _moreInfo(): void {
    fireEvent(this, 'hass-more-info', { entityId: this._config.entity });
  }

  protected render() {
    if (!this._config) return nothing;
    const entity = this.hass?.states[this._config.entity];
    const view: ToggleView = this._pending ?? viewOf(entity?.state);
    const off = { ...DEFAULT_OFF, ...this._config.off };
    const on = { ...DEFAULT_ON, ...this._config.on };
    const current = view === 'on' ? on : view === 'off' ? off : undefined;
    const icon = current?.icon ?? this._config.icon ?? String(entity?.attributes.icon ?? 'mdi:toggle-switch-variant');
    const name = this._config.name ?? String(entity?.attributes.friendly_name ?? this._config.entity);
    const label = current?.label ?? (entity ? 'Unavailable' : 'Not found');
    const color = current?.color ?? 'var(--disabled-text-color, #6f6f6f)';

    return html`
      <ha-card class=${view} style=${styleMap({ '--toggle-color': color })}>
        <div class="row" @click=${this._moreInfo}>
          <div class="icon"><ha-icon .icon=${icon}></ha-icon></div>
          <div class="text">
            <div class="name">${name}</div>
            <div class="label">${label}</div>
          </div>
          <button
            class="switch"
            role="switch"
            aria-checked=${view === 'on' ? 'true' : 'false'}
            aria-label=${`${name}: ${label}`}
            title=${view === 'unavailable' ? label : `${off.label} / ${on.label}`}
            ?disabled=${view === 'unavailable'}
            @click=${this._toggle}
          ><span class="knob"></span></button>
        </div>
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host { display: block; height: 100%; }
      ha-card {
        display: flex;
        align-items: center;
        height: 100%;
        min-height: 56px;
        box-sizing: border-box;
        overflow: hidden;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-width: 0;
        padding: 0 12px 0 10px;
        box-sizing: border-box;
        cursor: pointer;
      }
      .icon {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background-color: color-mix(in srgb, var(--toggle-color) 25%, transparent);
        color: var(--toggle-color);
        transition: background-color 200ms, color 200ms;
      }
      .icon ha-icon { --mdc-icon-size: 20px; }
      .text { flex: 1; min-width: 0; }
      .name, .label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .name { font-size: 0.95rem; font-weight: 500; color: var(--primary-text-color); line-height: 1.3; }
      .label {
        font-size: 0.8rem;
        font-weight: 500;
        line-height: 1.3;
        color: color-mix(in srgb, var(--toggle-color) 55%, var(--primary-text-color));
      }
      /* iOS-style switch: both states are coloured, so the colour says which one it's in. */
      .switch {
        flex: none;
        position: relative;
        width: 56px;
        height: 32px;
        padding: 0;
        border: none;
        border-radius: 16px;
        background: var(--toggle-color);
        cursor: pointer;
        transition: background-color 200ms;
        -webkit-tap-highlight-color: transparent;
      }
      /* A bigger invisible touch target than the switch itself. */
      .switch::before { content: ''; position: absolute; inset: -12px -10px; }
      .knob {
        position: absolute;
        top: 3px;
        left: 3px;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
        transition: transform 200ms ease;
      }
      ha-card.on .knob { transform: translateX(24px); }
      .switch:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
      .switch:disabled { cursor: default; opacity: 0.5; }
      .switch:disabled .knob { box-shadow: none; }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-toggle-card': ToggleCard;
  }
}
