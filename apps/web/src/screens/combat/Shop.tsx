import {
  COUNTDOWN_SEC,
  GEAR,
  MAX_MEDKITS,
  SHOP_ITEM_IDS,
  WEAPONS,
  isGear,
  priceOf,
  sustainedRateMs,
  type Loadout,
  type PublicPlayer,
  type ShopItemId,
  type WeaponId,
} from "@shot-me/shared";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { sfx } from "../../game/sfx.js";
import { vi } from "../../i18n/vi.js";
import type { Game } from "../../net/useGame.js";
import { useTimeLeft } from "../../ui/Countdown.js";
import { money, weaponPicture } from "../../ui/format.js";
import { GearPicture } from "../../ui/GearPicture.js";
import { IconCheck } from "../../ui/Icons.js";
import { calm, EASE, play } from "../../ui/motion.js";
import { Roll, Swap } from "../../ui/Roll.js";

const t = vi.shop;

/** Bars relative to the best gun, so they compare at a glance. */
function gunStats(w: WeaponId): Record<keyof typeof t.stats, number> {
  const s = WEAPONS[w];
  return {
    damage: Math.sqrt(s.damage / 155),
    rate: Math.min(1, Math.sqrt(75 / sustainedRateMs(s))),
    range: s.maxRangeM / 45,
    control: 1 - Math.min(0.9, s.recoil / 6.6),
  };
}

type Verdict = "buy" | "owned" | "full" | "short";
function verdict(id: ShopItemId, l: Loadout): Verdict {
  if (isGear(id)) {
    if (id === "medkit" && l.medkits >= MAX_MEDKITS) return "full";
    if (id === "helmet" && l.armor.helmet) return "owned";
    const vest = GEAR[id].vest;
    if (vest !== undefined && l.armor.vest >= vest) return "owned";
  } else if (l.primary === id || l.sidearm === id) return "owned";
  return l.money >= priceOf(id) ? "buy" : "short";
}

const ITEMS: readonly ShopItemId[] = [...SHOP_ITEM_IDS.filter((id) => !isGear(id)), ...SHOP_ITEM_IDS.filter(isGear)];
const FIRST_GEAR = ITEMS.findIndex(isGear);
const nameOf = (id: ShopItemId): string => (isGear(id) ? vi.gear[id] : vi.weapons[id])!.name;

/** Height of a row, and of the chosen one. The rack is laid out by hand so that choosing only moves things. */
const ROW = 110;
const OPEN = 268;

