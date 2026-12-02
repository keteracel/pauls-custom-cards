import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { fireEvent } from 'custom-card-helpers';
import type { HomeAssistant } from 'custom-card-helpers';
import type { RedirectCardConfig } from './types.js';
import { DEFAULT_MEDIA_QUERY } from './redirect-card.js';

const SCHEMA = [
  { name: 'navigation_path', required: true, selector: { text: {} } },
  { name: 'media_query', selector: { text: {} } },
];

const LABELS: Record<string, string> = {
  navigation_path: 'Go to (path)',
  media_query: `Screens matching (default ${DEFAULT_MEDIA_QUERY})`,
};

const computeLabel = (s: { name: string }) => LABELS[s.name] ?? s.name;

@customElement('paul-redirect-card-editor')
export class RedirectCardEditor extends LitElement {

  @property({ attribute: false })
  public hass!: HomeAssistant;

  @property({ attribute: false })
  private _config!: RedirectCardConfig;

  public setConfig(config: RedirectCardConfig): void {
    this._config = config;
  }

  private _changed(ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this._config || !this.hass) return;
    const config = { ...this._config, ...(ev.detail.value as Partial<RedirectCardConfig>) };
    if (!config.media_query) delete config.media_query;
    fireEvent(this, 'config-changed', { config });
  }

  protected render() {
    if (!this.hass || !this._config) return html``;
    return html`
      <div class="card-config">
        <ha-form
          .schema=${SCHEMA}
          .data=${this._config}
          .hass=${this.hass}
          .computeLabel=${computeLabel}
          @value-changed=${this._changed}
        ></ha-form>
        <p class="hint">
          Put this on your default dashboard. When Home Assistant is opened on a wide screen it
          goes to the path above, e.g. <code>/dashboard-desktop</code>, once each time it's opened.
          Choosing this dashboard yourself never redirects.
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
        margin: 0;
        font-size: 0.85rem;
        color: var(--secondary-text-color);
      }
    `;
  }
}
