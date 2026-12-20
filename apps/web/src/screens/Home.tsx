import { NicknameSchema, ROOM_CODE_LENGTH } from "@shot-me/shared";
import { useState } from "react";
import { vi } from "../i18n/vi.js";
import type { Game } from "../net/useGame.js";
import { loadNickname, saveNickname } from "../net/session.js";
import { Atmosphere } from "../ui/Atmosphere.js";
import { CodeInput } from "../ui/CodeInput.js";
import { IconLab } from "../ui/Icons.js";
import { InstallCard } from "../ui/InstallCard.js";
import { Reticle, Wordmark } from "../ui/Logo.js";
import { ConnectionPill } from "./ConnectionPill.js";

const t = vi.home;

export function Home({ game, initialCode, onError }: { game: Game; initialCode: string; onError: (msg: string) => void }) {
  const [nickname, setNickname] = useState(loadNickname);
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const online = game.connection === "online";

  const run = async (kind: "create" | "join") => {
    const parsed = NicknameSchema.safeParse(nickname);
    if (!parsed.success) return onError(t.needNickname);
    saveNickname(parsed.data);
    setBusy(kind);
    const err = kind === "create" ? await game.createRoom(parsed.data) : await game.joinRoom(code, parsed.data);
    setBusy(null);
    if (err) onError(vi.errors[err] ?? err);
  };

  return (
    <main className="home">
      <Atmosphere radarY="24%" />
      <div className="home-top rise">
        <ConnectionPill connection={game.connection} />
        <a className="icon-btn" href="#/lab" aria-label={t.lab} title={t.lab}>
          <IconLab />
        </a>
      </div>

      <header className="home-hero">
        <div className="rise" style={{ ["--i" as string]: 1 }}>
          <Reticle size={100} className="spin-in" />
        </div>
        <div className="rise" style={{ ["--i" as string]: 2 }}>
          <Wordmark />
        </div>
        <p className="kicker rise" style={{ ["--i" as string]: 3 }}>
          {t.kicker}
        </p>
      </header>

      <section className="hud home-card rise" style={{ ["--i" as string]: 4 }}>
        <label className="kicker field-label" htmlFor="nick">
          {t.nickname}
        </label>
        <input
          id="nick"
          className="field"
          value={nickname}
          maxLength={16}
          placeholder={t.nicknamePlaceholder}
          autoComplete="nickname"
          onChange={(e) => setNickname(e.target.value)}
        />
        <button className="btn primary big" disabled={!online || busy !== null} onClick={() => run("create")}>
          {busy === "create" ? "…" : t.create}
        </button>

        <div className="divider">
          <span className="kicker">{t.orJoin}</span>
        </div>

        <div className="join-row">
          <CodeInput value={code} onChange={setCode} label={t.codeLabel} onEnter={() => code.length === ROOM_CODE_LENGTH && run("join")} />
          <button className="btn" disabled={!online || code.length !== ROOM_CODE_LENGTH || busy !== null} onClick={() => run("join")}>
            {busy === "join" ? "…" : t.join}
          </button>
        </div>
      </section>

      <footer className="home-foot rise" style={{ ["--i" as string]: 5 }}>
        <ul className="facts">
          {t.facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p className="note">{vi.safety}</p>
        <InstallCard />
      </footer>
    </main>
  );
}
