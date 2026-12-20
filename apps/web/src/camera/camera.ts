export type CameraError = "unsupported" | "denied" | "not-found" | "insecure" | "unknown";

export class CameraStartError extends Error {
  constructor(readonly code: CameraError, cause?: unknown) {
    super(code, { cause });
  }
}

/**
 * Asks for the rear camera. Call it straight from a user gesture (iOS Safari requirement), before any
 * other await. The caller owns the stream and must call `stopCamera` when leaving the screen.
 */
export async function requestCamera(): Promise<MediaStream> {
  if (!window.isSecureContext) throw new CameraStartError("insecure");
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraStartError("unsupported");
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === "NotAllowedError" || name === "SecurityError") throw new CameraStartError("denied", e);
    if (name === "NotFoundError" || name === "OverconstrainedError") throw new CameraStartError("not-found", e);
    throw new CameraStartError("unknown", e);
  }
}

/** Shows a stream in a muted inline video (allowed to autoplay on iOS). */
export async function attachCamera(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true; // iOS: never go fullscreen on play
  await video.play();
}

/** requestCamera + attachCamera, for screens that already have their video element. */
export async function startCamera(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await requestCamera();
  await attachCamera(video, stream);
  return stream;
}

export function stopCamera(stream: MediaStream | null, video?: HTMLVideoElement | null): void {
  stream?.getTracks().forEach((t) => t.stop());
  if (video) video.srcObject = null;
}
