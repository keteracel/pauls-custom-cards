import { LitElement, html, css, nothing, type CSSResultGroup, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import type { HomeAssistant } from 'custom-card-helpers';
import type { ChildCardConfig, PopupCardConfig, PopupSectionConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';

const DEFAULT_ICON = 'mdi:information-outline';
/** A section's narrowest width before the pop-up drops to fewer columns. */
const MIN_SECTION_PX = 320;
/** Grid rows, as in a sections dashboard: 56px each plus an 8px gap. */
const ROW_PX = 56;
const GAP_PX = 8;

type CardElement = HTMLElement & { hass?: HomeAssistant; setConfig?: (c: unknown) => void; getGridOptions?: () => GridOptions };
interface Child { el: CardElement; cfg: ChildCardConfig }

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<{ createCardElement: (c: unknown) => CardElement }>;
  }
}

/** Makes a card the way HA does when it can (any card type), else a custom element directly. */
async function createCard(cfg: ChildCardConfig): Promise<CardElement> {
  if (window.loadCardHelpers) {
    const helpers = await window.loadCardHelpers();
    return helpers.createCardElement(cfg);
  }
  const div = document.createElement('div') as CardElement;
  if (!cfg.type.startsWith('custom:')) {
    div.className = 'missing';
    div.textContent = `${cfg.type} card (needs Home Assistant)`;
    return div;
  }
  const tag = cfg.type.slice('custom:'.length);
  try {
    await Promise.race([customElements.whenDefined(tag), new Promise((_, no) => setTimeout(() => no(new Error('not defined')), 3000))]);
    const el = document.createElement(tag) as CardElement;
    el.setConfig?.(cfg);
    return el;
  } catch (err) {
    div.className = 'missing';
    div.textContent = `${cfg.type}: ${(err as Error).message}`;
    return div;
  }
}

@customElement('paul-popup-card')
export class PopupCard extends LitElement {

  @property({ attribute: false })
  public hass?: HomeAssistant;

  @state()
  private _config!: PopupCardConfig;

  @state()
  private _open = false;

  /** The cards, made on first opening and kept, one list per section. */
  @state()
  private _sections?: Child[][];

  /** How many sections fit side by side, from the pop-up's width. */
  @state()
  private _columns = 1;

  private _resize?: ResizeObserver;

  public static getStubConfig(): PopupCardConfig {
    return {
      type: 'custom:paul-popup-card',
      name: 'Details',
      icon: 'mdi:chart-line',
      cards: [{ type: 'markdown', content: 'Anything can go in here.' }],
    };
  }

  public getGridOptions(): GridOptions {
    return { columns: 12, rows: 1, min_columns: 3, min_rows: 1 };
  }

  public setConfig(config: PopupCardConfig): void {
    if (!config || typeof config.name !== 'string' || !config.name) throw new Error('[paul-popup-card] name is required.');
    const hasSections = config.sections !== undefined;
    if (hasSections && config.cards !== undefined) throw new Error('[paul-popup-card] give sections or cards, not both.');
    const sections = hasSections ? config.sections : [{ cards: config.cards }];
    if (!Array.isArray(sections) || !sections.length) throw new Error('[paul-popup-card] sections must be a non-empty list.');
    sections.forEach((s, i) => {
      if (!s || !Array.isArray(s.cards) || !s.cards.length) throw new Error(`[paul-popup-card] ${hasSections ? `sections[${i}].cards` : 'cards'} must be a non-empty list of cards.`);
      s.cards.forEach((c, j) => {
        if (!c || typeof c.type !== 'string') throw new Error(`[paul-popup-card] ${hasSections ? `sections[${i}].` : ''}cards[${j}] needs a type.`);
      });
    });
    if (config.max_columns !== undefined && !(Number.isInteger(config.max_columns) && config.max_columns >= 1)) {
      throw new Error('[paul-popup-card] max_columns must be a whole number, 1 or more.');
    }
    this._config = { ...config, sections: sections as PopupSectionConfig[] };
    this.toggleAttribute('no-row', config.show_row === false);
    this._sections = undefined;
    if (this._open) void this._build();
  }

  private async _build(): Promise<void> {
    const config = this._config;
    const built = await Promise.all(config.sections!.map((s) =>
      Promise.all(s.cards.map(async (cfg) => ({ el: await createCard(cfg), cfg })))));
    if (config !== this._config) return;  // replaced while building
    for (const section of built) for (const c of section) if (this.hass) c.el.hass = this.hass;
    this._sections = built;
  }

  /** Opens the pop-up, e.g. from another card's button when this one has no row. */
  public open(): void {
    this._openPopup();
  }

  private _openPopup(): void {
    this._open = true;
    if (!this._sections) void this._build();
  }

  private _close(): void {
    this._open = false;
  }

