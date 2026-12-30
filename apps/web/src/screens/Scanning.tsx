import type { PublicPlayer } from "@shot-me/shared";
import { useEffect, useState } from "react";
import { CameraStartError, requestCamera } from "../camera/camera.js";
import { LookAlikes } from "../ui/LookAlikes.js";
import { vi } from "../i18n/vi.js";
import type { Game } from "../net/useGame.js";
import { IconPeople, IconCheck, IconExit, IconScan, IconShield, IconWarn } from "../ui/Icons.js";
import { Face, portrait } from "../ui/masks.js";
import { loadVision } from "../vision/runtime.js";
import { ScannerView } from "./ScannerView.js";
import { TagScannerView } from "./TagScannerView.js";
import "./scan.css";

const t = vi.scan;
const tt = vi.tags;
type AiState = "loading" | "ready" | "failed";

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
      <header className="scan-head">
        <button
          className="icon-btn"
          aria-label={vi.lobby.leave}
          onClick={() => confirm(vi.lobby.confirmLeave) && void game.leaveRoom()}
        >
          <IconExit />
        </button>
        <h1 className="display">{tagMode ? tt.title : t.title}</h1>
      </header>

      <div className="scan-meter">
        <div className="scan-cells" aria-hidden>
          {players.map((p) => (
            <span key={p.playerId} className={`cell tc-${p.teamId} ${p.status === "profiled" ? "on" : ""}`} />
          ))}
        </div>
        <span className="label">{(tagMode ? tt.progress : t.progress)(doneCount, players.length)}</span>
      </div>

      {subject && (
        <section className={`mission tc-${subject.teamId}`} aria-label={t.mission}>
          <img key={subject.playerId} className="mission-who" src={portrait(subject.mask, subject.teamId)} alt="" />
          <div className="mission-words">
            <span className="mission-verb">
              {subject.status === "profiled" ? (
                <>
                  <IconCheck size={20} /> {t.missionDone}
                  {tagMode && subject.tagId !== null && ` #${subject.tagId}`}
                </>
              ) : (
                t.scanVerb
              )}
            </span>
            <h2 className="display">{subject.nickname}</h2>
          </div>
          <div className="mission-how">
            <p>
              {subject.status === "profiled" ? t.helpOthers : (tagMode ? tt.missionHint : t.missionHint)(subject.nickname)}
            </p>
            {!tagMode && ai !== "ready" && (
              <p className={`ai-chip ai-${ai}`}>
                <span className="dot" />
                {ai === "loading" ? t.aiLoading : t.aiFailed}
              </p>
            )}
          </div>
          {subject.status === "profiled" ? (
            <button className="btn mission-again" onClick={() => void open(subject)}>
              <IconScan size={20} /> {t.rescan}
            </button>
          ) : (
            <button className="btn primary big mission-go" onClick={() => void open(subject)} disabled={blocked}>
              {tagMode ? tt.openCamera : t.openCamera}
            </button>
          )}
        </section>
      )}

      {self && (
        <section className="you-card">
          {self.status === "profiled" ? (
            <>
              <IconCheck size={26} />
              <h3>{tagMode && self.tagId !== null ? tt.youDone(self.tagId) : t.youDone}</h3>
            </>
          ) : (
            <div>
              <h3>{scanner ? t.scannedBy(scanner.nickname) : t.yourTurn}</h3>
              <p>{tagMode ? tt.poseHint : t.poseHint}</p>
            </div>
          )}
        </section>
      )}

      <section className="roster">
        <h3>{t.roster}</h3>
        <LookAlikes snap={snap} />
        <ul>
          {players.map((p) => {
            const isMe = p.playerId === me;
            const done = p.status === "profiled";
            return (
              <li key={p.playerId} className={`tc-${p.teamId} ${p.connected ? "" : "is-off"}`}>
                <Face p={p} />
                <span className="roster-name">
                  {p.nickname}
                  {isMe && <em>{vi.lobby.you}</em>}
                </span>
                {done ? (
                  <span className="roster-ok">
                    <IconCheck size={16} /> {tagMode && p.tagId !== null ? `#${p.tagId}` : t.done}
                  </span>
                ) : !p.connected ? (
                  <span className="roster-wait">{t.offline}</span>
                ) : isMe ? (
                  <span className="roster-wait">{t.waiting}</span>
                ) : (
                  <button className="btn small" onClick={() => void open(p)} disabled={blocked}>
                    {t.scanThis}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <footer className="scan-notes">
        {!tagMode && (
          <p>
            <IconPeople size={16} /> {t.outfitTip}
          </p>
        )}
        <p>
          <IconShield size={16} /> {tagMode ? tt.privacy : t.privacy}
        </p>
        <p>
          <IconWarn size={16} /> {vi.safety}
        </p>
        {isHost && (
          <button className="btn quiet" onClick={() => void cancel()}>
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
