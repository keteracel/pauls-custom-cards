export interface TreatmentConfig {
  /** Row name, e.g. "Biscuit · Flea". */
  name: string;
  /** input_text helper holding who gave it and when (paul-treatment-card writes it). */
  entity: string;
  /** How often it's due: every_months or every_days (one of them). */
  every_months?: number;
  every_days?: number;
  /** Row icon (default mdi:medication). */
  icon?: string;
}

export interface TreatmentCardConfig {
  type: string;
  /** Heading inside the card. */
  title?: string;
  /** Show amber this many days before it's due (default 3). */
  due_soon_days?: number;
  treatments: TreatmentConfig[];
}
