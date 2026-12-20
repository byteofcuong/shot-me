import type { GeoPose } from "@shot-me/shared";
import { cameraHeading, normalizeDeg, smoothHeading } from "./heading.js";

/** iOS Safari extras on DeviceOrientationEvent. */
interface WebkitOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface OrientationPermissionApi {
  requestPermission?: () => Promise<"granted" | "denied">;
}

export type SensorPermission = "granted" | "denied" | "unsupported";

/**
 * iOS 13+ only fires orientation events after this permission, and asks only from a user gesture.
 * Call it first thing in the tap handler, before any other await. Elsewhere it resolves "granted".
 */
export function requestOrientationPermission(): Promise<SensorPermission> {
  if (typeof DeviceOrientationEvent === "undefined") return Promise.resolve("unsupported");
  const api = DeviceOrientationEvent as unknown as OrientationPermissionApi;
  if (typeof api.requestPermission !== "function") return Promise.resolve("granted");
  return api.requestPermission().then(
    (r) => (r === "granted" ? "granted" : "denied"),
    () => "denied",
  );
}

export interface GeoStatus {
  /** GPS fix accuracy in metres, null until the first fix. */
  accuracyM: number | null;
  /** Rear-camera heading in degrees, null when unknown (no compass, phone flat, permission refused). */
  headingDeg: number | null;
  gpsError: boolean;
}

/**
 * GPS + compass for the GeoPose gate. GPS through `watchPosition`; heading from `webkitCompassHeading` on iOS
 * (already tilt-compensated, magnetic north) or `deviceorientationabsolute` on Android. Both degrade to null:
 * the server then treats the geo layer as neutral (ontology GeoPose, fusion rules).
 */
export class GeoSensors {
  private watchId: number | null = null;
  private position: GeolocationCoordinates | null = null;
  private heading: number | null = null;
  private headingAccuracy: number | null = null;
  private lastHeadingAt = 0;
  private gpsError = false;
  private readonly onAbsolute = (e: DeviceOrientationEvent) => this.handleOrientation(e, true);
  private readonly onRelative = (e: DeviceOrientationEvent) => this.handleOrientation(e, false);

  start(): void {
    if (this.watchId === null && "geolocation" in navigator) {
      this.watchId = navigator.geolocation.watchPosition(
        (p) => {
          this.position = p.coords;
          this.gpsError = false;
        },
        () => {
          this.gpsError = true;
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 15_000 },
      );
    }
    window.addEventListener("deviceorientationabsolute", this.onAbsolute as EventListener);
    window.addEventListener("deviceorientation", this.onRelative);
  }

  stop(): void {
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    window.removeEventListener("deviceorientationabsolute", this.onAbsolute as EventListener);
    window.removeEventListener("deviceorientation", this.onRelative);
  }

  private handleOrientation(e: DeviceOrientationEvent, absoluteEvent: boolean): void {
    const ios = e as WebkitOrientationEvent;
    let next: number | null = null;
    let accuracy: number | null = null;
    if (typeof ios.webkitCompassHeading === "number" && ios.webkitCompassHeading >= 0) {
      next = normalizeDeg(ios.webkitCompassHeading);
      accuracy =
        typeof ios.webkitCompassAccuracy === "number" && ios.webkitCompassAccuracy >= 0
          ? ios.webkitCompassAccuracy
          : null;
      // Flat phone: the camera faces the ground, the heading means nothing.
      if (e.beta !== null && Math.abs(e.beta) < 20) next = null;
    } else if ((absoluteEvent || e.absolute) && e.alpha !== null && e.beta !== null && e.gamma !== null) {
      next = cameraHeading(e.alpha, e.beta, e.gamma);
    } else {
      return; // relative-only orientation: no north reference
    }
    if (next === null) {
      this.heading = null;
      return;
    }
    this.heading = smoothHeading(this.heading, next);
    this.headingAccuracy = accuracy;
    this.lastHeadingAt = performance.now();
  }

  status(): GeoStatus {
    return {
      accuracyM: this.position?.accuracy ?? null,
      headingDeg: this.currentHeading(),
      gpsError: this.gpsError,
    };
  }

  private currentHeading(): number | null {
    return performance.now() - this.lastHeadingAt < 2000 ? this.heading : null;
  }

  /** Current GeoPose stamped with `t` (server time estimate), or null before the first GPS fix. */
  pose(t: number): GeoPose | null {
    const c = this.position;
    if (!c) return null;
    const heading = this.currentHeading();
    return {
      lat: c.latitude,
      lng: c.longitude,
      accuracyM: Math.min(c.accuracy, 100_000),
      headingDeg: heading === null ? null : Math.round(heading * 10) / 10,
      headingAccuracyDeg: heading === null ? null : this.headingAccuracy,
      t,
    };
  }
}
