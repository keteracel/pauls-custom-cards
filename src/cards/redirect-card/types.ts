export interface RedirectCardConfig {
  type: string;
  /** Where to send wide screens, e.g. `/dashboard-desktop`. */
  navigation_path: string;
  /** CSS media query a screen must match to be redirected (default `(min-width: 1024px)`). */
  media_query?: string;
}
