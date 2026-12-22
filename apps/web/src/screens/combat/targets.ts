import type { Tag } from "../../vision/tags/types.js";
import type { Person, Point } from "../../vision/types.js";
import { headBox } from "../../vision/zones.js";
import { drawTag } from "../tagOverlay.js";

/**
 * Marks over the people the AI found: an arrowhead above each head, larger for the one in the crosshair. They are plain
 * elements moved by the compositor, so they can follow the picture on every frame.
 */
export class TargetMarks {
  private readonly pool: HTMLElement[] = [];
  constructor(private readonly layer: HTMLElement) {}

  /** `zoom`: the layer is scaled up with the picture, so marks are drawn smaller by the same factor. */
  update(persons: readonly Person[], aimed: Person | null, map: (p: Point) => Point, zoom: number, viewH: number): void {
    persons.forEach((p, i) => {
      const el = this.pool[i] ?? this.make(i);
      const head = headBox(p);
      const top = map({ x: head ? head.x + head.w / 2 : p.bbox.x + p.bbox.w / 2, y: head ? head.y : p.bbox.y });
      // Someone very close fills the screen: keep the arrow in view.
      const y = Math.max(viewH * (0.5 - 0.34 / zoom), top.y - 6 / zoom);
      el.style.transform = `translate3d(${top.x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(1 / zoom).toFixed(3)})`;
      const state = p === aimed ? "mark aimed" : p.solid === false ? "mark unsure" : "mark";
      if (el.className !== state) el.className = state;
    });
    for (let i = persons.length; i < this.pool.length; i++) {
      if (this.pool[i]!.className !== "mark off") this.pool[i]!.className = "mark off";
    }
  }

  private make(i: number): HTMLElement {
    const el = document.createElement("i");
    this.layer.append(el);
    return (this.pool[i] = el);
  }
}

/** apriltag mode: outlines of the tags in view. */
export function drawTags(
  canvas: HTMLCanvasElement,
  map: (p: Point) => Point,
  tags: readonly Tag[],
  aimedTag: Tag | null,
  labelOf: (tag: Tag) => string | null,
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
  if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
  const g = canvas.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  for (const tag of tags) drawTag(g, tag, map, tag === aimedTag, labelOf(tag));
}
