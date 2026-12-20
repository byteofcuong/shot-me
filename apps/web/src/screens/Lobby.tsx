import {
  MAX_PLAYERS_PER_ROOM,
  MAX_PLAYERS_PER_TEAM,
  type MatchSettings,
  type PublicPlayer,
  type TeamId,
} from "@shot-me/shared";
import { useState } from "react";
import { loadSafetyAck, safetyFresh, saveSafetyAck } from "../game/safety.js";
import { vi } from "../i18n/vi.js";
import type { ActionError, Game } from "../net/useGame.js";
import { Atmosphere } from "../ui/Atmosphere.js";
import {
  IconCheck,
  IconCrown,
  IconExit,
  IconShare,
  IconSliders,
  IconSwap,
  IconWifiOff,
} from "../ui/Icons.js";
import { initials } from "../ui/initials.js";
import { ConnectionPill } from "./ConnectionPill.js";
import { SafetyGate } from "./SafetyGate.js";

const t = vi.lobby;
const TEAMS: TeamId[] = ["red", "blue"];

function PlayerSlot({ p, me, i }: { p: PublicPlayer | undefined; me: string; i: number }) {
  if (!p) {
    return (
      <li className="slot empty" style={{ ["--i" as string]: i }}>
        <span className="avatar" />
        <span className="slot-name">{t.waitingSlot}</span>
      </li>
    );
  }
  const isMe = p.playerId === me;
  return (
    <li
      className={`slot rise ${p.ready ? "is-ready" : ""} ${p.connected ? "" : "is-off"} ${isMe ? "is-me" : ""}`}
      style={{ ["--i" as string]: i }}
    >
      <span className="avatar">
        <span>{initials(p.nickname)}</span>
      </span>
      <span className="slot-body">
        <span className="slot-name">
          {p.nickname}
          {p.isHost && (
            <span className="crown" title={t.host}>
              <IconCrown size={13} />
            </span>
          )}
        </span>
        <span className="slot-meta">
          {!p.connected ? (
            <span className="off">
              <IconWifiOff size={12} /> {t.offline}
            </span>
          ) : isMe ? (
            <b className="you">{t.you}</b>
          ) : (
            <span>{p.ready ? t.ready : t.notReady}</span>
          )}
        </span>
      </span>
      <span className="ready-mark" aria-label={p.ready ? t.ready : t.notReady}>
        {p.ready && <IconCheck size={14} />}
      </span>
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
      <span className="kicker">{label}</span>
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
      <div className="sheet hud" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t.settings}>
        <div className="sheet-grip" />
        <h2 className="display sheet-title">{t.settings}</h2>
        <Stepper
          label={t.killTarget}
          value={settings.killTarget}
          unit={t.unitKills}
          min={5}
          max={50}
          step={5}
          onChange={(v) => onChange({ killTarget: v })}
        />
        <Stepper
          label={t.duration}
          value={Math.round(settings.durationSec / 60)}
          unit={t.unitMin}
          min={3}
          max={15}
          step={1}
          onChange={(v) => onChange({ durationSec: v * 60 })}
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
        <div className="stepper">
          <span className="kicker">{t.mode}</span>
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
          {settings.detectionMode === "apriltag" && <p className="sheet-note">{vi.tags.printHint}</p>}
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
      <Atmosphere radarY="0%" />

      <header className="lobby-head rise">
        <button
          className="icon-btn"
          aria-label={t.leave}
          onClick={() => confirm(t.confirmLeave) && void game.leaveRoom()}
        >
          <IconExit />
        </button>
        <div className="room-code" aria-label={`${t.room} ${snap.roomCode}`}>
          <span className="kicker">{t.room}</span>
          <div className="code-tiles">
            {snap.roomCode.split("").map((c, i) => (
              <span key={i} className="tile display" style={{ ["--i" as string]: i }}>
                {c}
              </span>
            ))}
          </div>
        </div>
        <button className="icon-btn accent" aria-label={t.share} onClick={share}>
          <IconShare />
        </button>
      </header>

      <div className="lobby-status rise" style={{ ["--i" as string]: 1 }}>
        <ConnectionPill connection={game.connection} />
        <span className="kicker">{t.players(active.length, MAX_PLAYERS_PER_ROOM)}</span>
      </div>

      <section className="versus">
        {TEAMS.map((id, ti) => (
          <div
            key={id}
            className={`team team-${id} hud rise`}
            style={{ ["--i" as string]: 2 + ti, ["--hud-corner" as string]: `var(--${id})` }}
          >
            <header className="team-head">
              <span className="team-flag" />
              <h2 className="display">{t.teams[id]}</h2>
              <span className="team-count display">
                {team(id).length}
                <small>/{MAX_PLAYERS_PER_TEAM}</small>
              </span>
            </header>
            <ul className="slots">
              {Array.from({ length: MAX_PLAYERS_PER_TEAM }, (_, i) => (
                <PlayerSlot key={team(id)[i]?.playerId ?? `empty-${i}`} p={team(id)[i]} me={meId} i={i} />
              ))}
            </ul>
          </div>
        ))}
        <div className="vs-badge display" aria-hidden>
          {t.vs}
        </div>
      </section>

      <section className="rules hud rise" style={{ ["--i" as string]: 4 }}>
        <div className="rules-chips">
          <span>
            <b className="display">{snap.settings.killTarget}</b> {t.unitKills}
          </span>
          <span>
            <b className="display">{Math.round(snap.settings.durationSec / 60)}</b> {t.unitMin}
          </span>
          <span>
            {t.respawn} <b className="display">{snap.settings.respawnSec}</b> {t.unitSec}
          </span>
          <span>{t.modes[snap.settings.detectionMode]}</span>
          {snap.settings.detectionMode === "apriltag" && (
            // New tab: leaving this page would drop the lobby connection.
            <a className="print-link" href="#/print" target="_blank" rel="noopener">
              {vi.tags.printLink} ↗
            </a>
          )}
        </div>
        {isHost && (
          <button className="btn small ghost" onClick={() => setSheet(true)}>
            <IconSliders /> {t.edit}
          </button>
        )}
      </section>

      <footer className="action-bar">
        {hint && <p className="hint kicker">{hint}</p>}
        <div className="action-row">
          <button
            className="btn ghost swap"
            disabled={!me}
            onClick={() => act(game.setTeam(other))}
            aria-label={t.switchTeam}
          >
            <IconSwap />
            <small>{t.switchTeam}</small>
          </button>
          {me?.ready ? (
            <button className="btn ghost grow" onClick={() => act(game.setReady(false))}>
              {t.unready}
            </button>
          ) : (
            <button
              className="btn signal grow big"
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
            className={`btn primary big start ${canStart ? "armed" : ""}`}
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