  private _onKeydown(ev: KeyboardEvent): void {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      this._openPopup();
    }
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has('hass') && this._sections && this.hass) {
      for (const section of this._sections) for (const c of section) c.el.hass = this.hass;
    }
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog.popup');
    if (dialog) {
      if (this._open && !dialog.open) dialog.showModal?.();
      else if (!this._open && dialog.open) dialog.close();
    }
    const body = this.renderRoot.querySelector('.body');
    if (body && !this._resize && typeof ResizeObserver !== 'undefined') {
      this._resize = new ResizeObserver(([e]) => {
        const fit = Math.max(1, Math.floor((e.contentRect.width + GAP_PX) / (MIN_SECTION_PX + GAP_PX)));
        this._columns = Math.min(fit, this._config.max_columns ?? 3, this._config.sections!.length);
      });
      this._resize.observe(body);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._resize = undefined;
  }

  /** A card's place in its section: columns from its config, else its own default; rows fix its height. */
  private _cellStyle(c: Child): Record<string, string> {
    const own = c.el.getGridOptions?.() ?? {};
    const cols = c.cfg.grid_options?.columns ?? own.columns ?? 12;
    const span = cols === 'full' ? 12 : Math.min(12, Math.max(1, Number(cols) || 12));
    const rows = c.cfg.grid_options?.rows ?? own.rows;
    const style: Record<string, string> = { 'grid-column': `span ${span}` };
    if (typeof rows === 'number' && rows > 0) {
      style['grid-row'] = `span ${rows}`;
      style.height = `${rows * ROW_PX + (rows - 1) * GAP_PX}px`;
    }
    return style;
  }

  protected render() {
    if (!this._config) return nothing;
    const c = this._config;
    return html`
      ${c.show_row === false ? nothing : html`
      <ha-card class="clickable" role="button" tabindex="0" aria-haspopup="dialog"
        @click=${this._openPopup} @keydown=${this._onKeydown}>
        <div class="row">
          <div class="icon" style=${styleMap(c.color ? { '--popup-color': c.color } : {})}>
            <ha-icon icon=${c.icon || DEFAULT_ICON}></ha-icon>
          </div>
          <div class="name">${c.name}</div>
          <ha-icon class="arrow" icon="mdi:arrow-expand"></ha-icon>
        </div>
      </ha-card>`}
      <dialog class="popup" autofocus aria-label=${c.title ?? c.name}
        @close=${this._close}
        @click=${(e: Event) => { if (e.target === e.currentTarget) this._close(); }}>
        <div class="head">
          <span class="title">${c.title ?? c.name}</span>
          <button class="close" aria-label="Close" @click=${this._close}><ha-icon icon="mdi:close"></ha-icon></button>
        </div>
        <div class="body" style=${styleMap({ '--popup-columns': String(this._columns) })}>
          ${this._open && this._sections
            ? this._sections.map((section) => html`
                <div class="section">${section.map((child) => html`<div class="cell" style=${styleMap(this._cellStyle(child))}>${child.el}</div>`)}</div>`)
            : this._open ? html`<div class="loading">Loading…</div>` : nothing}
        </div>
      </dialog>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host { display: block; height: 100%; }
      :host([no-row]) { height: 0; }
      ha-card {
        display: flex;
        align-items: center;
        height: 100%;
        min-height: 56px;
        box-sizing: border-box;
        overflow: hidden;
        cursor: pointer;
      }
      ha-card:hover {
        background-color: color-mix(in srgb, var(--primary-text-color, #000) 4%, var(--card-background-color, #fff));
      }
      ha-card:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
      .row { display: flex; align-items: center; gap: 12px; width: 100%; min-width: 0; padding: 0 12px 0 10px; box-sizing: border-box; }
      .icon {
        --popup-color: var(--primary-color, #03a9f4);
        flex: none;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background-color: color-mix(in srgb, var(--popup-color) 20%, transparent);
        color: var(--popup-color);
      }
      .icon ha-icon { --mdc-icon-size: 20px; }
      .name {
        flex: 1;
        min-width: 0;
        font-size: 0.95rem;
        font-weight: 500;
        color: var(--primary-text-color);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .arrow { flex: none; --mdc-icon-size: 20px; color: var(--secondary-text-color); }

      /* The pop-up: large on a wide screen, the whole screen on a phone. */
      dialog.popup {
        width: min(1200px, calc(100vw - 48px));
        max-width: none;
        max-height: calc(100dvh - 48px);
        padding: 0;
        border: 1px solid var(--divider-color, rgba(255, 255, 255, 0.12));
        border-radius: var(--ha-card-border-radius, 12px);
        background: var(--primary-background-color, #111);
        color: var(--primary-text-color);
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
        overflow: hidden;
      }
      dialog.popup[open] { display: flex; flex-direction: column; }
      dialog.popup::backdrop { background: rgba(0, 0, 0, 0.6); }
      dialog.popup:focus { outline: none; }
      /* Full screen on a phone, kept clear of the status bar, notch and home indicator
         (the HA app draws under them, as Safari does with viewport-fit=cover). */
      @media (max-width: 600px) {
        dialog.popup {
          width: 100vw;
          height: 100dvh;
          max-height: none;
          border: none;
          border-radius: 0;
          padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
            env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
          box-sizing: border-box;
        }
      }
      .head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 8px 8px 20px;
        border-bottom: 1px solid var(--divider-color, rgba(255, 255, 255, 0.12));
        flex: none;
      }
      .title { font-size: 1.15rem; font-weight: 500; }
      .close {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 44px;
        height: 44px;
        border: none;
        border-radius: 50%;
        background: none;
        color: var(--primary-text-color);
        cursor: pointer;
      }
      .close:hover { background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .close ha-icon { --mdc-icon-size: 24px; }
      .body {
        flex: 1;
        min-height: 0;
        overflow: auto;
        padding: 16px;
        display: grid;
        grid-template-columns: repeat(var(--popup-columns, 1), minmax(0, 1fr));
        gap: 16px ${GAP_PX * 2}px;
        align-items: start;
        align-content: start;
      }
      .section {
        display: grid;
        grid-template-columns: repeat(12, minmax(0, 1fr));
        grid-auto-rows: minmax(${ROW_PX}px, auto);
        gap: ${GAP_PX}px;
        min-width: 0;
      }
      .cell { min-width: 0; }
      .cell > * { display: block; height: 100%; }
      .missing, .loading { padding: 12px; color: var(--secondary-text-color); font-size: 0.9rem; }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-popup-card': PopupCard;
  }
}
