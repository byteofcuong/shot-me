import { GEAR, WEAPONS, type Loadout, type PublicPlayer, type WeaponId } from "@shot-me/shared";
import type { CSSProperties, PointerEvent } from "react";
import { carried, type Arsenal } from "../../game/arsenal.js";
import { vi } from "../../i18n/vi.js";
import { useTimeLeft } from "../../ui/Countdown.js";
import { weaponPicture } from "../../ui/format.js";
import { IconAim, IconBullet, IconMedkit, IconReload } from "../../ui/Icons.js";
import { Face } from "../../ui/masks.js";

const t = vi.combat;
const MAX_VEST = GEAR["vest-heavy"].vest!;

interface Props {
  me: PublicPlayer;
  players: readonly PublicPlayer[];
  maxHp: number;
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

/** Everything under the thumbs: right hand fires and reloads, left hand aims; health and guns sit between them. */
export function Controls(p: Props) {
  const { me, loadout, arsenal, weapon } = p;
  const { hp, vest, helmet, lives } = me.vitals;
  const spec = WEAPONS[weapon];
  const a = arsenal[weapon];
  const reloadLeft = useTimeLeft(a?.reloadEndsAt ?? null, p.clockOffset, 100);
  const reloading = reloadLeft > 0;
  const ammo = a ? (a.reloadEndsAt !== null && !reloading ? spec.magazine : a.ammo) : 0;
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId); // a thumb that slides off keeps firing
    p.onPress();
  };
  return (
    <footer className={`ctl ${p.disabled ? "is-off" : ""}`}>
      <button
        className={`round-btn ads ${p.ads ? "on" : ""}`}
        aria-label={t.aim}
        aria-pressed={p.ads}
        disabled={p.disabled}
        onClick={p.onAds}
      >
        <IconAim size={34} />
      </button>
      <button
        className="round-btn fire"
        aria-label={t.fire}
        disabled={p.disabled}
        onPointerDown={down}
        onPointerUp={p.onRelease}
        onPointerCancel={p.onRelease}
        onLostPointerCapture={p.onRelease}
        onContextMenu={(e) => e.preventDefault()}
      >
        <IconBullet size={46} />
      </button>
      <button
        className={`round-btn reload ${reloading ? "busy" : ""}`}
        aria-label={t.reload}
        disabled={p.disabled || reloading || ammo >= spec.magazine}
        style={{ "--reload": `${spec.reloadMs}ms` } as CSSProperties}
        onClick={p.onReload}
      >
        <IconReload size={24} />
      </button>
      {loadout && loadout.medkits > 0 && (
        <button
          className="round-btn medkit"
          aria-label={t.medkit}
          disabled={p.disabled || hp >= p.maxHp}
          onClick={p.onHeal}
        >
          <IconMedkit size={24} />
          <em className="display">{loadout.medkits}</em>
        </button>
      )}

      <div className="ctl-strip">
        <div className="vitals">
          <div className="vitals-row">
            <Face players={p.players} p={me} />
            <span className="lives big" role="img" aria-label={t.lives(Math.max(0, lives))}>
              {Array.from({ length: Math.max(lives, 0) }, (_, i) => (
                <i key={i} className="on" />
              ))}
            </span>
            {helmet && <span className="has-helmet">{vi.gear.helmet!.name}</span>}
            <b className="display">{hp}</b>
          </div>
          <div className="bar hp" role="meter" aria-valuenow={hp} aria-valuemax={p.maxHp} aria-label={t.hp}>
            {/* What was just lost stays white for a moment. */}
            <i className="lost" style={{ width: `${(hp / p.maxHp) * 100}%` }} />
            <i style={{ width: `${(hp / p.maxHp) * 100}%` }} />
          </div>
          {vest > 0 && (
            <div
              className="bar vest"
              role="meter"
              aria-valuenow={vest}
              aria-valuemax={MAX_VEST}
              aria-label={t.vest}
            >
              <i style={{ width: `${(vest / MAX_VEST) * 100}%` }} />
            </div>
          )}
        </div>
        <div className="guns" role="radiogroup">
          {loadout &&
            carried(loadout).map((w) => {
              const on = w === weapon;
              const n = on ? ammo : (arsenal[w]?.ammo ?? 0);
              return (
                <button
                  key={w}
                  role="radio"
                  aria-checked={on}
                  aria-label={vi.weapons[w]!.name}
                  className={`gun-slot ${on ? "on" : ""}`}
                  onClick={() => p.onEquip(w)}
                >
                  <img src={weaponPicture(w)} alt="" />
                  <span className={`ammo display ${n <= WEAPONS[w].magazine * 0.25 ? "few" : ""}`}>
                    {on && reloading ? "…" : n}
                    <small>/{WEAPONS[w].magazine}</small>
                  </span>
                </button>
              );
            })}
        </div>
      </div>
    </footer>
  );
}
