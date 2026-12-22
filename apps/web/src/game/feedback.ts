/**
 * Vibration and screen wake lock. iOS has no Vibration API (visual feedback always accompanies it) and gained Wake
 * Lock only in 16.4: all calls are guarded. Sound lives in game/sfx.ts.
 */

/** Vibration where supported (Android); a no-op on iOS, which has no Vibration API. */
export function buzz(pattern: number | number[]): void {
  if (typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      /* some browsers throw without a recent gesture */
    }
  }
}

type WakeLockSentinelLike = { release(): Promise<void>; released?: boolean };

/**
 * Keeps the screen on while mounted. Re-acquires after the page becomes visible again (the browser drops the
 * lock when hidden). Returns a release function. Older iOS has no Wake Lock: the phone may dim, nothing breaks.
 */
export function keepAwake(): () => void {
  const api = (
    navigator as unknown as { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } }
  ).wakeLock;
  if (!api) return () => {};
  let sentinel: WakeLockSentinelLike | null = null;
  let active = true;
  const acquire = () => {
    if (!active || document.visibilityState !== "visible") return;
    api.request("screen").then(
      (s) => {
        if (active) sentinel = s;
        else void s.release();
      },
      () => {},
    );
  };
  const onVisible = () => {
    if (!sentinel || sentinel.released) acquire();
  };
  acquire();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    active = false;
    document.removeEventListener("visibilitychange", onVisible);
    void sentinel?.release().catch(() => {});
  };
}
