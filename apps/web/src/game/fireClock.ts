import type { Weapon } from "@shot-me/shared";

/** A tap this short before the gun is ready still counts: thumbs are not metronomes. */
const TAP_BUFFER_MS = 250;
/** After a longer hang than this the missed rounds are dropped instead of fired in one lump. */
const CATCH_UP_MS = 400;

/**
 * When the gun fires. The fire rate runs on its own clock, not on the screen's: at 100 ms per round and 60 ms per frame
 * a gun that waits for the next frame loses a third of its rate. Rounds due since the last frame are fired now, each
 * stamped with the moment it was due. All times are performance.now().
 */
export class FireClock {
  private readonly ready = new Map<string, number>();
  private held = false;
  /** Time of a tap that has not fired yet. */
  private tapAt: number | null = null;
  /** Rounds follow each other in one hold, so the next one is due exactly one interval after the last. */
  private streak = false;
  /** Rounds of a burst still to come: they leave even when the thumb is off again. */
  private rest: { gun: string; rounds: number } | null = null;

  press(now: number): void {
    this.held = true;
    this.tapAt = now;
    if (!this.rest) this.streak = false;
  }

  release(): void {
    this.held = false;
    if (!this.rest) this.streak = false;
  }

  /** The hold is over: the gun is empty, reloading, or its owner is down. */
  stop(): void {
    this.rest = null;
    this.release();
    this.tapAt = null;
  }

  /** Fresh guns: nothing is cooling down. */
  reset(): void {
    this.stop();
    this.ready.clear();
  }

  /** The moment the next round leaves, or null when none is due by `now`. Call until null. */
  next(gun: string, intervalMs: number, auto: boolean, now: number, burst?: Weapon["burst"]): number | null {
    if (this.rest && this.rest.gun !== gun) this.rest = null; // another gun was drawn in the middle of a burst
    if (this.tapAt !== null && now - this.tapAt > TAP_BUFFER_MS) this.tapAt = null;
    if (!this.rest && this.tapAt === null && !(auto && this.held)) return null;
    const ready = this.ready.get(gun) ?? -Infinity;
    if (now < ready) return null;
    const at = this.streak && now - ready < CATCH_UP_MS ? ready : now;
    if (!this.rest) this.tapAt = null;
    const left = burst ? (this.rest?.rounds ?? burst.rounds) - 1 : 0;
    this.rest = left > 0 ? { gun, rounds: left } : null;
    this.ready.set(gun, at + (burst && left === 0 ? burst.pauseMs : intervalMs));
    this.streak = left > 0 || (auto && this.held);
    return at;
  }
}
