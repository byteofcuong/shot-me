import { useEffect, useRef, useState } from "react";

const DIGITS = "0123456789";

/** A number whose digits roll to their new value like a counter. */
export function Roll({ value }: { value: string | number }) {
  const text = String(value);
  return (
    <span className="roll">
      <span className="sr">{text}</span>
      <span aria-hidden>
        {[...text].map((c, i) => {
          const key = text.length - i; // counted from the right: units stay units
          const n = DIGITS.indexOf(c);
          if (n < 0) return <span key={key}>{c}</span>;
          return (
            <span key={key} className="roll-digit">
              <span style={{ transform: `translateY(${-n * 10}%)` }}>
                {[...DIGITS].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** Words that change place: the old ones leave upwards, the new ones follow from below. */
export function Swap({ text }: { text: string }) {
  const last = useRef(text);
  const [gone, setGone] = useState<string | null>(null);
  useEffect(() => {
    if (last.current === text) return;
    setGone(last.current);
    last.current = text;
    const id = window.setTimeout(() => setGone(null), 450);
    return () => window.clearTimeout(id);
  }, [text]);
  return (
    <span className="swap">
      <span key={text} className="swap-in">
        {text}
      </span>
      {gone !== null && gone !== text && (
        <span key={`-${gone}`} className="swap-out" aria-hidden>
          {gone}
        </span>
      )}
    </span>
  );
}

/** `value`, but first `before` for a moment, so that a `Roll` that has just appeared rolls to it. */
export function useLate<T>(before: T, value: T, ms: number): T {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setLate(true), ms);
    return () => window.clearTimeout(id);
  }, [ms]);
  return late ? value : before;
}
