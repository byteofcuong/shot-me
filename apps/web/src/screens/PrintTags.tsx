import { TAG_ID_MAX } from "@shot-me/shared";
import { useMemo, useState } from "react";
import { vi } from "../i18n/vi.js";
import { tagModules } from "../vision/tags/modules.js";
import "./print.css";

const t = vi.print;
const MAX_COUNT = 16;

/** One tag as crisp SVG squares: 8×8 modules (black border + code); the page around it is the quiet zone. */
function TagSvg({ id }: { id: number }) {
  const path = useMemo(() => {
    let d = "";
    tagModules(id).forEach((row, y) =>
      row.forEach((black, x) => {
        if (black) d += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return d;
  }, [id]);
  return (
    <svg className="tag-svg" viewBox="0 0 8 8" shapeRendering="crispEdges" role="img" aria-label={`#${id}`}>
      <path d={path} fill="#000" />
    </svg>
  );
}

function NumberField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const { label, value, min, max, onChange } = props;
  return (
    <label className="print-field">
      <span className="kicker">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const v = Math.round(Number(e.target.value));
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
      />
    </label>
  );
}

/**
 * `#/print`: A4 sheets for apriltag mode (ADR 0005) — one tag per sheet, an 18 cm black square with the page as
 * its quiet zone, and the number in large type so players can tell their sheets apart.
 */
export function PrintTags() {
  const [from, setFrom] = useState(0);
  const [count, setCount] = useState(8);
  const [copies, setCopies] = useState(2);
  const ids = Array.from({ length: Math.min(count, TAG_ID_MAX - from + 1) }, (_, i) => from + i);

  return (
    <main className="print-page">
      <section className="print-controls">
        <a className="print-back" href="#/">
          {t.back}
        </a>
        <span className="kicker">{t.kicker}</span>
        <h1 className="display">{t.title}</h1>
        <p className="muted">{t.intro}</p>
        <ol className="print-steps">
          {t.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <div className="print-row">
          <NumberField label={t.from} value={from} min={0} max={TAG_ID_MAX} onChange={setFrom} />
          <NumberField label={t.count} value={count} min={1} max={MAX_COUNT} onChange={setCount} />
          <NumberField label={t.copies} value={copies} min={1} max={2} onChange={setCopies} />
        </div>
        <button className="btn primary big" onClick={() => window.print()}>
          {t.print} · {ids.length * copies} A4
        </button>
      </section>

      <section className="a4-sheets">
        {ids.flatMap((id) =>
          Array.from({ length: copies }, (_, c) => (
            <article key={`${id}-${c}`} className="a4-sheet">
              <TagSvg id={id} />
              <div className="a4-id">#{id}</div>
              <div className="a4-meta">
                <b>{vi.appName}</b>
                <span>{t.sheet(c + 1, copies)}</span>
                <span>{t.footer}</span>
              </div>
            </article>
          )),
        )}
      </section>
    </main>
  );
}
