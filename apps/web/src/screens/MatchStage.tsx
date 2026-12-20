import { useEffect, useState } from "react";
import { vi } from "../i18n/vi.js";
import type { Game } from "../net/useGame.js";
import { Atmosphere } from "../ui/Atmosphere.js";
import { IconExit } from "../ui/Icons.js";
import { Scanning } from "./Scanning.js";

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

/** Countdown, live and ended stages (scanning has its own screen). */
export function MatchStage({ game, onError }: { game: Game; onError: (message: string) => void }) {
  const snap = game.snapshot!;
  if (snap.state === "scanning") return <Scanning game={game} onError={onError} />;
  return <Stage game={game} />;
}

/** Placeholder stages for countdown / live / ended until Phase 3 adds the real screens. */
function Stage({ game }: { game: Game }) {
  const snap = game.snapshot!;
  const now = useNow() + game.clockOffset;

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
