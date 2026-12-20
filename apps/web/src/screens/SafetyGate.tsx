import type { ReactElement } from "react";
import { vi } from "../i18n/vi.js";
import { IconEye, IconHand, IconPeople, IconRoad } from "../ui/Icons.js";

const t = vi.safetyGate;
const ICONS: Record<string, () => ReactElement> = {
  road: () => <IconRoad />,
  people: () => <IconPeople />,
  eye: () => <IconEye />,
  hand: () => <IconHand />,
};

/** The safety check before a player can ready up (CLAUDE.md: the game shows where and how to play safely). */
export function SafetyGate({ onAgree, onClose }: { onAgree: () => void; onClose: () => void }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet hud safety-sheet" role="dialog" aria-label={t.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <span className="kicker safety-kicker">{t.kicker}</span>
        <h2 className="display sheet-title">{t.title}</h2>
        <ul className="safety-rules">
          {t.rules.map((r, i) => (
            <li key={r.title} style={{ ["--i" as string]: i }}>
              <span className="safety-icon">{ICONS[r.icon]?.()}</span>
              <div>
                <strong>{r.title}</strong>
                <p>{r.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <button className="btn signal big" onClick={onAgree}>
          {t.agree}
        </button>
        <button className="btn ghost small" onClick={onClose}>
          {t.later}
        </button>
      </div>
    </div>
  );
}
