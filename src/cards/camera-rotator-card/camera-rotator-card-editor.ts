import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { fireEvent } from 'custom-card-helpers';
import type { HomeAssistant } from 'custom-card-helpers';
import type { CameraRotatorCardConfig, CameraRotatorEntity } from './types.js';
import { DEFAULT_INTERVAL, MIN_INTERVAL, normaliseEntities } from './camera-rotator-card.js';

const SCHEMA = [
  { name: 'entities', selector: { entity: { domain: 'camera', multiple: true } } },
  {
    name: '',
    type: 'grid',
    schema: [
      { name: 'interval', selector: { number: { min: MIN_INTERVAL, max: 600, mode: 'box', unit_of_measurement: 's' } } },
      {
        name: 'camera_view',
        selector: { select: { mode: 'dropdown', options: [
          { value: 'auto', label: 'Snapshots' },
          { value: 'live', label: 'Live' },
        ] } },
      },
      { name: 'aspect_ratio', selector: { text: {} } },
      { name: 'show_name', selector: { boolean: {} } },
    ],
  },
];

const LABELS: Record<string, string> = {
  entities: 'Cameras, in order',
  interval: 'Seconds per camera',
  camera_view: 'Picture',
  aspect_ratio: 'Aspect ratio (e.g. 16:9)',
  show_name: 'Show camera name',
};

const computeLabel = (s: { name: string }) => LABELS[s.name] ?? s.name;

@customElement('paul-camera-rotator-card-editor')
export class CameraRotatorCardEditor extends LitElement {

  @property({ attribute: false })
  public hass!: HomeAssistant;

  @property({ attribute: false })
  private _config!: CameraRotatorCardConfig;

  public setConfig(config: CameraRotatorCardConfig): void {
    this._config = config;
  }

  private _changed(ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this._config || !this.hass) return;
    const value = ev.detail.value as Partial<CameraRotatorCardConfig>;
    const ids = (value.entities ?? []) as string[];   // the entity selector gives IDs
    const config: CameraRotatorCardConfig = { ...this._config, ...value } as CameraRotatorCardConfig;
    // Keep any names set in YAML for cameras still in the list.
    const named = new Map<string, string | CameraRotatorEntity>(
      normaliseEntities(this._config.entities ?? []).filter((e) => e.name).map((e) => [e.entity, e]));
    config.entities = ids.map((id) => named.get(id) ?? id);
    for (const key of ['interval', 'aspect_ratio'] as const) {
      if (config[key] === '' || config[key] == null) delete config[key];
    }
    fireEvent(this, 'config-changed', { config });
  }

  protected render() {
    if (!this.hass || !this._config) return html``;
    const data = {
      interval: DEFAULT_INTERVAL,
      camera_view: 'auto',
      show_name: true,
      ...this._config,
      entities: normaliseEntities(this._config.entities ?? []).map((e) => e.entity),
    };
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
          To rename a camera on the card, switch to the code editor and write it as
          <code>{ entity: camera.gate, name: Gate }</code>.
        </p>
      </div>
    `;
  }

  static get styles() {
    return css`
      .card-config {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px;
      }
      .hint {
        font-size: 0.85rem;
        color: var(--secondary-text-color);
        margin: 0;
      }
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
    'paul-camera-rotator-card-editor': CameraRotatorCardEditor;
  }
}
