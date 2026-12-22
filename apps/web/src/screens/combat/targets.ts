import type { Tag } from "../../vision/tags/types.js";
import type { Person, Point } from "../../vision/types.js";
import { headBox } from "../../vision/zones.js";
import { drawTag } from "../tagOverlay.js";

const FOUND = "#ffffff";
const LOCKED = "#ffc61a";
const INK = "#14182b";

/**
 * Marks over the people the AI found: an arrowhead above each head, yellow and larger for the one in the crosshair.
 * It hides nothing of the person and stays readable in bright sun.
 */
export function drawTargets(
  canvas: HTMLCanvasElement,
  map: (p: Point) => Point,
  persons: readonly Person[],
  aimed: number,
  /** The canvas is scaled up with the picture: marks are drawn smaller by the same factor. */
  zoom: number,
  tags: readonly Tag[],
  aimedTag: Tag | null,
  labelOf: (tag: Tag) => string | null,
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
  if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
  const g = canvas.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  persons.forEach((p, i) => {
    const head = headBox(p);
    const top = map({ x: head ? head.x + head.w / 2 : p.bbox.x + p.bbox.w / 2, y: head ? head.y : p.bbox.y });
    const lock = i === aimed;
    const s = (lock ? 13 : 9) / zoom;
    // Someone very close fills the screen: keep the arrow in view.
    const y = Math.max(h * (0.5 - 0.34 / zoom), top.y - 6 / zoom);
    g.beginPath();
    g.moveTo(top.x - s, y - s * 1.25);
    g.lineTo(top.x, y - s * 0.85);
    g.lineTo(top.x + s, y - s * 1.25);
    g.lineTo(top.x, y);
    g.closePath();
    g.lineWidth = 3 / zoom;
    g.lineJoin = "round";
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = lock ? LOCKED : FOUND;
    g.fill();
  });
  for (const tag of tags) drawTag(g, tag, map, tag === aimedTag, labelOf(tag));
}
