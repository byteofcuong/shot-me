import type { CSSProperties, ReactNode, Ref } from "react";

/** The muzzle ring: fire button and respawn clock. Its white part is what is left of `share` (0–1). */
export function Ring({
  share,
  sweepMs,
  ref,
  children,
}: {
  share: number;
  /** Set while reloading: the white runs once around in this time. */
  sweepMs?: number | undefined;
  ref?: Ref<HTMLSpanElement>;
  children: ReactNode;
}) {
  return (
    <span className="ring" ref={ref}>
      <svg viewBox="0 0 136 136" aria-hidden>
        <circle cx="68" cy="68" r="67.5" className="ring-hole" />
        <circle cx="68" cy="68" r="55.5" className="ring-track" />
        <circle
          key={sweepMs ? "sweep" : "still"}
          cx="68"
          cy="68"
          r="55.5"
          pathLength="1"
          className={`ring-arc ${sweepMs ? "is-sweeping" : ""}`}
          style={{ strokeDashoffset: 1.01 * (1 - share), "--sweep": `${sweepMs ?? 0}ms` } as CSSProperties}
        />
      </svg>
      <b className="display">{children}</b>
    </span>
  );
}
