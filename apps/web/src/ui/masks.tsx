import type { Mask, PublicPlayer, TeamId } from "@shot-me/shared";

const LINEUP = 4;

/** Hips up, with the gun, transparent. */
export const portrait = (mask: Mask, team: TeamId): string => `/art/${mask}-${team}.webp`;
/** Head and shoulders. */
export const bust = (mask: Mask, team: TeamId): string => `/art/${mask}-${team}-bust.webp`;
/** Seen from the ground, standing over you. */
export const towering = (mask: Mask, team: TeamId): string => `/art/${mask}-${team}-over.webp`;
export const facePicture = (mask: Mask, team: TeamId): string => `/art/${mask}-${team}-face.webp`;
/** Layers of the home screen; the heads fit the one body. */
export const homeLayer = (layer: Mask | "body" | "gun"): string => `/art/home-${layer}.webp`;

/** A player's helmet, for lists and the match HUD. */
export function Face({ p }: { p: PublicPlayer }) {
  return (
    <span className="face" aria-hidden>
      <img src={facePicture(p.mask, p.teamId)} alt="" />
    </span>
  );
}

/** Side by side. The best stand in the middle, in front. */
export function Lineup({ who }: { who: readonly PublicPlayer[] }) {
  const order = who.slice(0, LINEUP).map((p, i) => ({ p, i }));
  const row = order.reduce<typeof order>((acc, x) => (x.i % 2 ? [x, ...acc] : [...acc, x]), []);
  return (
    <div className={`lineup of-${row.length}`} aria-hidden>
      {row.map(({ p, i }) => (
        <img
          key={p.playerId}
          src={portrait(p.mask, p.teamId)}
          alt=""
          className={i === 0 ? "first" : ""}
          style={{ animationDelay: `${180 + i * 70}ms` }}
        />
      ))}
    </div>
  );
}
