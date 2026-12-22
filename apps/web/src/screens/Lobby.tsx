import {
  MAX_PLAYERS_PER_ROOM,
  MASKS,
  MAX_PLAYERS_PER_TEAM,
  type Mask,
  type MatchSettings,
  type PublicPlayer,
  type TeamId,
} from "@shot-me/shared";
import { useState } from "react";
import { loadSafetyAck, safetyFresh, saveSafetyAck } from "../game/safety.js";
import { vi } from "../i18n/vi.js";
import type { ActionError, Game } from "../net/useGame.js";
import {
  IconCheck,
  IconCrown,
  IconExit,
  IconShare,
  IconSliders,
  IconSwap,
  IconWifiOff,
} from "../ui/Icons.js";
import { portrait } from "../ui/masks.js";
import { ConnectionPill } from "./ConnectionPill.js";
import { SafetyGate } from "./SafetyGate.js";

const t = vi.lobby;
const TEAMS: TeamId[] = ["red", "blue"];

/** One place in the line-up; a faint shadow until someone takes it. */
function PlayerSlot({ p, mask, team, me }: { p: PublicPlayer | undefined; mask: Mask; team: TeamId; me: string }) {
  const isMe = p?.playerId === me;
  const state = !p ? "is-empty" : !p.connected ? "is-off" : p.ready ? "is-ready" : "is-cold";
  return (
    <li className={`slot ${state} ${isMe ? "is-me" : ""}`}>
      <img src={portrait(mask, team)} alt="" />
      <span className="slot-name">
        {p?.isHost && (
          <span className="crown" title={t.host}>
            <IconCrown size={14} />
          </span>
        )}
        <span>{p?.nickname ?? t.waitingSlot}</span>
      </span>
      {p && (
        <small>
          {!p.connected ? <IconWifiOff size={14} /> : p.ready && <IconCheck size={14} />}
          {!p.connected ? t.offline : p.ready ? t.ready : isMe ? t.you : t.notReady}
        </small>
      )}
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
          {value}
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
  onChange,
  onClose,
}: {
  settings: MatchSettings;
  onChange: (p: Partial<MatchSettings>) => void;
  onClose: () => void;
}) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t.settings}>
        <h2 className="display sheet-title">{t.settings}</h2>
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
        <Stepper
          label={t.respawn}
          value={settings.respawnSec}
          unit={t.unitSec}
          min={3}
          max={20}
          step={1}
          onChange={(v) => onChange({ respawnSec: v })}
        />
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
          {settings.detectionMode === "apriltag" && <p className="note">{vi.tags.printHint}</p>}
        </div>
        <button className="btn primary" onClick={onClose}>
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
  const other: TeamId = me?.teamId === "red" ? "blue" : "red";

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

  const hint = !bothTeams
    ? t.needBothTeams
    : !canStart
      ? t.waitReady(readyCount, active.length)
      : isHost
        ? ""
        : t.waitHost;

  return (
    <main className="lobby">
      <header className="lobby-head">
        <button
          className="icon-btn"
          aria-label={t.leave}
          onClick={() => confirm(t.confirmLeave) && void game.leaveRoom()}
        >
          <IconExit />
        </button>
        <h1 className="room-code display" aria-label={`${t.room} ${snap.roomCode}`}>
          {snap.roomCode}
        </h1>
        <button className="icon-btn accent" aria-label={t.share} onClick={share}>
          <IconShare />
        </button>
      </header>
      <div className="lobby-status">
        <ConnectionPill connection={game.connection} />
        <span className="label">{t.players(active.length, MAX_PLAYERS_PER_ROOM)}</span>
      </div>

      <section className="versus">
        {TEAMS.map((id) => (
          <div key={id} className={`team team-${id} tc-${id}`}>
            <header className="team-head">
              <h2 className="display">{t.teams[id]}</h2>
              <span className="display">
                {team(id).length}/{MAX_PLAYERS_PER_TEAM}
              </span>
            </header>
            <ul className="slots">
              {Array.from({ length: MAX_PLAYERS_PER_TEAM }, (_, i) => {
                const p = team(id)[i];
                // The empty places show the masks nobody wears yet.
                const mask = p?.mask ?? free(id)[i - team(id).length]!;
                return <PlayerSlot key={p?.playerId ?? `empty-${i}`} p={p} mask={mask} team={id} me={meId} />;
              })}
            </ul>
          </div>
        ))}
      </section>

      <section className="rules">
        <div>
          <p>
            {t.rules(snap.settings.roundsToWin, snap.settings.livesPerRound, Math.round(snap.settings.roundSec / 60))}
          </p>
          <p>
            {t.mode}: {t.modes[snap.settings.detectionMode]}
            {snap.settings.detectionMode === "apriltag" && (
              // New tab: leaving this page would drop the lobby connection.
              <>
                {" "}
                <a className="link" href="#/print" target="_blank" rel="noopener">
                  {vi.tags.printLink}
                </a>
              </>
            )}
          </p>
        </div>
        {isHost && (
          <button className="btn small" onClick={() => setSheet(true)}>
            <IconSliders /> {t.edit}
          </button>
        )}
      </section>

      <footer className="action-bar">
        {hint && <p className="hint">{hint}</p>}
        <div className="action-row">
          <button
            className="btn"
            disabled={!me}
            onClick={() => act(game.setTeam(other))}
          >
            <IconSwap /> {t.switchTeam}
          </button>
          {me?.ready ? (
            <button className="btn grow" onClick={() => act(game.setReady(false))}>
              {t.unready}
            </button>
          ) : (
            <button
              className="btn go grow"
              onClick={() =>
                safetyFresh(loadSafetyAck(), Date.now()) ? act(game.setReady(true)) : setSafetyOpen(true)
              }
            >
              {t.readyUp}
            </button>
          )}
        </div>
        {isHost && (
          <button
            className="btn primary big"
            disabled={!canStart}
            onClick={() => act(game.startMatch())}
          >
            {t.start}
          </button>
        )}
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
          onChange={(p) => act(game.updateSettings(p))}
          onClose={() => setSheet(false)}
        />
      )}
    </main>
  );
}
