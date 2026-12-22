import {
  WEAPONS,
  type AmmoState,
  type HitZone,
  type Loadout,
  type ShotClaim,
  type WeaponId,
} from "@shot-me/shared";
import { attachCamera, requestCamera, stopCamera } from "../../camera/camera.js";
import type { Particles } from "../../fx/particles.js";
import type { Viewmodel } from "../../fx/viewmodel.js";
import { AimModel, aimPoint, type Offset } from "../../game/aim.js";
import {
  arsenalOf,
  carried,
  fullArsenal,
  newShotId,
  reconcile,
  reloadProgress,
  settle,
  spend,
  startReload,
  trigger,
  type Arsenal,
} from "../../game/arsenal.js";
import { buzz } from "../../game/feedback.js";
import { compactEmbedding } from "../../game/scanSession.js";
import { sfx } from "../../game/sfx.js";
import { FrameMeter, visionFps } from "../../game/visionBudget.js";
import type { ActionError, AmmoResult } from "../../net/useGame.js";
import { batterySaver, watchBattery, type BatteryStatus } from "../../sensors/battery.js";
import { GeoSensors } from "../../sensors/geo.js";
import { AppearanceMemory } from "../../vision/appearance.js";
import { cropPerson } from "../../vision/crop.js";
import { loadVision, type VisionKit } from "../../vision/runtime.js";
import { pickTag, type AimedTag } from "../../vision/tags/pick.js";
import { TagReader } from "../../vision/tags/reader.js";
import type { Tag } from "../../vision/tags/types.js";
import type { Person, Point } from "../../vision/types.js";
import { coverTransform, findAimed, hitZoneAt } from "../../vision/zones.js";
import { drawTargets } from "./targets.js";

/** The picture is always drawn a little larger than the screen, so recoil can move it without showing an edge. */
const OVERSCAN = 1.12;
/** People found this recently are good enough to shoot at; older than this, the shot looks again. */
const FRESH_DETECTION_MS = 150;
/** A shotgun's pellets forgive a near miss (share of the frame width). */
const AIM_TOLERANCE = { bullet: 0.01, pellets: 0.03 };
/** From this far into the scope the gun is out of view and the scope picture takes over. */
const SCOPE_AT = 0.92;
/** Recognising the target must not hold a shot (and those queued behind it) longer than this. */
const TAG_WAIT_MS = 300;
const EMBED_WAIT_MS = 1000;

export interface Aim {
  locked: boolean;
  zone: HitZone | null;
  /** apriltag mode: the tag in the crosshair. */
  tagId: number | null;
}
export const NO_AIM: Aim = { locked: false, zone: null, tagId: null };

export interface EngineElements {
  video: HTMLVideoElement;
  view: HTMLElement;
  targets: HTMLCanvasElement;
  gun: HTMLCanvasElement;
  crosshair: HTMLElement;
}

/** What the match allows right now; the screen pushes it after every render. */
export interface EngineRules {
  live: boolean;
  dead: boolean;
  tagMode: boolean;
  /** The shop is open: the guns are on show, not in hand. */
  shopping: boolean;
  tagLabel(tagId: number): string | null;
}

export interface EngineHost {
  serverNow(): number;
  fire(claim: ShotClaim): Promise<AmmoResult>;
  reload(weaponId: WeaponId): Promise<AmmoResult>;
  onArsenal(arsenal: Arsenal): void;
  onWeapon(weapon: WeaponId): void;
  onAim(aim: Aim): void;
  onAds(on: boolean): void;
  onScope(on: boolean): void;
  onShotError(error: ActionError): void;
}

/**
 * Everything of the aiming screen that runs per frame, outside React: camera, person detection, recoil, the gun in
 * hand, the trigger and the ShotClaims. React hears about it only when something on the HUD has to change.
 */
