import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { fireEvent } from 'custom-card-helpers';
import type { HomeAssistant } from 'custom-card-helpers';
import type { ToggleCardConfig, ToggleStateConfig } from './types.js';

const stateFields = (prefix: 'off' | 'on') => ({
  name: '',
  type: 'grid',
  schema: [
    { name: `${prefix}_label`, selector: { text: {} } },
    { name: `${prefix}_color`, selector: { text: {} } },
    { name: `${prefix}_icon`, selector: { icon: {} } },
  ],
});

const SCHEMA = [
  { name: 'entity', required: true, selector: { entity: { domain: ['input_boolean', 'switch', 'light', 'fan'] } } },
  {
    name: '',
    type: 'grid',
    schema: [
      { name: 'name', selector: { text: {} } },
      { name: 'icon', selector: { icon: {} } },
    ],
  },
  stateFields('off'),
  stateFields('on'),
];

const LABELS: Record<string, string> = {
  entity: 'Entity',
  name: 'Name',
  icon: 'Icon',
  off_label: 'Off: label',
  off_color: 'Off: colour',
  off_icon: 'Off: icon',
  on_label: 'On: label',
  on_color: 'On: colour',
  on_icon: 'On: icon',
};

const computeLabel = (s: { name: string }) => LABELS[s.name] ?? s.name;
const KEYS = ['label', 'color', 'icon'] as const;

@customElement('paul-toggle-card-editor')
export class ToggleCardEditor extends LitElement {

  @property({ attribute: false })
  public hass!: HomeAssistant;

  @property({ attribute: false })
  private _config!: ToggleCardConfig;

  public setConfig(config: ToggleCardConfig): void {
    this._config = config;
  }

  private _changed(ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this._config || !this.hass) return;
    const v = ev.detail.value as Record<string, string | undefined>;
    const config: ToggleCardConfig = { type: this._config.type, entity: v.entity ?? this._config.entity };
    if (v.name) config.name = v.name;
    if (v.icon) config.icon = v.icon;
    for (const s of ['off', 'on'] as const) {
      const part: ToggleStateConfig = {};
      for (const k of KEYS) if (v[`${s}_${k}`]) part[k] = v[`${s}_${k}`];
      if (Object.keys(part).length) config[s] = part;
    }
    fireEvent(this, 'config-changed', { config });
  }

  protected render() {
    if (!this.hass || !this._config) return html``;
    const data: Record<string, string | undefined> = { entity: this._config.entity, name: this._config.name, icon: this._config.icon };
    for (const s of ['off', 'on'] as const) for (const k of KEYS) data[`${s}_${k}`] = this._config[s]?.[k];
    return html`
      <div class="card-config">
        <ha-form
          .schema=${SCHEMA}
          .data=${data}
          .hass=${this.hass}
          .computeLabel=${computeLabel}
          @value-changed=${this._changed}
        ></ha-form>
        <p class="hint">
          Colours are any CSS colour, e.g. <code>#a3192d</code> or <code>var(--red-color)</code>.
          Tapping the switch toggles the entity; tapping the rest of the card opens its details.
        </p>
      </div>
    `;
  }

  static get styles() {
    return css`
      .card-config { display: flex; flex-direction: column; gap: 12px; padding: 16px; }
      .hint { font-size: 0.85rem; color: var(--secondary-text-color); margin: 0; }
      code {
        background: var(--code-editor-background-color, #1e1e1e);
        color: var(--token-color-text-primary, #d4d4d4);
        padding: 2px 4px;
        border-radius: 3px;
        font-size: 0.8rem;
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-toggle-card-editor': ToggleCardEditor;
  }
}
