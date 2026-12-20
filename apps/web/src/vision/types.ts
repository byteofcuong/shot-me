/** Normalised coordinates: x, y in [0, 1] relative to the full video frame. */
export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Landmark extends Point {
  /** Likelihood the landmark is visible, [0, 1]. */
  visibility: number;
}

/** One detected person: 33 BlazePose landmarks plus a derived box. */
export interface Person {
  landmarks: Landmark[];
  bbox: Rect;
}
