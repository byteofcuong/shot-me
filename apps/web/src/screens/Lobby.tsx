import {
  MASKS,
  MAX_PLAYERS_PER_TEAM,
  type Mask,
  type MatchSettings,
  type PublicPlayer,
  type TeamId,
} from "@shot-me/shared";
import { useState, type CSSProperties } from "react";
import { loadSafetyAck, safetyFresh, saveSafetyAck } from "../game/safety.js";
import { vi } from "../i18n/vi.js";
import type { ActionError, Game } from "../net/useGame.js";
import {
  IconCrown,
  IconExit,
  IconShare,
  IconSliders,
  IconSwap,
  IconWifiOff,
} from "../ui/Icons.js";
import { portrait } from "../ui/masks.js";
import { Roll, Swap } from "../ui/Roll.js";
import { ConnectionPill } from "./ConnectionPill.js";
import { SafetyGate } from "./SafetyGate.js";

const t = vi.lobby;
const TEAMS: TeamId[] = ["red", "blue"];

/** One place in the line-up: a shadow until its player is ready, fainter still while nobody has taken it. */
function PlayerSlot({ p, i, mask, team, me }: { p: PublicPlayer | undefined; i: number; mask: Mask; team: TeamId; me: string }) {
  const isMe = p?.playerId === me;
  const lit = p?.connected && p.ready;
  const state = !p ? "is-empty" : lit ? "is-ready" : "is-cold";
  const word = !p ? t.waitingSlot : !p.connected ? t.offline : p.ready ? t.ready : t.notReady;
  return (
    <li className={`slot ${state} ${isMe ? "is-me" : ""}`} style={{ "--i": i } as CSSProperties}>
      <span className="slot-who">
        <img className="slot-dark" src={portrait(mask, team)} alt="" />
        {p && <img className="slot-lit" src={portrait(mask, team)} alt="" />}
      </span>
      {p && (
        <span className={`slot-name ${p.nickname.length > 9 ? "is-longer" : p.nickname.length > 7 ? "is-long" : ""}`}>
          {p.isHost && <IconCrown size={13} />}
          {!p.connected && <IconWifiOff size={13} />}
          <span>{p.nickname}</span>
        </span>
      )}
      <span className="sr">{word}</span>
    </li>
  );
}

function Stepper({
  label,
  value,
  unit,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="stepper">
      <span>{label}</span>
      <div className="stepper-ctl">
        <button
          className="icon-btn"
          aria-label={t.decrease(label)}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          −
        </button>
        <output className="display">
          <Roll value={value} />
          <small>{unit}</small>
        </output>
        <button
          className="icon-btn"
          aria-label={t.increase(label)}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
        >
          +
        </button>
      </div>
    </div>
  );
}

function SettingsSheet({
  settings,
  editable,
  onChange,
  onClose,
}: {
  settings: MatchSettings;
  editable: boolean;
  onChange: (p: Partial<MatchSettings>) => void;
  onClose: () => void;
}) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t.settings}>
        <h2 className="display sheet-title">{t.settings}</h2>
        {!editable && <p className="note">{t.hostOnly}</p>}
        <fieldset disabled={!editable}>
        <Stepper
          label={t.roundsToWin}
          value={settings.roundsToWin}
          unit={t.unitRounds}
          min={1}
          max={7}
          step={1}
          onChange={(v) => onChange({ roundsToWin: v })}
        />
        <Stepper
          label={t.lives}
          value={settings.livesPerRound}
          unit={t.unitLives}
          min={1}
          max={5}
          step={1}
          onChange={(v) => onChange({ livesPerRound: v })}
        />
        <Stepper
          label={t.roundTime}
          value={Math.round(settings.roundSec / 60)}
          unit={t.unitMin}
          min={1}
          max={10}
          step={1}
          onChange={(v) => onChange({ roundSec: v * 60 })}
        />
        {/* With one life nobody comes back within a round. */}
        {settings.livesPerRound > 1 && (
          <Stepper
            label={t.respawn}
            value={settings.respawnSec}
            unit={t.unitSec}
            min={3}
            max={20}
            step={1}
            onChange={(v) => onChange({ respawnSec: v })}
          />
        )}
        <div className="stepper column">
          <span>{t.mode}</span>
          <div className="segmented">
            {(["fusion", "apriltag"] as const).map((m) => (
              <button
                key={m}
                className={settings.detectionMode === m ? "on" : ""}
                onClick={() => onChange({ detectionMode: m })}
              >
                {t.modes[m]}
              </button>
            ))}
          </div>
          {settings.detectionMode === "apriltag" && (
            <p className="note">
              {vi.tags.printHint}{" "}
              {/* New tab: leaving this page would drop the lobby connection. */}
              <a className="link" href="#/print" target="_blank" rel="noopener">
                {vi.tags.printLink}
              </a>
            </p>
          )}
        </div>
        </fieldset>
        <button className="btn primary big" onClick={onClose}>
          {t.done}
        </button>
      </div>
    </div>
  );
}

