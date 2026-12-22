import { useEffect, useRef, type PointerEvent } from "react";
import { vi } from "../i18n/vi.js";

/** Where the scope looks while nobody touches it, as fractions of the poster: falcon, dragon, buffalo, tiger. */
const PATROL = [
  [0.73, 0.53],
  [0.24, 0.52],
  [0.47, 0.36],
  [0.49, 0.49],
] as const;
const DWELL_MS = 2600;
/** After a touch the scope stays where it was left for this long. */
const HOLD_MS = 4000;

/**
 * The title picture, with a thermal scope sliding over it. The scope shows a second render of the same scene; both line
 * up pixel for pixel. It patrols by itself and follows a finger or mouse.
 */
export function Poster() {
  const root = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; at: number } | null>(null);

  useEffect(() => {
    const el = root.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let [x, y]: readonly [number, number] = calm ? PATROL[0] : [0.9, 0.2];
    let last = start;
    let raf = 0;
    const frame = (now: number) => {
      const held = touch.current && (calm || now - touch.current.at < HOLD_MS) ? touch.current : null;
      const [px, py] = PATROL[calm ? 0 : Math.floor(Math.max(0, now - start) / DWELL_MS) % PATROL.length]!;
      const k = 1 - Math.exp(Math.min(0, last - now) / (held ? 60 : 380));
      last = Math.max(last, now); // the first frame can carry a time before the effect ran
      x += ((held?.x ?? px) - x) * k;
      y += ((held?.y ?? py) - y) * k;
      el.style.setProperty("--lx", `${x * el.clientWidth}px`);
      el.style.setProperty("--ly", `${y * el.clientHeight}px`);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const look = (e: PointerEvent) => {
    const box = root.current!.getBoundingClientRect();
    touch.current = {
      x: (e.clientX - box.left) / box.width,
      y: (e.clientY - box.top) / box.height,
      at: performance.now(),
    };
  };

  return (
    <div className="poster" ref={root} onPointerDown={look} onPointerMove={look}>
      <img src="/art/poster.webp" alt={vi.appName} width={900} height={1000} draggable={false} />
      <div className="poster-lens" aria-hidden>
        <img src="/art/poster-heat.webp" alt="" width={900} height={1000} draggable={false} />
      </div>
      <svg className="poster-ring" viewBox="-60 -60 120 120" aria-hidden>
        <circle r="54" className="rim" />
        <circle r="54" className="glint" />
        <path d="M0 -50V-22M0 22V50M-50 0H-22M22 0H50" />
        <path d="M-4 0H4M0 -4V4" className="dot" />
      </svg>
    </div>
  );
}
