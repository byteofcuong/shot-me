import type { PublicPlayer } from "@shot-me/shared";
import { useEffect, useState } from "react";
import { CameraStartError, requestCamera } from "../camera/camera.js";
import { vi } from "../i18n/vi.js";
import type { Game } from "../net/useGame.js";
import { Atmosphere } from "../ui/Atmosphere.js";
import { IconCheck, IconExit, IconScan, IconShield, IconWarn } from "../ui/Icons.js";
import { initials } from "../ui/initials.js";
import { loadVision } from "../vision/runtime.js";
import { ScannerView } from "./ScannerView.js";
import { TagScannerView } from "./TagScannerView.js";
import "./scan.css";

const t = vi.scan;
const tt = vi.tags;
type AiState = "loading" | "ready" | "failed";

function Avatar({ p }: { p: PublicPlayer }) {
  return (
    <span className={`avatar tc-${p.teamId}`}>
      <span>{initials(p.nickname)}</span>
    </span>
  );
}

/**
 * `scanning` stage: everyone gets an AppearanceProfile made by another player's rear camera (fusion), or has the
 * tag on their shirt read and bound by another player (apriltag, ADR 0005).
 */
export function Scanning({ game, onError }: { game: Game; onError: (message: string) => void }) {
  const snap = game.snapshot!;
  const me = game.session!.playerId;
  const [ai, setAi] = useState<AiState>("loading");
  const [scan, setScan] = useState<{ subject: PublicPlayer; stream: MediaStream } | null>(null);
  const tagMode = snap.settings.detectionMode === "apriltag";
  // Tag mode needs no appearance AI here (the pose model still warms up for combat): never block on it.
  const blocked = !tagMode && ai === "failed";

  // Start downloading the models right away, so they are warm when the camera opens (or, in tag mode, for combat).
  useEffect(() => {
    let alive = true;
    loadVision().then(
      () => alive && setAi("ready"),
      (e: unknown) => {
        console.error(e);
        if (alive) setAi("failed");
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  const players = snap.players.filter((p) => p.status !== "left");
  const byId = new Map(players.map((p) => [p.playerId, p]));
  const doneCount = players.filter((p) => p.status === "profiled").length;
  const mission = snap.scanAssignments.find((a) => a.scannerId === me);
  const subject = mission ? byId.get(mission.subjectId) : undefined;
  const scanner = byId.get(snap.scanAssignments.find((a) => a.subjectId === me)?.scannerId ?? "");
  const self = byId.get(me);
  const isHost = self?.isHost ?? false;

  // The subject left or the stage moved on: close the camera.
  const scanSubjectId = scan?.subject.playerId;
  useEffect(() => {
    if (scanSubjectId && !byId.has(scanSubjectId)) setScan(null);
  });

  const open = async (p: PublicPlayer) => {
    try {
      // Straight from the tap: iOS only grants the camera inside a user gesture.
      const stream = await requestCamera();
      setScan({ subject: p, stream });
    } catch (e) {
      onError(vi.lab.errors[e instanceof CameraStartError ? e.code : "unknown"] ?? vi.lab.errors.unknown!);
    }
  };

  const cancel = async () => {
    if (!confirm(t.confirmCancel)) return;
    const err = await game.returnToLobby();
    if (err) onError(vi.errors[err] ?? err);
  };

  return (
    <main className="stage scan-stage">
      <Atmosphere radarY="18%" />

      <header className="scan-head rise">
        <button
          className="icon-btn"
          aria-label={vi.lobby.leave}
          onClick={() => confirm(vi.lobby.confirmLeave) && void game.leaveRoom()}
        >
          <IconExit />
        </button>
        <div className="scan-heading">
          <span className="kicker">{t.kicker}</span>
          <h1 className="display scan-title">{tagMode ? tt.title : t.title}</h1>
        </div>
      </header>

      <div className="scan-meter rise" style={{ ["--i" as string]: 1 }}>
        <div className="scan-cells">
          {players.map((p) => (
            <span key={p.playerId} className={`cell tc-${p.teamId} ${p.status === "profiled" ? "on" : ""}`} />
          ))}
        </div>
        <span className="kicker">{(tagMode ? tt.progress : t.progress)(doneCount, players.length)}</span>
      </div>

      {subject && (
        <section
          className={`hud mission tc-${subject.teamId} rise ${subject.status === "profiled" ? "is-done" : ""}`}
          style={{ ["--i" as string]: 2 }}
        >
          <div className="mission-head">
            <span className="kicker">{t.mission}</span>
            {!tagMode && (
              <span className={`ai-chip ai-${ai}`} title={ai === "failed" ? t.aiFailed : undefined}>
                <span className="dot" />
                {ai === "loading" ? t.aiLoading : ai === "ready" ? t.aiReady : t.aiFailed}
              </span>
            )}
            {tagMode && subject.tagId !== null && <span className="tag-chip display">#{subject.tagId}</span>}
          </div>
          <div className="mission-target">
            <Avatar p={subject} />
            <div className="mission-name">
              <span className="mission-verb">
                {subject.status === "profiled" ? t.missionDone : t.scanVerb}
              </span>
              <span className="display">{subject.nickname}</span>
            </div>
            {subject.status === "profiled" && (
              <span className="mission-check">
                <IconCheck size={22} />
              </span>
            )}
          </div>
          {subject.status === "profiled" ? (
            <>
              <p className="mission-hint">{t.helpOthers}</p>
              <button className="btn ghost small" onClick={() => void open(subject)}>
                <IconScan size={18} /> {t.rescan}
              </button>
            </>
          ) : (
            <>
              <p className="mission-hint">{(tagMode ? tt.missionHint : t.missionHint)(subject.nickname)}</p>
              <button
                className="btn primary big mission-go"
                onClick={() => void open(subject)}
                disabled={blocked}
              >
                <IconScan size={22} /> {tagMode ? tt.openCamera : t.openCamera}
              </button>
            </>
          )}
        </section>
      )}

      {self && (
        <section
          className={`hud you-card rise ${self.status === "profiled" ? "is-done" : ""}`}
          style={{ ["--i" as string]: 3 }}
        >
          <div className="you-icon">
            {self.status === "profiled" ? <IconCheck size={20} /> : <span className="pulse" />}
          </div>
          <div className="you-body">
            <span className="kicker">{t.yourTurn}</span>
            {self.status === "profiled" ? (
              <strong>{tagMode && self.tagId !== null ? tt.youDone(self.tagId) : t.youDone}</strong>
            ) : (
              <>
                {scanner && <strong>{t.scannedBy(scanner.nickname)}</strong>}
                <p>{tagMode ? tt.poseHint : t.poseHint}</p>
              </>
            )}
          </div>
        </section>
      )}

      <section className="hud roster rise" style={{ ["--i" as string]: 4 }}>
        <span className="kicker">{t.roster}</span>
        <ul>
          {players.map((p) => {
            const isMe = p.playerId === me;
            const done = p.status === "profiled";
            return (
              <li
                key={p.playerId}
                className={`tc-${p.teamId} ${done ? "is-done" : ""} ${p.connected ? "" : "is-off"}`}
              >
                <Avatar p={p} />
                <span className="roster-name">
                  {p.nickname}
                  {isMe && <em>{vi.lobby.you}</em>}
                </span>
                {done ? (
                  <span className="roster-ok">
                    <IconCheck size={14} /> {tagMode && p.tagId !== null ? `#${p.tagId}` : t.done}
                  </span>
                ) : !p.connected ? (
                  <span className="roster-wait">{t.offline}</span>
                ) : isMe ? (
                  <span className="roster-wait">{t.waiting}</span>
                ) : (
                  <button
                    className="btn small roster-scan"
                    onClick={() => void open(p)}
                    disabled={blocked}
                  >
                    {t.scanThis}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <footer className="scan-notes rise" style={{ ["--i" as string]: 5 }}>
        <p>
          <IconShield size={16} /> {tagMode ? tt.privacy : t.privacy}
        </p>
        <p className="warn">
          <IconWarn size={16} /> {vi.safety}
        </p>
        {isHost && (
          <button className="btn ghost small" onClick={() => void cancel()}>
            {t.cancelMatch}
          </button>
        )}
      </footer>

      {scan && tagMode && (
        <TagScannerView
          key={scan.subject.playerId}
          subject={scan.subject}
          stream={scan.stream}
          submit={(tagId) => game.scanTag(scan.subject.playerId, tagId)}
          onClose={() => setScan(null)}
        />
      )}
      {scan && !tagMode && (
        <ScannerView
          key={scan.subject.playerId}
          subject={scan.subject}
          stream={scan.stream}
          submit={(embeddings, version) => game.submitProfile(scan.subject.playerId, embeddings, version)}
          onClose={() => setScan(null)}
        />
      )}
    </main>
  );
}