export function Lobby({
  game,
  onError,
  onInfo,
}: {
  game: Game;
  onError: (msg: string) => void;
  onInfo: (msg: string) => void;
}) {
  const snap = game.snapshot!;
  const meId = game.session!.playerId;
  const me = snap.players.find((p) => p.playerId === meId);
  const [sheet, setSheet] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const active = snap.players.filter((p) => p.status !== "left");
  const team = (id: TeamId) => active.filter((p) => p.teamId === id);
  const free = (id: TeamId) => MASKS.filter((m) => !team(id).some((p) => p.mask === m));
  const readyCount = active.filter((p) => p.ready).length;
  const bothTeams = team("red").length > 0 && team("blue").length > 0;
  const canStart = bothTeams && active.every((p) => p.ready && p.connected);
  const isHost = me?.isHost ?? false;

  const act = async (p: Promise<ActionError | null>) => {
    const err = await p;
    if (err) onError(vi.errors[err] ?? err);
  };

  const share = async () => {
    const url = `${location.origin}${location.pathname}#/room/${snap.roomCode}`;
    const text = t.shareText(snap.roomCode);
    if (navigator.share) {
      try {
        await navigator.share({ title: "Shot Me", text, url });
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return;
      }
    }
    await navigator.clipboard?.writeText(`${text} ${url}`);
    onInfo(t.copied);
  };

  const ready = () =>
    safetyFresh(loadSafetyAck(), Date.now()) ? void act(game.setReady(true)) : setSafetyOpen(true);
  const starting = isHost && canStart;
  const label = !me?.ready
    ? t.readyUp
    : starting
      ? t.start
      : !bothTeams
        ? t.needBothTeams
        : !canStart
          ? t.waitReady(readyCount, active.length)
          : t.waitHost;

  return (
    <main className="lobby">
      {TEAMS.map((id) => (
        <section key={id} className={`half half-${id}`} aria-label={t.teams[id]}>
          <div className="half-top">
            {id === "red" && (
              <button
                className="bare-btn"
                aria-label={t.leave}
                onClick={() => confirm(t.confirmLeave) && void game.leaveRoom()}
              >
                <IconExit size={24} />
              </button>
            )}
            {id === "red" && game.connection !== "online" && <ConnectionPill connection={game.connection} />}
            {me && me.teamId !== id && team(id).length < MAX_PLAYERS_PER_TEAM && (
              <button className="bare-btn half-switch" onClick={() => void act(game.setTeam(id))}>
                <IconSwap size={18} /> {t.switchTeam}
              </button>
            )}
          </div>
          <ul className="slots">
            {Array.from({ length: MAX_PLAYERS_PER_TEAM }, (_, i) => {
              const p = team(id)[i];
              // The empty places show the masks nobody wears yet.
              const mask = p?.mask ?? free(id)[i - team(id).length]!;
              return <PlayerSlot key={p?.playerId ?? `empty-${i}`} p={p} i={i} mask={mask} team={id} me={meId} />;
            })}
          </ul>
        </section>
      ))}

      <section className="band-code">
        <h1
          className="room-code display"
          aria-label={`${t.room} ${snap.roomCode}`}
          // Letters differ a lot in width: M and W are nearly 1em, the others about 0.7.
          style={{ "--wide": [...snap.roomCode].reduce((w, c) => w + ("MW".includes(c) ? 0.96 : 0.72), 0) } as CSSProperties}
        >
          {[...snap.roomCode].map((c, i) => (
            <span key={i}>
              <i style={{ "--i": i } as CSSProperties}>{c}</i>
            </span>
          ))}
        </h1>
        <div className="band-side">
          <button className="bare-btn" onClick={() => void share()}>
            {t.share} <IconShare size={20} />
          </button>
          <button className="bare-btn band-rules" onClick={() => setSheet(true)}>
            {t.rulesShort(snap.settings.roundsToWin, snap.settings.livesPerRound)} <IconSliders size={18} />
          </button>
        </div>
      </section>

      <footer className={`lobby-bar ${me?.ready ? "is-ready" : ""} ${me?.ready && !starting ? "is-waiting" : ""}`}>
        <button className="bar-undo" inert={!me?.ready} onClick={() => void act(game.setReady(false))}>
          {t.unready}
        </button>
        <button
          className="bar-main"
          disabled={!me || (me.ready && !starting)}
          onClick={() => (starting && me?.ready ? void act(game.startMatch()) : ready())}
        >
          <Swap text={label} />
        </button>
      </footer>

      {safetyOpen && (
        <SafetyGate
          onClose={() => setSafetyOpen(false)}
          onAgree={() => {
            saveSafetyAck(Date.now());
            setSafetyOpen(false);
            act(game.setReady(true));
          }}
        />
      )}
      {sheet && (
        <SettingsSheet
          settings={snap.settings}
          editable={isHost}
          onChange={(p) => act(game.updateSettings(p))}
          onClose={() => setSheet(false)}
        />
      )}
    </main>
  );
}
