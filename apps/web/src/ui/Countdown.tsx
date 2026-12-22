import { useEffect, useState } from "react";

/** Milliseconds left until a server deadline, ticking on its own so the screen around it does not re-render. */
export function useTimeLeft(endsAt: number | null, clockOffset: number, everyMs = 250): number {
  const left = () => (endsAt === null ? 0 : Math.max(0, endsAt - (Date.now() + clockOffset)));
  const [ms, setMs] = useState(left);
  useEffect(() => {
    setMs(left());
    if (endsAt === null) return;
    const id = window.setInterval(() => setMs(left()), everyMs);
    return () => window.clearInterval(id);
  }, [endsAt, clockOffset, everyMs]);
  return ms;
}

export function Countdown({
  endsAt,
  clockOffset,
  format,
}: {
  endsAt: number | null;
  clockOffset: number;
  format: (ms: number) => string;
}) {
  return <>{format(useTimeLeft(endsAt, clockOffset))}</>;
}
