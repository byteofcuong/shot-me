import { MAX_HP, type Kill, type PublicPlayer, type WeaponId } from "@shot-me/shared";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CameraStartError } from "../../camera/camera.js";
import { Particles } from "../../fx/particles.js";
import type { Arsenal } from "../../game/arsenal.js";
import { buzz, keepAwake } from "../../game/feedback.js";
import { prepareShot, sfx, unlockAudio } from "../../game/sfx.js";
import { vi } from "../../i18n/vi.js";
import { LookAlikes } from "../../ui/LookAlikes.js";
import type { Game } from "../../net/useGame.js";
import { batterySaver, type BatteryStatus } from "../../sensors/battery.js";
import { requestOrientationPermission, type GeoStatus } from "../../sensors/geo.js";
import { compassPoint } from "../../sensors/heading.js";
import { useTimeLeft } from "../../ui/Countdown.js";
import { enterGameFullscreen, exitGameFullscreen } from "../../ui/fullscreen.js";
import { IconShield, IconWarn } from "../../ui/Icons.js";
import { iris } from "../../ui/iris.js";
import { bust, towering } from "../../ui/masks.js";
import { Swap } from "../../ui/Roll.js";
import { Announcer, type Announcement } from "./Announcer.js";
import { Controls } from "./Controls.js";
import { CombatEngine, NO_AIM, type Aim } from "./engine.js";
import { DeathScreen, RoundOver } from "./Overlays.js";
import { ScopePicture } from "./ScopePicture.js";
import { Shop } from "./Shop.js";
import { KillFeed, TopBar, type FeedItem } from "./TopBar.js";
import "./combat.css";

const t = vi.combat;
/** `?debug=1`: a corner panel with the vision budget and the server's last answer (field tuning). */
const DEBUG = new URLSearchParams(location.search).has("debug");
/** The first screen has come in by then. */
const GUN_AFTER_MS = 1300;
const GEO_SEND_MS = 1000;
const TEAM_COLOR = { red: "#ff2408", blue: "#0f5cff" } as const;
const LOW_HP = MAX_HP * 0.3;
/** Guns with a sight that magnifies nothing: aiming hides the crosshair, the sight's own dot takes over. */
const IRON_SIGHTS: readonly WeaponId[] = ["pistol", "machine-pistol", "magnum", "shotgun"];

type Phase = "arm" | "starting" | "ready" | "error";
interface Marker {
  id: number;
  shotId: string;
  /** Null while the phone cannot tell yet. */
  damage: number | null;
  head: boolean;
  kill: boolean;
  armor: boolean;
  /** Shown at the trigger, then refused by the server. */
  void?: boolean;
}

/** Adds an item with a fresh id and removes it after `ms`. */
function useFleeting<T extends { id: number }>(ms: number, keep: number) {
  const [items, setItems] = useState<T[]>([]);
  const seq = useRef(0);
  const add = useCallback(
    (item: Omit<T, "id">) => {
      const id = ++seq.current;
      setItems((list) => [...list.slice(1 - keep), { ...item, id } as T]);
      window.setTimeout(() => setItems((list) => list.filter((x) => x.id !== id)), ms);
    },
    [ms, keep],
  );
  const patch = useCallback(
    (match: (item: T) => boolean, change: Partial<T>) =>
      setItems((list) => (list.some(match) ? list.map((x) => (match(x) ? { ...x, ...change } : x)) : list)),
    [],
  );
  return [items, add, patch] as const;
}

/**
 * The screen of `buying`, `live` and `round-over`: one instance for the whole match, so the camera, AI and sensors
 * opened by the first tap survive from round to round.
 */
