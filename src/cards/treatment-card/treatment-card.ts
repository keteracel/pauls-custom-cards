import { html, css, nothing, type CSSResultGroup } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import type { TreatmentCardConfig, TreatmentConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';
import { CareCardBase } from '../../care-base.js';
import { ENTITY, daysUntil, dueDate, firstName, shortDate, when, type CareRecord } from '../../care-record.js';

export type TreatmentView = 'ok' | 'soon' | 'due' | 'unavailable';

interface Status { view: TreatmentView; record?: CareRecord; due?: Date; days?: number; text: string }

@customElement('paul-treatment-card')
export class TreatmentCard extends CareCardBase {

  @state()
  private _config!: TreatmentCardConfig;

  public static getStubConfig(): TreatmentCardConfig {
    return {
      type: 'custom:paul-treatment-card',
      title: 'Flea & worming',
      treatments: [
        { name: 'Biscuit · Flea', entity: 'input_text.pet_biscuit_flea', every_months: 1, icon: 'mdi:bug' },
        { name: 'Biscuit · Worming', entity: 'input_text.pet_biscuit_worming', every_months: 6, icon: 'mdi:pill' },
      ],
    };
  }

  public getGridOptions(): GridOptions {
    return { columns: 12, rows: 'auto', min_columns: 6 };
  }

  public getCardSize(): number {
    return 1 + (this._config?.treatments.length ?? 0);
  }

  public setConfig(config: TreatmentCardConfig): void {
    if (!Array.isArray(config.treatments) || !config.treatments.length) {
      throw new Error('[paul-treatment-card] treatments must be a list, e.g. [{ name: Flea, entity: input_text.pet_biscuit_flea, every_months: 1 }].');
    }
    config.treatments.forEach((t, i) => {
      if (typeof t?.name !== 'string' || typeof t.entity !== 'string' || !ENTITY.test(t.entity) || !t.entity.startsWith('input_text.')) {
        throw new Error(`[paul-treatment-card] treatments[${i}] needs a name and an input_text entity.`);
      }
      const n = [t.every_months, t.every_days].filter((v) => v != null);
      if (n.length !== 1 || !(Number.isInteger(n[0]) && (n[0] as number) > 0)) {
        throw new Error(`[paul-treatment-card] treatments[${i}] needs every_months or every_days (a whole number above 0), not both.`);
      }
    });
    if (config.due_soon_days != null && !(Number.isInteger(config.due_soon_days) && config.due_soon_days >= 0)) {
      throw new Error('[paul-treatment-card] due_soon_days must be a whole number, e.g. 3.');
    }
    this._config = config;
    this._open = undefined;
  }

  private _status(t: TreatmentConfig, now: Date): Status {
    if (!this._usable(t.entity)) {
      return { view: 'unavailable', text: this.hass?.states[t.entity] ? 'Unavailable' : 'Not found' };
    }
    const record = this._record(t.entity);
    if (!record) return { view: 'due', text: 'Not recorded' };
    const due = dueDate(record.at, { months: t.every_months, days: t.every_days });
    const days = daysUntil(due, now);
    const soon = this._config.due_soon_days ?? 3;
    const text = days < -1 ? `${-days} days overdue` : days === -1 ? '1 day overdue' : days === 0 ? 'Due today'
      : days === 1 ? 'Due tomorrow' : `Due in ${days} days`;
    return { view: days <= 0 ? 'due' : days <= soon ? 'soon' : 'ok', record, due, days, text };
  }

  private _every(t: TreatmentConfig): string {
    const [n, unit] = t.every_months ? [t.every_months, 'month'] : [t.every_days!, 'day'];
    return n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`;
  }

  protected render() {
    if (!this._config) return nothing;
    const now = new Date();
    const open = this._config.treatments.find((t) => t.entity === this._open);
    return html`
      <ha-card>
        ${this._config.title ? html`<div class="title">${this._config.title}</div>` : nothing}
        <div class="rows">${this._config.treatments.map((t) => this._renderRow(t, now))}</div>
      </ha-card>
      ${this._renderPopup(open?.name ?? '', open ? this._renderDetail(open, now) : nothing, 'Treatment details')}
    `;
  }

  private _renderRow(t: TreatmentConfig, now: Date) {
    const s = this._status(t, now);
    const last = s.record ? `${firstName(s.record.by)} · ${shortDate(s.record.at, now, this._locale)}` : this._every(t);
    return html`
      <button class="row ${s.view}" ?disabled=${s.view === 'unavailable'} aria-label=${`${t.name}: ${s.text}. Last: ${last}`} @click=${() => { this._open = t.entity; }}>
        <span class="icon"><ha-icon .icon=${t.icon ?? 'mdi:medication'}></ha-icon></span>
        <span class="text">
          <span class="name">${t.name}</span>
          <span class="last">${last}</span>
        </span>
        <span class="chip">${s.text}</span>
      </button>
    `;
  }

  private _renderDetail(t: TreatmentConfig, now: Date) {
    const s = this._status(t, now);
    const r = s.record;
    return html`
      <dl class="facts">
        <dt>Last given</dt><dd>${r ? `${when(r.at, now, this._locale)}, ${r.by}` : 'Not recorded yet'}</dd>
        <dt>How often</dt><dd>${this._every(t)}</dd>
        ${s.due ? html`<dt>Next due</dt><dd>${shortDate(s.due, now, this._locale)} (${s.text.toLowerCase()})</dd>` : nothing}
      </dl>
      <div class="actions">
        <button class="action primary" @click=${() => { this._markDone(t.entity); this._open = undefined; }}>
          <ha-icon icon="mdi:check"></ha-icon>Given now
        </button>
        ${r ? html`<button class="action undo" @click=${() => { this._undo(t.entity); this._open = undefined; }}>
          <ha-icon icon="mdi:undo-variant"></ha-icon>Undo last
        </button>` : nothing}
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return [CareCardBase.popupStyles, css`
      :host {
        display: block;
        --care-done-color: #0e7215;
        --care-soon-color: #8f5a00;
        --care-due-color: #a3192d;
      }
      ha-card { padding: 10px 12px 12px; box-sizing: border-box; height: 100%; container-type: inline-size; }
      .title { font-size: 1rem; font-weight: 500; color: var(--primary-text-color); margin: 0 0 8px 2px; }
      .rows { display: flex; flex-direction: column; gap: 6px; }
      .row {
        --row-color: var(--care-done-color);
        display: flex; align-items: center; gap: 12px;
        min-height: 56px; padding: 6px 10px 6px 8px;
        border: none; border-radius: 12px;
        background: color-mix(in srgb, var(--primary-text-color) 5%, transparent);
        color: var(--primary-text-color);
        font: inherit; text-align: left;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .row.soon { --row-color: var(--care-soon-color); }
      .row.due { --row-color: var(--care-due-color); }
      .row.unavailable { --row-color: var(--disabled-text-color, #6f6f6f); cursor: default; opacity: 0.6; }
      .row:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
      .icon {
        flex: none; display: flex; align-items: center; justify-content: center;
        width: 36px; height: 36px; border-radius: 50%;
        background: color-mix(in srgb, var(--row-color) 30%, transparent);
        color: color-mix(in srgb, var(--row-color) 40%, var(--primary-text-color));
      }
      .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .name, .last { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .name { font-size: 0.95rem; font-weight: 500; }
      .last { font-size: 0.8rem; color: var(--secondary-text-color); }
      .chip {
        flex: none;
        padding: 4px 10px; border-radius: 12px;
        font-size: 0.8rem; font-weight: 600; white-space: nowrap;
        background: color-mix(in srgb, var(--row-color) 25%, transparent);
        color: color-mix(in srgb, var(--row-color) 35%, var(--primary-text-color));
      }
      .row.soon .chip, .row.due .chip { background: var(--row-color); color: #fff; }
      /* Narrow: the chip goes under the name, so the name keeps the width. */
      @container (max-width: 340px) {
        .row { display: grid; grid-template-columns: 36px 1fr; column-gap: 12px; row-gap: 4px; padding: 8px 10px 8px 8px; }
        .icon { grid-row: span 2; }
        .chip { grid-column: 2; justify-self: start; padding: 2px 8px; }
      }
    `];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-treatment-card': TreatmentCard;
  }
}
