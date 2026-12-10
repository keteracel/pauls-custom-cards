export interface ToggleStateConfig {
  /** Text for this state, under the name (default "Off" / "On"). */
  label?: string;
  /** Colour of the switch, icon and label in this state (any CSS colour). */
  color?: string;
  /** Icon in this state (default: the card's icon, or the entity's). */
  icon?: string;
}

export interface ToggleCardConfig {
  type: string;
  /** An on/off entity: input_boolean, switch, light, fan, … */
  entity: string;
  /** Card title (default: the entity's friendly name). */
  name?: string;
  /** Icon for both states, unless a state sets its own. */
  icon?: string;
  /** The off state, e.g. { label: Heating, color: "#a3192d", icon: mdi:radiator }. */
  off?: ToggleStateConfig;
  /** The on state, e.g. { label: Cooling, color: "#1d5fa8", icon: mdi:snowflake }. */
  on?: ToggleStateConfig;
}
