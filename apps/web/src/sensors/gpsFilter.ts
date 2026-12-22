export interface Fix {
  lat: number;
  lng: number;
  accuracyM: number;
  /** ms, any monotonic clock. */
  t: number;
}

/** A fix older than this says little about where a running player is. */
export const FIX_MAX_AGE_MS = 30_000;
/** How fast the old position becomes uncertain: a jogging player, m/s. */
const DRIFT_MPS = 2.5;

/**
 * Accuracy-weighted GPS smoothing (a one-dimensional Kalman filter shared by both axes). Phones jump several metres
 * between fixes while standing still; at shooting distances that swings the bearing by tens of degrees.
 */
export class GpsFilter {
  private est: (Fix & { variance: number }) | null = null;

  add(f: Fix): void {
    const r = Math.max(1, f.accuracyM) ** 2;
    if (!this.est || f.t - this.est.t > FIX_MAX_AGE_MS) {
      this.est = { ...f, variance: r };
      return;
    }
    const dt = Math.max(0, f.t - this.est.t) / 1000;
    const p = this.est.variance + (DRIFT_MPS * dt) ** 2;
    const k = p / (p + r);
    this.est = {
      lat: this.est.lat + k * (f.lat - this.est.lat),
      lng: this.est.lng + k * (f.lng - this.est.lng),
      variance: (1 - k) * p,
      // GPS errors are correlated from fix to fix: never claim to be much better than the receiver does.
      accuracyM: 0,
      t: f.t,
    };
    this.est.accuracyM = Math.max(Math.sqrt(this.est.variance), f.accuracyM * 0.6);
  }

  current(now: number): Fix | null {
    if (!this.est || now - this.est.t > FIX_MAX_AGE_MS) return null;
    const { lat, lng, accuracyM, t } = this.est;
    return { lat, lng, accuracyM, t };
  }
}
