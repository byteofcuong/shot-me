import type { Weapon } from "@shot-me/shared";

/**
 * Recoil and bullet spread (ADR 0008). Everything is in percent of the view height, so it feels the same on every
 * screen. Recoil moves the picture under a fixed crosshair: the crosshair then really points somewhere else, and the
 * shot goes where the player sees it go.
 */
export interface Offset {
  /** Right is positive. */
  x: number;
  /** Down is positive (screen axes). */
  y: number;
}

/** Share of the kick / bloom left after one second is e^-rate. */
const KICK_DECAY = 5.5;
const BLOOM_DECAY = 6;
const ADS_MS = 170;
/** Long bursts climb only so far: past this the target would leave the screen. */
const MAX_KICK = 6;
const MAX_BLOOM = 5;

export class AimModel {
  /** Where the crosshair points relative to the resting aim. Negative y is up. */
  kick: Offset = { x: 0, y: 0 };
  bloom = 0;
  /** 0 = from the hip, 1 = fully aiming down sights. */
  ads = 0;
  aiming = false;

  step(dtMs: number): void {
    const dt = Math.min(dtMs, 100) / 1000;
    const k = Math.exp(-KICK_DECAY * dt);
    this.kick = { x: this.kick.x * k, y: this.kick.y * k };
    this.bloom *= Math.exp(-BLOOM_DECAY * dt);
    const step = Math.min(dtMs, 100) / ADS_MS;
    this.ads = Math.min(1, Math.max(0, this.ads + (this.aiming ? step : -step)));
  }

  /** Current spread radius. */
  spread(w: Weapon): number {
    return w.spreadHip + (w.spreadAds - w.spreadHip) * this.ads + this.bloom;
  }

  /** Where this bullet goes, then the kick it causes. `rng` returns [0, 1). */
  fire(w: Weapon, rng: () => number = Math.random): Offset {
    const r = this.spread(w) * Math.sqrt(rng());
    const a = rng() * Math.PI * 2;
    const bullet = { x: this.kick.x + r * Math.cos(a), y: this.kick.y + r * Math.sin(a) };
    const control = 1 + (w.adsRecoil - 1) * this.ads;
    this.kick = {
      x: clamp(this.kick.x + (rng() - 0.5) * w.recoil * 0.8 * control, MAX_KICK / 2),
      y: clamp(this.kick.y - w.recoil * control, MAX_KICK),
    };
    this.bloom = Math.min(MAX_BLOOM, this.bloom + w.spreadPerShot * control);
    return bullet;
  }

  reset(): void {
    this.kick = { x: 0, y: 0 };
    this.bloom = 0;
    this.ads = 0;
    this.aiming = false;
  }
}

const clamp = (v: number, max: number) => Math.min(max, Math.max(-max, v));

export interface ViewSize {
  videoW: number;
  videoH: number;
  viewW: number;
  viewH: number;
  /** Magnification of the picture (aiming zoom × overscan). */
  zoom: number;
}

/** Offset from the crosshair in view-height percent → point in the video frame, [0, 1] (object-fit: cover). */
export function aimPoint(o: Offset, v: ViewSize): { x: number; y: number } {
  const scale = Math.max(v.viewW / v.videoW, v.viewH / v.videoH) * v.zoom;
  const px = v.viewH / 100;
  return { x: 0.5 + (o.x * px) / (v.videoW * scale), y: 0.5 + (o.y * px) / (v.videoH * scale) };
}
