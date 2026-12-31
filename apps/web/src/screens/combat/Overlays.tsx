import type { Kill, PublicPlayer } from "@shot-me/shared";
import { vi } from "../../i18n/vi.js";
import type { Game } from "../../net/useGame.js";
import { useTimeLeft } from "../../ui/Countdown.js";
import { Lineup, towering } from "../../ui/masks.js";
import { Roll, useLate } from "../../ui/Roll.js";
import { Ring } from "./Ring.js";

const t = vi.combat;

/**
 * Killed: you lie on the ground, the colour has gone from the camera picture and whoever did it stands over you. The
 * fire button stays where it was and counts down to the respawn.
 */
export function DeathScreen({
  game,
  me,
  kill,
  killer,
}: {
  game: Game;
  me: PublicPlayer;
  kill: Kill | null;
  killer: PublicPlayer | null | undefined;
}) {
  const left = useTimeLeft(me.vitals.respawnAt, game.clockOffset, 100);
  const out = me.vitals.lives <= 0;
  const team = killer?.teamId ?? (me.teamId === "red" ? "blue" : "red");
  return (
    <div className={`death tc-${team}`}>
      {killer && <img className="death-who" src={towering(killer.mask, killer.teamId)} alt="" />}
      <div className="death-band">
        <h2 className="display">
          <span>{killer?.nickname ?? t.down}</span>
        </h2>
        {killer && <p className="death-did display">{t.downedYou}</p>}
        {kill && (
          <p className="death-gun">
            {t.killedWith(vi.weapons[kill.weaponId]!.name)}
            {kill.headshot && `, ${t.headshot.toLowerCase()}`}
          </p>
        )}
      </div>
      {out ? (
        <div className="death-out">
          <h3 className="display">{game.snapshot!.settings.livesPerRound > 1 ? t.outTitle : t.outTitleOneLife}</h3>
          <p>{t.outHint}</p>
        </div>
      ) : (
        <div className="death-ring" role="timer" aria-label={t.respawnIn}>
          <Ring share={left / (game.snapshot!.settings.respawnSec * 1000)}>
            <Roll value={Math.ceil(left / 1000)} />
          </Ring>
        </div>
      )}
    </div>
  );
}

/** The round is decided: the winner's colour sweeps in from their side, the score turns, then on to the shop. */
export function RoundOver({ game, me }: { game: Game; me: PublicPlayer }) {
  const snap = game.snapshot!;
  const left = useTimeLeft(snap.phaseEndsAt, game.clockOffset);
  const last = snap.lastRound;
  const turned = useLate(false, true, 620);
  if (!last) return null;
  const how = last.winner === "draw" ? "draw" : last.winner === me.teamId ? "won" : "lost";
  const over = Math.max(snap.scores.red, snap.scores.blue) >= snap.settings.roundsToWin;
  return (
    <div className={`round-over by-${last.winner} ${last.winner === "draw" ? "" : `tc-${last.winner}`}`} role="status">
      <div className="ro-sweep" />
      <div className="ro-body">
        <h2 className="display">
          <span>{vi.round[how]}</span>
        </h2>
        <p>{vi.round.reason[last.reason]![how]}</p>
        <div className="ro-score display" aria-label={`${snap.scores.red} – ${snap.scores.blue}`}>
          {(["red", "blue"] as const).map((team) => (
            <b key={team} className={team === last.winner ? "won" : ""}>
              <Roll value={snap.scores[team] - (team === last.winner && !turned ? 1 : 0)} />
            </b>
          ))}
        </div>
        {last.winner !== "draw" && (
          <Lineup
            who={snap.players
              .filter((p) => p.teamId === last.winner && p.status !== "left")
              .sort((a, b) => b.vitals.kills - a.vitals.kills)}
          />
        )}
        <p className="ro-next">{over ? vi.round.ending : vi.round.next(Math.ceil(left / 1000))}</p>
      </div>
    </div>
  );
}
