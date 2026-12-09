export interface CameraRotatorEntity {
  entity: string;
  /** Name shown over the picture (default: the camera's friendly name) */
  name?: string;
}

export interface CameraRotatorCardConfig {
  type: string;
  /** The cameras, in order: `camera.*` IDs, or `{ entity, name }`. */
  entities: Array<string | CameraRotatorEntity>;
  /** Seconds each camera is shown (default 10, minimum 3). */
  interval?: number;
  /** `auto` (snapshots, refreshed every ~10 s) or `live` (a stream). Default `auto`. */
  camera_view?: 'auto' | 'live';
  /** Picture shape, e.g. `16:9` (default) or `4:3`. */
  aspect_ratio?: string;
  /** Show the camera's name over the picture (default true). */
  show_name?: boolean;
}
