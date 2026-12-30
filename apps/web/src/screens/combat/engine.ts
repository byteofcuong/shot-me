import {
  WEAPONS,
  packEmbedding,
  visualRangeM,
  type AmmoState,
  type HitZone,
  type IdentifyInput,
  type Loadout,
  type ShotClaimInput,
  type WeaponId,
} from "@shot-me/shared";
import { attachCamera, requestCamera, stopCamera } from "../../camera/camera.js";
import type { Particles } from "../../fx/particles.js";
import type { Viewmodel } from "../../fx/viewmodel.js";
import { AimModel, aimPoint, type Offset } from "../../game/aim.js";
import { FireClock } from "../../game/fireClock.js";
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
import { sfx } from "../../game/sfx.js";
import { predictHit, type Prey } from "../../game/predict.js";
import { FrameMeter, visionFps } from "../../game/visionBudget.js";
import type { ActionError, AmmoResult } from "../../net/useGame.js";
import { batterySaver, watchBattery, type BatteryStatus } from "../../sensors/battery.js";
import { GeoSensors } from "../../sensors/geo.js";
import { AppearanceMemory } from "../../vision/appearance.js";
import { loadVision, type VisionKit } from "../../vision/runtime.js";
import { pickTag, type AimedTag } from "../../vision/tags/pick.js";
import { TagReader } from "../../vision/tags/reader.js";
import type { Tag } from "../../vision/tags/types.js";
import { Timeline } from "../../vision/timeline.js";
import type { Person, Point } from "../../vision/types.js";
import { statureOf } from "../../vision/shape.js";
import { coverTransform, findAimed, findNear, hitZoneAt } from "../../vision/zones.js";
import { TargetMarks, drawTags, type MarkTag } from "./targets.js";

/** The picture is always drawn a little larger than the screen, so recoil can move it without showing an edge. */
const OVERSCAN = 1.12;
/** Room for a hand that shakes and a box that lags, in frame heights (about 5 cm at 10 m); pellets spread out. */
const AIM_TOLERANCE = { bullet: 0.004, pellets: 0.008 };
/** The street opens up first (ui/iris); the AI waits this long, unless a shot needs it. */
const OPENING_MS = 700;
/** Looks taken while shopping. */
const WARM_UP_LOOKS = 3;
/** From this far into the scope the gun is out of view and the scope picture takes over. */
const SCOPE_AT = 0.92;
/**
 * A look this fresh judges a shot on the spot: people are carried on to the moment of the trigger, exactly as the
 * crosshair showed them.
 */
const FRESH_LOOK_MS = 200;
/** Passing this close to somebody (frame heights) is worth waiting for the next look before it counts as a miss. */
const NEAR_MISS = 0.03;
/** With no fresh look a shot waits for the next one; a phone that takes longer than this gets a guess. */
const LOOK_WAIT_MS = 600;
/** The guess needs a look that is not older than this. */
const STALE_LOOK_MS = 350;
/** After a shot the next look comes sooner, but never closer than this. */
const HURRY_MS = 35;
/** Looks come faster for this long after a shot. */
const ENGAGED_MS = 1500;
/** People this close to the crosshair are learned in advance, so a shot at them need not wait. */
const LEARN_MARGIN = 0.08;
/** What the server last said about a person in view holds this long. */
const VERDICT_MS = 4000;
/** A name stays over somebody this long after the server last confirmed it. */
const NAME_MS = 5000;
/** The person near the crosshair is asked about again after this long, */
const REASK_MS = 1500;
/** and nobody more often than this (the server answers four times a second at most). */
const ASK_GAP_MS = 400;
/** Gun picture sharpness, stepped down when the phone cannot keep up. */
const GUN_RATIOS = [1.5, 1.1, 0.8];
const SLOW_FRAME_MS = 25;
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
  /** Holds the marks over people. */
  marks: HTMLElement;
  /** apriltag mode: tag outlines. */
  tags: HTMLCanvasElement;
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

/** A hit the phone is sure enough about to show before the server has confirmed it. */
export interface Prediction {
  shotId: string;
  zone: HitZone;
  /** Null when it depends on a helmet nobody knows about yet. */
  damage: number | null;
}

