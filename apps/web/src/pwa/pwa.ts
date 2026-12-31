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
/** Whether a new version may be taken without asking (set by the app: on the home screen). */
let mayReload: () => boolean = () => false;
/** Whether the page may reload at all right now (set by the app: not during a match). */
let mayRestart: () => boolean = () => true;
let shownAt = 0;
let checkedAt = 0;
/** When the player last typed something: a reload would take it away. */
let typedAt = -1;

/** An open app asks for a newer version this often, */
const CHECK_EVERY_MS = 10 * 60_000;
/** and never more often than this. */
const CHECK_GAP_MS = 30_000;
/** A version found this soon after the app was opened or brought back is taken at once, where `mayReload` allows. */
const FRESH_MS = 20_000;
/** One automatic reload per this long: a version that will not install must not reload the app over and over. */
const RELOAD_GAP_MS = 60_000;
const RELOADED_KEY = "shotme.updatedAt";
/** The page has its files this long after `load`; only then is the old worker asked to step aside. */
const SETTLE_MS = 1500;

export function allowAutoUpdate(allowed: () => boolean, restart: () => boolean): void {
  mayReload = allowed;
  mayRestart = restart;
}

/**
 * Asks the server for a newer service worker. The browser does this by itself only when a page is loaded, and an
 * installed app is rarely loaded: the phone keeps it in memory and brings it back as it was, for days.
 */
function check(): void {
  const now = Date.now();
  if (!navigator.onLine || now - checkedAt < CHECK_GAP_MS) return;
  checkedAt = now;
  void navigator.serviceWorker
    .getRegistration()
    .then((r) => r?.update())
    .catch(() => undefined);
}

/** Takes a waiting version without asking, when the player has only just opened the app and has typed nothing yet. */
function applyIfFresh(): void {
  if (!state.needRefresh || performance.now() - shownAt > FRESH_MS || typedAt >= shownAt || !mayReload()) return;
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(RELOADED_KEY)) || 0;
    if (Date.now() - last < RELOAD_GAP_MS) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return; // no storage, no way to stop a loop: leave it to the banner
  }
  // Not this instant. While the old worker is still handing this page its files, the browser puts the swap off until
  // that worker has been idle for a long while (half a minute and more in Chrome), and then nothing seems to happen.
  const go = () => window.setTimeout(applyUpdate, SETTLE_MS);
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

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
  shownAt = performance.now();
  update = registerSW({
    immediate: true,
    onNeedRefresh: () => {
      set({ needRefresh: true });
      applyIfFresh();
    },
    // The plugin would reload the moment the new worker takes over, wherever the player is: we decide below.
    onNeedReload: () => undefined,
    onRegisterError: (e: unknown) => console.warn("service worker registration failed", e),
  });
  // The new worker has taken over: start again on its files. It can take over late (see `applyIfFresh`), so the
  // screen is asked once more: nobody is reloaded out of a running match.
  const controlled = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (controlled && mayRestart()) window.location.reload();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    shownAt = performance.now();
    check();
    applyIfFresh();
  });
  document.addEventListener("input", () => (typedAt = performance.now()), true);
  // Safari brings a page back from its cache without loading it.
  window.addEventListener("pageshow", (e) => e.persisted && check());
  window.addEventListener("online", check);
  window.setInterval(check, CHECK_EVERY_MS);
}

export async function promptInstall(): Promise<boolean> {
  const e = promptEvent;
  if (!e) return false;
  promptEvent = null;
  set({ canPrompt: false });
  await e.prompt();
  return (await e.userChoice).outcome === "accepted";
}

/**
 * Swaps to the new version; the page reloads when the new worker has taken over (`initPwa` listens for that).
 * Talks to the new worker directly, waiting or still installing: the PWA plugin's own helper only looks under
 * "waiting" and silently does nothing when the browser has not filed the version there yet.
 */
export function applyUpdate(): void {
  void navigator.serviceWorker.getRegistration().then((r) => {
    const take = (worker: ServiceWorker) => worker.postMessage({ type: "SKIP_WAITING" });
    const next = r?.waiting ?? r?.installing;
    if (!next) return update?.(true);
    if (next.state === "installed") return take(next);
    next.addEventListener("statechange", () => next.state === "installed" && take(next));
  });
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
