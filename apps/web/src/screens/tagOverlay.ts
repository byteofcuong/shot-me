import type { Point } from "../vision/types.js";
import type { Tag } from "../vision/tags/types.js";

const SIGNAL = "#ffffff";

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
    ctx.fillStyle = "rgba(255,255,255,0.2)";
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
  ctx.font = "900 13px 'Be Vietnam Pro', system-ui, sans-serif";
  const w = ctx.measureText(label).width + 12;
  const y = Math.max(4, top.y - 26);
  ctx.fillStyle = focus ? color : "rgba(8,8,10,0.85)";
  ctx.beginPath();
  // roundRect: Safari 16+; plain rect on older engines.
  if (typeof ctx.roundRect === "function") ctx.roundRect(cx - w / 2, y, w, 20, 4);
  else ctx.rect(cx - w / 2, y, w, 20);
  ctx.fill();
  ctx.fillStyle = focus ? "#08080a" : "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx, y + 10.5);
  ctx.restore();
}
