import type { RoomJoined } from "@shot-me/shared";

/** sessionStorage survives reloads of the same tab, so a refresh rejoins the room with ResumeSession. */
const SESSION_KEY = "shotme.session.v1";
const NICKNAME_KEY = "shotme.nickname.v1";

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

export function serverUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured) return configured.replace(/\/$/, "");
  return `${location.protocol}//${location.hostname}:3001`;
}
