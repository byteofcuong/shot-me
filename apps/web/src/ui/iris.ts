import { calm } from "./motion.js";

/**
 * The way from one screen to the next: you always fly forward, into the barrel. `close` lets a white ring grow until
 * its black middle fills the screen; the screens change places in the dark; `open` is the far end of the barrel coming
 * closer. Drawn on one canvas above everything, so the ring stays sharp at any size.
 */

/** Black middle of the ring, as a share of its size: the same as the muzzle on the home screen and the fire button. */
export const HOLE = 0.63;
const INK = "#060607";
const TAP_FRESH_MS = 900;

export interface Spot {
  x: number;
  y: number;
  /** Outer radius of the ring at the start. */
  r: number;
}
type State = "clear" | "closing" | "shut" | "opening";

const easeIn = (t: number) => t * t;
const easeOut = (t: number) => 1 - (1 - t) ** 4;

class Iris {
  state: State = "clear";
  private canvas: HTMLCanvasElement | null = null;
  private busy: Promise<void> = Promise.resolve();
  /** Counts movements: a newer one stops the one before it. */
  private turn = 0;
  private tap = { x: 0, y: 0, at: -Infinity };
  private last: { from: Spot; onStep?: (scale: number) => void } | null = null;

  /** Returns a clean-up. */
  attach(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas;
    const onDown = (e: PointerEvent) => (this.tap = { x: e.clientX, y: e.clientY, at: performance.now() });
    window.addEventListener("pointerdown", onDown, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", onDown, { capture: true });
      this.canvas = null;
    };
  }

  /** Into the barrel, from `from` or from where the finger just was. `onStep` gets the size of the ring, 1 = at the start. */
  close(from?: Spot, onStep?: (scale: number) => void): Promise<void> {
    if (this.state === "closing" || this.state === "shut") return this.busy;
    const fresh = performance.now() - this.tap.at < TAP_FRESH_MS;
    const start = from ?? { ...(fresh ? this.tap : { x: innerWidth / 2, y: innerHeight / 2 }), r: 5 };
    this.last = { from: start, ...(onStep && { onStep }) };
    this.state = "closing";
    this.busy = this.move(from ? 620 : 520, (t) => this.dive(easeIn(t))).then((done) => {
      if (done) this.state = "shut";
    });
    return this.busy;
  }

  /** Out of the barrel again, the way it came: the next screen did not happen. */
  async back(): Promise<void> {
    await this.busy;
    if (this.state !== "shut") return;
    this.state = "opening";
    if (await this.move(420, (t) => this.dive(1 - easeOut(t)))) this.clear();
  }

  /** The far end: a hole grows from the middle and shows what is below. */
  async open(colour: string = INK, ms = 760): Promise<void> {
    this.state = "opening";
    const [x, y] = [innerWidth / 2, innerHeight / 2];
    const end = Math.hypot(x, y) * 1.02;
    const done = await this.move(ms, (t) => {
      const g = this.page();
      if (!g) return;
      const r = end * easeOut(t);
      g.fillStyle = colour;
      g.fillRect(0, 0, innerWidth, innerHeight);
      this.disc(g, x, y, r / HOLE, "#fff");
      g.globalCompositeOperation = "destination-out";
      this.disc(g, x, y, r, "#000");
      g.globalCompositeOperation = "source-over";
    });
    if (done) this.clear();
  }

  clear(): void {
    this.turn++;
    this.state = "clear";
    this.last?.onStep?.(1);
    this.last = null;
    if (this.canvas) this.canvas.hidden = true;
  }

  private dive(share: number): void {
    const g = this.page();
    if (!g || !this.last) return;
    const { x, y, r } = this.last.from;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    // The same factor every frame: that is what flying at an even speed looks like.
    const scale = (far / HOLE / r) ** share;
    this.last.onStep?.(scale);
    this.disc(g, x, y, r * scale, "#fff");
    this.disc(g, x, y, r * scale * HOLE + 0.5, INK);
  }

  private disc(g: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string): void {
    g.fillStyle = colour;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  /** The canvas, emptied and as large as the screen. */
  private page(): CanvasRenderingContext2D | null {
    const c = this.canvas;
    const g = c?.getContext("2d");
    if (!c || !g) return null;
    const k = Math.min(devicePixelRatio || 1, 2);
    const [w, h] = [Math.round(innerWidth * k), Math.round(innerHeight * k)];
    if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
    c.hidden = false;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    return g;
  }

  /** False when a newer movement took over. A hidden page gets no frames: the timer ends the movement there. */
  private move(ms: number, step: (t: number) => void): Promise<boolean> {
    const mine = ++this.turn;
    return new Promise((resolve) => {
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        if (mine === this.turn) step(1);
        resolve(mine === this.turn);
      };
      const timer = setTimeout(end, calm() ? 0 : ms + 400);
      if (calm()) return;
      let from = 0;
      const tick = (now: number) => {
        if (ended) return;
        if (mine !== this.turn) return end();
        from ||= now;
        const t = (now - from) / ms;
        if (t >= 1) return end();
        step(t);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
}

export const iris = new Iris();
