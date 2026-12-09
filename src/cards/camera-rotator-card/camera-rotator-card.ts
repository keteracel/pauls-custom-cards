import { LitElement, html, css, nothing, type CSSResultGroup, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { fireEvent } from 'custom-card-helpers';
import type { HomeAssistant } from 'custom-card-helpers';
import type { CameraRotatorCardConfig, CameraRotatorEntity } from './types.js';
import type { GridOptions } from '../../grid-options.js';

export const DEFAULT_INTERVAL = 10;
export const MIN_INTERVAL = 3;
/** Time the incoming camera gets to load its picture before it fades in over the old one. */
const LOAD_MS = 700;
const FADE_MS = 400;

type HassCard = HTMLElement & { hass?: HomeAssistant };
interface CardHelpers { createCardElement(config: Record<string, unknown>): HassCard }
interface Layer { entity: string; el: HTMLElement; shown: boolean }

export const normaliseEntities = (entities: CameraRotatorCardConfig['entities']): CameraRotatorEntity[] =>
  entities.map((e) => (typeof e === 'string' ? { entity: e } : e));

/** A camera can be shown if HA has it and it isn't unavailable. */
export const isAvailable = (hass: HomeAssistant | undefined, entity: string): boolean => {
  const s = hass?.states[entity];
  return !!s && s.state !== 'unavailable';
};

/**
 * Index of the next camera to show after `from`, stepping by `step` (±1) and skipping
 * unavailable ones. `from` itself is the last resort. -1 when none is available.
 */
export function nextIndex(available: boolean[], from: number, step = 1): number {
  const n = available.length;
  for (let i = 1; i <= n; i++) {
    const j = (((from + step * i) % n) + n) % n;
    if (available[j]) return j;
  }
  return -1;
}

let helpersPromise: Promise<CardHelpers | undefined> | undefined;
const loadHelpers = (): Promise<CardHelpers | undefined> => {
  const load = (window as unknown as { loadCardHelpers?: () => Promise<CardHelpers> }).loadCardHelpers;
  helpersPromise ??= load ? load().catch(() => undefined) : Promise.resolve(undefined);
  return helpersPromise;
};

@customElement('paul-camera-rotator-card')
export class CameraRotatorCard extends LitElement {

  @property({ attribute: false })
  public hass?: HomeAssistant;

  @state()
  private _config!: CameraRotatorCardConfig;

  /** Index (into the config's entities) of the camera on screen, or -1. */
  @state()
  public index = -1;

  private _entities: CameraRotatorEntity[] = [];
  private _layers: Layer[] = [];
  private _timer?: number;
  private _visible = true;
  private _observer?: IntersectionObserver;
  private _showToken = 0;

  public static async getConfigElement(): Promise<HTMLElement> {
    try {
      await import('./camera-rotator-card-editor.js');
    } catch (err) {
      console.error('[paul-camera-rotator-card] Failed to load config editor:', err);
    }
    return document.createElement('paul-camera-rotator-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): CameraRotatorCardConfig {
    const cameras = Object.keys(hass?.states ?? {}).filter((id) => id.startsWith('camera.')).slice(0, 3);
    return { type: 'custom:paul-camera-rotator-card', entities: cameras.length ? cameras : ['camera.front_door'] };
  }

  public getGridOptions(): GridOptions {
    return { columns: 12, rows: 'auto', min_columns: 6 };
  }

  public getCardSize(): number {
    return 5;
  }

  public setConfig(config: CameraRotatorCardConfig): void {
    if (!Array.isArray(config.entities) || config.entities.length === 0) {
      throw new Error('[paul-camera-rotator-card] entities must be a list of cameras, e.g. ["camera.front_door", "camera.drive"].');
    }
    for (const e of config.entities) {
      const id = typeof e === 'string' ? e : e?.entity;
      if (typeof id !== 'string' || !id.startsWith('camera.')) {
        throw new Error(`[paul-camera-rotator-card] ${JSON.stringify(e)} is not a camera: use camera.* entity IDs, or { entity, name }.`);
      }
    }
    if (config.interval != null && (typeof config.interval !== 'number' || config.interval < MIN_INTERVAL)) {
      throw new Error(`[paul-camera-rotator-card] interval must be a number of seconds, ${MIN_INTERVAL} or more.`);
    }
    if (config.camera_view != null && config.camera_view !== 'auto' && config.camera_view !== 'live') {
      throw new Error('[paul-camera-rotator-card] camera_view must be auto or live.');
    }
    if (config.aspect_ratio != null && !/^\d+(\.\d+)?\s*[:x/]\s*\d+(\.\d+)?$/.test(String(config.aspect_ratio))) {
      throw new Error('[paul-camera-rotator-card] aspect_ratio must look like 16:9.');
    }
    this._config = config;
    this._entities = normaliseEntities(config.entities);
    // Start again with the new list.
    this._clearLayers();
    this.index = -1;
    this._sync();
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('visibilitychange', this._schedule);
    if ('IntersectionObserver' in window) {
      this._observer = new IntersectionObserver((entries) => {
        this._visible = entries.some((e) => e.isIntersecting);
        this._schedule();
      });
      this._observer.observe(this);
    }
    this._sync();
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('visibilitychange', this._schedule);
    this._observer?.disconnect();
    this._observer = undefined;
    window.clearTimeout(this._timer);
    this._timer = undefined;
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has('hass')) {
      for (const l of this._layers) (l.el as HassCard).hass = this.hass;
      this._sync();
    }
  }

  private _available(): boolean[] {
    return this._entities.map((e) => isAvailable(this.hass, e.entity));
  }

  /** Shows a camera if none is, or moves on if the one on screen went unavailable. */
  private _sync(): void {
    if (!this._config || !this.hass || !this.isConnected) return;
    const available = this._available();
    if (this.index < 0 || !available[this.index]) {
      const next = nextIndex(available, this.index < 0 ? -1 : this.index);
      if (next !== this.index) void this._show(next);
    }
    this._schedule();
  }

  /** (Re)starts the rotation timer, only while the card is on screen and there's somewhere to go. */
  private _schedule = (): void => {
    window.clearTimeout(this._timer);
    this._timer = undefined;
    if (!this._config || !this.isConnected || !this._visible || document.hidden) return;
    if (this._available().filter(Boolean).length < 2) return;
    const ms = (this._config.interval ?? DEFAULT_INTERVAL) * 1000;
    this._timer = window.setTimeout(() => this.step(1), ms);
  };

  /** Moves to the next (1) or previous (-1) available camera and restarts the timer. */
  public step(direction: 1 | -1 = 1): void {
    const next = nextIndex(this._available(), this.index, direction);
    if (next >= 0 && next !== this.index) void this._show(next);
    this._schedule();
  }

  private _jump(i: number): void {
    if (i !== this.index && isAvailable(this.hass, this._entities[i].entity)) void this._show(i);
    this._schedule();
  }

  private async _show(i: number): Promise<void> {
    const token = ++this._showToken;
    this.index = i;
    if (i < 0) {
      this._clearLayers();
      return;
    }
    const cam = this._entities[i];
    const el = await this._createPicture(cam);
    if (token !== this._showToken) return;   // a newer camera was asked for meanwhile
    const stage = this.renderRoot.querySelector('.stage');
    if (!stage) {
      await this.updateComplete;
      if (token !== this._showToken) return;
    }
    const layer: Layer = { entity: cam.entity, el, shown: false };
    el.classList.add('layer');
    const first = this._layers.length === 0;
    this._layers.push(layer);
    this.renderRoot.querySelector('.stage')?.appendChild(el);
    // The first picture appears at once; later ones load under a transparent layer, then fade in.
    window.setTimeout(() => {
      if (!this._layers.includes(layer)) return;
      el.classList.add('shown');
      layer.shown = true;
      window.setTimeout(() => {
        const at = this._layers.indexOf(layer);
        if (at > 0) for (const old of this._layers.splice(0, at)) old.el.remove();
      }, FADE_MS + 50);
    }, first ? 0 : LOAD_MS);
  }

  private async _createPicture(cam: CameraRotatorEntity): Promise<HTMLElement> {
    const helpers = await loadHelpers();
    const showName = this._config.show_name ?? true;
    if (helpers) {
      // HA's own picture-entity card: it handles the camera's auth tokens, snapshot refreshes
      // and live streams, and opens the camera's dialog when tapped.
      const el = helpers.createCardElement({
        type: 'picture-entity',
        entity: cam.entity,
        ...(cam.name ? { name: cam.name } : {}),
        camera_view: this._config.camera_view ?? 'auto',
        aspect_ratio: this._ratioText(),
        show_name: showName,
        show_state: false,
        tap_action: { action: 'more-info' },
      });
      el.hass = this.hass;
      return el;
    }
    // Outside HA (the testbed): the entity picture, with the name over it.
    const wrap = document.createElement('div');
    wrap.className = 'fallback';
    const img = document.createElement('img');
    img.src = String(this.hass?.states[cam.entity]?.attributes.entity_picture ?? '');
    img.alt = this._name(cam);
    wrap.appendChild(img);
    if (showName) {
      const label = document.createElement('div');
      label.className = 'name';
      label.textContent = this._name(cam);
      wrap.appendChild(label);
    }
    wrap.addEventListener('click', () => fireEvent(this, 'hass-more-info', { entityId: cam.entity }));
    return wrap;
  }

  private _clearLayers(): void {
    this._showToken++;
    for (const l of this._layers) l.el.remove();
    this._layers = [];
  }

  private _name(cam: CameraRotatorEntity): string {
    return cam.name ?? String(this.hass?.states[cam.entity]?.attributes.friendly_name ?? cam.entity);
  }

  private _ratioText(): string {
    return String(this._config.aspect_ratio ?? '16:9');
  }

  private _ratioCss(): string {
    const [w, h] = this._ratioText().split(/\s*[:x/]\s*/).map(Number);
    return `${w} / ${h}`;
  }

  protected render() {
    if (!this._config) return nothing;
    const available = this._available();
    const none = this.hass && !available.some(Boolean);
    return html`
      <div class="stage" style="aspect-ratio: ${this._ratioCss()}">
        ${none ? html`
          <ha-card class="empty">
            <ha-icon icon="mdi:cctv-off"></ha-icon>
            <div>Cameras unavailable</div>
          </ha-card>` : nothing}
        ${this._entities.length > 1 && !none ? html`
          <div class="dots" role="tablist" aria-label="Cameras">
            ${this._entities.map((cam, i) => html`
              <button
                class="dot ${i === this.index ? 'current' : ''}"
                role="tab"
                aria-selected=${i === this.index ? 'true' : 'false'}
                aria-label=${this._name(cam)}
                title=${this._name(cam)}
                ?disabled=${!available[i]}
                @click=${(ev: Event) => { ev.stopPropagation(); this._jump(i); }}
              ><span></span></button>`)}
          </div>` : nothing}
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host { display: block; }
      .stage {
        position: relative;
        width: 100%;
        overflow: hidden;
        border-radius: var(--ha-card-border-radius, 12px);
        background: var(--card-background-color, #1c1c1c);
      }
      .layer {
        position: absolute;
        inset: 0;
        display: block;
        opacity: 0;
        transition: opacity ${FADE_MS}ms ease-in-out;
      }
      .layer.shown { opacity: 1; }
      .fallback { cursor: pointer; }
      .fallback img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .fallback .name {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        padding: 12px 16px;
        background: rgba(0, 0, 0, 0.3);
        color: #fff;
        font-size: 16px;
      }
      .dots {
        position: absolute;
        z-index: 2;
        top: 4px;
        right: 4px;
        display: flex;
        gap: 0;
        padding: 0 4px;
        border-radius: 14px;
        background: rgba(0, 0, 0, 0.35);
      }
      /* 28px touch targets around 8px dots. */
      .dot {
        width: 24px;
        height: 28px;
        padding: 0;
        border: none;
        background: none;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .dot span {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.5);
        transition: background-color 150ms, transform 150ms;
      }
      .dot.current span { background: #fff; transform: scale(1.25); }
      .dot:disabled { cursor: default; }
      .dot:disabled span { background: rgba(255, 255, 255, 0.2); }
      .dot:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: -4px; border-radius: 8px; }
      .empty {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        color: var(--secondary-text-color);
      }
      .empty ha-icon { --mdc-icon-size: 40px; }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-camera-rotator-card': CameraRotatorCard;
  }
}
