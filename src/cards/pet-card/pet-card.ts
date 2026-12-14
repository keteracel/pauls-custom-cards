import { html, css, nothing, unsafeCSS, type CSSResultGroup } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import type { PetCardConfig, PetFeedConfig } from './types.js';
import type { GridOptions } from '../../grid-options.js';
import { CareCardBase } from '../../care-base.js';
import { ENTITY, firstName, hhmm, parseTime, sameDay, when } from '../../care-record.js';

export const DONE_COLOR = '#0e7215';
export const LATE_COLOR = '#8f5a00';

export type FeedView = 'done' | 'late' | 'waiting' | 'unavailable';

@customElement('paul-pet-card')
export class PetCard extends CareCardBase {

  @state()
  private _config!: PetCardConfig;

  public static getStubConfig(): PetCardConfig {
    return {
      type: 'custom:paul-pet-card',
      name: 'Biscuit',
      icon: 'mdi:cat',
      feeds: [
        { name: 'AM', entity: 'input_text.pet_biscuit_am', late_after: '09:00' },
        { name: 'PM', entity: 'input_text.pet_biscuit_pm', late_after: '19:00' },
      ],
    };
  }

  public getGridOptions(): GridOptions {
    return { columns: 6, rows: 'auto', min_columns: 4 };
  }

  public getCardSize(): number {
    return 3;
  }

  public setConfig(config: PetCardConfig): void {
    if (typeof config.name !== 'string' || !config.name.trim()) {
      throw new Error('[paul-pet-card] name is required, e.g. name: Biscuit.');
    }
    if (!Array.isArray(config.feeds) || !config.feeds.length) {
      throw new Error('[paul-pet-card] feeds must be a list, e.g. [{ name: AM, entity: input_text.pet_biscuit_am }].');
    }
    config.feeds.forEach((f, i) => {
      if (typeof f?.name !== 'string' || typeof f.entity !== 'string' || !ENTITY.test(f.entity) || !f.entity.startsWith('input_text.')) {
        throw new Error(`[paul-pet-card] feeds[${i}] needs a name and an input_text entity.`);
      }
      if (f.late_after != null && !Number.isFinite(parseTime(String(f.late_after)))) {
        throw new Error(`[paul-pet-card] feeds[${i}].late_after must be a time, e.g. "09:00".`);
      }
    });
    this._config = config;
    this._open = undefined;
  }

  private _view(feed: PetFeedConfig, now: Date): FeedView {
    if (!this._usable(feed.entity)) return 'unavailable';
    const r = this._record(feed.entity);
    if (r && sameDay(r.at, now)) return 'done';
    const late = parseTime(feed.late_after);
    return Number.isFinite(late) && now.getHours() * 60 + now.getMinutes() >= late ? 'late' : 'waiting';
  }

  private _tap(feed: PetFeedConfig): void {
    const view = this._view(feed, new Date());
    if (view === 'unavailable') return;
    // Not fed yet: one tap records it. Fed: show who, with Undo.
    if (view === 'done') this._open = feed.entity;
    else this._markDone(feed.entity);
  }

  protected render() {
    if (!this._config) return nothing;
    const now = new Date();
    const icon = this._config.icon ?? 'mdi:paw';
    const open = this._config.feeds.find((f) => f.entity === this._open);
    return html`
      <ha-card>
        <div class="head"><ha-icon .icon=${icon}></ha-icon><span>${this._config.name}</span></div>
        <div class="feeds" style=${styleMap({ 'grid-template-columns': `repeat(${this._config.feeds.length}, minmax(0, 1fr))` })}>
          ${this._config.feeds.map((f) => this._renderFeed(f, now))}
        </div>
      </ha-card>
      ${this._renderPopup(`${this._config.name} · ${open?.name ?? ''}`, open ? this._renderDetail(open, now) : nothing, 'Feed details')}
    `;
  }

  private _renderFeed(feed: PetFeedConfig, now: Date) {
    const view = this._view(feed, now);
    const r = this._record(feed.entity);
    const late = parseTime(feed.late_after);
    const lateAt = Number.isFinite(late) ? `${String(Math.floor(late / 60)).padStart(2, '0')}:${String(late % 60).padStart(2, '0')}` : '';
    const [glyph, who, at] =
      view === 'done' ? ['mdi:check-circle', firstName(r!.by), hhmm(r!.at)]
      : view === 'late' ? ['mdi:alert-circle', 'Not fed', `due ${lateAt}`]
      : view === 'waiting' ? ['mdi:bowl-outline', 'Not fed', lateAt ? `by ${lateAt}` : '']
      : ['mdi:help-circle-outline', this.hass?.states[feed.entity] ? 'Unavailable' : 'Not found', ''];
    const label = view === 'done'
      ? `${this._config.name} ${feed.name}: fed by ${r!.by} at ${hhmm(r!.at)}`
      : `${this._config.name} ${feed.name}: ${who}${at ? `, ${at}` : ''}. Tap to record a feed.`;
    return html`
      <button class="feed ${view}" aria-label=${label} title=${label} ?disabled=${view === 'unavailable'} @click=${() => this._tap(feed)}>
        <span class="top"><ha-icon .icon=${glyph}></ha-icon>${feed.name}</span>
        <span class="who">${who}</span>
        <span class="at">${at || ' '}</span>
      </button>
    `;
  }

  private _renderDetail(feed: PetFeedConfig, now: Date) {
    const r = this._record(feed.entity);
    if (!r) return nothing;
    return html`
      <dl class="facts">
        <dt>Fed by</dt><dd>${r.by}</dd>
        <dt>At</dt><dd>${when(r.at, now, this._locale)}</dd>
      </dl>
      <div class="actions">
        <button class="action undo" @click=${() => { this._undo(feed.entity); this._open = undefined; }}>
          <ha-icon icon="mdi:undo-variant"></ha-icon>Undo: not fed
        </button>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return [CareCardBase.popupStyles, css`
      :host { display: block; --care-done-color: ${unsafeCSS(DONE_COLOR)}; --care-late-color: ${unsafeCSS(LATE_COLOR)}; }
      ha-card { padding: 10px 12px 12px; box-sizing: border-box; height: 100%; }
      .head {
        display: flex; align-items: center; gap: 8px;
        margin: 0 0 8px 2px;
        font-size: 1rem; font-weight: 500; color: var(--primary-text-color);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .head ha-icon { color: var(--secondary-text-color); flex: none; }
      .feeds { display: grid; gap: 8px; }
      .feed {
        display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
        min-width: 0; min-height: 72px; padding: 8px 10px;
        border: 1px solid color-mix(in srgb, var(--primary-text-color) 14%, transparent);
        border-radius: 12px;
        background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
        color: var(--primary-text-color);
        font: inherit; text-align: left;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 200ms, border-color 200ms;
      }
      .feed > span { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .top { display: flex; align-items: center; gap: 6px; font-size: 0.95rem; font-weight: 600; }
      .who { font-size: 0.9rem; font-weight: 500; }
      .at { font-size: 0.8rem; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
      .feed.done { background: var(--care-done-color); border-color: var(--care-done-color); color: #fff; }
      .feed.done .at { color: rgba(255, 255, 255, 0.85); }
      .feed.late { background: var(--care-late-color); border-color: var(--care-late-color); color: #fff; }
      .feed.late .at { color: rgba(255, 255, 255, 0.85); }
      .feed.waiting .top ha-icon { color: var(--secondary-text-color); }
      .feed:disabled { cursor: default; opacity: 0.5; }
      .feed:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
    `];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'paul-pet-card': PetCard;
  }
}
