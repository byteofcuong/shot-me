import type { Point } from "../types.js";

/** One AprilTag seen in a frame, in normalised video coordinates ([0, 1] of the full frame). */
export interface Tag {
  id: number;
  /** Four corners, clockwise. */
  corners: Point[];
  center: Point;
  /** Mean side length, as a fraction of the frame width. */
  size: number;
}