export interface EngineHost {
  /** Living enemies that can be hit now; with a tag or a known player, only that one. */
  prey(who: { tagId: number | null; playerId: string | null }): Prey[];
  onPredict(p: Prediction): void;
  /** A predicted hit did not count after all. */
  onRetract(shotId: string): void;
  serverNow(): number;
  fire(claim: ShotClaimInput): Promise<AmmoResult>;
  /** Asks the server who a person is; undefined when it did not answer. */
  identify(seen: IdentifyInput): Promise<string | null | undefined>;
  /** Name and side of a player, for the mark over them. */
  who(playerId: string): MarkTag | null;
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
  private shopLooks = 0;
  /** When the round started, for `OPENING_MS`. */
  private liveSince = 0;
  rules: EngineRules = { live: false, dead: false, tagMode: false, shopping: false, tagLabel: () => null };

  private readonly aim = new AimModel();
  private readonly memory = new AppearanceMemory();
  private readonly stopBattery: () => void;
  private stream: MediaStream | null = null;
  private kit: VisionKit | null = null;
  private reader: TagReader | null = null;
  private tags: Tag[] = [];
  private tagsAt = -Infinity;
  private raf = 0;
  private lastFrame = 0;
  private stopped = false;

  private readonly timeline = new Timeline();
  private readonly marks: TargetMarks;
  private looking = false;
  private hurry = false;
  private lookWaiters: { at: number; done: () => void }[] = [];
  private lastVision = 0;
  private lastPersonAt = -Infinity;
  private lastShotAt = -Infinity;
  private shown: Aim = NO_AIM;
  private scoped = false;

  private arsenal: Arsenal = {};
  private loadout: Loadout | null = null;
  private weapon: WeaponId = "pistol";
  private readonly clock = new FireClock();
  /** Settles once everything before it has been handed to the network. */
  private outbox: Promise<unknown> = Promise.resolve();
  private readonly inFlight: Partial<Record<WeaponId, number>> = {};
  private busyUntil = 0;
  /** Which person in view each recent shot went to, and what the server made of them. */
  private readonly aimedAt = new Map<string, number>();
  private readonly verdicts = new Map<number, { playerId: string | null; at: number }>();
  /** `Identify`: one question at a time, when the last one went out, and when each person was last asked about. */
  private asking = false;
  private askedAt = -Infinity;
  private readonly asked = new Map<number, number>();

  /** Size of the view: reading it from the page on every frame would force a layout each time. */
  private size = { w: 0, h: 0 };
  private readonly watchSize: ResizeObserver;
  private lastStyle = "";
  private pace = { ms: 16, frames: 0, step: 0 };

  constructor(
    private readonly el: EngineElements,
    private readonly host: EngineHost,
    private readonly particles: Particles,
  ) {
    this.stopBattery = watchBattery((b) => (this.battery = b));
    this.marks = new TargetMarks(el.marks);
    this.watchSize = new ResizeObserver(() => (this.size = { w: el.view.clientWidth, h: el.view.clientHeight }));
    this.watchSize.observe(el.view);
    this.size = { w: el.view.clientWidth, h: el.view.clientHeight };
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
  async loadGun(): Promise<void> {
    try {
      const { Viewmodel } = await import("../../fx/viewmodel.js");
      if (this.stopped) return;
      this.gun = new Viewmodel(this.el.gun);
      this.gun.setRatio(GUN_RATIOS[this.pace.step]!);
      this.gun.equip(this.weapon);
      this.gun.hidden = true;
      this.gun.frame(0, performance.now()); // its shaders, before the first tap
    } catch (e) {
      console.warn("gun view unavailable", e);
    }
  }

  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.stopBattery();
    this.watchSize.disconnect();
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
    this.clock.reset();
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
    const now = performance.now();
    this.clock.press(now);
    this.shootDue(now);
  }

  release(): void {
    this.clock.release();
  }

  private canShoot(now: number): boolean {
    return this.rules.live && !this.rules.dead && now >= this.busyUntil;
  }

