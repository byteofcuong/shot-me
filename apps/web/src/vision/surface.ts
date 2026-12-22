/** A picture source the detectors can read: the video itself, or one frame of it handed to the worker. */
export type Frame = HTMLVideoElement | ImageBitmap;

export const sizeOf = (f: Frame): { w: number; h: number } =>
  "videoWidth" in f ? { w: f.videoWidth, h: f.videoHeight } : { w: f.width, h: f.height };

export interface Surface {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
}

/** A canvas that works on the page and inside a worker. */
export function makeSurface(w: number, h: number, options?: CanvasRenderingContext2DSettings): Surface {
  if (typeof document === "undefined") {
    const canvas = new OffscreenCanvas(w, h);
    return { canvas, ctx: canvas.getContext("2d", options)! };
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext("2d", options)! };
}
