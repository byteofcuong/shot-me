import type { Game } from "../net/useGame.js";
import { Combat } from "./combat/Combat.js";
import { Results } from "./Results.js";
import { Scanning } from "./Scanning.js";

/** Everything after the lobby: scanning → rounds of buying, live and round-over (one Combat instance) → results. */
export function MatchStage({ game, onError }: { game: Game; onError: (message: string) => void }) {
  const state = game.snapshot!.state;
  if (state === "scanning") return <Scanning game={game} onError={onError} />;
  if (state === "ended") return <Results game={game} onError={onError} />;
  return <Combat game={game} />;
}
