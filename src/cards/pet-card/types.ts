export interface PetFeedConfig {
  /** Button label, e.g. AM. */
  name: string;
  /** input_text helper holding who fed and when (paul-pet-card writes it). */
  entity: string;
  /** "HH:MM": not fed by then today shows as late. */
  late_after?: string;
}

export interface PetCardConfig {
  type: string;
  /** The pet's name, shown at the top. */
  name: string;
  /** Icon beside the name (default mdi:paw). */
  icon?: string;
  /** One button per feed, e.g. AM and PM. */
  feeds: PetFeedConfig[];
}
