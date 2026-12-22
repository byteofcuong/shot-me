import type { PublicPlayer, TeamId, WeaponId } from "@shot-me/shared";
import { useEffect } from "react";
import { sfx } from "../../game/sfx.js";
import { vi } from "../../i18n/vi.js";
import type { Game } from "../../net/useGame.js";
import { mmss, weaponPicture } from "../../ui/format.js";
import { IconExit, IconSkull } from "../../ui/Icons.js";
import { Face } from "../../ui/masks.js";
import { useTimeLeft } from "../../ui/Countdown.js";

const t = vi.combat;
const TEAMS: readonly TeamId[] = ["red", "blue"];

/** Rounds won, as filled bars. */
export function RoundPips({ won, of }: { won: number; of: number }) {
  return (
    <span className="pips" role="img" aria-label={vi.round.pips(won, of)}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < won ? "on" : ""} />
      ))}
    </span>
  );
}

function Clock({ game }: { game: Game }) {
  const snap = game.snapshot!;
  const live = snap.state === "live";
  const left = useTimeLeft(live ? snap.phaseEndsAt : null, game.clockOffset);
  const seconds = Math.ceil(left / 1000);
  const hurry = live && seconds <= 10 && seconds > 0;
  useEffect(() => {
    if (hurry) sfx.beep();
  }, [hurry, seconds]);
  return <b className={`display ${hurry ? "hurry" : ""}`}>{live ? mmss(left) : "0:00"}</b>;
}

/** Score, clock, and every player's mask with the lives they have left; a mask goes cold with its player. */
export function TopBar({ game, meId }: { game: Game; meId: string }) {
  const snap = game.snapshot!;
  const side = (team: TeamId) => {
    const mine = snap.players.find((p) => p.playerId === meId)?.teamId === team;
    return (
      <div className={`tb-team tc-${team} ${mine ? "mine" : ""}`}>
        <div className="tb-plate">
          <b className="display">{snap.scores[team]}</b>
          <RoundPips won={snap.scores[team]} of={snap.settings.roundsToWin} />
        </div>
        <ul className="tb-players">
          {snap.players
            .filter((p) => p.teamId === team && p.status !== "left")
            .map((p) => (
              <li
                key={p.playerId}
                className={`${p.vitals.lives <= 0 ? "out" : p.status === "dead" ? "down" : ""} ${p.playerId === meId ? "me" : ""}`}
                aria-label={`${p.nickname}: ${t.lives(Math.max(0, p.vitals.lives))}`}
              >
                <Face players={snap.players} p={p} />
                <span className="lives">
                  {Array.from({ length: snap.settings.livesPerRound }, (_, i) => (
                    <i key={i} className={i < p.vitals.lives ? "on" : ""} />
                  ))}
                </span>
              </li>
            ))}
        </ul>
      </div>
    );
  };
  return (
    <header className="tb">
      {side(TEAMS[0]!)}
      <div className="tb-mid">
        <Clock game={game} />
        <span>{vi.round.title(snap.round)}</span>
        <button
          className="tb-exit"
          aria-label={t.leave}
          onClick={() => confirm(t.confirmLeave) && void game.leaveRoom()}
        >
          <IconExit size={18} />
        </button>
      </div>
      {side(TEAMS[1]!)}
    </header>
  );
}

export interface FeedItem {
  id: number;
  killer: PublicPlayer | undefined;
  victim: PublicPlayer | undefined;
  weaponId: WeaponId;
  headshot: boolean;
}

export function KillFeed({
  items,
  players,
  meId,
}: {
  items: readonly FeedItem[];
  players: readonly PublicPlayer[];
  meId: string;
}) {
  return (
    <ul className="kill-feed" aria-live="polite">
      {items.map((f) => (
        <li key={f.id} className={f.killer?.playerId === meId || f.victim?.playerId === meId ? "mine" : ""}>
          {f.killer && <Face players={players} p={f.killer} />}
          <b className={`tc-${f.killer?.teamId ?? "red"}`}>{f.killer?.nickname ?? "?"}</b>
          <img className="gun" src={weaponPicture(f.weaponId)} alt={vi.weapons[f.weaponId]!.name} />
          {f.headshot && <IconSkull size={15} />}
          <b className={`tc-${f.victim?.teamId ?? "blue"}`}>{f.victim?.nickname ?? "?"}</b>
          {f.victim && <Face players={players} p={f.victim} />}
        </li>
      ))}
    </ul>
  );
}
