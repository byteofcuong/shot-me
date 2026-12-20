import { PROFILE_TARGET_EMBEDDINGS, type PublicPlayer } from "@shot-me/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { attachCamera, stopCamera } from "../camera/camera.js";
import { ScanCollector, assessFrame, type ScanGuidance } from "../game/scanSession.js";
import { keepAwake } from "../game/feedback.js";
import { vi } from "../i18n/vi.js";
import type { ActionError } from "../net/useGame.js";
import { IconCheck, IconClose } from "../ui/Icons.js";
import { cropPerson } from "../vision/crop.js";
import { loadVision, type VisionKit } from "../vision/runtime.js";
import type { Person } from "../vision/types.js";
import { coverTransform } from "../vision/zones.js";

const t = vi.scan;
const TARGET_FPS = 15;
const RING_R = 44;
const RING_C = 2 * Math.PI * RING_R;
const SIGNAL = "#c8ff3c";
const ACCENT = "#ff4a2e";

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
    const err = await propsRef.current.submit(collectorRef.current.samples, kit.embedder.version);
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

    const color = good ? SIGNAL : ACCENT;
    const a = map({ x: target.bbox.x, y: target.bbox.y });
    const b = map({ x: target.bbox.x + target.bbox.w, y: target.bbox.y + target.bbox.h });
    const pad = 10;
    const x0 = a.x - pad;
    const y0 = a.y - pad;
    const x1 = b.x + pad;
    const y1 = b.y + pad;

    // Skeleton with a soft glow.
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = good ? "rgba(200,255,60,0.85)" : "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    for (const [i, j] of BONES) {
      const p = target.landmarks[i];
      const q = target.landmarks[j];
      if (!p || !q || p.visibility < 0.5 || q.visibility < 0.5) continue;
      const pp = map(p);
      const qq = map(q);
      ctx.beginPath();
      ctx.moveTo(pp.x, pp.y);
      ctx.lineTo(qq.x, qq.y);
      ctx.stroke();
    }
    ctx.fillStyle = "#fff";
    for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
      const l = target.landmarks[i];
      if (!l || l.visibility < 0.5) continue;
      const q = map(l);
      ctx.beginPath();
      ctx.arc(q.x, q.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Corner brackets.
    const len = Math.min(28, (x1 - x0) / 3, (y1 - y0) / 4);
    ctx.lineWidth = 3;
    ctx.lineCap = "square";
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const [cx, cy, dx, dy] of [
      [x0, y0, 1, 1],
      [x1, y0, -1, 1],
      [x0, y1, 1, -1],
      [x1, y1, -1, -1],
    ] as const) {
      ctx.moveTo(cx, cy + dy * len);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * len, cy);
    }
    ctx.stroke();

    // Sweeping scan line while samples are being taken.
    if (good) {
      const y = y0 + (0.5 + 0.5 * Math.sin(now / 420)) * (y1 - y0);
      const grad = ctx.createLinearGradient(0, y - 26, 0, y + 2);
      grad.addColorStop(0, "rgba(200,255,60,0)");
      grad.addColorStop(1, "rgba(200,255,60,0.35)");
      ctx.shadowBlur = 0;
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y - 26, x1 - x0, 28);
      ctx.fillStyle = SIGNAL;
      ctx.shadowColor = SIGNAL;
      ctx.shadowBlur = 16;
      ctx.fillRect(x0, y, x1 - x0, 2);
    }
    ctx.restore();
  }, []);

  const loop = useCallback(() => {
    let last = 0;
    let busy = false;
    let shownGuidance: ScanGuidance | null = null;
    const tick = (now: number) => {
      rafRef.current = requestAnimationFrame(tick);
      const video = videoRef.current;
      const kit = kitRef.current;
      if (busy || !video || !kit || video.readyState < 2) return;
      if (now - last < 1000 / TARGET_FPS - 2) return;
      last = now;
      busy = true;
      try {
        const { persons } = kit.detector.detect(video, now);
        const { guidance: g, target } = assessFrame(persons);
        const collector = collectorRef.current;
        const good = g === "hold";
        if (good && target && collector.wants(now)) {
          const vector = kit.embedder.embed(cropPerson(video, target));
          if (vector instanceof Float32Array) {
            collector.add(vector, now);
            setCount(collector.samples.length);
          }
        }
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
    rafRef.current = requestAnimationFrame(tick);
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

  const progress = count / PROFILE_TARGET_EMBEDDINGS;
  const good = phase === "scanning" && guidance === "hold";

  return (
    <div
      className={`scanner team-${subject.teamId} tc-${subject.teamId} phase-${phase} ${good ? "is-good" : ""}`}
    >
      <video ref={videoRef} className="scanner-video" playsInline muted />
      <canvas ref={canvasRef} className="scanner-canvas" />
      <div className="scanner-vignette" />

      <header className="scanner-top">
        <button className="icon-btn" aria-label={t.close} onClick={onClose}>
          <IconClose />
        </button>
        <div className="scanner-subject">
          <span className="kicker">{t.scanning}</span>
          <span className="scanner-name">
            <span className="team-dot" />
            {subject.nickname}
          </span>
        </div>
        <span className="icon-btn-spacer" />
      </header>

      <footer className="scanner-bottom">
        <div className="ring-wrap">
          <svg className="ring" viewBox="0 0 100 100" aria-hidden>
            <circle className="ring-track" cx="50" cy="50" r={RING_R} />
            <circle
              className="ring-fill"
              cx="50"
              cy="50"
              r={RING_R}
              strokeDasharray={RING_C}
              strokeDashoffset={RING_C * (1 - progress)}
            />
          </svg>
          <div className="ring-label">
            {phase === "saved" ? (
              <IconCheck size={34} />
            ) : (
              <>
                <b className="display">{count}</b>
                <span>/{PROFILE_TARGET_EMBEDDINGS}</span>
              </>
            )}
          </div>
        </div>

        <p className="scanner-guide display" aria-live="polite">
          {phase === "loading" && t.loadingAi}
          {phase === "scanning" && t.guidance[guidance]!(subject.nickname)}
          {phase === "sending" && t.sending}
          {phase === "saved" && t.saved(subject.nickname)}
          {phase === "error" && error}
        </p>

        {phase === "error" && (
          <div className="scanner-actions">
            <button className="btn ghost" onClick={onClose}>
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
