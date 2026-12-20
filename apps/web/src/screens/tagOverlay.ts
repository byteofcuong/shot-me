import type { Point } from "../vision/types.js";
import type { Tag } from "../vision/tags/types.js";

const SIGNAL = "#c8ff3c";

/**
 * Outlines one tag on the HUD canvas with its `#id` (or `label`, or none for `label = null`); `focus` = the tag
 * being read / aimed at.
 */
export function drawTag(
  ctx: CanvasRenderingContext2D,
  tag: Tag,
  map: (p: Point) => Point,
  focus: boolean,
  label: string | null = `#${tag.id}`,
  color = SIGNAL,
): void {
  const pts = tag.corners.map(map);
  ctx.save();
  ctx.strokeStyle = focus ? color : "rgba(255,255,255,0.7)";
  ctx.lineWidth = focus ? 3 : 1.5;
  ctx.lineJoin = "round";
  if (focus) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = "rgba(200,255,60,0.12)";
  }
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  if (focus) ctx.fill();
  ctx.stroke();
  if (label === null) {
    ctx.restore();
    return;
  }

  const top = pts.reduce((a, b) => (b.y < a.y ? b : a));
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  ctx.shadowBlur = 0;
  ctx.font = "700 13px 'Chakra Petch', system-ui, sans-serif";
  const w = ctx.measureText(label).width + 12;
  const y = Math.max(4, top.y - 26);
  ctx.fillStyle = focus ? color : "rgba(10,12,16,0.75)";
  ctx.beginPath();
  // roundRect: Safari 16+; plain rect on older engines.
  if (typeof ctx.roundRect === "function") ctx.roundRect(cx - w / 2, y, w, 20, 4);
  else ctx.rect(cx - w / 2, y, w, 20);
  ctx.fill();
  ctx.fillStyle = focus ? "#0a0c10" : "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx, y + 10.5);
  ctx.restore();
}