export class CombatEngine {
  readonly stats = { frames: 0, target: 0, persons: 0, model: "", parts: false };
  readonly meter = new FrameMeter();
  readonly sensors = new GeoSensors();
  battery: BatteryStatus | null = null;
  gun: Viewmodel | null = null;
  rules: EngineRules = { live: false, dead: false, tagMode: false, shopping: false, tagLabel: () => null };

  private readonly aim = new AimModel();
  private readonly memory = new AppearanceMemory();
  private readonly stopBattery: () => void;
  private stream: MediaStream | null = null;
  private kit: VisionKit | null = null;
  private reader: TagReader | null = null;
  private tags: Tag[] = [];
  private raf = 0;
  private lastFrame = 0;
  private ts = 0;
  private stopped = false;

  private persons: Person[] = [];
  private detectedAt = -Infinity;
  private lastVision = 0;
  private lastPersonAt = -Infinity;
  private embedding = false;
  private shown: Aim = NO_AIM;
  private scoped = false;

  private arsenal: Arsenal = {};
  private loadout: Loadout | null = null;
  private weapon: WeaponId = "pistol";
  private held = false;
  private pulled = false;
  private readonly lastShot: Partial<Record<WeaponId, number>> = {};
  /** Settles once everything before it has been handed to the network. */
  private outbox: Promise<unknown> = Promise.resolve();
  private readonly inFlight: Partial<Record<WeaponId, number>> = {};
  private busyUntil = 0;

  constructor(
    private readonly el: EngineElements,
    private readonly host: EngineHost,
    private readonly particles: Particles,
  ) {
    this.stopBattery = watchBattery((b) => (this.battery = b));
  }

  // ---- start and stop ------------------------------------------------------------------------------------------

  /** First half, inside the tap (iOS asks for the camera only then). */
  async openCamera(): Promise<void> {
    const stream = await requestCamera();
    if (this.stopped) return stopCamera(stream, null);
    this.stream = stream;
    this.sensors.start();
    await attachCamera(this.el.video, stream);
  }

  startLoop(): void {
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = this.lastFrame ? now - this.lastFrame : 16;
      this.lastFrame = now;
      this.frame(dt, now);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Second half: the AI, which can take a while on the first visit. */
  async loadAi(): Promise<void> {
    this.kit = await loadVision();
    if (this.rules.tagMode && !this.stopped) this.reader = new TagReader();
  }

  /** The 3D gun. A phone without WebGL plays on without it. */
  async loadGun(team: number): Promise<void> {
    try {
      const { Viewmodel } = await import("../../fx/viewmodel.js");
      if (this.stopped) return;
      this.gun = new Viewmodel(this.el.gun, team);
      this.gun.equip(this.weapon);
    } catch (e) {
      console.warn("gun view unavailable", e);
    }
  }

  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.stopBattery();
    this.sensors.stop();
    this.reader?.close();
    this.gun?.dispose();
    stopCamera(this.stream, this.el.video);
  }

  // ---- loadout -------------------------------------------------------------------------------------------------

  /**
   * Takes over what the server says we own. During `live` the local magazines are newer than the server's copy (shots
   * still on their way), so only weapons not held before are taken; between rounds everything is.
   */
  adopt(loadout: Loadout): void {
    const before = this.loadout;
    this.loadout = loadout;
    const server = arsenalOf(loadout);
    const next: Arsenal = {};
    for (const w of carried(loadout)) next[w] = (this.rules.live ? this.arsenal[w] : undefined) ?? server[w]!;
    this.setArsenal(next);
    const gained = loadout.primary !== null && loadout.primary !== before?.primary;
    if (!before || gained || !next[this.weapon]) this.equip(carried(loadout)[0]!);
  }

  /** New life or new round: full magazines, calm hands. */
  refill(): void {
    if (this.loadout) this.setArsenal(fullArsenal(this.loadout));
    for (const w of Object.keys(this.lastShot) as WeaponId[]) delete this.lastShot[w];
    this.busyUntil = 0;
    this.setAds(false);
    this.aim.reset();
  }

