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
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { sfx } from "../../game/sfx.js";
import { vi } from "../../i18n/vi.js";
import type { Game } from "../../net/useGame.js";
import { useTimeLeft } from "../../ui/Countdown.js";
import { money, weaponPicture } from "../../ui/format.js";
import { GearPicture } from "../../ui/GearPicture.js";
import { IconCheck } from "../../ui/Icons.js";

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

export function Shop({
  game,
  me,
  loadout,
  aiReady,
  live3d,
  onShow,
}: {
  game: Game;
  me: PublicPlayer;
  loadout: Loadout;
  aiReady: boolean;
  /** The 3D gun view works: it draws the chosen gun over the slab. */
  live3d: boolean;
  onShow(id: WeaponId | null): void;
}) {
  const snap = game.snapshot!;
  const [selected, setSelected] = useState<ShopItemId | "pistol">(() => {
    if (loadout.primary) return loadout.primary;
    // The best thing this money buys, so the first screen already makes a suggestion.
    const guns = SHOP_ITEM_IDS.filter((id) => !isGear(id) && loadout.money >= priceOf(id));
    return guns[guns.length - 1] ?? "vest-light";
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const left = useTimeLeft(snap.phaseEndsAt, game.clockOffset, 100);
  const seconds = Math.ceil(left / 1000);
  const closing = seconds <= COUNTDOWN_SEC;

  const beeped = useRef(0);
  useEffect(() => {
    if (!closing || seconds <= 0 || beeped.current === seconds) return;
    beeped.current = seconds;
    sfx.beep();
  }, [closing, seconds]);

  const gun = selected === "pistol" || !isGear(selected) ? (selected as WeaponId) : null;
  const show = useRef(onShow);
  show.current = onShow;
  useEffect(() => show.current(gun), [gun, live3d]);
  useEffect(() => () => show.current(null), []);

  const pick = (id: ShopItemId) => {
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
    } else sfx.buy();
  };

  const info = gun ? vi.weapons[gun]! : vi.gear[selected]!;
  const state: Verdict = selected === "pistol" ? "owned" : verdict(selected, loadout);
  const price = selected === "pistol" ? 0 : priceOf(selected);
  const replaced = gun && state === "buy" ? (WEAPONS[gun].slot === "primary" ? loadout.primary : null) : null;
  const active = snap.players.filter((p) => p.status !== "left" && p.connected);
  const readyCount = active.filter((p) => p.ready).length;

  const tile = (id: ShopItemId) => {
    const v = verdict(id, loadout);
    const count = id === "medkit" && loadout.medkits > 0 ? loadout.medkits : null;
    return (
      <li key={id}>
        <button
          className={`tile ${selected === id ? "on" : ""} is-${v}`}
          aria-pressed={selected === id}
          onClick={() => pick(id)}
        >
          {isGear(id) ? <GearPicture id={id} /> : <img src={weaponPicture(id)} alt="" />}
          <span className="tile-name">{(isGear(id) ? vi.gear[id] : vi.weapons[id])!.name}</span>
          <span className="tile-price display">
            {v === "owned" || v === "full" ? <IconCheck size={16} /> : money(priceOf(id))}
            {count !== null && ` ${count}/${MAX_MEDKITS}`}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className={`shop ${closing ? "is-closing" : ""}`}>
      <header className="shop-top">
        <div className="shop-round">
          <strong>{t.title(snap.round)}</strong>
          <span className="shop-score display" aria-label={`${snap.scores.red} – ${snap.scores.blue}`}>
            <span className="tc-red">{snap.scores.red}</span>
            <span className="tc-blue">{snap.scores.blue}</span>
          </span>
        </div>
        <b key={closing ? seconds : "t"} className="shop-clock display">
          {seconds}
        </b>
      </header>

      <section className="shop-show">
        {gun && !live3d && <img className="shop-still" src={weaponPicture(gun)} alt="" />}
        {!gun && selected !== "pistol" && isGear(selected) && (
          <div className="shop-gear" key={selected}>
            <GearPicture id={selected} />
          </div>
        )}
        <div className="shop-name">
          <h2 className="display">{info.name}</h2>
          <p>
            {gun && <b>{vi.weapons[gun]!.kind}. </b>}
            {info.note}
          </p>
        </div>
      </section>

      <div className="shop-body">
        {gun && (
          <dl className="shop-stats">
            {Object.entries(gunStats(gun)).map(([k, v]) => (
              <div key={k}>
                <dt>{t.stats[k as keyof typeof t.stats]}</dt>
                <dd style={{ "--v": v } as CSSProperties} />
              </div>
            ))}
          </dl>
        )}
        <ul className="tiles guns-grid" aria-label={t.guns}>
          {SHOP_ITEM_IDS.filter((id) => !isGear(id)).map(tile)}
        </ul>
        <ul className="tiles gear-grid" aria-label={t.gear}>
          {SHOP_ITEM_IDS.filter(isGear).map(tile)}
        </ul>
      </div>

      <footer className="shop-foot">
        <p className="shop-note" role="status">
          {error ||
            (replaced && t.replaces(vi.weapons[replaced]!.name)) ||
            (!aiReady && t.aiLoading) ||
            (me.ready ? t.waiting : t.readyCount(readyCount, active.length))}
        </p>
        <div className="shop-wallet">
          <span>{t.money}</span>
          <b className="display">{money(loadout.money)}</b>
        </div>
        <button
          className="btn primary"
          disabled={busy || state !== "buy" || selected === "pistol"}
          onClick={() => selected !== "pistol" && void buy(selected)}
        >
          {state === "buy"
            ? t.buy(money(price))
            : state === "short"
              ? t.short(money(price - loadout.money))
              : state === "full"
                ? t.full
                : t.owned}
        </button>
        <button className="btn go" disabled={me.ready || closing} onClick={() => void game.setReady(true)}>
          {me.ready ? <IconCheck size={22} /> : t.ready}
        </button>
      </footer>
    </div>
  );
}
