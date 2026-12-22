import { WEAPONS, type WeaponId } from "@shot-me/shared";
import { SHOT_RECIPES, renderShot, renderYardEcho } from "./synth.js";

/**
 * Sound. Everything is synthesised on the phone: no audio files, so no licensing questions. Gunshots are rendered once
 * to buffers (game/synth); the rest is small WebAudio graphs. iOS needs `unlockAudio()` from a user gesture first.
 */
let ctx: AudioContext | null = null;
let master: GainNode;
/** Send here to be heard echoing around the yard. */
let echo: GainNode;
let noise: AudioBuffer;
const shots = new Map<WeaponId, AudioBuffer>();

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const c = new AC();
  ctx = c;
  // A compressor keeps bursts loud without clipping the small phone speaker.
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 5;
  comp.attack.value = 0.002;
  comp.release.value = 0.12;
  comp.connect(c.destination);
  master = c.createGain();
  master.gain.value = 0.8;
  master.connect(comp);
  const yard = c.createConvolver();
  const [l, r] = renderYardEcho(c.sampleRate);
  const ir = c.createBuffer(2, l.length, c.sampleRate);
  ir.getChannelData(0).set(l);
  ir.getChannelData(1).set(r);
  yard.buffer = ir;
  echo = c.createGain();
  echo.connect(yard).connect(master);
  noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return c;
}

/** Call inside a tap handler: creates or resumes the AudioContext (iOS starts it suspended). */
/** Builds the sound system ahead of the first tap, which would otherwise wait for it (about 0.2 s). */
export function warmAudio(): void {
  audio();
}

export function unlockAudio(): void {
  const c = audio();
  if (c && c.state !== "running") void c.resume().catch(() => {});
}

function shotBuffer(c: AudioContext, w: WeaponId): AudioBuffer {
  let b = shots.get(w);
  if (!b) {
    const samples = renderShot(SHOT_RECIPES[w], c.sampleRate);
    b = c.createBuffer(1, samples.length, c.sampleRate);
    b.getChannelData(0).set(samples);
    shots.set(w, b);
  }
  return b;
}

/** Renders a gun's sound ahead of its first shot. */
export function prepareShot(w: WeaponId): void {
  const c = audio();
  if (c) shotBuffer(c, w);
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

interface Voice {
  at?: number;
  dur: number;
  peak: number;
  attack?: number;
  /** Echo send level. */
  wet?: number;
}

function route(g: GainNode, wet = 0): void {
  g.connect(master);
  if (wet > 0 && ctx) {
    const send = ctx.createGain();
    send.gain.value = wet;
    g.connect(send).connect(echo);
  }
}

function tone(type: OscillatorType, f0: number, f1: number, v: Voice & { lowpass?: number }) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + (v.at ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + v.dur);
  env(g, t, v.peak, v.attack ?? 0.004, v.dur);
  if (v.lowpass) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(v.lowpass, t);
    f.frequency.exponentialRampToValueAtTime(v.lowpass / 4, t + v.dur);
    o.connect(f).connect(g);
  } else o.connect(g);
  route(g, v.wet);
  o.start(t);
  o.stop(t + (v.attack ?? 0.004) + v.dur + 0.05);
}

function burst(filter: BiquadFilterType, freq: number, v: Voice & { q?: number; to?: number }) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + (v.at ?? 0);
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  if (v.to) f.frequency.exponentialRampToValueAtTime(v.to, t + v.dur);
  f.Q.value = v.q ?? 0.8;
  const g = c.createGain();
  env(g, t, v.peak, v.attack ?? 0.002, v.dur);
  src.connect(f).connect(g);
  route(g, v.wet);
  src.start(t, Math.random() * 0.9);
  src.stop(t + (v.attack ?? 0.002) + v.dur + 0.05);
}

/** Metal on metal: a tight resonant click. */
function clack(at: number, freq: number, peak: number) {
  burst("bandpass", freq, { at, dur: 0.035, peak, q: 6 });
  burst("highpass", freq * 1.8, { at, dur: 0.012, peak: peak * 0.6 });
  tone("square", freq * 0.36, freq * 0.3, { at, dur: 0.02, peak: peak * 0.12 });
}

