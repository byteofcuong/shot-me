import type { WeaponId } from "@shot-me/shared";

/**
 * Sound, vibration and screen wake lock. Every sound is synthesised with WebAudio at runtime: no audio files,
 * so no licensing questions. iOS needs `unlock()` from a user gesture before any sound plays, has no Vibration
 * API (visual feedback always accompanies it) and gained Wake Lock only in 16.4: all calls are guarded.
 */

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

function audio(): Ctx | null {
  if (ctx) return ctx;
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return ctx;
}

/** Call inside a tap handler: creates or resumes the AudioContext (iOS starts it suspended). */
export function unlockAudio(): void {
  const c = audio();
  if (c && c.state !== "running") void c.resume().catch(() => {});
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number) {
  const c = audio();
  if (!c || !master) return;
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  env(g, t, peak, 0.004, dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function burst(at: number, dur: number, peak: number, filter: BiquadFilterType, freq: number, q = 0.8) {
  const c = audio();
  if (!c || !master || !noise) return;
  const t = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  env(g, t, peak, 0.002, dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

const SHOT: Record<WeaponId, () => void> = {
  pistol: () => {
    burst(0, 0.12, 0.9, "bandpass", 2200, 0.7);
    tone("triangle", 180, 60, 0, 0.1, 0.6);
  },
  rifle: () => {
    burst(0, 0.08, 0.75, "bandpass", 3000, 0.9);
    tone("square", 140, 55, 0, 0.06, 0.3);
  },
  sniper: () => {
    burst(0, 0.35, 1, "lowpass", 4000, 0.5);
    tone("sine", 120, 35, 0, 0.4, 0.9);
    burst(0.12, 0.6, 0.25, "bandpass", 900, 0.4); // echo tail
  },
};

export const sfx = {
  shot: (w: WeaponId) => SHOT[w](),
  /** Our shot landed: bright tick, higher for a head shot. */
  hit: (head: boolean) => {
    tone("sine", head ? 2400 : 1700, head ? 2600 : 1800, 0.02, 0.07, 0.5);
    if (head) tone("sine", 3400, 3600, 0.08, 0.06, 0.3);
  },
  kill: () => {
    tone("triangle", 660, 680, 0, 0.12, 0.5);
    tone("triangle", 990, 1000, 0.1, 0.18, 0.5);
    tone("sine", 1320, 1330, 0.22, 0.3, 0.35);
  },
  hurt: () => {
    tone("sine", 110, 50, 0, 0.25, 0.9);
    burst(0, 0.15, 0.4, "lowpass", 600);
  },
  empty: () => tone("square", 1200, 900, 0, 0.03, 0.2),
  reload: () => {
    burst(0, 0.05, 0.5, "highpass", 2500);
    burst(0.18, 0.06, 0.6, "highpass", 1800);
  },
  reloaded: () => burst(0, 0.07, 0.7, "bandpass", 1500, 2),
  beep: (go = false) => tone("sine", go ? 1320 : 880, go ? 1320 : 880, 0, go ? 0.45 : 0.14, 0.45),
  death: () => {
    tone("sawtooth", 300, 40, 0, 0.9, 0.35);
    burst(0, 0.5, 0.3, "lowpass", 400);
  },
  respawn: () => {
    tone("sine", 300, 1200, 0, 0.5, 0.35);
    tone("triangle", 600, 2400, 0.05, 0.45, 0.2);
  },
};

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
