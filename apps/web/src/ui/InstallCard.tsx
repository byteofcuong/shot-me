import { useState } from "react";
import { vi } from "../i18n/vi.js";
import { promptInstall, usePwa } from "../pwa/pwa.js";
import { IconDownload, IconPlusSquare, IconShare } from "./Icons.js";

const t = vi.pwa;
const KEY = "shotme.install.dismissed.v1";

const dismissedBefore = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * "Add to home screen": Chrome/Edge get a real install button; iOS Safari has no prompt API, so it shows the
 * two taps instead. Hidden once installed or dismissed.
 */
export function InstallCard() {
  const pwa = usePwa();
  const [hidden, setHidden] = useState(dismissedBefore);
  if (hidden || pwa.standalone || !(pwa.canPrompt || pwa.ios)) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* fine: it shows again next visit */
    }
  };

  return (
    <aside className="install-card hud" aria-label={t.installTitle}>
      <img className="install-icon" src="/icons/icon-192.png" alt="" width={44} height={44} />
      <div className="install-body">
        <strong>{t.installTitle}</strong>
        {pwa.canPrompt ? (
          <p>{t.installText}</p>
        ) : (
          <p>
            <IosSteps />
          </p>
        )}
      </div>
      <div className="install-actions">
        {pwa.canPrompt && (
          <button className="btn primary small" onClick={() => void promptInstall()}>
            <IconDownload size={16} /> {t.install}
          </button>
        )}
        <button className="btn ghost small" onClick={dismiss}>
          {t.dismiss}
        </button>
      </div>
    </aside>
  );
}

/** "Bấm [share icon] Chia sẻ …, rồi chọn [+] Thêm vào MH chính." with the real Safari glyphs inline. */
function IosSteps() {
  const [before, middle, after] = t.iosSteps.split(/\{share\}|\{add\}/);
  return (
    <>
      {before}
      <b className="ios-key">
        <IconShare size={14} /> {t.iosShare}
      </b>
      {middle}
      <b className="ios-key">
        <IconPlusSquare size={14} /> {t.iosAdd}
      </b>
      {after}
    </>
  );
}
