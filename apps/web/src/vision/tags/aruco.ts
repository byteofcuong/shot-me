/**
 * js-aruco2 (MIT) with the AprilTag 36h11 dictionary (BSD, U. Michigan), for `apriltag` mode (ADR 0005).
 * The package is old-style CommonJS that hangs its API on `this`; importing it here keeps that in one place.
 * We use its contour pipeline to find candidate squares and its dictionary to name codes; reading the bits is
 * ours (decode.ts), because its fixed-size warp fails on markers under ~8 px per cell.
 */
import aruco from "js-aruco2";
import cvModule from "js-aruco2/src/cv.js";
import "js-aruco2/src/dictionaries/apriltag_36h11.js";
import { TAG_FAMILY } from "@shot-me/shared";
import type { Point } from "../types.js";

interface CvImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}
interface ArDictionary {
  codeList: string[];
  markSize: number;
  find(bits: number[][]): { id: number; distance: number } | undefined;
}
interface ArDetector {
  grey: CvImage;
  thres: CvImage;
  binary: unknown[];
  dictionary: ArDictionary;
  findCandidates(contours: unknown, minSize: number, epsilon: number, minLength: number): Point[][];
  clockwiseCorners(c: Point[][]): Point[][];
  notTooNear(c: Point[][], minDist: number): Point[][];
  rotate(bits: number[][]): number[][];
}
interface ArModule {
  Dictionary: new (name: string) => ArDictionary;
  Detector: new (config: { dictionaryName: string; maxHammingDistance?: number }) => ArDetector;
}
interface CvModule {
  grayscale(src: { width: number; height: number; data: Uint8ClampedArray }, dst: CvImage): CvImage;
  adaptiveThreshold(src: CvImage, dst: CvImage, kernelSize: number, threshold: number): CvImage;
  findContours(src: CvImage, binary: unknown[]): unknown;
}

const AR = (aruco as unknown as { AR: ArModule }).AR;
const CV = (cvModule as unknown as { CV: CvModule }).CV;

/** Accept at most 3 wrong bits: 36h11 codes differ by ≥ 11, so this never confuses two tags. */
export const MAX_HAMMING = 4;

let dictionary: ArDictionary | null = null;
const dict = () => (dictionary ??= new AR.Dictionary(TAG_FAMILY));

/** The 6×6 data bits of a tag, row by row (true = white), exactly as the detector reads them. */
export function tagBits(id: number): boolean[][] {
  const d = dict();
  const code = d.codeList[id];
  if (code === undefined) throw new RangeError(`no tag ${id} in ${TAG_FAMILY}`);
  const n = d.markSize - 2;
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => code[y * n + x] === "1"));
}

export interface Candidates {
  grey: CvImage;
  quads: Point[][];
}

/**
 * Candidate squares: greyscale, adaptive threshold, contours, convex quads. Thresholds are looser than the
 * library's defaults so markers down to ~3 px per cell survive (min side 4 px, min contour 0.5% of the width).
 */
export function findQuads(width: number, height: number, data: Uint8ClampedArray): Candidates {
  const d = detector();
  CV.grayscale({ width, height, data }, d.grey);
  CV.adaptiveThreshold(d.grey, d.thres, 2, 7);
  const contours = CV.findContours(d.thres, d.binary);
  let quads = d.findCandidates(contours, width * 0.005, 0.05, 4);
  quads = d.clockwiseCorners(quads);
  quads = d.notTooNear(quads, 4);
  return { grey: d.grey, quads };
}

/** Names a 6×6 bit grid in any of its four rotations, within MAX_HAMMING. */
export function matchBits(bits: number[][]): { id: number; distance: number } | null {
  const d = detector();
  let best: { id: number; distance: number } | null = null;
  let rotated = bits;
  for (let r = 0; r < 4; r++) {
    const found = d.dictionary.find(rotated);
    if (found && (!best || found.distance < best.distance)) best = found;
    if (best?.distance === 0) break;
    rotated = d.rotate(rotated);
  }
  return best;
}

let shared: ArDetector | null = null;
function detector(): ArDetector {
  return (shared ??= new AR.Detector({ dictionaryName: TAG_FAMILY, maxHammingDistance: MAX_HAMMING }));
}
