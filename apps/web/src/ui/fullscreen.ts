import { isStandalone } from "../pwa/platform.js";

/**
 * Full screen + portrait lock for the match, where the browser allows it (Chrome on Android). iPhone Safari has
 * no element fullscreen and an installed app is already full screen: both just skip. Must run inside the tap.
 */
export function enterGameFullscreen(): void {
  if (isStandalone() || document.fullscreenElement) return;
  const el = document.documentElement;
  if (typeof el.requestFullscreen !== "function") return;
  el.requestFullscreen({ navigationUI: "hide" }).then(
    () => {
      const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      orientation?.lock?.("portrait").catch(() => {});
    },
    () => {},
  );
}

export function exitGameFullscreen(): void {
  if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
    document.exitFullscreen().catch(() => {});
  }
}
