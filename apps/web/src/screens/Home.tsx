import { NicknameSchema, ROOM_CODE_LENGTH } from "@shot-me/shared";
import { useState } from "react";
import { unlockAudio } from "../game/sfx.js";
import { vi } from "../i18n/vi.js";
import { loadNickname, saveNickname } from "../net/session.js";
import type { Game } from "../net/useGame.js";
import { CodeInput } from "../ui/CodeInput.js";
import { IconLab } from "../ui/Icons.js";
import { InstallCard } from "../ui/InstallCard.js";
import { Poster } from "../ui/Poster.js";
import { ConnectionPill } from "./ConnectionPill.js";

const t = vi.home;

export function Home({ game, initialCode, onError }: { game: Game; initialCode: string; onError: (msg: string) => void }) {
  const [nickname, setNickname] = useState(loadNickname);
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const online = game.connection === "online";

  const run = async (kind: "create" | "join") => {
    unlockAudio();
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
      <header className="home-hero">
        <div className="home-bar">
          <ConnectionPill connection={game.connection} />
          <a className="icon-btn" href="#/lab" aria-label={t.lab} title={t.lab}>
            <IconLab />
          </a>
        </div>
        <h1 className="home-title">
          <Poster />
        </h1>
        <div className="home-words">
          <p className="home-slogan display">{vi.tagline}</p>
          <p className="home-pitch">{t.pitch}</p>
        </div>
      </header>

      <section className="home-form">
        <label className="label" htmlFor="nick">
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
        <span className="label">{t.orJoin}</span>
        <div className="join-row">
          <CodeInput
            value={code}
            onChange={setCode}
            label={t.codeLabel}
            onEnter={() => code.length === ROOM_CODE_LENGTH && run("join")}
          />
          <button
            className="btn"
            disabled={!online || code.length !== ROOM_CODE_LENGTH || busy !== null}
            onClick={() => run("join")}
          >
            {busy === "join" ? "…" : t.join}
          </button>
        </div>
        <InstallCard />
        <p className="note">{vi.safety}</p>
      </section>
    </main>
  );
}
