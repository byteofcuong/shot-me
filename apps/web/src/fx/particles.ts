interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  kind: "spark" | "shard" | "ring" | "tracer";
  spin: number;
  a: number;
}

/** Screen-space effects on a 2D canvas: tracers, impact sparks and the burst when someone goes down. */
export class Particles {
  private readonly list: P[] = [];
  private dirty = false;
  constructor(private readonly canvas: HTMLCanvasElement) {}

  private add(p: Partial<P> & Pick<P, "x" | "y" | "kind" | "color" | "life">): void {
    if (this.list.length > 160) this.list.shift();
    this.list.push({ vx: 0, vy: 0, size: 3, spin: 0, a: Math.random() * 6, max: p.life, ...p });
  }

  /** From the muzzle to the point the bullet flies to. */
  tracer(from: { x: number; y: number }, to: { x: number; y: number }): void {
    this.add({ kind: "tracer", x: from.x, y: from.y, vx: to.x - from.x, vy: to.y - from.y, life: 0.09, color: "#ffe9a8", size: 2.5 });
  }

  impact(x: number, y: number, head: boolean): void {
    const n = head ? 18 : 11;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 140 + Math.random() * (head ? 420 : 280);
      this.add({
        kind: "spark", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
        life: 0.22 + Math.random() * 0.22, color: head ? "#ffd21a" : "#ffffff", size: 2 + Math.random() * 2,
      });
    }
    this.add({ kind: "ring", x, y, life: 0.22, color: head ? "#ffd21a" : "#ffffff", size: head ? 46 : 30 });
  }

  /** The victim breaks up into shards of their team colour. */
  kill(x: number, y: number, color: string): void {
    for (let i = 0; i < 38; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 120 + Math.random() * 620;
      this.add({
        kind: "shard", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160,
        life: 0.5 + Math.random() * 0.5, color: i % 4 === 0 ? "#ffffff" : i % 4 === 1 ? "#ffd21a" : color,
        size: 5 + Math.random() * 11, spin: (Math.random() - 0.5) * 22,
      });
    }
    this.add({ kind: "ring", x, y, life: 0.4, color, size: 170 });
    this.add({ kind: "ring", x, y, life: 0.28, color: "#ffffff", size: 110 });
  }

  step(dtMs: number): void {
    if (this.list.length === 0 && !this.dirty) return;
    const { canvas } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = canvas.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const dt = Math.min(dtMs, 60) / 1000;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.list.splice(i, 1);
        continue;
      }
      const left = p.life / p.max;
      g.globalAlpha = Math.min(1, left * 1.6);
      g.strokeStyle = g.fillStyle = p.color;
      if (p.kind === "tracer") {
        const head = 1 - left;
        const tail = Math.max(0, head - 0.45);
        g.lineWidth = p.size;
        g.beginPath();
        g.moveTo(p.x + p.vx * tail, p.y + p.vy * tail);
        g.lineTo(p.x + p.vx * head, p.y + p.vy * head);
        g.stroke();
        continue;
      }
      if (p.kind === "ring") {
        g.lineWidth = 7 * left;
        g.beginPath();
        g.arc(p.x, p.y, p.size * (1 - left * left), 0, Math.PI * 2);
        g.stroke();
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.kind === "shard" ? 1100 : 500) * dt;
      p.vx *= 1 - 1.6 * dt;
      if (p.kind === "spark") {
        g.lineWidth = p.size * left + 0.5;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        g.stroke();
      } else {
        p.a += p.spin * dt;
        const s = p.size * (0.4 + left * 0.6);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.a);
        g.beginPath();
        g.moveTo(-s, -s * 0.5);
        g.lineTo(s, -s * 0.2);
        g.lineTo(s * 0.2, s * 0.8);
        g.fill();
        g.restore();
      }
    }
    g.globalAlpha = 1;
    this.dirty = this.list.length > 0;
  }
}
