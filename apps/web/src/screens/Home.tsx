import { MASKS, NicknameSchema, ROOM_CODE_LENGTH, type Mask } from "@shot-me/shared";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { sfx, unlockAudio, warmAudio } from "../game/sfx.js";
import { vi } from "../i18n/vi.js";
import { loadMask, loadNickname, saveMask, saveNickname } from "../net/session.js";
import type { Game } from "../net/useGame.js";
import { CodeInput } from "../ui/CodeInput.js";
import { IconClose, IconSwap } from "../ui/Icons.js";
import { InstallCard } from "../ui/InstallCard.js";
import { iris } from "../ui/iris.js";
import { homeLayer, portrait } from "../ui/masks.js";
import { calm, EASE, play } from "../ui/motion.js";
import { Swap } from "../ui/Roll.js";

const t = vi.home;
const LAYERS = [homeLayer("body"), homeLayer("gun"), ...MASKS.map(homeLayer)];
/** Show the page after this long even if a picture is still on its way. */
const PATIENCE_MS = 2500;
/** Once everything has come in and stands still. */
const SETTLED_MS = 1500;
const SWIPE_PX = 44;

/** The player aims at you; the muzzle is the O of the name. Swipe for another helmet, tap to fly into the barrel. */
export function Home({ game, initialCode, onError }: { game: Game; initialCode: string; onError: (msg: string) => void }) {
  const [nickname, setNickname] = useState(loadNickname);
  const [mask, setMask] = useState<Mask>(loadMask);
  const [code, setCode] = useState(initialCode);
  const [joining, setJoining] = useState(initialCode !== "");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const muzzle = useRef<HTMLElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const heads = useRef(new Map<Mask, HTMLImageElement>());
  const drag = useRef<{ x: number; id: number } | null>(null);
  const online = game.connection === "online";
  const waiting = online ? null : vi.connection[game.connection];

  useEffect(() => {
    const show = () => setReady(true);
    const timer = window.setTimeout(show, PATIENCE_MS);
    const decoded = LAYERS.map((src) => {
      const im = new Image();
      im.src = src;
      return im.decode();
    });
    void Promise.allSettled(decoded).then(() => {
      show();
      // The lobby is one tap away: have everybody ready.
      for (const m of MASKS) for (const team of ["red", "blue"] as const) new Image().src = portrait(m, team);
    });
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(warmAudio, SETTLED_MS);
    return () => window.clearTimeout(id);
  }, [ready]);

  /** Next (1) or previous (-1) helmet; the old one leaves from where the finger let go of it. */
  const turn = (step: 1 | -1, from = 0) => {
    const next = MASKS[(MASKS.indexOf(mask) + step + MASKS.length) % MASKS.length]!;
    unlockAudio();
    sfx.tap();
    const visible = { visibility: "visible" };
    play(
      heads.current.get(mask)!,
      [
        { ...visible, transform: `translateX(${from}px) rotate(${from / 30}deg)` },
        { ...visible, transform: `translate(${-step * 115}%, -12%) rotate(${-step * 34}deg)` },
      ],
      360,
      { easing: "cubic-bezier(0.4, 0, 0.8, 0.6)" },
    );
    play(
      heads.current.get(next)!,
      [
        { visibility: "hidden", transform: `translate(${step * 115}%, -12%) rotate(${step * 34}deg)` },
        { ...visible, transform: `translate(${step * 114}%, -12%) rotate(${step * 34}deg)`, offset: 0.01 },
        { ...visible, transform: "none" },
      ],
      620,
      { delay: 90, easing: EASE.back },
    );
    play(front.current, [{ transform: "none" }, { transform: "scale(1.07)", offset: 0.3 }, { transform: "none" }], 620, {
      delay: 190,
    });
    setMask(next);
    saveMask(next);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    const dx = e.clientX - drag.current.x;
    heads.current.get(mask)!.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
  };
  const onUp = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    const dx = e.type === "pointercancel" ? 0 : e.clientX - drag.current.x;
    drag.current = null;
    const head = heads.current.get(mask)!;
    head.style.transform = "";
    if (Math.abs(dx) >= SWIPE_PX) turn(dx < 0 ? 1 : -1, dx);
    else if (dx) play(head, [{ transform: `translateX(${dx}px) rotate(${dx / 30}deg)` }, { transform: "none" }], 380, { easing: EASE.back });
  };

  const run = async (enter: (name: string) => Promise<string | null>) => {
    unlockAudio();
    const parsed = NicknameSchema.safeParse(nickname);
    if (!parsed.success) return onError(t.needNickname);
    saveNickname(parsed.data);
    setBusy(true);
    const o = muzzle.current!.getBoundingClientRect();
    const box = page.current!.getBoundingClientRect();
    const spot = { x: o.x + o.width / 2, y: o.y + o.height / 2, r: o.width / 2 };
    page.current!.style.transformOrigin = `${spot.x - box.x}px ${spot.y - box.y}px`;
    void iris.close(spot, (scale) => {
      if (page.current && !calm()) page.current.style.transform = scale === 1 ? "" : `scale(${scale})`;
    });
    const err = await enter(parsed.data);
    if (!err) return; // the lobby takes over
    await iris.back();
    setBusy(false);
    onError(vi.errors[err] ?? err);
  };
  const create = () => run((name) => game.createRoom(name, mask));
  const join = () => run((name) => game.joinRoom(code, name, mask));
  const canJoin = online && !busy && code.length === ROOM_CODE_LENGTH;

  return (
    <main className={`home ${ready ? "is-in" : ""}`}>
      <section className="home-first">
        <div className="home-page" ref={page}>
          <div className="home-back">
            <img className="home-body" src={homeLayer("body")} alt="" />
            {MASKS.map((m) => (
              <img
                key={m}
                ref={(el) => {
                  if (el) heads.current.set(m, el);
                }}
                className={`home-head ${m === mask ? "on" : ""}`}
                src={homeLayer(m)}
                alt=""
              />
            ))}
          </div>
          <div className="home-front" ref={front}>
            <div className="home-gun">
              <img className="home-layer" src={homeLayer("gun")} alt="" />
              <i ref={muzzle} className="home-muzzle" />
            </div>
            <h1 aria-label={vi.appName}>
              {["S", "H", "T", "M", "E"].map((c) => (
                <span key={c} className={`letter-${c}`} aria-hidden>
                  {c}
                </span>
              ))}
            </h1>
          </div>
        </div>
        <div className="home-swipe" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        <div className="home-id">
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
          <button className="home-mask" aria-label={t.nextMask(vi.masks[mask])} onClick={() => turn(1)}>
            <Swap text={vi.masks[mask]} />
            <IconSwap size={18} />
          </button>
        </div>
        <div className={`home-bar ${joining ? "is-joining" : ""}`}>
          <button className="bar-create" disabled={!online || busy} inert={joining} onClick={() => void create()}>
            {waiting ? <small role="status">{waiting}</small> : t.create}
          </button>
          <div className="bar-panel">
            <button className="bar-enter" inert={joining} onClick={() => setJoining(true)}>
              {t.enterCode}
            </button>
            <div className="bar-form" inert={!joining}>
              <button className="bar-close" aria-label={t.cancelJoin} onClick={() => setJoining(false)}>
                <IconClose />
              </button>
              {joining && (
                <CodeInput
                  value={code}
                  onChange={setCode}
                  label={t.codeLabel}
                  autoFocus={code === ""}
                  onEnter={() => canJoin && void join()}
                />
              )}
              <button className="bar-join" disabled={!canJoin} onClick={() => void join()}>
                {t.join}
              </button>
            </div>
          </div>
        </div>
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
