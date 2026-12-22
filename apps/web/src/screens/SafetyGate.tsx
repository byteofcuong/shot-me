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
      <div className="sheet" role="dialog" aria-label={t.title} onClick={(e) => e.stopPropagation()}>
        <h2 className="display sheet-title">{t.title}</h2>
        <ul className="safety-rules">
          {t.rules.map((r) => (
            <li key={r.title}>
              <span className="safety-icon">{ICONS[r.icon]?.()}</span>
              <div>
                <strong>{r.title}</strong>
                <p>{r.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <button className="btn go big" onClick={onAgree}>
          {t.agree}
        </button>
        <button className="btn quiet" onClick={onClose}>
          {t.later}
        </button>
      </div>
    </div>
  );
}
