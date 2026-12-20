import {
  MAX_HP,
  WEAPONS,
  type HitZone,
  type PublicPlayer,
  type ShotClaim,
  type WeaponId,
} from "@shot-me/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CameraStartError, attachCamera, requestCamera, stopCamera } from "../camera/camera.js";
import {
  WEAPON_ORDER,
  fullArsenal,
  newShotId,
  reloadProgress,
  settle,
  spend,
  startReload,
  trigger,
  type Arsenal,
} from "../game/arsenal.js";
import { buzz, keepAwake, sfx, unlockAudio } from "../game/feedback.js";
import { FrameMeter, visionFps } from "../game/visionBudget.js";
import { compactEmbedding } from "../game/scanSession.js";
import { vi } from "../i18n/vi.js";
import type { Game } from "../net/useGame.js";
import { GeoSensors, requestOrientationPermission, type GeoStatus } from "../sensors/geo.js";
import { batterySaver, watchBattery, type BatteryStatus } from "../sensors/battery.js";
import { compassPoint } from "../sensors/heading.js";
import { enterGameFullscreen, exitGameFullscreen } from "../ui/fullscreen.js";
import {
  IconBattery,
  IconCompass,
  IconExit,
  IconPin,
  IconPistol,
  IconReload,
  IconRifle,
  IconShield,
  IconSniper,
  IconWarn,
} from "../ui/Icons.js";
import { cropPerson } from "../vision/crop.js";
import { loadVision, type VisionKit } from "../vision/runtime.js";
import { pickTag, type AimedTag } from "../vision/tags/pick.js";
import { TagReader } from "../vision/tags/reader.js";
import type { Tag } from "../vision/tags/types.js";
import type { Person } from "../vision/types.js";
import { coverTransform, findAimed, headBox, hitZoneAt } from "../vision/zones.js";
import { drawTag } from "./tagOverlay.js";
import "./combat.css";

const t = vi.combat;
const CENTER = { x: 0.5, y: 0.5 };
/** `?debug=1`: a corner panel with the vision budget and the server's last answer (Phase 3/5 tuning). */
const DEBUG = new URLSearchParams(location.search).has("debug");
const GEO_SEND_MS = 1000;
const SIGNAL = "#c8ff3c";

const WEAPON_ICON: Record<WeaponId, (p: { size?: number }) => React.ReactElement> = {
  pistol: IconPistol,
  rifle: IconRifle,
  sniper: IconSniper,
};

type Phase = "arm" | "starting" | "ready" | "error";
interface Aim {
  locked: boolean;
  zone: HitZone | null;
  /** apriltag mode: the tag in the crosshair. */
  tagId: number | null;
}
const NO_AIM: Aim = { locked: false, zone: null, tagId: null };
interface FeedItem {
  id: number;
  killer: PublicPlayer | undefined;
  victim: PublicPlayer | undefined;
  weaponId: WeaponId;
  at: number;
}
interface Marker {
  id: number;
  damage: number;
  head: boolean;
  kill: boolean;
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The aiming screen for `countdown` and `live`: one instance across both, so the camera, AI and sensors opened
 * in the arm tap survive the countdown → live transition.
 */
export function Combat({ game }: { game: Game }) {
  const snap = game.snapshot!;
  const meId = game.session!.playerId;
  const me = snap.players.find((p) => p.playerId === meId)!;
  const live = snap.state === "live";
  const dead = me.status === "dead";
  const tagMode = snap.settings.detectionMode === "apriltag";

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const kitRef = useRef<VisionKit | null>(null);
  const readerRef = useRef<TagReader | null>(null);
  /** Latest tags read in the background (apriltag mode), for the lock indicator. */
  const tagsRef = useRef<Tag[]>([]);
  // Vision budget (game/visionBudget): detection time, last person seen, battery.
  const meterRef = useRef(new FrameMeter());
  const lastPersonRef = useRef(-Infinity);
  const batteryRef = useRef<BatteryStatus | null>(null);
  const statsRef = useRef({ frames: 0, fps: 0, target: 0, persons: 0, reject: "" });
  const sensorsRef = useRef<GeoSensors | null>(null);
  const rafRef = useRef(0);
  const tsRef = useRef(0);
  const lastShotRef = useRef<Partial<Record<WeaponId, number>>>({});
  const autoRef = useRef<number | null>(null);
  const seq = useRef(0);

  const [phase, setPhase] = useState<Phase>("arm");
  const [error, setError] = useState("");
  const [compassOff, setCompassOff] = useState(false);
  const [weapon, setWeapon] = useState<WeaponId>("rifle");
  const [arsenal, setArsenal] = useState<Arsenal>(fullArsenal);
  const [aim, setAim] = useState<Aim>(NO_AIM);
  const [fired, setFired] = useState(0);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [hurt, setHurt] = useState(0);
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);
  const [reject, setReject] = useState<{ id: number; text: string } | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [geo, setGeo] = useState<GeoStatus>({ accuracyM: null, headingDeg: null, gpsError: false });
  const [killer, setKiller] = useState<string | null>(null);
  const [battery, setBattery] = useState<BatteryStatus | null>(null);
  const [debugText, setDebugText] = useState("");

