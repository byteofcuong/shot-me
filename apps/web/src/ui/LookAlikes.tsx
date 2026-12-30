import type { RoomSnapshot } from "@shot-me/shared";
import { vi } from "../i18n/vi.js";
import { IconWarn } from "./Icons.js";

/** Who the game will mix up because they are dressed alike, and what to do about it. Nothing when nobody is. */
export function LookAlikes({ snap }: { snap: RoomSnapshot }) {
  const name = (id: string) => snap.players.find((p) => p.playerId === id)?.nickname;
  // A server from before this feature sends no list.
  const pairs = (snap.lookAlikes ?? [])
    .map(([a, b]) => [name(a), name(b)])
    .filter((pair) => pair.every(Boolean))
    .slice(0, 3);
  if (pairs.length === 0) return null;
  return (
    <p className="alike" role="alert">
      <IconWarn size={18} />
      <span>
        <b>{pairs.map((pair) => pair.join(" ↔ ")).join(", ")}</b> {vi.lookAlike}
      </span>
    </p>
  );
}
