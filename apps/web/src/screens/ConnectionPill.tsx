import { vi } from "../i18n/vi.js";
import type { Connection } from "../net/useGame.js";

export function ConnectionPill({ connection }: { connection: Connection }) {
  if (connection === "online")
    return (
      <span className="net-pill">
        <span className="dot" />
        {vi.connection.online}
      </span>
    );
  return (
    <span className="net-pill" title={connection === "waking" ? vi.connection.wakingHint : undefined}>
      <span className="dot warn" />
      {vi.connection[connection]}
    </span>
  );
}
