import type { CSSProperties } from "react";
import { money } from "../../ui/format.js";

export interface Announcement {
  id: number;
  title: string;
  sub: string | null;
  tags: string[];
  reward: number;
  /** 1–4: multi-kills get a bigger, hotter plate. */
  level: number;
  /** Portrait of the player who fell. */
  victim: string | null;
}

/** The plate that slams in after a kill. */
export function Announcer({ card }: { card: Announcement | undefined }) {
  if (!card) return null;
  return (
    <>
      <div key={`flare-${card.id}`} className={`kill-flare level-${card.level}`} />
      <div key={card.id} className={`kill-card level-${card.level}`} role="status">
        {card.victim && <img className="kill-victim" src={card.victim} alt="" />}
        <div className="kill-plate">
          {/* Long names shrink instead of being cut: the italic face is about 0.56em wide per letter. */}
          <b className="display" style={{ "--fit": `${(100 - 24) / (card.title.length * 0.56)}vw` } as CSSProperties}>
            {card.title}
          </b>
        </div>
        <div className="kill-line">
          {card.sub && <span>{card.sub}</span>}
          {card.tags.map((x) => (
            <em key={x}>{x}</em>
          ))}
          <strong className="display">+{money(card.reward)}</strong>
        </div>
      </div>
    </>
  );
}
