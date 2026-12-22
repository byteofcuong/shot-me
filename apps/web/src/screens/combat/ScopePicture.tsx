/** What the player sees through a scope: a dark tube around the picture, fine hairs and range marks. */
export function ScopePicture() {
  const marks = [-3, -2, -1, 1, 2, 3];
  return (
    <div className="scope" aria-hidden>
      <svg viewBox="-100 -100 200 200">
        <circle r="98" className="scope-rim" />
        <path className="scope-hair" d="M-97 0H-7M97 0H7M0 7V97M0 -97V-7" />
        <path className="scope-post" d="M-97 0H-48M97 0H48M0 48V97" />
        {marks.map((m) => (
          <path key={m} className="scope-hair" d={`M${m * 12} -2.6V2.6M-2.6 ${m * 12}H2.6`} />
        ))}
        <circle r="1.3" className="scope-dot" />
      </svg>
    </div>
  );
}
