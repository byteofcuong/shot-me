import type { PublicPlayer, TeamId } from "@shot-me/shared";
import { useEffect, useState } from "react";
import { sfx } from "../game/feedback.js";
import { vi } from "../i18n/vi.js";
import type { Game } from "../net/useGame.js";
import { Atmosphere } from "../ui/Atmosphere.js";
import { IconCrown, IconExit } from "../ui/Icons.js";
import { initials } from "../ui/initials.js";
import "./results.css";

const t = vi.results;
const TEAMS: readonly TeamId[] = ["red", "blue"];

const byScore = (a: PublicPlayer, b: PublicPlayer) =>
  b.vitals.kills - a.vitals.kills ||
  a.vitals.deaths - b.vitals.deaths ||
  a.nickname.localeCompare(b.nickname);

/** End of match: winner, team scores and each player's kills/deaths. The host opens the next round. */
export function Results({ game, onError }: { game: Game; onError: (message: string) => void }) {
  const snap = game.snapshot!;
  const meId = game.session!.playerId;
  const me = snap.players.find((p) => p.playerId === meId);
  const winner = snap.winner;
  const mine = me && winner !== "draw" && winner !== null ? (winner === me.teamId ? "win" : "lose") : "draw";
  const mvp = [...snap.players].sort(byScore)[0];
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mine === "win") sfx.kill();
  }, [mine]);

  const again = async () => {
    setBusy(true);
    const err = await game.returnToLobby();
    setBusy(false);
    if (err) onError(vi.errors[err] ?? err);
  };

  const title =
    winner === "draw" || winner === null
      ? t.draw
      : mine === "win"
        ? t.youWin
        : mine === "lose"
          ? t.youLose
          : t.wins(vi.lobby.teams[winner]!);

  return (
    <main className={`results result-${mine} ${winner && winner !== "draw" ? `tc-${winner}` : ""}`}>
      <Atmosphere radarY="18%" />
      <header className="results-head rise">
        <p className="kicker">{t.kicker}</p>
        <h1 className="display results-title" data-text={title}>
          {title}
        </h1>
        {winner && winner !== "draw" && <p className="results-sub">{t.wins(vi.lobby.teams[winner]!)}</p>}
      </header>

      <section className="results-score rise" style={{ animationDelay: "80ms" }}>
        {TEAMS.map((team, i) => (
          <div
            key={team}
            className={`rs-team tc-${team} ${winner === team ? "won" : ""}`}
            style={{ order: i * 2 }}
          >
            <span className="rs-name">{vi.lobby.teams[team]}</span>
            <b className="display">{snap.scores[team]}</b>
          </div>
        ))}
        <span className="rs-vs display" style={{ order: 1 }}>
          {vi.lobby.vs}
        </span>
      </section>

      <section className="results-teams rise" style={{ animationDelay: "160ms" }}>
        {TEAMS.map((team) => (
          <div key={team} className={`rt hud tc-${team}`}>
            <div className="rt-head">
              <span className="team-dot" />
              {vi.lobby.teams[team]}
              <span className="rt-cols">
                <span>{t.kills}</span>
                <span>{t.deaths}</span>
              </span>
            </div>
            <ol>
              {snap.players
                .filter((p) => p.teamId === team)
                .sort(byScore)
                .map((p) => (
                  <li key={p.playerId} className={p.playerId === meId ? "me" : ""}>
                    <span className="rt-avatar">{initials(p.nickname)}</span>
                    <span className="rt-nick">
                      {p.nickname}
                      {p.playerId === mvp?.playerId && p.vitals.kills > 0 && (
                        <span className="mvp">
                          <IconCrown size={11} />
                          {t.mvp}
                        </span>
                      )}
                    </span>
                    <b className="display">{p.vitals.kills}</b>
                    <span className="display dim">{p.vitals.deaths}</span>
                  </li>
                ))}
            </ol>
          </div>
        ))}
      </section>

      <footer className="results-actions">
        <button className="btn ghost" onClick={() => confirm(vi.lobby.confirmLeave) && void game.leaveRoom()}>
          <IconExit size={18} />
          {t.leave}
        </button>
        {me?.isHost ? (
          <button className="btn primary big" disabled={busy} onClick={() => void again()}>
            {t.newMatch}
          </button>
        ) : (
          <p className="muted results-wait">{t.waitHost}</p>
        )}
      </footer>
    </main>
  );
}
