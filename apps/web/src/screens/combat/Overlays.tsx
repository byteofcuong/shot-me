import type { Kill, PublicPlayer } from "@shot-me/shared";
import { vi } from "../../i18n/vi.js";
import type { Game } from "../../net/useGame.js";
import { useTimeLeft } from "../../ui/Countdown.js";
import { weaponPicture } from "../../ui/format.js";
import { Lineup, maskOf, portrait } from "../../ui/masks.js";
import { RoundPips } from "./TopBar.js";

const t = vi.combat;

/** Killed: who did it and with what, then either the respawn clock or the wait for the next round. */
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
  return (
    <div className="death">
      {killer && (
        <img className="death-who" src={portrait(maskOf(game.snapshot!.players, killer), killer.teamId)} alt="" />
      )}
      <div className={`death-card tc-${killer?.teamId ?? (me.teamId === "red" ? "blue" : "red")}`}>
        <h2 className="display">{out ? t.outTitle : killer ? t.killedBy(killer.nickname) : t.down}</h2>
        {kill && (
          <p className="death-gun">
            <img src={weaponPicture(kill.weaponId)} alt="" />
            <span>
              {out && killer ? `${t.killedBy(killer.nickname)} ` : ""}
              {t.killedWith(vi.weapons[kill.weaponId]!.name)}
              {kill.headshot && `, ${t.headshot.toLowerCase()}`}
            </span>
          </p>
        )}
      </div>
      {out ? (
        <p className="death-wait">{t.outHint}</p>
      ) : (
        <div className="death-clock">
          <span>{t.respawnIn}</span>
          <b className="display">{Math.ceil(left / 1000)}</b>
          <span>{t.lives(me.vitals.lives)}</span>
        </div>
      )}
    </div>
  );
}

/** The round is decided: a team-coloured slab with the score, then on to the shop. */
export function RoundOver({ game, me }: { game: Game; me: PublicPlayer }) {
  const snap = game.snapshot!;
  const left = useTimeLeft(snap.phaseEndsAt, game.clockOffset);
  const last = snap.lastRound;
  if (!last) return null;
  const how = last.winner === "draw" ? "draw" : last.winner === me.teamId ? "won" : "lost";
  const over = Math.max(snap.scores.red, snap.scores.blue) >= snap.settings.roundsToWin;
  return (
    <div className={`round-over ${last.winner === "draw" ? "is-draw" : `tc-${last.winner}`}`} role="status">
      {last.winner !== "draw" && (
        <Lineup
          players={snap.players}
          who={snap.players
            .filter((p) => p.teamId === last.winner && p.status !== "left")
            .sort((a, b) => b.vitals.kills - a.vitals.kills)}
        />
      )}
      <div className="ro-slab">
        <h2 className="display">
          {vi.round[how]} {last.round}
        </h2>
        <p>{vi.round.reason[last.reason]![how]}</p>
      </div>
      <div className="ro-score">
        {(["red", "blue"] as const).map((team) => (
          <div key={team} className={`tc-${team}`}>
            <b className="display">{snap.scores[team]}</b>
            <RoundPips won={snap.scores[team]} of={snap.settings.roundsToWin} />
          </div>
        ))}
      </div>
      <p className="ro-next">{over ? vi.round.ending : vi.round.next(Math.ceil(left / 1000))}</p>
    </div>
  );
}
