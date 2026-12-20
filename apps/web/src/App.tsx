import { useEffect, useState } from "react";
import { LabPage } from "./lab/LabPage.js";
import { useGame } from "./net/useGame.js";
import { Home } from "./screens/Home.js";
import { Lobby } from "./screens/Lobby.js";
import { PrintTags } from "./screens/PrintTags.js";
import { MatchStage } from "./screens/MatchStage.js";
import { UpdateBanner } from "./ui/UpdateBanner.js";
import { useToast } from "./ui/useToast.js";
import "./screens/screens.css";

function useHashRoute(): string {
  const [route, setRoute] = useState(() => location.hash.slice(1) || "/");
  useEffect(() => {
    const onChange = () => setRoute(location.hash.slice(1) || "/");
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

/** The lab and the print page never connect to the game server, so they live outside GameApp. */
export function App() {
  const route = useHashRoute();
  if (route.startsWith("/lab")) return <LabPage />;
  if (route.startsWith("/print")) return <PrintTags />;
  return <GameApp route={route} />;
}

function GameApp({ route }: { route: string }) {
  const game = useGame();
  const { toast, show } = useToast();
  const inviteCode = route.match(/^\/room\/([A-Za-z]{4})/)?.[1]?.toUpperCase() ?? "";

  let screen;
  if (game.session && game.snapshot) {
    screen =
      game.snapshot.state === "lobby" ? (
        <Lobby game={game} onError={(m) => show(m)} onInfo={(m) => show(m, "info")} />
      ) : (
        <MatchStage game={game} onError={(m) => show(m)} />
      );
  } else {
    screen = <Home game={game} initialCode={inviteCode} onError={(m) => show(m)} />;
  }

  // A new version waits for a quiet moment: never reload a player out of a running match.
  const state = game.snapshot?.state;
  const quiet = !state || state === "lobby" || state === "ended";

  return (
    <>
      {screen}
      {quiet && <UpdateBanner />}
      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
