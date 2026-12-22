import type { PublicPlayer, TeamId } from "@shot-me/shared";
import { useEffect, useState } from "react";
import { sfx } from "../game/sfx.js";
import { vi } from "../i18n/vi.js";
import type { Game } from "../net/useGame.js";
import { IconCrown } from "../ui/Icons.js";
import { Face, Lineup } from "../ui/masks.js";
import "./results.css";

const t = vi.results;
const TEAMS: readonly TeamId[] = ["red", "blue"];

const byScore = (a: PublicPlayer, b: PublicPlayer) =>
  b.vitals.kills - a.vitals.kills ||
  b.vitals.damage - a.vitals.damage ||
  a.vitals.deaths - b.vitals.deaths ||
  a.nickname.localeCompare(b.nickname);

/** End of match: who won, the rounds, and what each player did. The host opens the next match. */
export function Results({ game, onError }: { game: Game; onError: (message: string) => void }) {
  const snap = game.snapshot!;
  const meId = game.session!.playerId;
  const me = snap.players.find((p) => p.playerId === meId);
  const winner = snap.winner;
  const decided = winner !== "draw" && winner !== null;
  const mine = me && decided ? (winner === me.teamId ? "win" : "lose") : "draw";
  const mvp = [...snap.players].sort(byScore)[0];
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mine === "win") sfx.roundWon();
  }, [mine]);

  const again = async () => {
    setBusy(true);
    const err = await game.returnToLobby();
    setBusy(false);
    if (err) onError(vi.errors[err] ?? err);
  };

  return (
    <main className={`results ${decided ? `tc-${winner}` : "is-draw"}`}>
      <header className="results-head">
        <h1 className="display">
          <span>{mine === "win" ? t.youWin : mine === "lose" ? t.youLose : t.draw}</span>
        </h1>
        {decided && <p>{t.wins(vi.lobby.teams[winner]!)}</p>}
        <div className="results-score display" aria-label={`${snap.scores.red} – ${snap.scores.blue}`}>
          {TEAMS.map((team) => (
            <b key={team} className={team === winner ? "won" : ""}>
              {snap.scores[team]}
            </b>
          ))}
        </div>
        {decided && <Lineup who={snap.players.filter((p) => p.teamId === winner).sort(byScore)} />}
      </header>

      <section className="results-tables">
        {TEAMS.map((team) => (
          <table key={team} className={`tc-${team}`}>
            <thead>
              <tr>
                <th scope="col">{vi.lobby.teams[team]}</th>
                <th scope="col">{t.kills}</th>
                <th scope="col">{t.deaths}</th>
                <th scope="col">{t.assists}</th>
                <th scope="col">{t.damage}</th>
              </tr>
            </thead>
            <tbody>
              {snap.players
                .filter((p) => p.teamId === team)
                .sort(byScore)
                .map((p) => (
                  <tr key={p.playerId} className={p.playerId === meId ? "me" : ""}>
                    <th scope="row">
                      <div className="who">
                        <Face p={p} />
                        <div>
                          <span>{p.nickname}</span>
                          {p.playerId === mvp?.playerId && p.vitals.kills > 0 && (
                            <em>
                              <IconCrown size={14} /> {t.mvp}
                            </em>
                          )}
                        </div>
                      </div>
                    </th>
                    <td className="display">{p.vitals.kills}</td>
                    <td>{p.vitals.deaths}</td>
                    <td>{p.vitals.assists}</td>
                    <td>{p.vitals.damage}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        ))}
      </section>

      <footer className="results-actions">
        {me?.isHost ? (
          <button className="btn primary big" disabled={busy} onClick={() => void again()}>
            {t.newMatch}
          </button>
        ) : (
          <p className="label">{t.waitHost}</p>
        )}
        <button className="btn quiet" onClick={() => confirm(vi.lobby.confirmLeave) && void game.leaveRoom()}>
          {t.leave}
        </button>
      </footer>
    </main>
  );
}
