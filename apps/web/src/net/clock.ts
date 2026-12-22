/** Samples older than this no longer count: phone clocks get corrected now and then. */
const WINDOW_MS = 60_000;
/** Differences below this are network noise: a steady clock matters more than a perfect one. */
const NOISE_MS = 15;

/**
 * Server time minus local time. Every snapshot carries the server's clock, but late by its own travel time, so the
 * estimate must not simply follow the newest one: it would jump with every hiccup, and with it cooldowns and the times
 * of shots. The sample with the largest offset travelled fastest and is the closest to the truth.
 */
export class ClockSync {
  private samples: { offset: number; at: number }[] = [];
  private value: number | null = null;

  add(serverTime: number, localTime: number): number {
    this.samples = this.samples.filter((s) => Math.abs(localTime - s.at) < WINDOW_MS);
    this.samples.push({ offset: serverTime - localTime, at: localTime });
    const best = Math.max(...this.samples.map((s) => s.offset));
    if (this.value === null || Math.abs(best - this.value) > NOISE_MS) this.value = best;
    return this.value;
  }
}
