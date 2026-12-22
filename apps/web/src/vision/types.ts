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

/** Body regions estimated from a silhouette box, for people the pose model cannot read. */
export interface BodyParts {
  head: Rect;
  torso: Rect;
  legs: Rect;
}

/**
 * One detected person. From the pose model: 33 BlazePose landmarks plus a derived box. From the body detector (face
 * covered by a phone, back turned, far away): no landmarks, only the box and `parts` estimated from it.
 */
export interface Person {
  landmarks: Landmark[];
  bbox: Rect;
  parts?: BodyParts;
  /** Frame width / height: turns x and y into the same unit. */
  aspect?: number;
  /**
   * Safe to shoot at: the body detector agrees that this is a person, and they were seen on this frame or the one
   * before. Marks may show less certain people, bullets never hit them. Set by the tracker.
   */
  solid?: boolean;
  /** Stable across frames while the tracker follows this person. */
  trackId?: number;
}
