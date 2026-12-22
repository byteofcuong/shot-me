import type { PublicPlayer, TeamId } from "@shot-me/shared";

export const MASKS = ["tiger", "buffalo", "falcon", "dragon"] as const;
export type Mask = (typeof MASKS)[number];

/**
 * Every player wears a mask for the whole match: the n-th of a team wears the n-th mask. The snapshot lists players in
 * the same order for everyone, so all phones agree without asking the server.
 */
export function maskOf(players: readonly PublicPlayer[], player: PublicPlayer): Mask {
  const team = players.filter((p) => p.teamId === player.teamId);
  const n = team.findIndex((p) => p.playerId === player.playerId);
  return MASKS[Math.max(0, n) % MASKS.length]!;
}

export const portrait = (mask: Mask, team: TeamId): string => `/art/${mask}-${team}.webp`;

/** A player's face on a team-coloured plate, for lists and the match HUD. */
export function Face({ players, p }: { players: readonly PublicPlayer[]; p: PublicPlayer }) {
  return (
    <span className={`face tc-${p.teamId}`} aria-hidden>
      <img src={`/art/${maskOf(players, p)}-${p.teamId}-face.webp`} alt="" />
    </span>
  );
}

/** Head and shoulders, side by side. The best stand in the middle, in front. */
export function Lineup({ players, who }: { players: readonly PublicPlayer[]; who: readonly PublicPlayer[] }) {
  const order = who.slice(0, MASKS.length).map((p, i) => ({ p, i }));
  const row = order.reduce<typeof order>((acc, x) => (x.i % 2 ? [x, ...acc] : [...acc, x]), []);
  return (
    <div className="lineup" aria-hidden>
      {row.map(({ p, i }) => (
        <img key={p.playerId} src={portrait(maskOf(players, p), p.teamId)} alt="" className={i === 0 ? "first" : ""} />
      ))}
    </div>
  );
}
