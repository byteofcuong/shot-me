import { useEffect, useState } from "react";
import { vi } from "../i18n/vi.js";
import type { Game } from "../net/useGame.js";
import { Atmosphere } from "../ui/Atmosphere.js";
import { IconCheck, IconExit } from "../ui/Icons.js";
import { Reticle } from "../ui/Logo.js";

const t = vi.match;

function useNow(intervalMs = 250): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Placeholder stages for scanning / countdown / live / ended until Phases 2–3 add the real screens. */
export function MatchStage({ game }: { game: Game }) {
  const snap = game.snapshot!;
  const now = useNow() + game.clockOffset;
  const active = snap.players.filter((p) => p.status !== "left");

  return (
    <main className={`stage stage-${snap.state}`}>
      <Atmosphere radarY="42%" />
      <button
        className="icon-btn stage-exit"
        aria-label={vi.lobby.leave}
        onClick={() => confirm(vi.lobby.confirmLeave) && void game.leaveRoom()}
      >
        <IconExit />
      </button>

      {snap.state === "scanning" && (
        <section className="stage-body rise">
          <Reticle size={84} />
          <h1 className="display stage-title">{t.scanning}</h1>
          <p className="muted stage-hint">{t.scanningHint}</p>
          <ul className="scan-list hud">
            {active.map((p) => (
              <li key={p.playerId} className={`team-${p.teamId}`}>
                <span className="team-dot" />
                <span className="grow">{p.nickname}</span>
                {p.status === "profiled" ? (
                  <span className="ok">
                    <IconCheck size={14} /> {t.profiled}
                  </span>
                ) : (
                  <span className="muted">{t.waitingScan}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {snap.state === "countdown" && (
        <section className="stage-body">
          <p className="kicker">{t.countdown}</p>
          <div key={Math.ceil(((snap.countdownEndsAt ?? now) - now) / 1000)} className="countdown display">
            {Math.max(0, Math.ceil(((snap.countdownEndsAt ?? now) - now) / 1000))}
          </div>
        </section>
      )}

      {snap.state === "live" && (
        <section className="stage-body rise">
          <p className="kicker">{t.timeLeft}</p>
          <div className="timer display">{mmss((snap.endsAt ?? now) - now)}</div>
          <h1 className="display stage-title">{t.live}</h1>
          <p className="muted stage-hint">{t.liveHint}</p>
        </section>
      )}

      {snap.state === "ended" && (
        <section className="stage-body rise">
          <h1 className="display stage-title">{t.ended}</h1>
        </section>
      )}
    </main>
  );
}