/** A cartoon brass stab: two detuned saws under a closing filter. */
function stab(freqs: readonly number[], at: number, dur: number, peak: number) {
  for (const f of freqs) {
    tone("sawtooth", f, f, { at, dur, peak: peak / freqs.length, attack: 0.008, lowpass: 5200, wet: 0.25 });
    tone("sawtooth", f * 1.006, f * 1.006, { at, dur, peak: peak / freqs.length, attack: 0.008, lowpass: 4200 });
  }
}

const semitone = (base: number, n: number) => base * 2 ** (n / 12);

/** Seconds after the trigger when the action is worked by hand. */
const CYCLE: Partial<Record<WeaponId, () => void>> = {
  shotgun: () => {
    clack(0.3, 1300, 0.5);
    clack(0.5, 1900, 0.6);
  },
  sniper: () => {
    clack(0.36, 2300, 0.35);
    clack(0.52, 1500, 0.45);
    clack(0.8, 1700, 0.45);
    clack(0.98, 2500, 0.35);
  },
};

export const sfx = {
  shot(w: WeaponId) {
    const c = audio();
    if (!c) return;
    const src = c.createBufferSource();
    src.buffer = shotBuffer(c, w);
    src.playbackRate.value = 0.96 + Math.random() * 0.08; // no two shots sound identical
    const g = c.createGain();
    // Fast guns stack up: each round is a little quieter and rings less.
    const { fireRateMs } = WEAPONS[w];
    g.gain.value = fireRateMs < 95 ? 0.6 : fireRateMs < 200 ? 0.75 : 1;
    src.connect(g);
    route(g, WEAPONS[w].zoom >= 2 ? 0.5 : fireRateMs < 95 ? 0.16 : 0.3);
    src.start();
    CYCLE[w]?.();
  },
  /** The bullet landed: a dry thwack, brighter with a ring for a head shot. */
  hit(head: boolean) {
    burst("bandpass", 1900, { at: 0.02, dur: 0.05, peak: 0.7, q: 1.4 });
    tone("sine", head ? 2500 : 1500, head ? 2700 : 1250, { at: 0.02, dur: 0.07, peak: 0.45 });
    if (head) {
      tone("sine", 3700, 3700, { at: 0.03, dur: 0.35, peak: 0.28, wet: 0.3 });
      tone("sine", 5230, 5230, { at: 0.03, dur: 0.22, peak: 0.12 });
    }
  },
  /** A bullet stopped by a vest. */
  armor() {
    clack(0.02, 2600, 0.5);
    tone("triangle", 900, 620, { at: 0.02, dur: 0.12, peak: 0.25 });
  },
  vestBreak() {
    for (const [at, f] of [[0, 3100], [0.03, 2200], [0.07, 2700], [0.12, 1700]] as const) clack(at, f, 0.55);
    burst("highpass", 3500, { dur: 0.3, peak: 0.35, wet: 0.3 });
  },
  /** `chain` = kills in a row: each step climbs higher. */
  kill(headshot: boolean, chain: number) {
    const base = semitone(196, Math.min(chain - 1, 4) * 2);
    tone("sine", 150, 46, { dur: 0.28, peak: 0.9 });
    burst("lowpass", 3000, { dur: 0.22, peak: 0.35, to: 300, wet: 0.4 });
    stab([base, semitone(base, 7), semitone(base, 12)], 0.05, 0.2, 0.5);
    stab([semitone(base, 5), semitone(base, 12), semitone(base, 17)], 0.2, 0.5, 0.6);
    if (headshot) tone("sine", 3700, 3700, { at: 0.04, dur: 0.6, peak: 0.25, wet: 0.5 });
    for (let i = 1; i < Math.min(chain, 5); i++) {
      tone("square", semitone(base, 12 + i * 4), semitone(base, 12 + i * 4), { at: 0.32 + i * 0.08, dur: 0.16, peak: 0.16, lowpass: 6000, wet: 0.3 });
    }
  },
  hurt() {
    tone("sine", 130, 48, { dur: 0.22, peak: 1 });
    burst("lowpass", 900, { dur: 0.13, peak: 0.6, to: 200 });
    burst("bandpass", 2400, { dur: 0.05, peak: 0.25 });
  },
  death() {
    tone("sawtooth", 220, 38, { dur: 1.1, peak: 0.45, lowpass: 1400, wet: 0.4 });
    burst("lowpass", 1200, { dur: 0.8, peak: 0.4, to: 90, wet: 0.4 });
    tone("sine", 70, 32, { dur: 0.9, peak: 0.8 });
  },
  heartbeat() {
    tone("sine", 62, 40, { dur: 0.12, peak: 0.8 });
    tone("sine", 56, 36, { at: 0.17, dur: 0.15, peak: 0.6 });
  },
  empty: () => clack(0, 2800, 0.3),
  /** Sound of a whole reload, timed to the animation in fx/viewmodel (share of the reload time). */
  reload(w: WeaponId, ms: number) {
    const at = (share: number) => (share * ms) / 1000;
    if (w === "shotgun") {
      for (let i = 0; i < 6; i++) clack(at(0.18 + i * 0.113), 1100 + i * 40, 0.4);
      clack(at(0.86), 1300, 0.5);
      clack(at(0.93), 1900, 0.6);
      return;
    }
    if (w === "magnum") {
      clack(at(0.14), 2400, 0.4);
      for (let i = 0; i < 4; i++) tone("triangle", 3200 - i * 260, 2900 - i * 260, { at: at(0.3) + i * 0.045, dur: 0.12, peak: 0.12 });
      clack(at(0.5), 1200, 0.4);
      for (let i = 0; i < 6; i++) clack(at(0.75) + i * 0.028, 3400, 0.14);
      clack(at(0.87), 1700, 0.6);
      return;
    }
    clack(at(0.15), 1500, 0.4);
    burst("bandpass", 700, { at: at(0.18), dur: 0.12, peak: 0.2, to: 1400 });
    clack(at(0.63), 950, 0.65);
    clack(at(0.8), 1700, 0.45);
    clack(at(0.88), 2200, 0.6);
  },
  /** Drawing another gun. */
  draw() {
    burst("bandpass", 900, { dur: 0.12, peak: 0.25, attack: 0.03, to: 2600 });
    clack(0.16, 2000, 0.3);
  },
  buy() {
    clack(0, 1900, 0.4);
    tone("triangle", 1320, 1320, { at: 0.05, dur: 0.1, peak: 0.35 });
    tone("triangle", 1980, 1980, { at: 0.12, dur: 0.28, peak: 0.35, wet: 0.2 });
  },
  denied() {
    tone("square", 180, 170, { dur: 0.09, peak: 0.2, lowpass: 1500 });
    tone("square", 150, 140, { at: 0.12, dur: 0.14, peak: 0.2, lowpass: 1500 });
  },
  heal() {
    for (let i = 0; i < 4; i++) tone("sine", semitone(520, i * 4), semitone(520, i * 4), { at: i * 0.07, dur: 0.22, peak: 0.25, wet: 0.2 });
  },
  tap: () => clack(0, 2400, 0.16),
  beep(go = false) {
    const f = go ? 1320 : 880;
    tone("sine", f, f, { dur: go ? 0.45 : 0.12, peak: 0.45 });
    if (go) stab([330, 494, 660], 0, 0.5, 0.45);
  },
  respawn() {
    tone("sine", 280, 1250, { dur: 0.5, peak: 0.35, wet: 0.3 });
    burst("bandpass", 500, { dur: 0.5, peak: 0.25, attack: 0.1, to: 4000 });
  },
  roundWon() {
    stab([262, 330, 392], 0, 0.16, 0.5);
    stab([262, 330, 392], 0.17, 0.12, 0.45);
    stab([349, 440, 523], 0.32, 0.18, 0.5);
    stab([392, 494, 587, 784], 0.52, 0.9, 0.7);
    burst("highpass", 5000, { at: 0.52, dur: 0.7, peak: 0.2, wet: 0.4 });
  },
  roundLost() {
    stab([294, 349], 0, 0.22, 0.45);
    stab([262, 311], 0.26, 0.22, 0.45);
    stab([196, 233, 294], 0.52, 1, 0.55);
    tone("sine", 82, 60, { at: 0.52, dur: 0.9, peak: 0.6 });
  },
};
