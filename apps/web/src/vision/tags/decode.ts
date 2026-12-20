import type { Point } from "../types.js";
import { homography, project, type Homography } from "./homography.js";

/** Grey image: one byte per pixel. */
export interface Grey {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray | number[];
}

/** Marker grid: black border + 6×6 data = 8 cells (the white quiet zone lies outside). */
const N = 8;
const MIN_CONTRAST = 24;

function bilinear(img: Grey, p: Point): number {
  const x = Math.min(img.width - 1.001, Math.max(0, p.x - 0.5));
  const y = Math.min(img.height - 1.001, Math.max(0, p.y - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i = y0 * img.width + x0;
  const d = img.data;
  return (
    (d[i]! * (1 - fx) + d[i + 1]! * fx) * (1 - fy) + (d[i + img.width]! * (1 - fx) + d[i + img.width + 1]! * fx) * fy
  );
}

/** Mean of a 3×3 grid of samples in the middle half of cell (u, v), in grid units. */
function cell(img: Grey, h: Homography, u: number, v: number): number {
  let sum = 0;
  for (const dy of [-0.2, 0, 0.2]) for (const dx of [-0.2, 0, 0.2]) sum += bilinear(img, project(h, { x: u + 0.5 + dx, y: v + 0.5 + dy }));
  return sum / 9;
}

export interface Decoded {
  /** 6×6 bits, row by row, 1 = white, in the quad's own orientation (not yet rotated). */
  bits: number[][];
  /** How many of the 28 border cells were not dark: 0 for a clean read. */
  borderErrors: number;
}

/**
 * Reads the 8×8 marker grid inside `quad` (outer corners of the black border, in order) by sampling cell centres
 * on the grey image. The threshold sits halfway between the border (black) and the quiet zone around the marker
 * (white), so it adapts to light and works on markers only a few pixels per cell wide.
 */
export function decodeQuad(img: Grey, quad: readonly Point[]): Decoded | null {
  const h = homography(
    [
      { x: 0, y: 0 },
      { x: N, y: 0 },
      { x: N, y: N },
      { x: 0, y: N },
    ],
    quad,
  );
  if (!h) return null;
  const grid: number[][] = [];
  for (let v = 0; v < N; v++) {
    grid.push([]);
    for (let u = 0; u < N; u++) grid[v]!.push(cell(img, h, u, v));
  }
  const border: number[] = [];
  for (let i = 0; i < N; i++) border.push(grid[0]![i]!, grid[N - 1]![i]!, grid[i]![0]!, grid[i]![N - 1]!);
  // Quiet zone: half a cell outside the border, all around.
  const quiet: number[] = [];
  for (let i = 0; i < N; i++) {
    quiet.push(bilinear(img, project(h, { x: i + 0.5, y: -0.45 })), bilinear(img, project(h, { x: i + 0.5, y: N + 0.45 })));
    quiet.push(bilinear(img, project(h, { x: -0.45, y: i + 0.5 })), bilinear(img, project(h, { x: N + 0.45, y: i + 0.5 })));
  }
  const dark = border.reduce((a, b) => a + b, 0) / border.length;
  const light = quiet.reduce((a, b) => a + b, 0) / quiet.length;
  if (light - dark < MIN_CONTRAST) return null;
  const threshold = (dark + light) / 2;
  const borderErrors = border.filter((b) => b > threshold).length;
  const bits = grid.slice(1, N - 1).map((row) => row.slice(1, N - 1).map((c) => (c > threshold ? 1 : 0)));
  return { bits, borderErrors };
}
