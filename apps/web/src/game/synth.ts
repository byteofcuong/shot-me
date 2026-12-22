import type { WeaponId } from "@shot-me/shared";

/** Recipe of one gunshot. Levels are relative; the result is normalised. */
export interface ShotRecipe {
  seconds: number;
  /** Sharp supersonic snap at the very start. */
  crack: number;
  /** Noise blast: level, decay time, and how bright it starts and ends (Hz). */
  blast: number;
  blastDecay: number;
  bright: readonly [number, number];
  /** Low thump: level, decay and pitch sweep (Hz). */
  thump: number;
  thumpDecay: number;
  pitch: readonly [number, number];
  /** Long rumble rolling away. */
  tail: number;
  tailDecay: number;
  /** Saturation: more = harder, denser. */
  drive: number;
}

export const SHOT_RECIPES: Readonly<Record<WeaponId, ShotRecipe>> = {
  pistol: { seconds: 0.55, crack: 0.8, blast: 1, blastDecay: 0.045, bright: [7500, 900], thump: 0.8, thumpDecay: 0.05, pitch: [210, 70], tail: 0.1, tailDecay: 0.16, drive: 2.2 },
  "machine-pistol": { seconds: 0.3, crack: 0.75, blast: 0.85, blastDecay: 0.022, bright: [6600, 1300], thump: 0.5, thumpDecay: 0.028, pitch: [260, 105], tail: 0.07, tailDecay: 0.1, drive: 2.1 },
  magnum: { seconds: 0.95, crack: 1, blast: 1.2, blastDecay: 0.085, bright: [6800, 420], thump: 1.3, thumpDecay: 0.12, pitch: [170, 42], tail: 0.22, tailDecay: 0.3, drive: 3.2 },
  smg: { seconds: 0.32, crack: 0.55, blast: 0.9, blastDecay: 0.026, bright: [5200, 1100], thump: 0.6, thumpDecay: 0.03, pitch: [240, 95], tail: 0.07, tailDecay: 0.09, drive: 2 },
  pdw: { seconds: 0.34, crack: 0.4, blast: 0.95, blastDecay: 0.03, bright: [4300, 850], thump: 0.75, thumpDecay: 0.036, pitch: [215, 82], tail: 0.08, tailDecay: 0.11, drive: 2.3 },
  shotgun: { seconds: 1.1, crack: 0.5, blast: 1.5, blastDecay: 0.12, bright: [4800, 260], thump: 1.5, thumpDecay: 0.15, pitch: [130, 36], tail: 0.28, tailDecay: 0.34, drive: 3.6 },
  "auto-shotgun": { seconds: 0.8, crack: 0.45, blast: 1.35, blastDecay: 0.085, bright: [4300, 300], thump: 1.35, thumpDecay: 0.11, pitch: [140, 42], tail: 0.2, tailDecay: 0.24, drive: 3.4 },
  "burst-rifle": { seconds: 0.4, crack: 1.1, blast: 1, blastDecay: 0.03, bright: [9800, 900], thump: 0.75, thumpDecay: 0.042, pitch: [205, 70], tail: 0.12, tailDecay: 0.15, drive: 2.6 },
  rifle: { seconds: 0.5, crack: 1, blast: 1.1, blastDecay: 0.04, bright: [9000, 700], thump: 0.95, thumpDecay: 0.055, pitch: [185, 58], tail: 0.14, tailDecay: 0.17, drive: 2.8 },
  "heavy-rifle": { seconds: 0.7, crack: 1.1, blast: 1.25, blastDecay: 0.058, bright: [8200, 480], thump: 1.3, thumpDecay: 0.085, pitch: [165, 46], tail: 0.19, tailDecay: 0.24, drive: 3.2 },
  lmg: { seconds: 0.5, crack: 0.8, blast: 1.25, blastDecay: 0.045, bright: [7000, 560], thump: 1.2, thumpDecay: 0.065, pitch: [170, 50], tail: 0.16, tailDecay: 0.18, drive: 3.1 },
  marksman: { seconds: 1.1, crack: 1.35, blast: 1.15, blastDecay: 0.07, bright: [10500, 420], thump: 1.15, thumpDecay: 0.1, pitch: [165, 44], tail: 0.26, tailDecay: 0.36, drive: 3 },
  sniper: { seconds: 1.6, crack: 1.4, blast: 1.3, blastDecay: 0.1, bright: [11000, 300], thump: 1.5, thumpDecay: 0.16, pitch: [150, 34], tail: 0.34, tailDecay: 0.55, drive: 3.4 },
};

/** Renders a gunshot to samples in [-1, 1]. Pure and offline: playing it later costs one buffer source per shot. */
export function renderShot(r: ShotRecipe, rate: number, rng: () => number = Math.random): Float32Array {
  const n = Math.floor(r.seconds * rate);
  const out = new Float32Array(n);
  let low = 0;
  let low2 = 0;
  let rumble = 0;
  let prev = 0;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const white = rng() * 2 - 1;
    // Blast: noise through a low-pass that closes quickly, the way a muzzle blast gets duller.
    const cut = r.bright[1] + (r.bright[0] - r.bright[1]) * Math.exp(-t / (r.blastDecay * 0.6));
    const k = 1 - Math.exp((-2 * Math.PI * cut) / rate);
    low += k * (white - low);
    low2 += k * (low - low2);
    const blast = low2 * 2.4 * r.blast * Math.exp(-t / r.blastDecay);
    const crack = (white - prev) * r.crack * Math.exp(-t / 0.0022);
    prev = white;
    const f = r.pitch[1] + (r.pitch[0] - r.pitch[1]) * Math.exp(-t / (r.thumpDecay * 0.5));
    phase += (2 * Math.PI * f) / rate;
    const thump = Math.sin(phase) * r.thump * Math.exp(-t / r.thumpDecay);
    rumble += 0.035 * (white - rumble);
    const tail = rumble * 7 * r.tail * Math.min(1, t / 0.03) * Math.exp(-t / r.tailDecay);
    const attack = Math.min(1, t / 0.0004);
    out[i] = Math.tanh((blast + crack + thump) * r.drive * attack) * 0.8 + tail;
  }
  // Normalise, and fade the last 20 ms so the cut never clicks.
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const fade = Math.floor(0.02 * rate);
  for (let i = 0; i < n; i++) out[i] = (out[i]! / (peak || 1)) * 0.95 * Math.min(1, (n - 1 - i) / fade);
  return out;
}

/** Impulse response of an open yard: a few hard echoes off walls and a soft diffuse tail. Stereo. */
export function renderYardEcho(rate: number, rng: () => number = Math.random): [Float32Array, Float32Array] {
  const n = Math.floor(1.3 * rate);
  const make = (shift: number) => {
    const out = new Float32Array(n);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      low += (0.55 * Math.exp(-t * 2.2) + 0.04) * (rng() * 2 - 1 - low);
      out[i] = t < 0.012 ? 0 : low * 0.5 * Math.exp(-t / 0.26);
    }
    for (const [at, level] of [[0.071, 0.7], [0.128, 0.5], [0.214, 0.38], [0.332, 0.22]] as const) {
      const start = Math.floor((at + shift) * rate);
      for (let j = 0; j < rate * 0.006; j++) out[start + j]! += (rng() * 2 - 1) * level * (1 - j / (rate * 0.006));
    }
    return out;
  };
  return [make(0), make(0.009)];
}