  const now = useNow(100);
  const serverNow = now + game.clockOffset;

  // Latest values for callbacks that must keep a stable identity (camera loop, socket listeners).
  const live$ = useRef({ game, snap, live, dead, weapon, arsenal });
  live$.current = { game, snap, live, dead, weapon, arsenal };
  const serverTime = () => Date.now() + live$.current.game.clockOffset;
  const playerById = (id: string) => live$.current.snap.players.find((p) => p.playerId === id);

  /** detectForVideo needs strictly increasing timestamps across the loop and trigger pulls. */
  const nextTs = () => (tsRef.current = Math.max(tsRef.current + 1, performance.now()));

  // ---- camera, AI and sensors -------------------------------------------------------------------------

  const draw = useCallback((persons: Person[], aimed: number, tags: readonly Tag[], aimedTag: AimedTag | null) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const map = coverTransform(video.videoWidth, video.videoHeight, w, h);
    persons.forEach((p, i) => {
      // Close people overflow the cropped (object-fit: cover) view: keep their brackets on screen.
      const inset = 10;
      const clampPt = (q: { x: number; y: number }) => ({
        x: Math.min(w - inset, Math.max(inset, q.x)),
        y: Math.min(h - inset, Math.max(inset, q.y)),
      });
      const a = clampPt(map({ x: p.bbox.x, y: p.bbox.y }));
      const b = clampPt(map({ x: p.bbox.x + p.bbox.w, y: p.bbox.y + p.bbox.h }));
      const locked = i === aimed;
      const len = Math.min(22, (b.x - a.x) / 3, (b.y - a.y) / 4);
      ctx.save();
      ctx.strokeStyle = locked ? SIGNAL : "rgba(255,255,255,0.45)";
      ctx.lineWidth = locked ? 3 : 1.5;
      if (locked) {
        ctx.shadowColor = SIGNAL;
        ctx.shadowBlur = 14;
      }
      ctx.beginPath();
      for (const [cx, cy, dx, dy] of [
        [a.x, a.y, 1, 1],
        [b.x, a.y, -1, 1],
        [a.x, b.y, 1, -1],
        [b.x, b.y, -1, -1],
      ] as const) {
        ctx.moveTo(cx, cy + dy * len);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + dx * len, cy);
      }
      ctx.stroke();
      if (locked) {
        const head = headBox(p);
        if (head) {
          const c = map({ x: head.x + head.w / 2, y: head.y + head.h / 2 });
          const r = Math.max(
            8,
            ((map({ x: head.x + head.w, y: 0 }).x - map({ x: head.x, y: 0 }).x) / 2) * 0.8,
          );
          ctx.setLineDash([3, 5]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    });
    for (const tag of tags) {
      const owner = live$.current.snap.players.find((p) => p.tagId === tag.id);
      // The aimed tag's owner is named in the chip under the crosshair; label only the others.
      const aimedAt = tag === aimedTag?.tag;
      drawTag(ctx, tag, map, aimedAt, aimedAt ? null : (owner?.nickname ?? `#${tag.id}`));
    }
  }, []);

  const loop = useCallback(() => {
    let last = 0;
    let shown: Aim = NO_AIM;
    const tick = (frameNow: number) => {
      rafRef.current = requestAnimationFrame(tick);
      const video = videoRef.current;
      const kit = kitRef.current;
      if (!video || !kit || video.readyState < 2) return;
      const target = visionFps({
        live: live$.current.live,
        dead: live$.current.dead,
        sincePersonMs: frameNow - lastPersonRef.current,
        batterySaver: batterySaver(batteryRef.current),
        detectMs: meterRef.current.ms,
      });
      if (frameNow - last < 1000 / target - 2) return;
      last = frameNow;
      try {
        const t0 = performance.now();
        const { persons } = kit.detector.detect(video, nextTs());
        meterRef.current.add(performance.now() - t0);
        if (persons.length > 0) lastPersonRef.current = frameNow;
        const stats = statsRef.current;
        stats.frames++;
        stats.target = target;
        stats.persons = persons.length;
        const i = findAimed(persons, CENTER);
        let next: Aim = { locked: i >= 0, zone: i >= 0 ? hitZoneAt(persons[i]!, CENTER) : null, tagId: null };
        let aimedTag: AimedTag | null = null;
        const reader = readerRef.current;
        if (reader) {
          // Tags are read off the main thread; the HUD uses the latest finished read (one frame behind at most).
          reader.read(video).then(
            (tags) => (tagsRef.current = tags),
            () => (tagsRef.current = []),
          );
          aimedTag = pickTag(tagsRef.current, persons, CENTER);
          next = aimedTag
            ? { locked: true, zone: aimedTag.hitZone, tagId: aimedTag.tag.id }
            : NO_AIM;
        }
        draw(persons, i, reader ? tagsRef.current : [], aimedTag);
        if (next.zone !== shown.zone || next.tagId !== shown.tagId || next.locked !== shown.locked) {
          shown = next;
          setAim(shown);
        }
      } catch (e) {
        console.error("aim frame failed", e);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [draw]);

  /** The arm tap: every permission prompt must start inside this gesture (iOS). */
  const arm = async () => {
    unlockAudio();
    enterGameFullscreen(); // Android Chrome; skipped on iPhone and in the installed app
    const orientation = requestOrientationPermission(); // first: iOS needs the gesture
    setPhase("starting");
    const sensors = new GeoSensors();
    sensorsRef.current = sensors;
    try {
      const stream = await requestCamera();
      streamRef.current = stream;
      sensors.start();
      void orientation.then((p) => setCompassOff(p !== "granted"));
      const [kit] = await Promise.all([loadVision(), attachCamera(videoRef.current!, stream)]);
      kitRef.current = kit;
      if (live$.current.snap.settings.detectionMode === "apriltag") readerRef.current = new TagReader();
      setPhase("ready");
      loop();
    } catch (e) {
      console.error(e);
      setError(e instanceof CameraStartError ? t.cameraDenied : t.aiFailed);
      setPhase("error");
    }
  };

  useEffect(() => {
    const release = keepAwake();
    const video = videoRef.current;
    return () => {
      release();
      cancelAnimationFrame(rafRef.current);
      if (autoRef.current !== null) window.clearInterval(autoRef.current);
      sensorsRef.current?.stop();
      readerRef.current?.close();
      exitGameFullscreen();
      stopCamera(streamRef.current, video);
    };
  }, []);

  // GeoPoseUpdate about once a second, plus the compass / GPS chip.
  useEffect(() => {
    if (phase !== "ready") return;
    const id = window.setInterval(() => {
      const sensors = sensorsRef.current;
      if (!sensors) return;
      setGeo(sensors.status());
      const pose = sensors.pose(serverTime());
      if (pose) live$.current.game.sendGeoPose(pose);
    }, GEO_SEND_MS);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(
    () =>
      watchBattery((b) => {
        batteryRef.current = b;
        setBattery(b);
      }),
    [],
  );

  // Debug panel: measured vs target FPS, detection time, last rejection.
  useEffect(() => {
    if (!DEBUG || phase !== "ready") return;
    let lastFrames = 0;
    const id = window.setInterval(() => {
      const st = statsRef.current;
      st.fps = st.frames - lastFrames;
      lastFrames = st.frames;
      const ms = meterRef.current.ms;
      setDebugText(
        [
          `fps ${st.fps}/${st.target}`,
          `pose ${ms === null ? "–" : ms.toFixed(0)}ms`,
          readerRef.current ? `tag ${readerRef.current.lastMs.toFixed(0)}ms` : "",
          `people ${st.persons}`,
          `bat ${batteryRef.current ? `${Math.round(batteryRef.current.level * 100)}%${batteryRef.current.charging ? "+" : ""}` : "?"}`,
          st.reject && `last ${st.reject}`,
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  // ---- server events → effects ---------------------------------------------------------------------------

  useEffect(() => {
    const offs = [
      game.on("Hit", (hit) => {
        if (hit.shooterId === meId) {
          const id = ++seq.current;
          setMarkers((m) => [
            ...m.slice(-3),
            { id, damage: hit.damage, head: hit.hitZone === "head", kill: hit.hp === 0 },
          ]);
          window.setTimeout(() => setMarkers((m) => m.filter((x) => x.id !== id)), 900);
          sfx.hit(hit.hitZone === "head");
          buzz(20);
        }
        if (hit.targetId === meId) {
          setHurt((h) => h + 1);
          sfx.hurt();
          buzz(hit.hp === 0 ? [80, 60, 300] : [60, 40, 60]);
          if (hit.hp === 0) sfx.death();
        }
      }),
      game.on("Kill", (kill) => {
        const id = ++seq.current;
        setFeed((f) => [
          ...f.slice(-3),
          {
            id,
            killer: playerById(kill.killerId),
            victim: playerById(kill.victimId),
            weaponId: kill.weaponId,
            at: Date.now(),
          },
        ]);
        window.setTimeout(() => setFeed((f) => f.filter((x) => x.id !== id)), 5000);
        if (kill.killerId === meId) {
          setBanner({ id, text: t.killed(playerById(kill.victimId)?.nickname ?? "") });
          window.setTimeout(() => setBanner((b) => (b?.id === id ? null : b)), 1800);
          window.setTimeout(() => sfx.kill(), 120);
        }
        if (kill.victimId === meId) setKiller(playerById(kill.killerId)?.nickname ?? null);
      }),
      game.on("Respawned", ({ playerId }) => {
        if (playerId !== meId) return;
        setArsenal(fullArsenal());
        lastShotRef.current = {};
        setKiller(null);
        sfx.respawn();
        buzz(40);
      }),
      game.on("ShotRejected", ({ reason }) => {
        statsRef.current.reject = reason;
        const id = ++seq.current;
        setReject({ id, text: t.rejected[reason] ?? reason });
        window.setTimeout(() => setReject((r) => (r?.id === id ? null : r)), 1100);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [game, meId]);

  // Countdown beeps, then the go beep when the match goes live.
  const secondsLeft = snap.countdownEndsAt ? Math.ceil((snap.countdownEndsAt - serverNow) / 1000) : 0;
  const beeped = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== "ready") return;
    const key = live ? 0 : secondsLeft;
    if (beeped.current === key || key > 5) return;
    beeped.current = key;
    if (live) sfx.beep(true);
    else if (key > 0) sfx.beep();
  }, [phase, live, secondsLeft]);

  // ---- trigger ---------------------------------------------------------------------------------------------

  const applyAmmo = (ammo: Arsenal[WeaponId]) => setArsenal((a) => ({ ...a, [ammo.weaponId]: ammo }));

  const reload = useCallback(() => {
    const { weapon: w, arsenal: a, game: g } = live$.current;
    const at = serverTime();
    const next = startReload(a[w], at);
    if (next === a[w] || next.reloadEndsAt === null) return;
    applyAmmo(next);
    sfx.reload();
    void g.reload(w).then((res) => res.ok && applyAmmo(res.ammo));
  }, []);

  const pull = useCallback(async () => {
    const { live: isLive, dead: isDead, weapon: w, arsenal: a, game: g } = live$.current;
    const kit = kitRef.current;
    const video = videoRef.current;
    if (!isLive || isDead || !kit || !video) return;
    const at = serverTime();
    const check = trigger(a[w], lastShotRef.current[w], at);
    if (check === "cooldown") return;
    if (check !== "fire") {
      sfx.empty();
      return;
    }
    lastShotRef.current[w] = at;
    const after = spend(a[w], at);
    applyAmmo(after);
    live$.current.arsenal = { ...a, [w]: after }; // the rifle's next auto shot reads this before re-render
    sfx.shot(w);
    buzz(w === "sniper" ? 60 : 18);
    setFired((f) => f + 1);
    if (after.reloadEndsAt !== null) window.setTimeout(() => sfx.reload(), 250);

    // What is under the crosshair on this very frame: pose → zone → appearance embedding (never the image), or in
    // apriltag mode pose → zone + the tag that person wears (only its number leaves the phone).
    let target: Pick<ShotClaim, "targetEmbedding" | "bbox" | "hitZone" | "tagId"> = {
      targetEmbedding: null,
      bbox: null,
      hitZone: null,
      tagId: null,
    };
    try {
      const { persons } = kit.detector.detect(video, nextTs());
      const reader = readerRef.current;
      const i = findAimed(persons, CENTER);
      if (reader) {
        const picked = pickTag(await reader.read(video), persons, CENTER);
        if (picked) target = { ...target, hitZone: picked.hitZone, tagId: picked.tag.id };
      } else if (i >= 0) {
        const p = persons[i]!;
        const vector = await kit.embedder.embed(cropPerson(video, p));
        const r4 = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 1e4) / 1e4;
        target = {
          targetEmbedding: compactEmbedding(vector),
          bbox: { x: r4(p.bbox.x), y: r4(p.bbox.y), w: r4(p.bbox.w), h: r4(p.bbox.h) },
          hitZone: hitZoneAt(p, CENTER),
          tagId: null,
        };
      }
    } catch (e) {
      console.error("shot vision failed", e);
    }
    const res = await g.fire({
      shotId: newShotId(),
      weaponId: w,
      t: at,
      ...target,
      geoPose: sensorsRef.current?.pose(at) ?? null,
    });
    if (res.ok) applyAmmo(res.ammo);
    else if (res.error !== "fire-rate" && res.error !== "reloading" && res.error !== "bad-state") {
      const id = ++seq.current;
      setReject({ id, text: vi.errors[res.error] ?? res.error });
      window.setTimeout(() => setReject((r) => (r?.id === id ? null : r)), 1400);
    }
  }, []);

  const stopAuto = () => {
    if (autoRef.current !== null) window.clearInterval(autoRef.current);
    autoRef.current = null;
  };
  const press = (e: React.PointerEvent) => {
    e.preventDefault();
    unlockAudio();
    stopAuto();
    void pull();
    if (live$.current.weapon === "rifle") {
      autoRef.current = window.setInterval(() => void pull(), WEAPONS.rifle.fireRateMs + 5);
    }
  };

  useEffect(() => {
    if (!live || dead) stopAuto();
  }, [live, dead]);

  // ---- view ----------------------------------------------------------------------------------------------

  const current = settle(arsenal[weapon], serverNow);
  const progress = reloadProgress(arsenal[weapon], serverNow);
  const spec = WEAPONS[weapon];
  const zoom = phase === "ready" && weapon === "sniper" ? spec.zoom : 1;
  const hp = me.vitals.hp;
  const respawnLeft = me.vitals.respawnAt ? Math.max(0, me.vitals.respawnAt - serverNow) : 0;
  const aimOwner = aim.tagId === null ? undefined : snap.players.find((p) => p.tagId === aim.tagId);
  const aimAlly = aimOwner !== undefined && aimOwner.teamId === me.teamId;
  const leader =
    snap.scores.red === snap.scores.blue ? null : snap.scores.red > snap.scores.blue ? "red" : "blue";

  const reloadDone = useRef<number | null>(null);
  useEffect(() => {
    const ends = arsenal[weapon].reloadEndsAt;
    if (ends === null || reloadDone.current === ends) return;
    reloadDone.current = ends;
    const id = window.setTimeout(() => sfx.reloaded(), Math.max(0, ends - serverTime()));
    return () => window.clearTimeout(id);
  }, [arsenal, weapon]);

  const feedNodes = useMemo(
    () =>
      feed.map((f) => {
        const Icon = WEAPON_ICON[f.weaponId];
        return (
          <li key={f.id} className={f.killer?.playerId === meId || f.victim?.playerId === meId ? "mine" : ""}>
            <b className={`tc-${f.killer?.teamId ?? "red"}`}>{f.killer?.nickname ?? "?"}</b>
            <Icon size={10} />
            <b className={`tc-${f.victim?.teamId ?? "blue"}`}>{f.victim?.nickname ?? "?"}</b>
          </li>
        );
      }),
    [feed, meId],
  );

  return (
    <div
      className={`combat tc-${me.teamId} phase-${phase} ${live ? "is-live" : "is-countdown"} ${dead ? "is-dead" : ""} ${
        aim.locked ? "is-locked" : ""
      } ${aimAlly ? "aim-ally" : ""} weapon-${weapon}`}
    >
      <div className="combat-view" style={{ transform: `scale(${zoom})` }}>
        <video ref={videoRef} className="combat-video" playsInline muted />
        <canvas ref={canvasRef} className="combat-canvas" />
      </div>
      <div className="combat-vignette" />
      {zoom > 1 && <div className="scope-mask" />}
      <div key={`hurt-${hurt}`} className={hurt ? "hurt-flash" : ""} />
      <div key={`muzzle-${fired}`} className={fired ? "muzzle-flash" : ""} />

      {/* top: scoreboard */}
      <header className="combat-top">
        <button
          className="icon-btn combat-exit"
          aria-label={t.leave}
          onClick={() => confirm(t.confirmLeave) && void game.leaveRoom()}
        >
          <IconExit size={18} />
        </button>
        <div className="scoreboard">
          <div
            className={`score tc-red ${me.teamId === "red" ? "mine" : ""} ${leader === "red" ? "lead" : ""}`}
          >
            <span className="score-team">{vi.lobby.teams.red}</span>
            <b className="display">{snap.scores.red}</b>
          </div>
          <div className="score-mid">
            <span className="score-timer display">
              {live ? mmss((snap.endsAt ?? serverNow) - serverNow) : "--:--"}
            </span>
            <span className="score-goal">{t.firstTo(snap.settings.killTarget)}</span>
          </div>
          <div
            className={`score tc-blue ${me.teamId === "blue" ? "mine" : ""} ${leader === "blue" ? "lead" : ""}`}
          >
            <b className="display">{snap.scores.blue}</b>
            <span className="score-team">{vi.lobby.teams.blue}</span>
          </div>
        </div>
        {phase === "ready" && (
          <div className="sensor-chips">
            <span className={`chip ${geo.headingDeg === null ? "off" : ""}`}>
              <IconCompass size={12} />
              {geo.headingDeg === null
                ? t.noCompass
                : `${compassPoint(geo.headingDeg)} ${Math.round(geo.headingDeg)}°`}
            </span>
            <span className={`chip ${geo.accuracyM === null || geo.accuracyM > 25 ? "off" : ""}`}>
              <IconPin size={12} />
              {geo.accuracyM === null ? t.gpsWaiting : `${t.gps} ±${Math.round(geo.accuracyM)}m`}
            </span>
            {batterySaver(battery) && (
              <span className="chip off">
                <IconBattery size={12} />
                {vi.runtime.batteryLow(Math.round(battery!.level * 100))}
              </span>
            )}
          </div>
        )}
        <ul className="kill-feed" aria-live="polite">
          {feedNodes}
        </ul>
      </header>

      {/* centre: reticle, markers, banners */}
      <div className="reticle-wrap" aria-hidden>
        <div key={fired} className={`reticle ${fired ? "kick" : ""} zone-${aim.zone ?? "none"}`}>
          <svg viewBox="0 0 120 120">
            <circle className="ret-ring" cx="60" cy="60" r="30" />
            <path className="ret-ticks" d="M60 14v16M60 90v16M14 60h16M90 60h16" />
            <circle className="ret-dot" cx="60" cy="60" r="2.6" />
          </svg>
        </div>
        <span className="aim-label display">{aim.zone ? t.zones[aim.zone] : ""}</span>
        {tagMode && aim.tagId !== null && (
          <span className={`aim-target ${aimOwner ? `tc-${aimOwner.teamId}` : "unknown"}`}>
            <span className="team-dot" />
            {aimOwner ? (aimAlly ? `${vi.tags.teammate} · ${aimOwner.nickname}` : aimOwner.nickname) : vi.tags.unknownTag(aim.tagId)}
            <em className="display">#{aim.tagId}</em>
          </span>
        )}
        {markers.map((m) => (
          <div key={m.id} className={`hit-marker ${m.head ? "head" : ""} ${m.kill ? "kill" : ""}`}>
            <svg viewBox="0 0 60 60">
              <path d="M12 12l12 12M48 12L36 24M12 48l12-12M48 48L36 36" />
            </svg>
            <span className="dmg display">{m.damage}</span>
          </div>
        ))}
        {reject && (
          <span key={reject.id} className="reject-text">
            {reject.text}
          </span>
        )}
      </div>
      {banner && (
        <div key={banner.id} className="kill-banner">
          <span className="kicker">+1</span>
          <b className="display">{banner.text}</b>
        </div>
      )}

      {/* bottom HUD */}
      <footer className="combat-bottom">
        <div className="vitals">
          <div className="vitals-name">
            <span className="team-dot" />
            {me.nickname}
            <span className="vitals-kd">
              {me.vitals.kills}/{me.vitals.deaths}
            </span>
          </div>
          <div
            className={`hp-bar ${hp <= 30 ? "low" : ""}`}
            role="meter"
            aria-valuenow={hp}
            aria-valuemax={MAX_HP}
            aria-label={t.hp}
          >
            <div className="hp-fill" style={{ width: `${(hp / MAX_HP) * 100}%` }} />
            <span className="hp-num display">{hp}</span>
          </div>
          <div className="weapons" role="radiogroup">
            {WEAPON_ORDER.map((w) => {
              const Icon = WEAPON_ICON[w];
              return (
                <button
                  key={w}
                  role="radio"
                  aria-checked={w === weapon}
                  className={`weapon ${w === weapon ? "on" : ""}`}
                  onClick={() => {
                    stopAuto();
                    setWeapon(w);
                  }}
                >
                  <Icon size={13} />
                  <span>{t.weapons[w]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="trigger-col">
          <button
            className="reload-btn icon-btn"
            aria-label={t.reload}
            disabled={progress !== null || current.ammo >= spec.magazine}
            onClick={reload}
          >
            <IconReload size={18} />
          </button>
          <button
            className={`fire-btn ${progress !== null ? "reloading" : ""} ${current.ammo === 0 ? "empty" : ""}`}
            aria-label={t.fire}
            disabled={!live || dead || phase !== "ready"}
            onPointerDown={press}
            onPointerUp={stopAuto}
            onPointerCancel={stopAuto}
            onPointerLeave={stopAuto}
            onContextMenu={(e) => e.preventDefault()}
          >
            <svg className="fire-ring" viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r="46" className="track" />
              <circle
                cx="50"
                cy="50"
                r="46"
                className="fill"
                strokeDasharray={289}
                strokeDashoffset={289 * (1 - (progress ?? current.ammo / spec.magazine))}
              />
            </svg>
            <span className="fire-ammo display">{progress !== null ? "···" : current.ammo}</span>
            <span className="fire-sub">{progress !== null ? t.reloading : `/${spec.magazine}`}</span>
          </button>
        </div>
      </footer>

      {/* overlays */}
      {phase !== "ready" && (
        <div className="arm-overlay">
          <div className="arm-card hud">
            <p className="kicker">{t.armKicker}</p>
            <h1 className="display">{t.armTitle}</h1>
            <p className="muted">{t.armHint}</p>
            <p className="arm-safety">
              <IconWarn size={14} />
              {vi.safety}
            </p>
            <p className="arm-privacy">
              <IconShield size={14} />
              {vi.privacy}
            </p>
            {phase === "error" && <p className="arm-error">{error}</p>}
            <button className="btn primary big" disabled={phase === "starting"} onClick={() => void arm()}>
              {phase === "starting" ? t.arming : t.armButton}
            </button>
          </div>
        </div>
      )}

      {phase === "ready" && !live && (
        <div className="countdown-overlay">
          <p className="kicker">{t.getReady}</p>
          <div key={secondsLeft} className="countdown display">
            {Math.max(0, secondsLeft)}
          </div>
        </div>
      )}
      {phase === "ready" && live && serverNow - (snap.endsAt! - snap.settings.durationSec * 1000) < 1200 && (
        <div className="go-splash display">{t.go}</div>
      )}
      {DEBUG && debugText && <pre className="debug-panel">{debugText}</pre>}
      {phase === "ready" && compassOff && !dead && <p className="compass-warn">{t.sensorsDenied}</p>}

      {dead && (
        <div className="death-overlay">
          <p className="kicker">{t.eliminated}</p>
          <h2 className="display">{killer ? t.killedBy(killer) : t.eliminated}</h2>
          <p className="muted">{t.respawnIn}</p>
          <div className="respawn-count display">{Math.ceil(respawnLeft / 1000)}</div>
        </div>
      )}
    </div>
  );
}
