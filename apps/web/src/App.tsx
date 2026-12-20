import { useEffect, useState } from "react";
import { vi } from "./i18n/vi.js";
import { LabPage } from "./lab/LabPage.js";

function useHashRoute(): string {
  const [route, setRoute] = useState(() => location.hash.slice(1) || "/");
  useEffect(() => {
    const onChange = () => setRoute(location.hash.slice(1) || "/");
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export function App() {
  const route = useHashRoute();
  if (route.startsWith("/lab")) return <LabPage />;
  return (
    <main className="screen home">
      <h1>{vi.appName}</h1>
      <p className="muted">{vi.tagline}</p>
      <a className="btn primary" href="#/lab">
        {vi.home.lab}
        <small>{vi.home.labHint}</small>
      </a>
      <button className="btn" disabled>
        {vi.home.play}
      </button>
      <p className="note">{vi.safety}</p>
      <p className="note">{vi.privacy}</p>
    </main>
  );
}
