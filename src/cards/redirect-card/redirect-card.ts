import { LitElement, html, css, nothing, type CSSResultGroup, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { navigate } from 'custom-card-helpers';
import type { HomeAssistant } from 'custom-card-helpers';
import type { RedirectCardConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';

export const DEFAULT_MEDIA_QUERY = '(min-width: 1024px)';

const normalise = (path: string) => path.replace(/[?#].*$/, '').replace(/\/+$/, '') || '/';

/** Path the browser loaded the page at (before any in-app navigation), e.g. "/". */
export function landingPath(): string {
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  try {
    return normalise(new URL(nav?.name || location.href).pathname);
  } catch {
    return normalise(location.pathname);
  }
}

export type RedirectDecision = 'redirect' | 'preview' | 'narrow' | 'not-landing' | 'already-handled';

/**
 * Whether to redirect. Only when Home Assistant was opened at its root ("/", which shows
 * the default dashboard), on a screen matching the media query, and only once per page load:
 * choosing this dashboard yourself, or coming back to it later, never redirects. (A reload
 * doesn't land on "/" again: HA rewrites the address to the dashboard's own path.)
 */
export function decide(o: { preview: boolean; mediaMatches: boolean; landingPath: string; handled: boolean }): RedirectDecision {
  if (o.preview) return 'preview';
  if (o.handled) return 'already-handled';
  if (normalise(o.landingPath) !== '/') return 'not-landing';
  if (!o.mediaMatches) return 'narrow';
  return 'redirect';
}

// Targets already decided in this page load. Module state, so it lasts until the page is
// loaded again (typing the address, a bookmark, a new tab), not across in-app navigation.
// Not sessionStorage: that survives typing the address in the same tab, which should redirect.
const decidedThisPageLoad = new Set<string>();

@customElement('paul-redirect-card')
export class RedirectCard extends LitElement {

  @property({ attribute: false })
  public hass!: HomeAssistant;

  /** Set by HA when the card is shown in the card editor's preview. */
  @property({ type: Boolean })
  public preview = false;

  @state()
  private _config!: RedirectCardConfig;

  /** What the card decided, for debugging: `document.querySelector(...).decision`. */
  public decision?: RedirectDecision;

  public static async getConfigElement(): Promise<HTMLElement> {
    try {
      await import('./redirect-card-editor.js');
    } catch (err) {
      console.error('[paul-redirect-card] Failed to load config editor:', err);
    }
    return document.createElement('paul-redirect-card-editor');
  }

  public static getStubConfig(): RedirectCardConfig {
    return { type: 'custom:paul-redirect-card', navigation_path: '/dashboard-desktop' };
  }

  // Draws nothing in the grid itself.
  public getGridOptions(): GridOptions {
    return { columns: 'full', rows: 'auto' };
  }

  public getCardSize(): number {
    return 0;
  }

  public setConfig(config: RedirectCardConfig): void {
    if (typeof config.navigation_path !== 'string' || !config.navigation_path.startsWith('/')) {
      throw new Error('[paul-redirect-card] navigation_path must be a path, e.g. "/dashboard-desktop".');
    }
    if (config.media_query != null && (typeof config.media_query !== 'string' || !config.media_query.trim())) {
      throw new Error('[paul-redirect-card] media_query must be a CSS media query, e.g. "(min-width: 1024px)".');
    }
    this._config = { media_query: DEFAULT_MEDIA_QUERY, ...config };
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    // HA sets `preview` after connecting the card in the editor; wait a frame for it.
    requestAnimationFrame(() => this._maybeRedirect());
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has('_config') && this.isConnected && this.decision === undefined) {
      requestAnimationFrame(() => this._maybeRedirect());
    }
  }

  private _maybeRedirect(): void {
    if (!this._config || !this.isConnected || this.decision !== undefined) return;
    const target = this._config.navigation_path;
    this.decision = decide({
      preview: this.preview,
      mediaMatches: window.matchMedia(this._config.media_query!).matches,
      landingPath: landingPath(),
      handled: decidedThisPageLoad.has(target),
    });
    if (this.decision === 'preview') {
      this.decision = undefined; // decide again if it's later shown for real
      return;
    }
    decidedThisPageLoad.add(target);
    // Replace, so Back doesn't return to this dashboard.
    if (this.decision === 'redirect') navigate(this, this._config.navigation_path, true);
  }

  protected render() {
    if (!this._config || !this.preview) return nothing;
    return html`
      <ha-card>
        <div class="preview">
          <ha-icon icon="mdi:monitor-arrow-down"></ha-icon>
          <div>
            <strong>Wide-screen redirect</strong><br />
            Opening Home Assistant on a screen matching <code>${this._config.media_query}</code>
            goes to <code>${this._config.navigation_path}</code>
          </div>
        </div>
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host { display: block; }
      .preview {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 16px;
        font-size: 0.9rem;
        color: var(--secondary-text-color);
      }
      .preview strong { color: var(--primary-text-color); }
      .preview ha-icon { color: var(--primary-color); }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-redirect-card': RedirectCard;
  }
}
