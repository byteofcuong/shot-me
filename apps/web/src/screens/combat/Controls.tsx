import { GEAR, WEAPONS, type Loadout, type PublicPlayer, type WeaponId } from "@shot-me/shared";
import { useEffect, useRef, type PointerEvent } from "react";
import { carried, type Arsenal } from "../../game/arsenal.js";
import { vi } from "../../i18n/vi.js";
import { useTimeLeft } from "../../ui/Countdown.js";
import { weaponPicture } from "../../ui/format.js";
import { IconAim, IconMedkit, IconReload } from "../../ui/Icons.js";
import { bust } from "../../ui/masks.js";
import { play } from "../../ui/motion.js";
import { Roll } from "../../ui/Roll.js";
import { Ring } from "./Ring.js";

const t = vi.combat;
const MAX_VEST = GEAR["vest-heavy"].vest!;

interface Props {
  me: PublicPlayer;
  maxHp: number;
  /** Lives are counted only when a round gives more than one. */
  showLives: boolean;
  loadout: Loadout | null;
  arsenal: Arsenal;
  weapon: WeaponId;
  ads: boolean;
  disabled: boolean;
  clockOffset: number;
  onPress(): void;
  onRelease(): void;
  onAds(): void;
  onReload(): void;
  onEquip(w: WeaponId): void;
  onHeal(): void;
}

/** Everything under the thumbs, over the band that is your health: right hand fires and reloads, left hand aims. */
export function Controls(p: Props) {
  const { me, loadout, arsenal, weapon } = p;
  const { hp, vest, helmet, lives } = me.vitals;
  const spec = WEAPONS[weapon];
  const a = arsenal[weapon];
  const reloading = useTimeLeft(a?.reloadEndsAt ?? null, p.clockOffset, 100) > 0;
  const ammo = a ? (a.reloadEndsAt !== null && !reloading ? spec.magazine : a.ammo) : 0;
  const other = loadout && carried(loadout).find((w) => w !== weapon);

  const ring = useRef<HTMLSpanElement>(null);
  const wave = useRef<HTMLElement>(null);
  const who = useRef<HTMLImageElement>(null);
  const number = useRef<HTMLElement>(null);

  // A shot: the ring kicks and sends a wave out.
  const before = useRef({ weapon, ammo, hp });
  useEffect(() => {
    const was = before.current;
    if (was.weapon === weapon && ammo < was.ammo) {
      play(ring.current, [{ transform: "scale(0.88)" }, { transform: "none" }], 260);
      play(wave.current, [{ transform: "scale(0.9)", opacity: 0.9 }, { transform: "scale(1.75)", opacity: 0 }], 420);
    }
    if (hp < was.hp) {
      const jolt = [0, -12, 9, -5, 0].map((x) => ({ transform: `translateX(${x}px) rotate(${x / 2}deg)` }));
      play(who.current, jolt, 380, { easing: "ease-out" });
      play(number.current, [{ transform: "scale(1.35)" }, { transform: "none" }], 420);
    }
    before.current = { weapon, ammo, hp };
  }, [weapon, ammo, hp]);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId); // a thumb that slides off keeps firing
    p.onPress();
  };
  const share = Math.max(0, hp / p.maxHp);
  return (
    <footer className={`ctl ${p.disabled ? "is-off" : ""}`}>
      <div className="band">
        {/* What was just lost stays white for a moment. */}
        <i className="band-fill lost" style={{ transform: `scaleX(${share})` }} />
        <i className="band-fill" style={{ transform: `scaleX(${share})` }} />
        {vest > 0 && (
          <i
            className="band-vest"
            role="meter"
            aria-valuenow={vest}
            aria-valuemax={MAX_VEST}
            aria-label={t.vest}
            style={{ transform: `scaleX(${vest / MAX_VEST})` }}
          />
        )}
        <img ref={who} className="band-who" src={bust(me.mask, me.teamId)} alt="" />
        <div className="band-hp" role="meter" aria-valuenow={hp} aria-valuemax={p.maxHp} aria-label={t.hp}>
          <span className="band-lives">
            {p.showLives && (
              <span className="lives" role="img" aria-label={t.lives(Math.max(0, lives))}>
                {Array.from({ length: Math.max(lives, 0) }, (_, i) => (
                  <i key={i} className="on" />
                ))}
              </span>
            )}
            {helmet && <span>{vi.gear.helmet!.name}</span>}
          </span>
          <b className="display" ref={number}>
            <Roll value={hp} />
          </b>
        </div>
      </div>

      <div className="ctl-buttons">
        <button
          className={`round-btn ads ${p.ads ? "on" : ""}`}
          aria-label={t.aim}
          aria-pressed={p.ads}
          disabled={p.disabled}
          onClick={p.onAds}
        >
          <IconAim size={34} />
        </button>
        {loadout && loadout.medkits > 0 && (
          <button className="round-btn medkit" aria-label={t.medkit} disabled={p.disabled || hp >= p.maxHp} onClick={p.onHeal}>
            <IconMedkit size={26} />
            <em className="display">{loadout.medkits}</em>
          </button>
        )}
        <button
          className="round-btn reload"
          aria-label={t.reload}
          disabled={p.disabled || reloading || ammo >= spec.magazine}
          onClick={p.onReload}
        >
          <IconReload size={26} />
        </button>
        {other && (
          <button className="gun-swap" aria-label={t.switchTo(vi.weapons[other]!.name)} onClick={() => p.onEquip(other)}>
            <img key={other} src={weaponPicture(other)} alt="" />
          </button>
        )}
        <button
          className={`round-btn fire ${ammo <= spec.magazine * 0.25 ? "few" : ""}`}
          aria-label={t.fire}
          disabled={p.disabled}
          onPointerDown={down}
          onPointerUp={p.onRelease}
          onPointerCancel={p.onRelease}
          onLostPointerCapture={p.onRelease}
          onContextMenu={(e) => e.preventDefault()}
        >
          <i ref={wave} className="ring-wave" />
          <Ring ref={ring} share={reloading ? 1 : ammo / spec.magazine} sweepMs={reloading ? spec.reloadMs : undefined}>
            <Roll value={reloading ? 0 : ammo} />
          </Ring>
        </button>
      </div>
    </footer>
  );
}