/** Your team's colour, wall to wall, with the guns on it. A white plate slides to the one you choose. */
export function Shop({
  game,
  me,
  loadout,
  aiReady,
}: {
  game: Game;
  me: PublicPlayer;
  loadout: Loadout;
  aiReady: boolean;
}) {
  const snap = game.snapshot!;
  const [selected, setSelected] = useState<ShopItemId>(() => {
    if (loadout.primary && loadout.primary !== "pistol") return loadout.primary;
    // The best thing this money buys, so the first screen already makes a suggestion.
    const guns = ITEMS.filter((id) => !isGear(id) && loadout.money >= priceOf(id));
    return guns[guns.length - 1] ?? "vest-light";
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [atGear, setAtGear] = useState(false);
  const left = useTimeLeft(snap.phaseEndsAt, game.clockOffset, 100);
  const seconds = Math.ceil(left / 1000);
  const closing = seconds <= COUNTDOWN_SEC;

  const beeped = useRef(0);
  useEffect(() => {
    if (!closing || seconds <= 0 || beeped.current === seconds) return;
    beeped.current = seconds;
    sfx.beep();
  }, [closing, seconds]);

  const rack = useRef<HTMLDivElement>(null);
  const at = ITEMS.indexOf(selected);
  /** Scroll position that puts row `i` in the middle. */
  const middle = (i: number) => i * ROW - (rack.current!.clientHeight - OPEN) / 2;
  const settled = useRef(false);
  useLayoutEffect(() => {
    rack.current!.scrollTo({ top: middle(at), behavior: settled.current && !calm() ? "smooth" : "instant" });
    settled.current = true;
  }, [at]);
  /** First row on the screen when the shop opens: the rows come in from there. */
  const first = useRef(Math.max(0, at - 2)).current;

  const pick = (id: ShopItemId) => {
    if (id === selected) return;
    sfx.tap();
    setError("");
    setSelected(id);
  };
  const buy = async (id: ShopItemId) => {
    setBusy(true);
    const err = await game.buyItem(id);
    setBusy(false);
    if (err) {
      sfx.denied();
      setError(vi.errors[err] ?? err);
      return;
    }
    sfx.buy();
    // Off the rack and into your hands; another one takes its place.
    play(
      rack.current!.querySelector(".rack-row.on .rack-pic"),
      [
        { transform: "none", easing: EASE.in },
        { transform: "translateX(110%)", offset: 0.4 },
        { transform: "translateX(-110%)", offset: 0.41, easing: EASE.out },
        { transform: "none" },
      ],
      820,
    );
  };

  const state = verdict(selected, loadout);
  const active = snap.players.filter((p) => p.status !== "left" && p.connected);
  const readyCount = active.filter((p) => p.ready).length;
  const label =
    error ||
    (state === "buy"
      ? t.buy(nameOf(selected))
      : state === "short"
        ? t.short(money(priceOf(selected) - loadout.money))
        : state === "full"
          ? t.full
          : t.owned);

  const row = (id: ShopItemId, i: number) => {
    const v = verdict(id, loadout);
    const on = i === at;
    const name = nameOf(id);
    // The name as large as fits beside the price, up to 56 px.
    const size = Math.min(56, 212 / (name.length * 0.58));
    return (
      <li key={id} style={{ transform: `translateY(${i * ROW + (i > at ? OPEN - ROW : 0)}px)` }}>
        <button
          className={`rack-row ${on ? "on" : ""} is-${v}`}
          aria-pressed={on}
          data-item={id}
          style={{ height: on ? OPEN : ROW, "--wait": `${Math.min(8, Math.max(0, i - first)) * 45}ms` } as CSSProperties}
          onClick={() => pick(id)}
        >
          <span className="rack-place">
            <span className="rack-pic">
              {isGear(id) ? <GearPicture id={id} /> : <img src={weaponPicture(id)} alt="" />}
            </span>
          </span>
          <span className="rack-name display" style={{ fontSize: size, "--small": 25 / size } as CSSProperties}>
            {name}
          </span>
          <span className="rack-price display">
            {v === "owned" || v === "full" ? <IconCheck size={26} /> : money(priceOf(id))}
            {id === "medkit" && loadout.medkits > 0 && ` ${loadout.medkits}/${MAX_MEDKITS}`}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className={`shop ${closing ? "is-closing" : ""} ${left < 280 ? "is-leaving" : ""}`}>
      <header className="shop-top">
        <b className="shop-money display" aria-label={t.money}>
          <Roll value={money(loadout.money)} />
        </b>
        <button
          className="bare-btn"
          onClick={() => rack.current!.scrollTo({ top: middle(atGear ? 0 : FIRST_GEAR + 1), behavior: calm() ? "instant" : "smooth" })}
        >
          <Swap text={atGear ? t.toGuns : t.toGear} />
        </button>
        <b className="shop-clock display" role="timer">
          <Roll value={seconds} />
        </b>
      </header>

      <div
        className="rack"
        ref={rack}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAtGear(el.scrollTop + el.clientHeight * 0.6 > FIRST_GEAR * ROW + OPEN - ROW);
        }}
      >
        <ul style={{ height: ITEMS.length * ROW + OPEN - ROW }}>
          <li className="rack-plate" aria-hidden style={{ height: OPEN, transform: `translateY(${at * ROW}px)` }} />
          {ITEMS.map(row)}
          <li key={selected} className="rack-info" style={{ transform: `translateY(${at * ROW}px)` }}>
            {isGear(selected) ? (
              <p>{vi.gear[selected]!.note}</p>
            ) : (
              <dl>
                {Object.entries(gunStats(selected)).map(([k, v]) => (
                  <div key={k}>
                    <dt>{t.stats[k as keyof typeof t.stats]}</dt>
                    <dd style={{ "--v": v } as CSSProperties} />
                  </div>
                ))}
              </dl>
            )}
          </li>
        </ul>
      </div>

      <footer className="shop-foot">
        <button className="shop-buy" disabled={busy || state !== "buy"} onClick={() => void buy(selected)}>
          <Swap text={label} />
        </button>
        <button className="shop-done" disabled={me.ready || closing} onClick={() => void game.setReady(true)}>
          <Swap text={me.ready ? t.readyCount(readyCount, active.length) : t.ready} />
          {!aiReady && <small>{t.aiLoading}</small>}
        </button>
      </footer>
    </div>
  );
}