  /** Every round due by now, usually none or one. */
  private shootDue(now: number): void {
    const w = this.weapon;
    const spec = WEAPONS[w];
    while (this.canShoot(now)) {
      const at = this.clock.next(w, spec.fireRateMs, spec.auto, now, spec.burst);
      if (at === null || !this.pull(at)) return;
    }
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
    if (!rules.live) this.liveSince = now;
    if (!rules.live || rules.dead) {
      this.clock.stop();
      if (this.aim.aiming) this.setAds(false);
    }
    this.shootDue(now);
    this.aim.step(dt);
    this.keepPace(dt);

    // The picture moves under a crosshair that stays put: recoil really turns the aim (game/aim).
    const px = this.size.h / 100;
    const { kick } = this.aim;
    const zoom = this.zoom();
    const move = `translate3d(${(-kick.x * px).toFixed(2)}px, ${(-kick.y * px).toFixed(2)}px, 0) scale(${zoom.toFixed(4)})`;
    const gap = `${(this.aim.spread(w) * px).toFixed(1)}px`;
    const style = `${move}|${gap}|${this.aim.ads}`;
    if (style !== this.lastStyle) {
      this.lastStyle = style;
      this.el.view.style.transform = move;
      this.el.crosshair.style.setProperty("--gap", gap);
      this.el.crosshair.style.setProperty("--ads", this.aim.ads.toFixed(2));
    }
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
    void this.look(now);
    this.mark(now, zoom);
  }

  /** A phone that cannot draw smoothly gets a coarser gun before it gets a jerky picture. */
  private keepPace(dt: number): void {
    const { pace } = this;
    if (dt > 250 || !this.rules.live) return; // the tab was away, or the gun is not on the screen
    pace.ms += 0.03 * (dt - pace.ms);
    if (++pace.frames < 120 || pace.ms < SLOW_FRAME_MS || pace.step >= GUN_RATIOS.length - 1) return;
    pace.frames = 0;
    pace.step += 1;
    this.gun?.setRatio(GUN_RATIOS[pace.step]!);
  }

  private zoom(): number {
    return OVERSCAN * (1 + (WEAPONS[this.weapon].zoom - 1) * this.aim.ads);
  }

  /** Where in the video frame a view offset points. */
  private point(o: Offset): Point {
    const { video } = this.el;
    return aimPoint(o, {
      videoW: video.videoWidth,
      videoH: video.videoHeight,
      viewW: this.size.w,
      viewH: this.size.h,
      zoom: this.zoom(),
    });
  }

  /** Asks the AI for the next look when its turn comes. One at a time: a slow phone gets fewer, not later ones. */
  private async look(now: number): Promise<void> {
    const { kit, rules } = this;
    const { video } = this.el;
    if (!kit || this.looking || video.readyState < 2 || video.videoWidth === 0) return;
    const target = visionFps({
      live: rules.live,
      dead: rules.dead,
      sincePersonMs: now - this.lastPersonAt,
      batterySaver: batterySaver(this.battery),
      detectMs: this.meter.ms,
      threaded: kit.threaded,
      engaged: this.aim.aiming || now - this.lastShotAt < ENGAGED_MS,
    });
    // Behind the shop nobody is aimed at: a few looks to warm the AI up, then the phone belongs to the shop.
    if (rules.shopping && this.shopLooks >= WARM_UP_LOOKS) return;
    if (now - this.lastVision < (this.hurry ? HURRY_MS : 1000 / target - 2)) return;
    if (rules.live && !this.hurry && now - this.liveSince < OPENING_MS) return;
    this.shopLooks = rules.shopping ? this.shopLooks + 1 : 0;
    this.lastVision = now;
    this.looking = true;
    this.hurry = false;
    try {
      const look = await kit.look(video);
      if (this.stopped) return;
      this.timeline.add(look);
      this.meter.add(look.ms);
      this.stats.frames++;
      this.stats.target = target;
      this.stats.persons = look.persons.length;
      this.stats.model = look.model;
      if (look.persons.length > 0) this.lastPersonAt = look.at;
      const waiting = this.lookWaiters;
      this.lookWaiters = waiting.filter((w) => w.at > look.at);
      for (const w of waiting) if (w.at <= look.at) w.done();
      if (this.reader) {
        // Tags are read off the main thread; the HUD uses the latest finished read.
        this.reader.read(video).then(
          (tags) => {
            this.tags = tags;
            this.tagsAt = look.at;
          },
          () => (this.tags = []),
        );
      } else await this.remember(kit, look.persons);
    } catch (e) {
      if (!this.stopped) console.error("aim frame failed", e);
    } finally {
      this.looking = false;
    }
  }

