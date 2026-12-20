import { vi } from "../i18n/vi.js";
import { applyUpdate, usePwa } from "../pwa/pwa.js";
import { IconReload } from "./Icons.js";

/** Shown when a new service worker is waiting; the reload happens only when the player taps it. */
export function UpdateBanner() {
  const { needRefresh } = usePwa();
  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status">
      <span>{vi.pwa.updateReady}</span>
      <button className="btn small primary" onClick={applyUpdate}>
        <IconReload size={14} /> {vi.pwa.update}
      </button>
    </div>
  );
}
