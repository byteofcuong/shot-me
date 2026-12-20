import type { PublicPlayer } from "@shot-me/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { attachCamera, stopCamera } from "../camera/camera.js";
import { keepAwake } from "../game/feedback.js";
import { vi } from "../i18n/vi.js";
import type { ActionError } from "../net/useGame.js";
import { IconCheck, IconClose } from "../ui/Icons.js";
import { TagReader } from "../vision/tags/reader.js";
import type { Tag } from "../vision/tags/types.js";
import { coverTransform } from "../vision/zones.js";
import { drawTag } from "./tagOverlay.js";

const t = vi.scan;
const tt = vi.tags;
/** The same id this many reads in a row before it is bound: one blurry frame never binds the wrong tag. */
const STABLE_READS = 3;
const READ_GAP_MS = 60;
const RING_R = 44;
const RING_C = 2 * Math.PI * RING_R;

type Phase = "loading" | "reading" | "sending" | "saved" | "error";

interface Props {
  subject: PublicPlayer;
  /** Opened by the parent inside the tap handler (iOS needs the gesture); this view owns it from now on. */
  stream: MediaStream;
  submit(tagId: number): Promise<ActionError | null>;
  onClose(): void;
}

const nearestToCentre = (tags: readonly Tag[]) =>
  tags.reduce<Tag | null>(
    (best, tag) =>
      !best ||
      Math.hypot(tag.center.x - 0.5, tag.center.y - 0.5) <
        Math.hypot(best.center.x - 0.5, best.center.y - 0.5)
        ? tag
        : best,
    null,
  );

/** Full-screen camera that reads the AprilTag on `subject`'s shirt and binds it (TagScanned). */
export function TagScannerView({ subject, stream, submit, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef(0);
  const [phase, setPhase] = useState<Phase>("loading");
  const [seen, setSeen] = useState<{ id: number; n: number } | null>(null);
  const [bound, setBound] = useState<number | null>(null);
  const [error, setError] = useState("");

  const propsRef = useRef({ submit, onClose });
  propsRef.current = { submit, onClose };

  const draw = useCallback((tags: readonly Tag[], focus: Tag | null) => {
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
    for (const tag of tags) drawTag(ctx, tag, map, tag === focus);
  }, []);

  /** Reads until one id is stable, then binds it. Each call gets a run number so a stale loop stops itself. */
  const read = useCallback(
    (reader: TagReader) => {
      const run = ++runRef.current;
      let streak = null as { id: number; n: number } | null;
      setSeen(null);
      setPhase("reading");
      void (async () => {
        while (runRef.current === run) {
          const video = videoRef.current;
          if (!video) return;
          let tags: Tag[] = [];
          try {
            tags = video.readyState >= 2 ? await reader.read(video) : [];
          } catch (e) {
            console.error("tag read failed", e);
          }
          if (runRef.current !== run) return;
          const focus = nearestToCentre(tags);
          draw(tags, focus);
          streak = focus ? { id: focus.id, n: streak?.id === focus.id ? streak.n + 1 : 1 } : null;
          setSeen(streak);
          if (streak && streak.n >= STABLE_READS) {
            runRef.current++;
            const id = streak.id;
            setPhase("sending");
            const err = await propsRef.current.submit(id);
            if (err) {
              setError(vi.errors[err] ?? t.failed);
              setPhase("error");
              return;
            }
            setBound(id);
            setPhase("saved");
            window.setTimeout(() => propsRef.current.onClose(), 1400);
            return;
          }
          await new Promise((r) => setTimeout(r, READ_GAP_MS));
        }
      })();
    },
    [draw],
  );

  const readerRef = useRef<TagReader | null>(null);
  // The phone is held up for a while here: keep the screen on (no-op without the Wake Lock API).
  useEffect(() => keepAwake(), []);

  useEffect(() => {
    let alive = true;
    const video = videoRef.current!;
    void (async () => {
      try {
        await attachCamera(video, stream);
        if (!alive) return;
        readerRef.current = new TagReader();
        read(readerRef.current);
      } catch (e) {
        console.error(e);
        if (!alive) return;
        setError(tt.failed);
        setPhase("error");
      }
    })();
    return () => {
      alive = false;
      runRef.current++;
      readerRef.current?.close();
      stopCamera(stream, video);
    };
  }, [stream, read]);

  const retry = () => {
    if (!readerRef.current) return onClose();
    setError("");
    read(readerRef.current);
  };

  const progress = phase === "saved" || phase === "sending" ? 1 : (seen?.n ?? 0) / STABLE_READS;
  const good = phase === "reading" && seen !== null;

  return (
    <div
      className={`scanner tag-scanner team-${subject.teamId} tc-${subject.teamId} phase-${phase} ${good ? "is-good" : ""}`}
    >
      <video ref={videoRef} className="scanner-video" playsInline muted />
      <canvas ref={canvasRef} className="scanner-canvas" />
      <div className="scanner-vignette" />
      <div className="tag-frame" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </div>

      <header className="scanner-top">
        <button className="icon-btn" aria-label={t.close} onClick={onClose}>
          <IconClose />
        </button>
        <div className="scanner-subject">
          <span className="kicker">{tt.reading}</span>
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
              <b className="display tag-id">{seen ? `#${seen.id}` : "#"}</b>
            )}
          </div>
        </div>

        <p className="scanner-guide display" aria-live="polite">
          {phase === "loading" && tt.loading}
          {phase === "reading" && (seen ? tt.hold(seen.id) : tt.searching)}
          {phase === "sending" && tt.sending}
          {phase === "saved" && bound !== null && tt.saved(subject.nickname, bound)}
          {phase === "error" && error}
        </p>

        {phase === "error" && (
          <div className="scanner-actions">
            <button className="btn ghost" onClick={onClose}>
              {t.close}
            </button>
            <button className="btn primary" onClick={retry}>
              {tt.retry}
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