  /** Learns what the person near the crosshair looks like before the trigger is pulled. */
  private async remember(kit: VisionKit, persons: readonly Person[]): Promise<void> {
    const person = persons[findNear(persons, this.point(this.aim.kick), LEARN_MARGIN)];
    if (person?.trackId === undefined || !this.memory.wants(person.trackId, performance.now())) return;
    const v = await kit.embed(person);
    if (v) this.memory.add(person.trackId, v, performance.now());
    this.ask(person);
  }

  /**
   * Asks the server who the person near the crosshair is, before any shot: their name goes over their head, a teammate
   * is known as one, and the first bullet can be predicted. Only an appearance vector leaves the phone, as with a shot.
   */
  private ask(person: Person): void {
    const { rules } = this;
    const now = performance.now();
    if (person.trackId === undefined || !person.solid || !rules.live || rules.dead || rules.tagMode) return;
    const { trackId, bbox: b } = person;
    if (this.asking || now - this.askedAt < ASK_GAP_MS || now - (this.asked.get(trackId) ?? -Infinity) < REASK_MS) return;
    const vector = this.memory.get(trackId, now);
    if (!vector) return;
    this.asking = true;
    this.askedAt = now;
    if (this.asked.size > 60) this.asked.clear();
    this.asked.set(trackId, now);
    const tall = statureOf(person);
    void this.host
      .identify({
        targetEmbedding: packEmbedding(vector),
        bbox: { x: unit(b.x), y: unit(b.y), w: unit(b.w), h: unit(b.h) },
        stature: tall === null ? null : Math.round(Math.min(4, Math.max(0.02, tall)) * 1e4) / 1e4,
      })
      .then((playerId) => {
        // "Not sure" changes nothing: the name stays until it runs out, and a shot is still predicted. An answer that
        // took so long that a shot has told us more in the meantime is dropped too.
        if (!playerId || (this.verdicts.get(trackId)?.at ?? -Infinity) > now) return;
        if (this.verdicts.size > 60) this.verdicts.clear();
        this.verdicts.set(trackId, { playerId, at: now });
      })
      .finally(() => (this.asking = false));
  }

  private readonly tagOf = (p: Person): MarkTag | null => {
    const v = p.trackId === undefined ? undefined : this.verdicts.get(p.trackId);
    return v && v.playerId !== null && performance.now() - v.at < NAME_MS ? this.host.who(v.playerId) : null;
  };

  /** Resolves when a look taken after `at` is in, or after LOOK_WAIT_MS. */
  private lookAfter(at: number): Promise<void> {
    if (!this.kit || this.timeline.after(at)) return Promise.resolve();
    this.hurry = true;
    return new Promise((resolve) => {
      const entry = { at, done: resolve };
      this.lookWaiters.push(entry);
      setTimeout(() => {
        this.lookWaiters = this.lookWaiters.filter((w) => w !== entry);
        resolve();
      }, LOOK_WAIT_MS);
    });
  }

