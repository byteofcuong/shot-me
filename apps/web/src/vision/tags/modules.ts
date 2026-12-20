import { tagBits } from "./aruco.js";

/**
 * The printable 8×8 grid of one tag, row by row, true = black: a one-cell black border around the 6×6 code.
 * The white quiet zone around it is the paper itself (print page) — it must stay uncovered.
 */
export function tagModules(id: number): boolean[][] {
  const bits = tagBits(id);
  return Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      if (x === 0 || y === 0 || x === 7 || y === 7) return true;
      return !bits[y - 1]![x - 1]!;
    }),
  );
}
