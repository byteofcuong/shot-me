import { MASKS, NicknameSchema, ROOM_CODE_LENGTH, type Mask } from "@shot-me/shared";
import { useState } from "react";
import { sfx, unlockAudio } from "../game/sfx.js";
import { vi } from "../i18n/vi.js";
import { loadMask, loadNickname, saveMask, saveNickname } from "../net/session.js";
import type { Game } from "../net/useGame.js";
import { CodeInput } from "../ui/CodeInput.js";
import { HeroStage } from "../ui/HeroStage.js";
import { IconClose } from "../ui/Icons.js";
import { InstallCard } from "../ui/InstallCard.js";
import { facePicture } from "../ui/masks.js";
import { Wordmark } from "../ui/Wordmark.js";

const t = vi.home;

/** Pick a helmet, say your name, go. Everything needed fits on the first screen. */
export function Home({ game, initialCode, onError }: { game: Game; initialCode: string; onError: (msg: string) => void }) {
  const [nickname, setNickname] = useState(loadNickname);
  const [mask, setMask] = useState<Mask>(loadMask);
  const [code, setCode] = useState(initialCode);
  const [joining, setJoining] = useState(initialCode !== "");
  const [busy, setBusy] = useState(false);
  const online = game.connection === "online";
  const waiting = online ? null : vi.connection[game.connection];

  const pick = (m: Mask) => {
    unlockAudio();
    sfx.tap();
    setMask(m);
    saveMask(m);
  };

  const run = async (enter: (name: string) => Promise<string | null>) => {
    unlockAudio();
    const parsed = NicknameSchema.safeParse(nickname);
    if (!parsed.success) return onError(t.needNickname);
    saveNickname(parsed.data);
    setBusy(true);
    const err = await enter(parsed.data);
    setBusy(false);
    if (err) onError(vi.errors[err] ?? err);
  };
  const create = () => run((name) => game.createRoom(name, mask));
  const join = () => run((name) => game.joinRoom(code, name, mask));
  const canJoin = online && !busy && code.length === ROOM_CODE_LENGTH;

  return (
    <main className="home">
      <section className="home-first">
        <h1 aria-label={vi.appName}>
          <Wordmark />
        </h1>
        <HeroStage mask={mask} />
        <div className="picks" role="radiogroup" aria-label={t.pickMask}>
          {MASKS.map((m) => (
            <button key={m} role="radio" aria-checked={m === mask} aria-label={vi.masks[m]} onClick={() => pick(m)}>
              <img src={facePicture(m, "red")} alt="" />
            </button>
          ))}
        </div>
        <input
          id="nick"
          className="home-name"
          value={nickname}
          maxLength={16}
          aria-label={t.nickname}
          placeholder={t.nickname}
          autoComplete="nickname"
          onChange={(e) => setNickname(e.target.value)}
        />
        {joining ? (
          <div className="home-bar is-joining">
            <button className="bar-close" aria-label={t.cancelJoin} onClick={() => setJoining(false)}>
              <IconClose />
            </button>
            <CodeInput
              value={code}
              onChange={setCode}
              label={t.codeLabel}
              autoFocus={code === ""}
              onEnter={() => canJoin && void join()}
            />
            <button className="bar-join" disabled={!canJoin} onClick={() => void join()}>
              {t.join}
            </button>
          </div>
        ) : (
          <div className="home-bar">
            <button className="bar-create" disabled={!online || busy} onClick={() => void create()}>
              {waiting ? <small role="status">{waiting}</small> : t.create}
            </button>
            <button className="bar-join" onClick={() => setJoining(true)}>
              {t.enterCode}
            </button>
          </div>
        )}
      </section>

      <section className="home-more">
        {game.connection === "waking" && <p>{vi.connection.wakingHint}</p>}
        <InstallCard />
        <p className="home-pitch">{t.pitch}</p>
        <p>{vi.safety}</p>
        <a className="link" href="#/lab">
          {t.lab}
        </a>
      </section>
    </main>
  );
}
