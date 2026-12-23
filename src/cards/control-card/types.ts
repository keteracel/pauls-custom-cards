import type { PopupSectionConfig, ChildCardConfig } from '../popup-card/types.js';

/** A reading shown on the card's face, e.g. a socket's power. */
export interface ControlReadingConfig {
  entity: string;
  name?: string;
  icon?: string;
}

/** What a pop-up holds: sections, or cards for one section (as paul-popup-card). */
export interface ControlPopupConfig {
  title?: string;
  sections?: PopupSectionConfig[];
  cards?: ChildCardConfig[];
  max_columns?: number;
}

/** A device's own state as a coloured pill on the face, e.g. a charger's OCPP status. */
export interface ControlDeviceStatusConfig {
  entity: string;
  /** States shown green, e.g. [Charging]. */
  good?: string[];
  /** States shown amber, e.g. [SuspendedEV, SuspendedEVSE]. */
  warn?: string[];
  /** States shown red (default unavailable and unknown, plus Faulted). */
  bad?: string[];
}

export interface ControlCardConfig {
  type: string;
  /** Required: the device's name, e.g. "Front sockets". */
  name: string;
  icon?: string;
  /** Colour of the icon and switch when on (default the theme's switch-on colour). */
  color?: string;
  /** `large` (default): big reading and switch. `compact`: two rows. */
  layout?: 'large' | 'compact';

  /** The on/off entity the big switch toggles (switch, light, input_boolean, …). */
  entity?: string;
  /** What it's doing now, as text (e.g. the socket's status sensor: "On until 23:00"). */
  status?: string;
  /** Use schedule (input_boolean). Shown as Schedule or Manual next to the status. */
  schedule?: string;
  /** On while the schedule wants it on. With `schedule` on and `entity` different, it's an override, with Resume. */
  scheduled?: string;
  /** Readings on the face, e.g. [{ entity: sensor.power, name: Power }]. The first is big. */
  readings?: ControlReadingConfig[];

  /** The device's own state as a pill (green / amber / red), e.g. a charger's "SuspendedEV". */
  device_status?: ControlDeviceStatusConfig;

  /** Heating: the temperature it controls to, shown big. */
  temperature?: string;
  /** Heating: the target it's working to (shown as → 21.0°). */
  target?: string;
  /** Heating: on while it's actually heating (colours the icon). */
  active?: string;
  /** Heating: the boost timer (timer.start / timer.cancel). */
  boost?: string;
  /** Heating: the boost's temperature (input_number), with −/+. */
  boost_target?: string;
  /** Text on the boost button (default "Boost 1 h"). */
  boost_name?: string;

  /** ⚙: the settings pop-up, e.g. Use schedule and the timetable. */
  settings?: ControlPopupConfig;
  /** (i): the details pop-up, e.g. readings and history. */
  details?: ControlPopupConfig;
}
