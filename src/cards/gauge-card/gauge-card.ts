import { LitElement, html, css, type CSSResultGroup, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { handleAction } from 'custom-card-helpers';
import type { HomeAssistant } from 'custom-card-helpers';
import type { GaugeCardConfig, GaugeLevelConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';

@customElement('paul-gauge-card')
export class GaugeCard extends LitElement {

  @property({ attribute: false })
  public hass!: HomeAssistant;

  @state()
  private _config!: GaugeCardConfig;

  // Sorted once at setConfig time — never re-sorted during renders
  private _cachedLevels: GaugeLevelConfig[] = [];

  // Fix #4: wrap dynamic import so a load failure doesn't propagate to HA's card picker
  public static async getConfigElement(): Promise<HTMLElement> {
    try {
      await import('./gauge-card-editor.js');
    } catch (err) {
      console.error('[paul-gauge-card] Failed to load config editor:', err);
    }
    return document.createElement('paul-gauge-card-editor');
  }

  public static getStubConfig(): GaugeCardConfig {
    return {
      type: 'custom:paul-gauge-card',
      entity: 'sensor.temperature',
      color_mode: 'distinct',
      show_name: true,
      show_unit: true,
      levels: [
        { min: 0,  max: 20, icon: 'mdi:thermometer-low',  color: 'var(--info-color, #2196f3)',    label: 'Low'    },
        { min: 20, max: 30, icon: 'mdi:thermometer',       color: 'var(--success-color, #4caf50)', label: 'Medium' },
        { min: 30, max: 50, icon: 'mdi:thermometer-high',  color: 'var(--error-color, #f44336)',   label: 'High'   },
      ],
    };
  }

  // Size in a sections dashboard. 3 rows fits the icon, value and name; narrower
  // than 4 columns and a value like "23.5 °C" no longer fits.
  public getGridOptions(): GridOptions {
    return { columns: 6, rows: 3, min_columns: 4, min_rows: 3 };
  }

  // Fix #7 + #6: validate per-level fields at config time; sort once and cache
  public setConfig(config: GaugeCardConfig): void {
    if (!config.entity) throw new Error('You must define an entity.');
    if (!config.levels || config.levels.length === 0) throw new Error('You must define at least one level.');
    for (const level of config.levels) {
      if (typeof level.min !== 'number' || isNaN(level.min) ||
          typeof level.max !== 'number' || isNaN(level.max)) {
        throw new Error(`Level min/max must be numbers (got min=${level.min}, max=${level.max}).`);
      }
      if (level.min >= level.max) {
        throw new Error(`Level min must be less than max (got min=${level.min}, max=${level.max}).`);
      }
    }
    // != null: the editor emits `decimals: undefined` when the field is cleared — treat as unset
    if (config.decimals != null &&
        (typeof config.decimals !== 'number' || !Number.isInteger(config.decimals) ||
         config.decimals < 0 || config.decimals > 100)) {
      throw new Error(`decimals must be an integer between 0 and 100 (got ${config.decimals}).`);
    }
    if (config.invert != null && typeof config.invert !== 'boolean') {
      throw new Error(`invert must be true or false (got ${config.invert}).`);
    }
    if (config.unit_position != null && config.unit_position !== 'before' && config.unit_position !== 'after') {
      throw new Error(`unit_position must be "before" or "after" (got ${config.unit_position}).`);
    }
    if (config.scale != null) {
      const ok = typeof config.scale === 'number'
        ? Number.isFinite(config.scale) && config.scale > 0
        : typeof config.scale === 'string' && config.scale.includes('.');
      if (!ok) {
        throw new Error(`scale must be a number above 0 or an entity ID, e.g. input_number.high_spend (got ${config.scale}).`);
      }
    }
    if (config.clamp_negative != null && typeof config.clamp_negative !== 'boolean') {
      throw new Error(`clamp_negative must be true or false (got ${config.clamp_negative}).`);
    }
    if (config.tap_action != null &&
        (typeof config.tap_action !== 'object' || typeof config.tap_action.action !== 'string')) {
      throw new Error('tap_action must be an action object, e.g. { action: "more-info" }.');
    }
    // Default to more-info so a tap opens the entity's history graph with zero config.
    this._config = {
      color_mode: 'distinct', show_name: true, show_unit: true,
      ...config,
      decimals: config.decimals ?? 2,
      tap_action: config.tap_action ?? { action: 'more-info' },
    };
    this._cachedLevels = [...this._config.levels].sort((a, b) => a.min - b.min);
  }

  // Fix #3: skip re-renders when the watched entity hasn't changed
  protected override shouldUpdate(changedProperties: PropertyValues): boolean {
    if (changedProperties.has('hass') && !changedProperties.has('_config')) {
      if (!this._config) return false;
      const oldHass = changedProperties.get('hass') as HomeAssistant | undefined;
      return !oldHass ||
        oldHass.states[this._config.entity] !== this.hass.states[this._config.entity] ||
        (typeof this._config.scale === 'string' &&
          oldHass.states[this._config.scale] !== this.hass.states[this._config.scale]) ||
        // theme switch (incl. light/dark): var(--…) gradient colors need re-resolving
        oldHass.themes !== this.hass.themes ||
        oldHass.selectedTheme !== this.hass.selectedTheme;
    }
    return true;
  }

  // Fix #2: in-gap values now return the level immediately below instead of sorted[0]
  // The scale's current value: undefined when no scale is set, null when the scale
  // entity is missing or not a number above 0 (the gauge then shows no level).
  private _getScale(): number | null | undefined {
    const scale = this._config.scale;
    if (scale == null) return undefined;
    if (typeof scale === 'number') return scale;
    const value = Number(this.hass.states[scale]?.state);
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  // With a scale, level min/max are percentages of it: 50 with a scale of 6 is 3.
  // Scaling by a positive number keeps the levels in sorted order.
  private _getLevels(): GaugeLevelConfig[] {
    const scale = this._getScale();
    if (scale === undefined) return this._cachedLevels;
    if (scale === null) return [];
    return this._cachedLevels.map(l => ({ ...l, min: l.min * scale / 100, max: l.max * scale / 100 }));
  }

  private _getCurrentLevel(sorted: GaugeLevelConfig[], value: number): GaugeLevelConfig {
    const matched = sorted.find(l => value >= l.min && value < l.max);
    if (matched) return matched;
    if (value >= sorted[sorted.length - 1].max) return sorted[sorted.length - 1];
    if (value < sorted[0].min) return sorted[0];
    // Value is in a gap — return the level whose range ends just below the value
    for (let i = sorted.length - 2; i >= 0; i--) {
      if (value >= sorted[i].max) return sorted[i];
    }
    return sorted[0];
  }

  // Turns `var(--name, fallback)` into the theme's current value, so levels can use
  // theme colors like `var(--success-color, #4caf50)`. Other values pass through unchanged.
  private _resolveColor(color: string, depth = 0): string {
    const m = color.trim().match(/^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/);
    if (!m || depth > 5) return color.trim();
    const value = getComputedStyle(this).getPropertyValue(m[1]).trim();
    if (value) return this._resolveColor(value, depth + 1);
    return m[2] ? this._resolveColor(m[2], depth + 1) : '';
  }

  // Accepts #RGB, #RRGGBB, rgb()/rgba() and var(--...) that resolves to one of those.
  private _parseColor(color: string): [number, number, number] | null {
    const resolved = this._resolveColor(color);
    const hex = resolved.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const full = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1];
      return [
        parseInt(full.slice(0, 2), 16),
        parseInt(full.slice(2, 4), 16),
        parseInt(full.slice(4, 6), 16),
      ];
    }
    const rgb = resolved.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
  }

  // Fix #8: warn when a color can't be interpolated instead of silently degrading
  private _interpolateColor(colorA: string, colorB: string, t: number): string {
    const a = this._parseColor(colorA);
    const b = this._parseColor(colorB);
    if (!a || !b) {
      console.warn(
        `[paul-gauge-card] Gradient mode needs colors it can mix: #RGB, #RRGGBB, rgb(), ` +
        `or var(--theme-color). Got: '${!a ? colorA : colorB}'. Falling back to flat color.`
      );
      return colorA;
    }
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)}, ${Math.round(a[1] + (b[1] - a[1]) * t)}, ${Math.round(a[2] + (b[2] - a[2]) * t)})`;
  }

  // Fix #6: accepts pre-computed level so render() doesn't call _getCurrentLevel twice
  private _computeBackgroundColor(levels: GaugeLevelConfig[], value: number, level: GaugeLevelConfig): string {
    if (this._config.color_mode !== 'gradient') return level.color;

    const range = level.max - level.min;
    if (range <= 0) return level.color;

    const t = Math.max(0, Math.min(1, (value - level.min) / range));
    const idx = levels.indexOf(level);
    const nextLevel = levels[idx + 1];

    return this._interpolateColor(level.color, nextLevel ? nextLevel.color : level.color, t);
  }

  // Formats numeric values with metric suffix notation (k/M/B/T), always padding to
  // this._config.decimals so trailing zeros are shown (e.g. "45.60k", "21.50").
  private _formatValue(value: number): string {
    const decimals = this._config.decimals!;
    const sign = value < 0 ? '-' : '';
    const abs = Math.abs(value);
    const tiers: Array<[number, string]> = [
      [1e12, 'T'],
      [1e9,  'B'],
      [1e6,  'M'],
      [1e3,  'k'],
    ];

    const tierIndex = tiers.findIndex(([threshold]) => abs >= threshold);
    if (tierIndex === -1) {
      const fixed = abs.toFixed(decimals);
      // A tiny negative like -0.001 rounds to zero: show "0.00", not "-0.00"
      return `${Number(fixed) === 0 ? '' : sign}${fixed}`;
    }

    let [threshold, suffix] = tiers[tierIndex];
    let scaled = (abs / threshold).toFixed(decimals);

    // toFixed can round the scaled value up into the next tier (e.g. 999999.999 -> "1000.00k").
    // Re-check and promote to the larger tier when that happens.
    if (parseFloat(scaled) >= 1000 && tierIndex > 0) {
      [threshold, suffix] = tiers[tierIndex - 1];
      scaled = (abs / threshold).toFixed(decimals);
    }

    return `${sign}${scaled}${suffix}`;
  }

  // Puts the unit after the value ("21.50 °C") or before it ("£2.35"). Before the
  // value, a minus sign stays in front of the unit: "-£1.20", not "£-1.20".
  private _renderValue(value: string, unit: string) {
    if (!unit) return value;
    if (this._config.unit_position !== 'before') return html`${value}<span class="unit">${unit}</span>`;
    const sign = value.startsWith('-') ? '-' : '';
    return html`${sign}<span class="unit unit--before">${unit}</span>${value.slice(sign.length)}`;
  }

  private _onTap(): void {
    handleAction(this, this.hass, this._config, 'tap');
  }

  // Enter and Space activate the card like a button (Space also scrolls, so prevent that)
  private _onKeydown(ev: KeyboardEvent): void {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      this._onTap();
    }
  }

  protected render() {
    if (!this._config || !this.hass) return html``;

    const stateObj = this.hass.states[this._config.entity];

    if (!stateObj) {
      return html`
        <ha-card>
          <div class="error">Entity not found: ${this._config.entity}</div>
        </ha-card>
      `;
    }

    // Number() (not parseFloat) so partially-numeric states like timestamps or "45 W"
    // display raw instead of as a misleading scaled number; isFinite also rejects Infinity
    const stateValue = Number(stateObj.state);
    const isNumeric = Number.isFinite(stateValue);
    // invert flips the sign before everything else, so levels match the shown value.
    // `|| 0` turns -0 into 0. clamp_negative then shows anything below zero as 0.
    const signedValue = this._config.invert ? -stateValue || 0 : stateValue;
    const rawValue = this._config.clamp_negative ? Math.max(0, signedValue) : signedValue;

    // Fix #6: compute level once and pass to color function — no double resolution
    const levels = this._getLevels();
    const level = isNumeric && levels.length ? this._getCurrentLevel(levels, rawValue) : undefined;
    const bgColor = isNumeric && level ? this._computeBackgroundColor(levels, rawValue, level) : undefined;
    const icon = level?.icon ?? 'mdi:help-circle-outline';
    const friendlyName = this._config.name ?? stateObj.attributes.friendly_name ?? this._config.entity;
    const unit = this._config.unit ?? (stateObj.attributes.unit_of_measurement as string | undefined) ?? '';

    const clickable = this._config.tap_action?.action !== 'none';

    return html`
      <ha-card
        class=${clickable ? 'clickable' : ''}
        role=${ifDefined(clickable ? 'button' : undefined)}
        tabindex=${ifDefined(clickable ? '0' : undefined)}
        @click=${clickable ? this._onTap : undefined}
        @keydown=${clickable ? this._onKeydown : undefined}
        style=${styleMap(bgColor != null ? { backgroundColor: bgColor } : {})}
      >
        <div class="gauge-container">
          <div class="gauge-icon">
            <ha-icon icon="${icon}"></ha-icon>
          </div>
          <div class="gauge-value">
            ${this._renderValue(isNumeric ? this._formatValue(rawValue) : stateObj.state, this._config.show_unit ? unit : '')}
          </div>
          ${this._config.show_name ? html`<div class="gauge-name">${friendlyName}</div>` : ''}
        </div>
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        display: block;
        height: 100%;
      }
      /* Fill the cell when a sections dashboard gives the card a fixed height */
      ha-card {
        display: block;
        height: 100%;
        box-sizing: border-box;
        background-color: var(--card-background-color, #fff);
        container-type: inline-size;
        transition: background-color 0.5s ease;
        overflow: hidden;
      }
      ha-card.clickable {
        cursor: pointer;
      }
      ha-card.clickable:focus-visible {
        outline: 2px solid var(--primary-color, #03a9f4);
        outline-offset: 2px;
      }
      .gauge-container {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100%;
        box-sizing: border-box;
        padding: 24px 16px;
        gap: 8px;
        color: white;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
      }
      .gauge-icon {
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .gauge-icon ha-icon {
        --mdc-icon-size: 48px;
        color: white;
      }
      .gauge-value {
        font-size: 2.5rem;
        font-weight: 600;
        line-height: 1;
      }
      .unit {
        font-size: 1.2rem;
        font-weight: 400;
        margin-left: 4px;
        opacity: 0.85;
      }
      .unit--before {
        margin-left: 0;
        margin-right: 2px;
      }
      .gauge-name {
        font-size: 0.9rem;
        opacity: 0.9;
        text-transform: uppercase;
        letter-spacing: 0.05em;
      }
      /* Narrow cards, e.g. 4 columns in a sections dashboard */
      @container (max-width: 150px) {
        .gauge-container { padding: 16px 8px; }
        .gauge-icon ha-icon { --mdc-icon-size: 36px; }
        .gauge-value { font-size: 1.6rem; }
        .unit { font-size: 0.9rem; margin-left: 2px; }
        .unit--before { margin-left: 0; margin-right: 1px; }
        .gauge-name { font-size: 0.75rem; text-align: center; }
      }
      .error {
        padding: 16px;
        color: var(--error-color, red);
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-gauge-card': GaugeCard;
  }
}
