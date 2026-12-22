import { money } from "../../ui/format.js";

export interface Announcement {
  id: number;
  title: string;
  sub: string | null;
  tags: string[];
  reward: number;
  /** 1–4: multi-kills get a bigger, hotter plate. */
  level: number;
}

/** The plate that slams in after a kill. */
export function Announcer({ card }: { card: Announcement | undefined }) {
  if (!card) return null;
  return (
    <div key={card.id} className={`kill-card level-${card.level}`} role="status">
      <div className="kill-plate">
        <b className="display">{card.title}</b>
      </div>
      <div className="kill-line">
        {card.sub && <span>{card.sub}</span>}
        {card.tags.map((x) => (
          <em key={x}>{x}</em>
        ))}
        <strong className="display">+{money(card.reward)}</strong>
      </div>
    </div>
  );
}