  /** Marks over people and the state of the crosshair, on every frame: both move with the picture. */
  private mark(now: number, zoom: number): void {
    const { video } = this.el;
    if (!this.kit || video.videoWidth === 0) return;
    const at = this.point(this.aim.kick);
    const persons = this.timeline.at(now);
    const map = coverTransform(video.videoWidth, video.videoHeight, this.size.w, this.size.h);
    const solid = persons.filter((p) => p.solid);
    const aimed = solid[findAimed(solid, at, AIM_TOLERANCE.bullet)] ?? null;
    let next: Aim = { locked: aimed !== null, zone: aimed && hitZoneAt(aimed, at, AIM_TOLERANCE.bullet), tagId: null };
    if (this.reader) {
      const picked: AimedTag | null = pickTag(this.tags, solid, at);
      next = picked ? { locked: true, zone: picked.hitZone, tagId: picked.tag.id } : NO_AIM;
      drawTags(this.el.tags, map, this.tags, picked?.tag ?? null, (tag) =>
        tag === picked?.tag ? null : (this.rules.tagLabel(tag.id) ?? `#${tag.id}`),
      );
    }
    this.marks.update(persons, aimed, map, zoom, this.size.h, this.tagOf);
    this.stats.parts = aimed?.parts !== undefined;
    const { shown } = this;
    if (next.zone !== shown.zone || next.tagId !== shown.tagId || next.locked !== shown.locked) {
      this.host.onAim((this.shown = next));
    }
  }

  // ---- shooting ------------------------------------------------------------------------------------------------

  /** Fires the round that was due at `at` (performance.now()). False when there is none. */
  private pull(at: number): boolean {
    const w = this.weapon;
    const spec = WEAPONS[w];
    const a = this.arsenal[w];
    if (!a || this.el.video.videoWidth === 0) return false;
    // Measured now, not at the start of the frame: a late frame would shift some shots and the server would refuse them.
    const t = this.host.serverNow() - (performance.now() - at);
    const check = trigger(a, t);
    if (check !== "fire") {
      this.clock.stop();
      if (check === "empty") sfx.empty();
      return false;
    }

    // Aim first (this very frame), then let the gun kick.
    const before = this.aim.kick;
    const bullet = this.aim.fire(spec);
    const point = this.point(bullet);
    const from = this.gun?.muzzleOnScreen();
    this.gun?.shoot();
    sfx.shot(w);
    buzz(spec.recoil > 3 ? 45 : 14);
    if (from && !this.scoped) {
      const px = this.size.h / 100;
      this.particles.tracer(from, {
        x: this.size.w / 2 + (bullet.x - before.x) * px,
        y: this.size.h / 2 + (bullet.y - before.y) * px,
      });
    }
    const after = spend(settle(a, t), t);
    if (after.reloadEndsAt === null) this.put(after);
    else this.beginReload(after);

    this.lastShotAt = at;
    this.inFlight[w] = (this.inFlight[w] ?? 0) + 1;
    const geoPose = this.sensors.pose(t);
    const shotId = newShotId();
    void this.inOrder(this.target(shotId, w, point, at), (target) =>
      this.host.fire({ shotId, weaponId: w, t, ...target, geoPose }),
    ).then((res) => {
      if (!res.ok) this.host.onRetract(shotId);
      this.inFlight[w] = Math.max(0, (this.inFlight[w] ?? 1) - 1);
      const local = this.arsenal[w];
      if (res.ok) {
        if (local) this.put(reconcile(local, res.ammo, this.inFlight[w]!));
      } else if (!["fire-rate", "reloading", "bad-state", "not-alive", "not-owned"].includes(res.error)) {
        this.host.onShotError(res.error);
      }
    });
    return true;
  }