export function Combat({ game }: { game: Game }) {
  const snap = game.snapshot!;
  const meId = game.session!.playerId;
  const me = snap.players.find((p) => p.playerId === meId)!;
  const live = snap.state === "live";
  const shopping = snap.state === "buying";
  const dead = me.status === "dead";
  const { hp } = me.vitals;

  const view = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const tagCanvas = useRef<HTMLCanvasElement>(null);
  const gunCanvas = useRef<HTMLCanvasElement>(null);
  const fxCanvas = useRef<HTMLCanvasElement>(null);
  const crosshair = useRef<HTMLDivElement>(null);
  const engineRef = useRef<CombatEngine | null>(null);
  const fx = useRef<Particles | null>(null);
  const lastReject = useRef("");

  const [phase, setPhase] = useState<Phase>("arm");
  const [error, setError] = useState("");
  const [aiReady, setAiReady] = useState(false);
  const [weapon, setWeapon] = useState<WeaponId>("pistol");
  const [arsenal, setArsenal] = useState<Arsenal>({});
  const [aim, setAim] = useState<Aim>(NO_AIM);
  const [ads, setAds] = useState(false);
  const [scoped, setScoped] = useState(false);
  const [hurt, setHurt] = useState(0);
  const [killedBy, setKilledBy] = useState<Kill | null>(null);
  const [geo, setGeo] = useState<GeoStatus>({ accuracyM: null, headingDeg: null, gpsError: false });
  const [battery, setBattery] = useState<BatteryStatus | null>(null);
  const [debugText, setDebugText] = useState("");
  const [markers, addMarker, patchMarker] = useFleeting<Marker>(800, 4);
  /** Shots already shown as hits, waiting for the server. */
  const predicted = useRef(new Set<string>());
  const [notes, addNote] = useFleeting<{ id: number; text: string }>(1200, 1);
  const [cards, announce] = useFleeting<Announcement>(2300, 1);
  const [feed, addFeed] = useFleeting<FeedItem>(5000, 4);

  // Latest values for callbacks that keep a stable identity (engine host, socket listeners).
  const now$ = useRef({ game, snap });
  now$.current = { game, snap };
  const serverNow = useCallback(() => Date.now() + now$.current.game.clockOffset, []);
  const playerById = (id: string): PublicPlayer | undefined =>
    now$.current.snap.players.find((p) => p.playerId === id);

  const landed = useCallback((head: boolean) => {
    const c = fxCanvas.current!;
    fx.current?.impact(c.clientWidth / 2, c.clientHeight / 2, head);
    sfx.hit(head);
    buzz(20);
  }, []);

  // ---- engine ----------------------------------------------------------------------------------------------------

  useEffect(() => {
    fx.current = new Particles(fxCanvas.current!);
    const engine = new CombatEngine(
      {
        video: video.current!,
        view: view.current!,
        marks: marks.current!,
        tags: tagCanvas.current!,
        gun: gunCanvas.current!,
        crosshair: crosshair.current!,
      },
      {
        serverNow,
        prey: ({ tagId, playerId }) => {
          const { players } = now$.current.snap;
          const mine = players.find((p) => p.playerId === meId)?.teamId;
          const now = serverNow();
          return players
            .filter((p) => p.teamId !== mine && p.status === "alive" && (p.vitals.protectedUntil ?? 0) <= now)
            .filter((p) => (tagId !== null ? p.tagId === tagId : playerId === null || p.playerId === playerId))
            .map((p) => ({ helmet: p.vitals.helmet }));
        },
        onPredict: ({ shotId, zone, damage }) => {
          const head = zone === "head";
          predicted.current.add(shotId);
          addMarker({ shotId, damage, head, kill: false, armor: false });
          landed(head);
        },
        onRetract: (shotId) => {
          if (predicted.current.delete(shotId)) patchMarker((m) => m.shotId === shotId, { void: true });
        },
        fire: (claim) => now$.current.game.fire(claim),
        identify: (seen) => now$.current.game.identify(seen),
        who: (playerId) => {
          const { players } = now$.current.snap;
          const p = players.find((q) => q.playerId === playerId);
          const myTeam = players.find((q) => q.playerId === meId)?.teamId;
          return p ? { name: p.nickname, team: p.teamId, mate: p.teamId === myTeam, hp: p.vitals.hp / MAX_HP } : null;
        },
        reload: (w) => now$.current.game.reload(w),
        onArsenal: setArsenal,
        onWeapon: setWeapon,
        onAim: setAim,
        onAds: setAds,
        onScope: setScoped,
        onShotError: (e) => addNote({ text: vi.errors[e] ?? e }),
      },
      fx.current,
    );
    engineRef.current = engine;
    const awake = keepAwake();
    // Building the gun holds the page up for a moment: do it while the player reads the first screen.
    const gunTimer = window.setTimeout(() => void engine.loadGun(), GUN_AFTER_MS);
    return () => {
      window.clearTimeout(gunTimer);
      awake();
      engine.stop();
      engineRef.current = null;
      exitGameFullscreen();
    };
  }, [serverNow, addNote, addMarker, patchMarker, landed, meId]);

  // Declared before the loadout effect: `adopt` needs to know whether the round is running.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.rules = {
      live,
      dead,
      shopping,
      tagMode: snap.settings.detectionMode === "apriltag",
      tagLabel: (id) => now$.current.snap.players.find((p) => p.tagId === id)?.nickname ?? null,
    };
  }, [live, dead, shopping, snap.settings.detectionMode]);

  const { loadout } = game;
  useEffect(() => {
    if (loadout) engineRef.current?.adopt(loadout);
  }, [loadout]);

  useEffect(() => {
    if (phase === "ready") prepareShot(weapon);
  }, [weapon, phase]);

  /** The first tap: every permission prompt must start inside this gesture (iOS). */
  const arm = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    unlockAudio();
    enterGameFullscreen(); // Android Chrome; skipped on iPhone and in the installed app
    void requestOrientationPermission(); // first: iOS needs the gesture; refused = a chip says so
    setPhase("starting");
    try {
      await engine.openCamera();
      engine.startLoop();
      setPhase("ready"); // shopping can start while the AI is still loading
      await engine.loadAi();
      setAiReady(true);
    } catch (e) {
      console.error(e);
      setError(e instanceof CameraStartError ? t.cameraDenied : t.aiFailed);
      setPhase("error");
    }
  };

  // GeoPoseUpdate about once a second, plus the sensor chips.
  useEffect(() => {
    if (phase !== "ready") return;
    const id = window.setInterval(() => {
      const engine = engineRef.current;
      if (!engine) return;
      setGeo(engine.sensors.status());
      setBattery(engine.battery);
      const pose = engine.sensors.pose(serverNow());
      if (pose) now$.current.game.sendGeoPose(pose);
    }, GEO_SEND_MS);
    return () => window.clearInterval(id);
  }, [phase, serverNow]);

  useEffect(() => {
    if (!DEBUG || phase !== "ready") return;
    let lastFrames = 0;
    const id = window.setInterval(() => {
      const e = engineRef.current;
      if (!e) return;
      const fps = e.stats.frames - lastFrames;
      lastFrames = e.stats.frames;
      setDebugText(
        [
          `fps ${fps}/${e.stats.target}`,
          `${e.stats.model} ${e.meter.ms?.toFixed(0) ?? "?"}ms`,
          `people ${e.stats.persons}${e.stats.parts ? " box" : ""}`,
          `bat ${e.battery ? `${Math.round(e.battery.level * 100)}%${e.battery.charging ? "+" : ""}` : "?"}`,
          lastReject.current && `last ${lastReject.current}`,
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  // ---- server events → effects -----------------------------------------------------------------------------------

  useEffect(() => {
    const centre = () => {
      const c = fxCanvas.current!;
      return { x: c.clientWidth / 2, y: c.clientHeight / 2 };
    };
    const offs = [
      game.on("Hit", (hit) => {
        const head = hit.hitZone === "head";
        if (hit.shooterId === meId) {
          const armor = hit.absorbed > 0;
          const now = { damage: hit.damage, head, kill: hit.hp === 0, armor };
          engineRef.current?.learn(hit.shotId, hit.targetId);
          // Usually it was already shown at the trigger: only correct what the phone could not know.
          if (predicted.current.delete(hit.shotId)) patchMarker((m) => m.shotId === hit.shotId, now);
          else {
            addMarker({ shotId: hit.shotId, ...now });
            landed(head);
          }
          if (armor) sfx.armor();
          if (hit.vestBroken) addNote({ text: t.vestBroken });
        }
        if (hit.targetId === meId) {
          setHurt((n) => n + 1);
          if (hit.vestBroken) sfx.vestBreak();
          if (hit.hp === 0) sfx.death();
          else sfx.hurt();
          buzz(hit.hp === 0 ? [80, 60, 300] : [60, 40, 60]);
        }
      }),
      game.on("Kill", (kill) => {
        const victim = playerById(kill.victimId);
        const name = victim?.nickname ?? "?";
        addFeed({
          killer: playerById(kill.killerId),
          victim,
          weaponId: kill.weaponId,
          headshot: kill.headshot,
        });
        if (kill.killerId === meId) {
          const c = centre();
          fx.current?.kill(c.x, c.y, TEAM_COLOR[victim?.teamId ?? "blue"]);
          const chain = kill.multiKill > 1 ? (t.chain[kill.multiKill] ?? t.chainMore(kill.multiKill)) : null;
          announce({
            title: chain ?? (kill.headshot ? t.headshot : t.killed(name)),
            sub: chain || kill.headshot ? t.killed(name) : null,
            tags: [
              ...(chain && kill.headshot ? [t.headshot] : []),
              ...(kill.firstBlood ? [t.firstBlood] : []),
              ...(kill.eliminated ? [t.out] : []),
            ],
            reward: kill.reward,
            level: Math.min(kill.multiKill, 4),
            victim: victim ? bust(victim.mask, victim.teamId) : null,
            team: victim?.teamId ?? "blue",
          });
          window.setTimeout(() => sfx.kill(kill.headshot, kill.multiKill), 90);
          buzz([30, 40, 80]);
        } else if (kill.assistIds.includes(meId)) addNote({ text: t.assist(name) });
        if (kill.victimId === meId) setKilledBy(kill);
      }),
      game.on("Respawned", ({ playerId }) => {
        if (playerId !== meId) return;
        engineRef.current?.refill();
        setKilledBy(null);
        sfx.respawn();
        buzz(40);
      }),
      game.on("ShotRejected", ({ shotId, reason }) => {
        lastReject.current = reason;
        if (reason === "friendly" || reason === "protected") engineRef.current?.learn(shotId, null);
        if (predicted.current.delete(shotId)) patchMarker((m) => m.shotId === shotId, { void: true });
        addNote({ text: t.rejected[reason] ?? reason });
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [game, meId, addMarker, patchMarker, landed, addNote, addFeed, announce]);

  // Round changes: the go signal, and the result.
  const { state, round } = snap;
  const armed = phase === "ready";
  useEffect(() => {
    if (!armed) return;
    if (state === "live") {
      engineRef.current?.refill();
      setKilledBy(null);
      sfx.beep(true);
      buzz(120);
    }
    if (state === "round-over") {
      const winner = now$.current.snap.lastRound?.winner;
      if (winner === me.teamId) sfx.roundWon();
      else sfx.roundLost();
    }
  }, [state, round, armed, me.teamId]);

  // The shop's wall of colour opens like the end of a barrel, and behind it is the street.
  const wasShopping = useRef(shopping);
  useLayoutEffect(() => {
    if (wasShopping.current && !shopping && armed) void iris.open(TEAM_COLOR[me.teamId], 900);
    wasShopping.current = shopping;
  }, [shopping, armed, me.teamId]);

  const low = live && !dead && hp <= LOW_HP;
  useEffect(() => {
    if (!low) return;
    sfx.heartbeat();
    const id = window.setInterval(() => sfx.heartbeat(), 950);
    return () => window.clearInterval(id);
  }, [low]);

  const heal = async () => {
    const err = await game.useMedkit();
    if (err) {
      sfx.denied();
      addNote({ text: vi.errors[err] ?? err });
    } else sfx.heal();
  };

  // ---- view ------------------------------------------------------------------------------------------------------

  const aimOwner = aim.tagId === null ? undefined : snap.players.find((p) => p.tagId === aim.tagId);
  const aimAlly = aimOwner !== undefined && aimOwner.teamId === me.teamId;
  const protectedLeft = useTimeLeft(live && !dead ? me.vitals.protectedUntil : null, game.clockOffset);
  const playing = live && !dead;

  return (
    <div className={`combat tc-${me.teamId} is-${state} ${dead ? "is-dead" : ""} ${low ? "is-low" : ""} ${snap.round === 1 ? "is-first" : ""}`}>
      <div className="cb-view" ref={view}>
        <video ref={video} className="cb-video" playsInline muted />
        <div ref={marks} className="cb-layer cb-marks" />
        {snap.settings.detectionMode === "apriltag" && <canvas ref={tagCanvas} className="cb-layer" />}
      </div>
      {shopping && phase !== "arm" && <div className="shop-floor" />}
      {scoped && <ScopePicture />}
      <canvas ref={gunCanvas} className="cb-layer cb-gun" />
      <canvas ref={fxCanvas} className="cb-layer" />
      <div className="cb-low" />
      {hurt > 0 && <div key={`hurt-${hurt}`} className="cb-hurt" />}

      <div
        ref={crosshair}
        className={`crosshair ${playing ? "" : "off"} ${aim.locked ? "locked" : ""} ${aimAlly ? "ally" : ""} ${
          scoped || (ads && !IRON_SIGHTS.includes(weapon)) ? "hollow" : ""
        }`}
        aria-hidden
      >
        <i />
        <i />
        <i />
        <i />
        <b />
      </div>
      <div className="cb-centre" aria-hidden>
        {markers.map((m) => (
          <div key={m.id} className={`hit-marker ${m.head ? "head" : ""} ${m.kill ? "kill" : ""} ${m.void ? "void" : ""}`}>
            <svg viewBox="0 0 60 60">
              <path d="M10 10l13 13M50 10L37 23M10 50l13-13M50 50L37 37" />
            </svg>
            <span className="dmg display">{m.damage}</span>
          </div>
        ))}
        {playing && aim.tagId !== null && (
          <span className={`aim-name ${aimOwner ? `tc-${aimOwner.teamId}` : ""}`}>
            {aimOwner
              ? aimAlly
                ? `${vi.tags.teammate} ${aimOwner.nickname}`
                : aimOwner.nickname
              : vi.tags.unknownTag(aim.tagId)}
          </span>
        )}
        {playing &&
          notes.map((n) => (
            <span key={n.id} className="aim-note">
              {n.text}
            </span>
          ))}
      </div>

      {phase !== "arm" && !shopping && (
        <>
          <TopBar game={game} meId={meId} />
          <div className="cb-chips">
            {/* Only what is wrong: a compass and a GPS that work need no words on the screen. */}
            {DEBUG && geo.headingDeg !== null && (
              <span className="tag">{`${compassPoint(geo.headingDeg)} ${Math.round(geo.headingDeg)}°`}</span>
            )}
            {geo.headingDeg === null && <span className="tag off">{t.noCompass}</span>}
            {(DEBUG || geo.accuracyM === null || geo.accuracyM > 25) && (
              <span className={`tag ${geo.accuracyM === null || geo.accuracyM > 25 ? "off" : ""}`}>
                {geo.accuracyM === null ? t.gpsWaiting : `${t.gps} ±${Math.round(geo.accuracyM)} m`}
              </span>
            )}
            {batterySaver(battery) && (
              <span className="tag off">{vi.runtime.batteryLow(Math.round(battery!.level * 100))}</span>
            )}
            {!aiReady && phase === "ready" && <span className="tag off">{vi.scan.aiLoading}</span>}
          </div>
          <KillFeed items={feed} meId={meId} />
        </>
      )}

      {playing && protectedLeft > 0 && (
        <p className="cb-shielded">
          <IconShield size={18} /> {t.protected}
        </p>
      )}
      {live && <Announcer card={cards[0]} />}

      {phase === "ready" && live && (
        <Controls
          me={me}
          maxHp={MAX_HP}
          showLives={snap.settings.livesPerRound > 1}
          loadout={game.loadout}
          arsenal={arsenal}
          weapon={weapon}
          ads={ads}
          disabled={!playing}
          clockOffset={game.clockOffset}
          onPress={() => {
            unlockAudio();
            engineRef.current?.press();
          }}
          onRelease={() => engineRef.current?.release()}
          onAds={() => engineRef.current?.toggleAds()}
          onReload={() => engineRef.current?.reload()}
          onEquip={(w) => engineRef.current?.equip(w)}
          onHeal={() => void heal()}
        />
      )}
      {live && (
        <GoSplash key={round} round={round} matchPoint={isDecider(snap.scores, snap.settings.roundsToWin)} />
      )}

      {live && dead && (
        <DeathScreen game={game} me={me} kill={killedBy} killer={killedBy && playerById(killedBy.killerId)} />
      )}
      {state === "round-over" && <RoundOver game={game} me={me} />}
      {shopping && phase !== "arm" && game.loadout && (
        <Shop
          game={game}
          me={me}
          loadout={game.loadout}
          aiReady={aiReady}
        />
      )}

      {(phase === "arm" || phase === "error" || (phase === "starting" && !shopping)) && (
        <div className="arm">
          <img className="arm-who" src={towering(me.mask, me.teamId)} alt="" />
          <div className="arm-body">
            <h1 className="display">{t.armTitle(vi.masks[me.mask])}</h1>
            <div className="arm-text">
              <p>{t.armHint}</p>
              <ul>
                <li>
                  <IconWarn size={18} /> {vi.safety}
                </li>
                <li>
                  <IconShield size={18} /> {vi.privacy}
                </li>
              </ul>
              <LookAlikes snap={snap} />
              {phase === "error" && <p className="arm-error">{error}</p>}
            </div>
            <button className="arm-go" disabled={phase === "starting"} onClick={() => void arm()}>
              <Swap text={phase === "starting" ? t.arming : t.armButton} />
            </button>
          </div>
        </div>
      )}
      {DEBUG && debugText && <pre className="debug-panel">{debugText}</pre>}
    </div>
  );
}

const isDecider = (scores: { red: number; blue: number }, toWin: number) =>
  scores.red === toWin - 1 && scores.blue === toWin - 1;

/** "Hiệp 2 / Bắn!" for a moment when the round starts. */
function GoSplash({ round, matchPoint }: { round: number; matchPoint: boolean }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(false), 1700);
    return () => window.clearTimeout(id);
  }, []);
  if (!shown) return null;
  return (
    <div className="go-splash" role="status">
      <span className="display">{matchPoint ? vi.round.matchPoint : vi.round.title(round)}</span>
      <b className="display">{t.go}</b>
    </div>
  );
}
