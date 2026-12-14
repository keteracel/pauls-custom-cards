// What paul-pet-card and paul-treatment-card share: reading and writing records (shown at
// once, before HA confirms them), the clock that moves "late" and "due" along, and the
// pop-up that shows who did it with an Undo button.
import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import type { HomeAssistant } from 'custom-card-helpers';
import { parseRecord, recordValue, done, undone, whoAmI, type CareRecord } from './care-record.js';

/** How long a value we've just sent is shown before HA reports it. */
const PENDING_MS = 5000;

export abstract class CareCardBase extends LitElement {

  @property({ attribute: false })
  public hass?: HomeAssistant;

  /** Values sent to HA but not yet reported back. */
  @state()
  protected _pending: Record<string, { value: string; until: number }> = {};

  /** The pop-up's subject (a key the card understands), or none when it's shut. */
  @state()
  protected _open?: string;

  private _clock?: number;

  public override connectedCallback(): void {
    super.connectedCallback();
    // "Late" and "due" depend on the time; feeds reset at midnight.
    this._clock = window.setInterval(() => this.requestUpdate(), 60_000);
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearInterval(this._clock);
  }

  protected override updated(_changed: PropertyValues): void {
    // The pop-up is a modal <dialog>, drawn above the whole page.
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog.popup');
    if (!dialog) return;
    if (this._open && !dialog.open) dialog.showModal?.();
    else if (!this._open && dialog.open) dialog.close();
  }

  protected _state(entityId: string): string | undefined {
    const actual = this.hass?.states[entityId]?.state;
    const p = this._pending[entityId];
    if (p && p.until > Date.now() && p.value !== actual) return p.value;
    return actual;
  }

  protected _record(entityId: string): CareRecord | undefined {
    return parseRecord(this._state(entityId));
  }

  /** Whether the helper exists (and isn't unavailable), so taps can do something. */
  protected _usable(entityId: string): boolean {
    const s = this.hass?.states[entityId]?.state;
    return s !== undefined && s !== 'unavailable';
  }

  private _write(entityId: string, r: CareRecord | undefined): void {
    const value = recordValue(r);
    this._pending = { ...this._pending, [entityId]: { value, until: Date.now() + PENDING_MS } };
    this.hass?.callService('input_text', 'set_value', { entity_id: entityId, value })
      ?.catch?.(() => {
        const { [entityId]: _, ...rest } = this._pending;
        this._pending = rest;
      });
  }

  /** Records that the logged-in person did it now. */
  protected _markDone(entityId: string): void {
    if (!this._usable(entityId)) return;
    this._write(entityId, done(whoAmI(this.hass), new Date(), this._record(entityId)));
  }

  /** Puts back the record before the current one. */
  protected _undo(entityId: string): void {
    const cur = this._record(entityId);
    if (!cur || !this._usable(entityId)) return;
    this._write(entityId, undone(cur));
  }

  protected get _locale(): string | undefined {
    return (this.hass as unknown as { locale?: { language?: string } })?.locale?.language ?? this.hass?.language;
  }

  protected _renderPopup(title: string, body: unknown, ariaLabel: string) {
    return html`
      <dialog
        class="popup"
        aria-label=${ariaLabel}
        @close=${() => { this._open = undefined; }}
        @click=${(e: Event) => { if (e.target === e.currentTarget) this._open = undefined; }}
      >${this._open ? html`
        <div class="sheet">
          <div class="phead">
            <span>${title}</span>
            <button class="close" aria-label="Close" @click=${() => { this._open = undefined; }}><ha-icon icon="mdi:close"></ha-icon></button>
          </div>
          ${body}
        </div>` : nothing}</dialog>
    `;
  }

  static popupStyles = css`
    dialog.popup {
      width: min(360px, calc(100vw - 32px));
      max-height: calc(100vh - 32px);
      padding: 0;
      border: 1px solid color-mix(in srgb, var(--primary-text-color) 15%, transparent);
      border-radius: var(--ha-card-border-radius, 12px);
      background: var(--card-background-color, var(--ha-card-background, #1c1c1e));
      color: var(--primary-text-color);
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
      overflow: auto;
    }
    dialog.popup::backdrop { background: rgba(0, 0, 0, 0.55); }
    .sheet { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px 14px; }
    .phead { display: flex; align-items: center; justify-content: space-between; font-weight: 500; font-size: 1rem; }
    .close {
      display: flex; align-items: center; justify-content: center;
      width: 32px; height: 32px; padding: 0; border: none; border-radius: 50%;
      background: none; color: var(--primary-text-color); cursor: pointer;
    }
    .facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: 0.95rem; }
    .facts dt { color: var(--secondary-text-color); }
    .facts dd { margin: 0; color: var(--primary-text-color); }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
    .action {
      display: flex; align-items: center; gap: 6px;
      min-height: 44px; padding: 0 16px 0 12px;
      border: none; border-radius: 22px;
      background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);
      color: var(--primary-text-color);
      font: inherit; font-size: 0.95rem; font-weight: 500;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .action.primary { background: var(--care-done-color); color: #fff; }
    .action.undo { color: var(--error-color, #db4437); background: none; }
    .action:disabled { opacity: 0.4; cursor: default; }
    ha-icon { --mdc-icon-size: 20px; }
  `;
}
