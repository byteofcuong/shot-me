/** Reticle mark: rotating segmented outer ring, steady inner ring, pulsing centre. Original artwork. */
export function Reticle({ size = 96, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={`reticle ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <radialGradient id="rg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ff4a2e" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ff4a2e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill="url(#rg)" />
      <g className="reticle-outer">
        {[0, 90, 180, 270].map((a) => (
          <path
            key={a}
            d="M 50 4 A 46 46 0 0 1 82.5 17.5"
            transform={`rotate(${a} 50 50)`}
            fill="none"
            stroke="#ff4a2e"
            strokeWidth="3"
            strokeLinecap="square"
          />
        ))}
      </g>
      <circle cx="50" cy="50" r="30" fill="none" stroke="rgba(238,243,251,0.85)" strokeWidth="2" />
      {[0, 90, 180, 270].map((a) => (
        <line key={a} x1="50" y1="12" x2="50" y2="26" transform={`rotate(${a} 50 50)`} stroke="#eef3fb" strokeWidth="2.5" />
      ))}
      <circle className="reticle-core" cx="50" cy="50" r="4.5" fill="#ff4a2e" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <h1 className="wordmark display" aria-label="Shot Me">
      <span className="wm-shot">Shot</span>
      <span className="wm-me">Me</span>
    </h1>
  );
}
