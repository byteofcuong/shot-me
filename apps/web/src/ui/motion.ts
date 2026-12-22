/**
 * How things move. Everything that moves uses only transform and opacity, so the phone's compositor does it, and one
 * set of curves, also in styles.css (`--out`, `--in`, `--back`).
 */
export const EASE = {
  out: "cubic-bezier(0.16, 1, 0.3, 1)",
  in: "cubic-bezier(0.7, 0, 0.84, 0)",
  back: "cubic-bezier(0.34, 1.5, 0.5, 1)",
} as const;

/** The player asked the system for less movement. */
export const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Plays once; a missing element or a calm system plays nothing. */
export function play(el: Element | null, frames: Keyframe[], ms: number, options: KeyframeAnimationOptions = {}): void {
  if (!el || calm()) return;
  el.animate(frames, { duration: ms, easing: EASE.out, fill: "backwards", ...options });
}
