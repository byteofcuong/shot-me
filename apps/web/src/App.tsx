import { useEffect, useRef, useState } from "react";
import { LabPage } from "./lab/LabPage.js";
import { vi } from "./i18n/vi.js";
import { useGame, type Game } from "./net/useGame.js";
import { Home } from "./screens/Home.js";
import { Lobby } from "./screens/Lobby.js";
import { PrintTags } from "./screens/PrintTags.js";
import { MatchStage } from "./screens/MatchStage.js";
import { iris } from "./ui/iris.js";
import { allowAutoUpdate } from "./pwa/pwa.js";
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

type Screen = "home" | "lobby" | "scanning" | "combat" | "results";

function screenOf({ session, snapshot }: Game): Screen {
  if (!session || !snapshot) return "home";
  if (snapshot.state === "lobby" || snapshot.state === "scanning") return snapshot.state;
  return snapshot.state === "ended" ? "results" : "combat";
}

/**
 * Which screen to show. It changes only in the dark of the iris; until then the old screen goes on with the last game
 * state that belonged to it.
 */
function useScreen(game: Game): { screen: Screen; seen: Game } {
  const want = screenOf(game);
  const [screen, setScreen] = useState(want);
  const seen = useRef(game);
  if (want === screen) seen.current = game;
  const moving = useRef(false);
  useEffect(() => {
    if (want === screen) {
      if (!moving.current) return;
      moving.current = false;
      // The lobby comes in as two halves over the black that is already there.
      if (screen === "lobby") iris.clear();
      else void iris.open();
      return;
    }
    moving.current = true;
    let current = true;
    void iris.close().then(() => current && setScreen(want));
    return () => {
      current = false;
    };
  }, [want, screen]);
  return { screen, seen: seen.current };
}

function GameApp({ route }: { route: string }) {
  const game = useGame();
  const { toast, show } = useToast();
  const { screen, seen } = useScreen(game);
  const curtain = useRef<HTMLCanvasElement>(null);
  const inviteCode = route.match(/^\/room\/([A-Za-z]{4})/)?.[1]?.toUpperCase() ?? "";
  useEffect(() => iris.attach(curtain.current!), []);

  const onError = (m: string) => show(m);
  // A new version waits for a quiet moment: never reload a player out of a running match.
  const quiet = screen === "home" || screen === "lobby" || screen === "results";
  // On the home screen it is taken without asking, unless the player has started typing (pwa/pwa).
  const calm = useRef({ home: false, quiet: false });
  calm.current = { home: screen === "home", quiet };
  useEffect(
    () =>
      allowAutoUpdate(
        () => calm.current.home,
        () => calm.current.quiet,
      ),
    [],
  );

  return (
    <>
      {screen === "home" ? (
        <Home game={seen} initialCode={inviteCode} onError={onError} />
      ) : screen === "lobby" ? (
        <Lobby game={seen} onError={onError} onInfo={(m) => show(m, "info")} />
      ) : (
        <MatchStage game={seen} onError={onError} />
      )}
      {quiet && <UpdateBanner />}
      <canvas ref={curtain} className="iris" hidden aria-hidden />
      <p className="iris-wait">{vi.connection.entering}</p>
      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