  private setArsenal(a: Arsenal): void {
    this.arsenal = a;
    this.host.onArsenal(a);
  }

  private put(ammo: AmmoState): void {
    if (this.arsenal[ammo.weaponId]) this.setArsenal({ ...this.arsenal, [ammo.weaponId]: ammo });
  }

  equip(w: WeaponId): void {
    if (!this.arsenal[w]) return;
    const changed = w !== this.weapon;
    this.release();
    this.setAds(false);
    this.weapon = w;
    this.gun?.equip(w);
    this.host.onWeapon(w);
    if (changed && !this.rules.shopping) {
      sfx.draw();
      this.busyUntil = performance.now() + 300; // the gun is still coming up
    }
  }

  // ---- hands ---------------------------------------------------------------------------------------------------

  /** Fires at once: a quick tap can be over before the next frame. */
  press(): void {
    this.held = true;
    this.pulled = false;
    if (this.canShoot(performance.now())) this.pull();
  }

  private canShoot(now: number): boolean {
    return this.rules.live && !this.rules.dead && now >= this.busyUntil;
  }

  release(): void {
    this.held = false;
  }

  setAds(on: boolean): void {
    if (on === this.aim.aiming) return;
    if (on && this.reloading()) return;
    this.aim.aiming = on;
    this.host.onAds(on);
  }

  toggleAds(): void {
    this.setAds(!this.aim.aiming);
  }

  reload(): void {
    const w = this.weapon;
    const a = this.arsenal[w];
    if (!a || this.rules.dead) return;
    const next = startReload(a, this.host.serverNow());
    if (next === a || next.reloadEndsAt === null) return;
    this.beginReload(next);
    void this.inOrder(null, () => this.host.reload(w)).then((res) => res.ok && this.put(res.ammo));
  }

  /**
   * Sends in trigger order. Recognising one target can take longer than the next, and the server refuses a shot older
   * than the last one it saw, or one that arrives after the reload that followed it.
   */
  private inOrder<T>(ready: Promise<T> | null, send: (value: T) => Promise<AmmoResult>): Promise<AmmoResult> {
    const sent = Promise.all([ready, this.outbox]).then(([value]) => ({ ack: send(value as T) }));
    this.outbox = sent.catch(() => undefined);
    return sent.then(({ ack }) => ack);
  }

  private beginReload(a: AmmoState): void {
    this.put(a);
    this.setAds(false);
    sfx.reload(a.weaponId, WEAPONS[a.weaponId].reloadMs);
  }

  private reloading(): boolean {
    const a = this.arsenal[this.weapon];
    return a !== undefined && reloadProgress(a, this.host.serverNow()) !== null;
  }

  // ---- every frame ---------------------------------------------------------------------------------------------

  private frame(dt: number, now: number): void {
    const { rules, gun } = this;
    const w = WEAPONS[this.weapon];
    if (!rules.live || rules.dead) {
      this.held = false;
      if (this.aim.aiming) this.setAds(false);
    }
    if (this.held && this.canShoot(now) && (w.auto || !this.pulled)) this.pull();
    this.aim.step(dt);

    // The picture moves under a crosshair that stays put: recoil really turns the aim (game/aim).
    const h = this.el.view.clientHeight;
    const px = h / 100;
    const { kick } = this.aim;
    this.el.view.style.transform = `translate3d(${-kick.x * px}px, ${-kick.y * px}px, 0) scale(${this.zoom()})`;
    this.el.crosshair.style.setProperty("--gap", `${(this.aim.spread(w) * px).toFixed(1)}px`);
    this.el.crosshair.style.setProperty("--ads", this.aim.ads.toFixed(2));
    const scoped = w.zoom >= 2 && this.aim.ads > SCOPE_AT;
    if (scoped !== this.scoped) this.host.onScope((this.scoped = scoped));

    if (gun) {
      const a = this.arsenal[this.weapon];
      gun.state = { ads: this.aim.ads, reload: a ? reloadProgress(a, this.host.serverNow()) : null };
      gun.hidden = rules.dead || !rules.live;
      const turn = this.sensors.turnRate();
      gun.turn(turn.yaw, turn.pitch);
      gun.frame(dt, now);
    }
    this.particles.step(dt);
    this.look(now);
  }

