/**
 * How often the aiming AI runs (Phase 5: battery and heat). Pose detection is the most expensive thing the
 * phone does all match, so it runs flat out only while someone may be in the crosshair.
 */
export const VISION_FPS = {
  /** Live, someone seen in the last moment: the 15 FPS target from CLAUDE.md. */
  aiming: 15,
  /** Aiming down the sights or firing: a shot is judged by the newest look, so it should be a fresh one. */
  engaged: 22,
  /** Live, nobody in view for a while: enough to pick a person up again within ~100 ms. */
  scanning: 10,
  /** Countdown: the preview only. */
  waiting: 6,
  /** Dead until respawn: the brackets keep moving, nothing to shoot. */
  dead: 3,
  /** Never go below this while live, however slow the phone is. */
  floor: 5,
} as const;

/** "Someone was in view recently" window. */
export const PERSON_MEMORY_MS = 1500;
/** Share of the time the AI may use: the rest is left to the camera, the HUD and the browser (and heat). */
const SHARE = 0.75;
/** On the page the AI blocks everything else while it runs. */
const SHARE_ON_PAGE = 0.4;

export interface VisionBudgetInput {
  live: boolean;
  dead: boolean;
  /** ms since a person was last detected (Infinity if never). */
  sincePersonMs: number;
  /** Battery low and not charging (Battery Status API, where available). */
  batterySaver: boolean;
  /** Smoothed time of one detection, ms (null before the first frames). */
  detectMs: number | null;
  /** The AI runs in its own thread (vision/worker). */
  threaded?: boolean;
  /** Sights up, or a shot in the last moment. */
  engaged?: boolean;
}

export function visionFps(i: VisionBudgetInput): number {
  if (!i.live) return VISION_FPS.waiting;
  if (i.dead) return VISION_FPS.dead;
  let fps: number = i.sincePersonMs < PERSON_MEMORY_MS ? VISION_FPS.aiming : VISION_FPS.scanning;
  // Only off the main thread: there it costs heat, not smoothness.
  if (i.engaged && i.threaded && fps === VISION_FPS.aiming) fps = VISION_FPS.engaged;
  if (i.batterySaver) fps = Math.min(fps, VISION_FPS.scanning);
  // A phone that cannot keep up (slow chip, or throttling once it is hot): fewer frames instead of a laggy HUD.
  if (i.detectMs !== null && i.detectMs > 0) {
    fps = Math.min(fps, Math.max(VISION_FPS.floor, Math.floor((1000 * (i.threaded === false ? SHARE_ON_PAGE : SHARE)) / i.detectMs)));
  }
  return fps;
}

/** Exponential moving average of detection time; ignores the first warm-up frames' spikes after a while. */
export class FrameMeter {
  private value: number | null = null;
  constructor(private readonly alpha = 0.15) {}
  add(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.value = this.value === null ? ms : this.value + this.alpha * (ms - this.value);
  }
  get ms(): number | null {
    return this.value;
  }
}
