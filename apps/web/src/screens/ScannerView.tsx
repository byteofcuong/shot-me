import { PROFILE_TARGET_EMBEDDINGS, type PublicPlayer } from "@shot-me/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { attachCamera, stopCamera } from "../camera/camera.js";
import { ScanCollector, TURN_SAMPLES, assessFrame, scanPose, type ScanGuidance } from "../game/scanSession.js";
import { keepAwake } from "../game/feedback.js";
import { vi } from "../i18n/vi.js";
import type { ActionError } from "../net/useGame.js";
import { IconClose } from "../ui/Icons.js";
import { loadVision, type VisionKit } from "../vision/runtime.js";
import type { Person } from "../vision/types.js";
import { coverTransform } from "../vision/zones.js";

const t = vi.scan;
const TARGET_FPS = 15;
const GOOD = "#ffffff";
const NOT_YET = "rgba(255,255,255,0.55)";

/** Landmark pairs drawn as the skeleton (BlazePose indices): arms, torso, legs. */
const BONES: [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

type Phase = "loading" | "scanning" | "sending" | "saved" | "error";

interface Props {
  subject: PublicPlayer;
  /** Opened by the parent inside the tap handler (iOS needs the gesture); this view owns it from now on. */
  stream: MediaStream;
  submit(embeddings: number[][], embedderVersion: string): Promise<ActionError | null>;
  onClose(): void;
}

/** Full-screen camera that collects one AppearanceProfile of `subject` and sends it. */
export function ScannerView({ subject, stream, submit, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const kitRef = useRef<VisionKit | null>(null);
  const collectorRef = useRef(new ScanCollector());
  const rafRef = useRef(0);
  const [phase, setPhase] = useState<Phase>("loading");
  const [guidance, setGuidance] = useState<ScanGuidance>("searching");
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");

  // Callbacks from the parent change identity on every render; keep the camera effect independent of them.
  const propsRef = useRef({ submit, onClose });
  propsRef.current = { submit, onClose };

  const stopLoop = () => cancelAnimationFrame(rafRef.current);

  const send = useCallback(async () => {
    const kit = kitRef.current;
    if (!kit) return;
    setPhase("sending");
    const err = await propsRef.current.submit(collectorRef.current.samples, kit.embedderVersion);
    if (err) {
      setError(vi.errors[err] ?? t.failed);
      setPhase("error");
      return;
    }
    setPhase("saved");
    window.setTimeout(() => propsRef.current.onClose(), 1400);
  }, []);

  const draw = useCallback((persons: Person[], target: Person | null, good: boolean, now: number) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const map = coverTransform(video.videoWidth, video.videoHeight, w, h);

    for (const p of persons) {
      if (p === target) continue;
      const a = map({ x: p.bbox.x, y: p.bbox.y });
      const b = map({ x: p.bbox.x + p.bbox.w, y: p.bbox.y + p.bbox.h });
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.setLineDash([]);
    }
    if (!target) return;

    const color = good ? GOOD : NOT_YET;
    const a = map({ x: target.bbox.x, y: target.bbox.y });
    const b = map({ x: target.bbox.x + target.bbox.w, y: target.bbox.y + target.bbox.h });
    const [x0, y0, x1, y1] = [a.x - 10, a.y - 10, b.x + 10, b.y + 10];

    // Skeleton: a light line on a dark one, readable on any clothes and in the sun.
    ctx.save();
    ctx.lineCap = "round";
    for (const [width, stroke] of [
      [7, "rgba(8,8,10,0.8)"],
      [good ? 4.5 : 2.5, color],
    ] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.beginPath();
      for (const [i, j] of BONES) {
        const p = target.landmarks[i];
        const q = target.landmarks[j];
        if (!p || !q || p.visibility < 0.5 || q.visibility < 0.5) continue;
        const [pp, qq] = [map(p), map(q)];
        ctx.moveTo(pp.x, pp.y);
        ctx.lineTo(qq.x, qq.y);
      }
      ctx.stroke();
    }
    ctx.lineWidth = good ? 6 : 2;
    ctx.strokeStyle = color;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);

    // A bar sweeping over the person while samples are being taken.
    if (good) {
      const y = y0 + (0.5 + 0.5 * Math.sin(now / 420)) * (y1 - y0);
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = GOOD;
      ctx.fillRect(x0, y - 9, x1 - x0, 18);
    }
    ctx.restore();
  }, []);

  const loop = useCallback(() => {
    let last = 0;
    let busy = false;
    let shownGuidance: ScanGuidance | null = null;
    const tick = async (now: number) => {
      rafRef.current = requestAnimationFrame((n) => void tick(n));
      const video = videoRef.current;
      const kit = kitRef.current;
      if (busy || !video || !kit || video.readyState < 2) return;
      if (now - last < 1000 / TARGET_FPS - 2) return;
      last = now;
      busy = true;
      try {
        const { persons } = await kit.look(video);
        const { guidance: g, target } = assessFrame(persons);
        const collector = collectorRef.current;
        const good = g === "hold";
        if (good && target && collector.wants(now)) {
          const vector = await kit.embed(target);
          if (vector && !collector.done) {
            collector.add(vector, now);
            setCount(collector.samples.length);
          }
        }
        if (kitRef.current !== kit || !videoRef.current) return; // closed meanwhile
        draw(persons, target, good, now);
        if (g !== shownGuidance) {
          shownGuidance = g;
          setGuidance(g);
        }
        if (collector.done) {
          stopLoop();
          void send();
        }
      } catch (e) {
        console.error("scan frame failed", e);
      } finally {
        busy = false;
      }
    };
    rafRef.current = requestAnimationFrame((n) => void tick(n));
  }, [draw, send]);

  // The phone is held up for a while here: keep the screen on (no-op without the Wake Lock API).
  useEffect(() => keepAwake(), []);

  useEffect(() => {
    let alive = true;
    const video = videoRef.current!;
    void (async () => {
      try {
        const [kit] = await Promise.all([loadVision(), attachCamera(video, stream)]);
        if (!alive) return;
        kitRef.current = kit;
        setPhase("scanning");
        loop();
      } catch (e) {
        console.error(e);
        if (!alive) return;
        setError(t.aiFailed);
        setPhase("error");
      }
    })();
    return () => {
      alive = false;
      kitRef.current = null;
      stopLoop();
      stopCamera(stream, video);
    };
  }, [stream, loop]);

  const retry = () => {
    if (!kitRef.current) return onClose(); // the AI never loaded: start over from the scanning screen
    collectorRef.current = new ScanCollector();
    setCount(0);
    setError("");
    setPhase("scanning");
    loop();
  };

  const pose = scanPose(count);
  const good = phase === "scanning" && guidance === "hold";

  return (
    <div
      className={`scanner tc-${subject.teamId} phase-${phase} ${good ? "is-good" : ""} is-${pose}`}
    >
      <video ref={videoRef} className="scanner-video" playsInline muted />
      <canvas ref={canvasRef} className="scanner-canvas" />

      <header className="scanner-top">
        <button className="icon-btn" aria-label={t.close} onClick={onClose}>
          <IconClose />
        </button>
        <span className="scanner-name display">{subject.nickname}</span>
      </header>

      <footer className="scanner-bottom">
        <div
          className="scan-samples"
          role="progressbar"
          aria-label={t.scanning}
          aria-valuenow={count}
          aria-valuemax={PROFILE_TARGET_EMBEDDINGS}
        >
          {Array.from({ length: PROFILE_TARGET_EMBEDDINGS }, (_, i) => (
            <i key={i} className={`${i < count ? "on" : ""} ${i === TURN_SAMPLES ? "gap" : ""}`} />
          ))}
        </div>

        <p className="scanner-guide display" aria-live="polite">
          {phase === "loading" && t.loadingAi}
          {phase === "scanning" && t.guidance[guidance === "hold" && pose === "aim" ? "aim" : guidance]!(subject.nickname)}
          {phase === "sending" && t.sending}
          {phase === "saved" && t.saved(subject.nickname)}
          {phase === "error" && error}
        </p>

        {phase === "error" && (
          <div className="scanner-actions">
            <button className="btn" onClick={onClose}>
              {t.close}
            </button>
            <button className="btn primary" onClick={retry}>
              {t.retry}
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