  private zoom(): number {
    return OVERSCAN * (1 + (WEAPONS[this.weapon].zoom - 1) * this.aim.ads);
  }

  /** Where in the video frame a view offset points. */
  private point(o: Offset): Point {
    const { video, view } = this.el;
    return aimPoint(o, {
      videoW: video.videoWidth,
      videoH: video.videoHeight,
      viewW: view.clientWidth,
      viewH: view.clientHeight,
      zoom: this.zoom(),
    });
  }

  /** Runs the person detector when its turn comes and updates the target marks. */
  private look(now: number): void {
    const { kit, rules } = this;
    const { video } = this.el;
    if (!kit || video.readyState < 2) return;
    const target = visionFps({
      live: rules.live,
      dead: rules.dead,
      sincePersonMs: now - this.lastPersonAt,
      batterySaver: batterySaver(this.battery),
      detectMs: this.meter.ms,
    });
    if (now - this.lastVision < 1000 / target - 2) return;
    this.lastVision = now;
    try {
      this.detect(kit);
      this.stats.frames++;
      this.stats.target = target;
      const at = this.point(this.aim.kick);
      const i = findAimed(this.persons, at);
      const person = this.persons[i];
      let next: Aim = { locked: i >= 0, zone: person ? hitZoneAt(person, at) : null, tagId: null };
      let aimedTag: AimedTag | null = null;
      if (this.reader) {
        // Tags are read off the main thread; the HUD uses the latest finished read (one frame behind at most).
        this.reader.read(video).then(
          (tags) => (this.tags = tags),
          () => (this.tags = []),
        );
        aimedTag = pickTag(this.tags, this.persons, at);
        next = aimedTag ? { locked: true, zone: aimedTag.hitZone, tagId: aimedTag.tag.id } : NO_AIM;
      } else if (person?.trackId !== undefined && this.memory.wants(person.trackId, now)) {
        this.remember(kit, person, now);
      }
      this.stats.parts = person?.parts !== undefined;
      const { targets } = this.el;
      const map = coverTransform(
        video.videoWidth,
        video.videoHeight,
        targets.clientWidth,
        targets.clientHeight,
      );
      const ownerOf = (tag: Tag) => (tag === aimedTag?.tag ? null : (rules.tagLabel(tag.id) ?? `#${tag.id}`));
      drawTargets(
        targets,
        map,
        this.persons,
        i,
        this.zoom(),
        this.reader ? this.tags : [],
        aimedTag?.tag ?? null,
        ownerOf,
      );
      const { shown } = this;
      if (next.zone !== shown.zone || next.tagId !== shown.tagId || next.locked !== shown.locked) {
        this.host.onAim((this.shown = next));
      }
    } catch (e) {
      console.error("aim frame failed", e);
    }
  }

  private detect(kit: VisionKit): void {
    const now = performance.now();
    this.ts = Math.max(this.ts + 1, now); // the models need strictly growing timestamps
    const { persons, model } = kit.detector.detect(this.el.video, this.ts);
    this.meter.add(performance.now() - now);
    this.persons = persons;
    this.detectedAt = now;
    this.stats.persons = persons.length;
    this.stats.model = model;
    if (persons.length > 0) this.lastPersonAt = now;
  }

  /** Learns what the person in the crosshair looks like before the trigger is pulled. */
  private remember(kit: VisionKit, person: Person, now: number): void {
    if (this.embedding) return;
    this.embedding = true;
    Promise.resolve(kit.embedder.embed(cropPerson(this.el.video, person)))
      .then((v) => this.memory.add(person.trackId!, v, now))
      .catch((e: unknown) => console.error("embedding failed", e))
      .finally(() => (this.embedding = false));
  }

