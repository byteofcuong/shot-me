import { MASKS, MaskSchema, type Mask, type RoomJoined } from "@shot-me/shared";

/** sessionStorage survives reloads of the same tab, so a refresh rejoins the room with ResumeSession. */
const SESSION_KEY = "shotme.session.v1";
const NICKNAME_KEY = "shotme.nickname.v1";
const MASK_KEY = "shotme.mask.v1";

export function loadSession(): RoomJoined | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as RoomJoined) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: RoomJoined | null): void {
  if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else sessionStorage.removeItem(SESSION_KEY);
}

export const loadNickname = (): string => localStorage.getItem(NICKNAME_KEY) ?? "";
export const saveNickname = (n: string): void => localStorage.setItem(NICKNAME_KEY, n);

/** The mask picked on the home screen. */
export const loadMask = (): Mask => MaskSchema.safeParse(localStorage.getItem(MASK_KEY)).data ?? MASKS[0];
export const saveMask = (m: Mask): void => localStorage.setItem(MASK_KEY, m);

/**
 * Where the game server lives: VITE_SERVER_URL when the web app is hosted elsewhere; in development the
 * server runs beside Vite on port 3001; otherwise the same server that served this page.
 */
export function serverUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured) return configured.replace(/\/$/, "");
  if (import.meta.env.DEV) return `${location.protocol}//${location.hostname}:3001`;
  return location.origin;
}
