import type { TeamId } from "@shot-me/shared";
import type { CSSProperties } from "react";
import { money } from "../../ui/format.js";

export interface Announcement {
  id: number;
  title: string;
  sub: string | null;
  tags: string[];
  reward: number;
  /** 1–4: multi-kills get bigger words. */
  level: number;
  /** Helmet of the player who fell. */
  victim: string | null;
  /** The loser's team: the plate has its colour. */
  team: TeamId;
}

/** A block of colour sweeps across after a kill, with who fell on it, and sweeps out again. */
export function Announcer({ card }: { card: Announcement | undefined }) {
  if (!card) return null;
  return (
    <div key={card.id} className={`kill-card level-${card.level} tc-${card.team}`} role="status">
      <div className="kill-sweep" />
      {card.victim && <img className="kill-victim" src={card.victim} alt="" />}
      <div className="kill-words">
        {/* Long names shrink instead of being cut: the heavy face is about 0.6em wide per letter. */}
        <b className="display" style={{ "--fit": `${62 / (card.title.length * 0.58)}vw` } as CSSProperties}>
          <span>{card.title}</span>
        </b>
        <p>
          <span>
            {[card.sub, ...card.tags].filter(Boolean).join(", ")} <strong>+{money(card.reward)}</strong>
          </span>
        </p>
      </div>
    </div>
  );
}
