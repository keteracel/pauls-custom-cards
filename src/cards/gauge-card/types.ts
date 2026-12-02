export interface GaugeLevelConfig {
  min: number;
  max: number;
  icon: string;
  color: string;
  label?: string;
}

export type ColorMode = 'distinct' | 'gradient';

// Re-exported so consumers only import from this module. This is Home Assistant's
// standard action config (more-info / navigate / url / none / …).
export type { ActionConfig } from 'custom-card-helpers';
import type { ActionConfig } from 'custom-card-helpers';

export interface GaugeCardConfig {
  type: string;
  entity: string;
  name?: string;
  unit?: string;
  decimals?: number;
  /** Flip the sign of the value (-1 → 1, 1 → -1) before display, level matching and colour. */
  invert?: boolean;
  /** Show values below zero as 0 (after invert). Levels and colour use the 0. */
  clamp_negative?: boolean;
  show_name?: boolean;
  show_unit?: boolean;
  /** Where the unit goes: 'after' the value (default, "21.50 °C") or 'before' it ("£2.35"). */
  unit_position?: 'before' | 'after';
  color_mode?: ColorMode;
  /**
   * What happens on tap. Defaults to `{ action: 'more-info' }` — opens Home
   * Assistant's more-info dialog (with its history graph) for `entity`.
   * Set `{ action: 'none' }` to make the gauge a passive display again.
   */
  tap_action?: ActionConfig;
  /**
   * When set, every level's min/max is a percentage of this value instead of a
   * plain number. A number, or an entity ID (e.g. an input_number helper) whose
   * state is used, so one helper can drive the levels of many gauges.
   */
  scale?: number | string;
  levels: GaugeLevelConfig[];
}