  // ---- shooting ------------------------------------------------------------------------------------------------

  private pull(): void {
    const { video } = this.el;
    const w = this.weapon;
    const spec = WEAPONS[w];
    const a = this.arsenal[w];
    if (!a || video.videoWidth === 0) return;
    const at = this.host.serverNow();
    const check = trigger(a, this.lastShot[w], at);
    if (check === "cooldown") return;
    if (check !== "fire") {
      if (!this.pulled && check === "empty") sfx.empty();
      this.pulled = true;
      return;
    }
    this.pulled = true;
    this.lastShot[w] = at;

    // Aim first (this very frame), then let the gun kick.
    const before = this.aim.kick;
    const bullet = this.aim.fire(spec);
    const point = this.point(bullet);
    const from = this.gun?.muzzleOnScreen();
    this.gun?.shoot();
    sfx.shot(w);
    buzz(spec.recoil > 3 ? 45 : 14);
    if (from && !this.scoped) {
      const px = this.el.view.clientHeight / 100;
      this.particles.tracer(from, {
        x: this.el.view.clientWidth / 2 + (bullet.x - before.x) * px,
        y: this.el.view.clientHeight / 2 + (bullet.y - before.y) * px,
      });
    }
    const after = spend(settle(a, at), at);
    if (after.reloadEndsAt === null) this.put(after);
    else this.beginReload(after);

    this.inFlight[w] = (this.inFlight[w] ?? 0) + 1;
    const geoPose = this.sensors.pose(at);
    void this.inOrder(this.target(w, point), (target) =>
      this.host.fire({ shotId: newShotId(), weaponId: w, t: at, ...target, geoPose }),
    ).then((res) => {
      this.inFlight[w] = Math.max(0, (this.inFlight[w] ?? 1) - 1);
      const local = this.arsenal[w];
      if (res.ok) {
        if (local) this.put(reconcile(local, res.ammo, this.inFlight[w]!));
      } else if (!["fire-rate", "reloading", "bad-state", "not-alive", "not-owned"].includes(res.error)) {
        this.host.onShotError(res.error);
      }
    });
  }

  /** Who is where the bullet went: zone + appearance (never the picture), or their tag number in apriltag mode. */
  private async target(w: WeaponId, point: Point): Promise<ShotTarget> {
    let target: ShotTarget = {
      targetEmbedding: null,
      bbox: null,
      hitZone: null,
      tagId: null,
    };
    const { kit, reader } = this;
    const { video } = this.el;
    try {
      if (kit) {
        if (performance.now() - this.detectedAt > FRESH_DETECTION_MS) this.detect(kit);
        const { persons } = this;
        const i = findAimed(persons, point, w === "shotgun" ? AIM_TOLERANCE.pellets : AIM_TOLERANCE.bullet);
        const p = persons[i];
        if (reader) {
          const picked = pickTag(
            await withDeadline(reader.read(video), TAG_WAIT_MS, this.tags),
            persons,
            point,
          );
          if (picked) target = { ...target, hitZone: picked.hitZone, tagId: picked.tag.id };
        } else if (p) {
          const vector =
            this.memory.get(p.trackId, performance.now()) ??
            (await withDeadline(Promise.resolve(kit.embedder.embed(cropPerson(video, p))), EMBED_WAIT_MS, null));
          if (vector) target = {
            targetEmbedding: compactEmbedding(vector),
            bbox: { x: unit(p.bbox.x), y: unit(p.bbox.y), w: unit(p.bbox.w), h: unit(p.bbox.h) },
            hitZone: hitZoneAt(p, point),
            tagId: null,
          };
        }
      }
    } catch (e) {
      console.error("shot vision failed", e);
    }
    return target;
  }
}

type ShotTarget = Pick<ShotClaim, "targetEmbedding" | "bbox" | "hitZone" | "tagId">;

const unit = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 1e4) / 1e4;

/** `p`, or `fallback` once the deadline has passed or `p` failed. */
function withDeadline<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}