  /**
   * Who was where the bullet went, at the moment it was fired: zone + appearance (never the picture), or their tag
   * number in apriltag mode. A hit is shown at once (`predict`); the server has the last word.
   */
  private async target(shotId: string, w: WeaponId, point: Point, at: number): Promise<ShotTarget> {
    const none: ShotTarget = { targetEmbedding: null, bbox: null, stature: null, hitZone: null, tagId: null };
    const { kit, reader, timeline } = this;
    if (!kit) return none;
    try {
      const tolerance = w === "shotgun" || w === "auto-shotgun" ? AIM_TOLERANCE.pellets : AIM_TOLERANCE.bullet;
      if (reader) {
        const fresh = at - this.tagsAt < FRESH_LOOK_MS && at - (timeline.last?.at ?? -Infinity) < FRESH_LOOK_MS;
        let picked = fresh ? pickTag(this.tags, this.solidAt(at), point) : null;
        if (!picked) {
          const reading = withDeadline(reader.read(this.el.video), TAG_WAIT_MS, this.tags);
          await this.lookAfter(at);
          if (!timeline.last || at - timeline.last.at > STALE_LOOK_MS) return none;
          picked = pickTag(await reading, this.solidAt(at), point);
        }
        if (!picked) return none;
        this.predict(shotId, w, picked.hitZone, null, { tagId: picked.tag.id, playerId: null });
        return { ...none, hitZone: picked.hitZone, tagId: picked.tag.id };
      }

      const age = timeline.last ? at - timeline.last.at : Infinity;
      let persons = this.solidAt(at);
      let p = age < FRESH_LOOK_MS ? persons[findAimed(persons, point, tolerance)] : undefined;
      if (!p) {
        // Clearly past everybody: nothing to wait for, and nothing that would hold up the shots behind this one.
        if (age < FRESH_LOOK_MS && findAimed(persons, point, NEAR_MISS) < 0) return none;
        await this.lookAfter(at);
        if (!timeline.last || at - timeline.last.at > STALE_LOOK_MS) return none;
        persons = this.solidAt(at);
        p = persons[findAimed(persons, point, tolerance)];
      }
      const hitZone = p && hitZoneAt(p, point, tolerance);
      if (!p || !hitZone) return none;
      const bbox = { x: unit(p.bbox.x), y: unit(p.bbox.y), w: unit(p.bbox.w), h: unit(p.bbox.h) };
      const tall = statureOf(p);
      const stature = tall === null ? null : Math.round(Math.min(4, Math.max(0.02, tall)) * 1e4) / 1e4;
      const known = p.trackId === undefined ? undefined : this.verdicts.get(p.trackId);
      const playerId = known && at - known.at < VERDICT_MS ? known.playerId : undefined;
      if (p.trackId !== undefined) {
        if (this.aimedAt.size > 40) this.aimedAt.delete(this.aimedAt.keys().next().value!);
        this.aimedAt.set(shotId, p.trackId);
      }
      // Null: the server refused the last shot at this person (a teammate, or nobody it knows).
      if (playerId !== null) this.predict(shotId, w, hitZone, visualRangeM(bbox, stature), { tagId: null, playerId: playerId ?? null });

      // The worker still holds the newest frame: describe them as they are on that one.
      const newest = timeline.last?.persons.find((q) => q.trackId === p.trackId) ?? p;
      const vector =
        this.memory.get(p.trackId, performance.now()) ?? (await withDeadline(kit.embed(newest), EMBED_WAIT_MS, null));
      if (!vector) {
        this.host.onRetract(shotId);
        return none;
      }
      return { targetEmbedding: packEmbedding(vector), bbox, stature, hitZone, tagId: null };
    } catch (e) {
      console.error("shot vision failed", e);
      this.host.onRetract(shotId);
      return none;
    }
  }

  private solidAt(at: number): Person[] {
    return this.timeline.at(at).filter((p) => p.solid);
  }

  /** The server's answer to a shot: the next one at the same person can be predicted better. */
  learn(shotId: string, playerId: string | null): void {
    const trackId = this.aimedAt.get(shotId);
    if (trackId === undefined) return;
    this.aimedAt.delete(shotId);
    this.verdicts.set(trackId, { playerId, at: performance.now() });
  }

  private predict(
    shotId: string,
    w: WeaponId,
    zone: HitZone,
    distanceM: number | null,
    who: { tagId: number | null; playerId: string | null },
  ): void {
    const hit = predictHit(WEAPONS[w], zone, distanceM, this.host.prey(who));
    if (hit) this.host.onPredict({ shotId, zone, damage: hit.damage });
  }
}

type ShotTarget = Pick<ShotClaimInput, "targetEmbedding" | "bbox" | "stature" | "hitZone" | "tagId">;

const unit = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 1e4) / 1e4;

/** `p`, or `fallback` once the deadline has passed or `p` failed. */
function withDeadline<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}
