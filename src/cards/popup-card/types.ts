/** Any Lovelace card config, e.g. `{ type: 'tile', entity: 'sensor.x', grid_options: { columns: 6 } }`. */
export interface ChildCardConfig {
  type: string;
  grid_options?: { columns?: number | 'full'; rows?: number | 'auto' };
  [key: string]: unknown;
}

export interface PopupSectionConfig {
  /** Optional: none of a section's own settings are used yet, but `cards` is required. */
  cards: ChildCardConfig[];
}

export interface PopupCardConfig {
  type: string;
  /** Required: the row's label, e.g. "Details". */
  name: string;
  /** MDI icon (default `mdi:information-outline`). */
  icon?: string;
  /** Icon colour; theme variables work (default `--primary-color`). */
  color?: string;
  /** The pop-up's heading (default `name`). */
  title?: string;
  /**
   * The pop-up's contents as sections, laid out like a sections dashboard: each section is a
   * 12-column grid sized by its cards' `grid_options`, and sections sit side by side when the
   * pop-up is wide enough (one column on a phone). Give `cards` instead for a single section.
   */
  sections?: PopupSectionConfig[];
  cards?: ChildCardConfig[];
  /** `false` shows no row: another card opens the pop-up with `open()` (default true). */
  show_row?: boolean;
  /** Most sections side by side (default 3). */
  max_columns?: number;
}
