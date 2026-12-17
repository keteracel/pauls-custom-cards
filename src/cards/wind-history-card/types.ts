export interface WindHistoryCardConfig {
  type: string;
  /** Optional heading inside the card. */
  title?: string;
  /** Wind speed sensor: drawn as a line. */
  speed_entity?: string;
  /** Gust sensor: drawn as a filled area, with its maximum, average and latest marked. */
  gust_entity?: string;
  /** Wind direction sensor in degrees (0–360): drawn as dots on an N–E–S–W–N axis. */
  direction_entity?: string;
  /** Hours of history (default 24, 1–168). */
  hours?: number;
  /** Colour of the speed line and the direction dots (default amber). */
  speed_color?: string;
  /** Colour of the gust area (default light blue). */
  gust_color?: string;
  /** Set by the sections dashboard. With a number of `rows`, the charts grow to fill the card's cell. */
  grid_options?: { columns?: number | string; rows?: number | string };
}
