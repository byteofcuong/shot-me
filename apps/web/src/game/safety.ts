/** How long one "I understand" on the safety check lasts: a play session, not forever. */
export const SAFETY_TTL_MS = 12 * 60 * 60 * 1000;
const KEY = "shotme.safety.v1";

/** True if the player confirmed the safety rules at `ackedAt` and that is still fresh at `now`. */
export function safetyFresh(ackedAt: number | null, now: number): boolean {
  return ackedAt !== null && Number.isFinite(ackedAt) && ackedAt <= now && now - ackedAt < SAFETY_TTL_MS;
}

export function loadSafetyAck(storage: Pick<Storage, "getItem"> = localStorage): number | null {
  try {
    const raw = storage.getItem(KEY);
    return raw === null ? null : Number(raw);
  } catch {
    return null; // private mode / storage disabled: ask every time
  }
}

export function saveSafetyAck(now: number, storage: Pick<Storage, "setItem"> = localStorage): void {
  try {
    storage.setItem(KEY, String(now));
  } catch {
    /* storage disabled: the gate shows again next time, which is fine */
  }
}
