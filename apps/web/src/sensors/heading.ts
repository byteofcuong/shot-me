/**
 * Pure maths for the direction the rear camera faces. Kept free of DOM types so it is unit-tested.
 */

const RAD = Math.PI / 180;

/**
 * Compass heading (degrees clockwise from north, [0, 360)) of the device's rear camera, the −z axis, from
 * absolute DeviceOrientation angles. W3C DeviceOrientation spec, "worked example" for compass heading,
 * with atan2 instead of atan plus quadrant fixes. The camera axis does not depend on screen rotation.
 *
 * Returns null when the phone lies nearly flat: the camera then looks at the ground and has no heading.
 */
export function cameraHeading(alpha: number, beta: number, gamma: number, minTilt = 0.3): number | null {
  const a = alpha * RAD;
  const b = beta * RAD;
  const g = gamma * RAD;
  const vx = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const vy = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  // Length of the camera axis projected on the ground: 1 when upright, 0 when flat.
  if (Math.hypot(vx, vy) < minTilt) return null;
  return normalizeDeg(Math.atan2(vx, vy) / RAD);
}

export function normalizeDeg(d: number): number {
  const r = d % 360;
  return r < 0 ? r + 360 : r;
}

/**
 * Exponential smoothing on the circle: blends `prev` toward `next` by `k` along the shorter arc, so 359° and 1°
 * average to 0°, not 180°.
 */
export function smoothHeading(prev: number | null, next: number, k = 0.25): number {
  if (prev === null) return normalizeDeg(next);
  const diff = ((next - prev + 540) % 360) - 180;
  return normalizeDeg(prev + diff * k);
}

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type CompassPoint = (typeof POINTS)[number];

/** Nearest of the 8 compass points. */
export function compassPoint(deg: number): CompassPoint {
  return POINTS[Math.round(normalizeDeg(deg) / 45) % 8]!;
}
