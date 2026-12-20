import { useSyncExternalStore } from "react";
import { registerSW } from "virtual:pwa-register";
import { isIos, isStandalone } from "./platform.js";

/** The Chrome/Edge install prompt event (not in the DOM typings; absent on Safari and Firefox). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface PwaState {
  /** A new version is installed and waiting; `applyUpdate()` swaps to it with a reload. */
  needRefresh: boolean;
  /** Chrome/Edge offered an install prompt (Android, desktop). */
  canPrompt: boolean;
  /** Running as an installed app (home screen), not in a browser tab. */
  standalone: boolean;
  /** iPhone/iPad Safari: no install prompt, the player adds it from the Share menu. */
  ios: boolean;
}

let state: PwaState = { needRefresh: false, canPrompt: false, standalone: false, ios: false };
const subscribers = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  subscribers.forEach((f) => f());
};

let promptEvent: BeforeInstallPromptEvent | null = null;
let update: ((reload?: boolean) => Promise<void>) | null = null;


/** Registers the service worker and starts listening for install / update. Call once at startup. */
export function initPwa(): void {
  set({ standalone: isStandalone(), ios: isIos() });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep it for our own button
    promptEvent = e as BeforeInstallPromptEvent;
    set({ canPrompt: true });
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    set({ canPrompt: false });
  });
  if (!("serviceWorker" in navigator)) return;
  update = registerSW({
    immediate: true,
    onNeedRefresh: () => set({ needRefresh: true }),
    onRegisterError: (e: unknown) => console.warn("service worker registration failed", e),
  });
}

export async function promptInstall(): Promise<boolean> {
  const e = promptEvent;
  if (!e) return false;
  promptEvent = null;
  set({ canPrompt: false });
  await e.prompt();
  return (await e.userChoice).outcome === "accepted";
}

export function applyUpdate(): void {
  void update?.(true);
}

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (f) => {
      subscribers.add(f);
      return () => subscribers.delete(f);
    },
    () => state,
  );
}
