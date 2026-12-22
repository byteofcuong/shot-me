import type { Person, Rect } from "./types.js";
import { contains } from "./zones.js";

/**
 * Follows people across frames and merges the two detectors (ADR 0007). Pure: time comes in as an argument.
 *
 * - A pose and a body box of the same person become one track, and the pose wins while it is fresh, because its zones
 *   are exact. With the head hidden the pose model often returns a squashed or doubled skeleton, though, so a pose that
 *   covers too little of a recent body box is thrown away and the body box is used instead.
 * - When the phone comes up in front of the face the pose model lets go, and a box alone says little about where the head
 *   is. The last good pose is therefore stretched along with the body box for a while (`fitMs`).
 * - Only a `solid` person can be shot: the body detector has to agree that this is a person at all, because the pose
 *   model also sees skeletons in chairs and bushes, and the person must not have been missed twice in a row.
 * - A person missed for a moment (motion blur, phone in front of the face, the other detector's turn) stays for
 *   HOLD_MS, moved along at their last speed, so the aim lock does not flicker.
 */
export const TRACKER = {
  /** A track nobody confirmed for this long is dropped. */
  holdMs: 450,
  /** Body boxes do not replace a pose younger than this; they only prove the person is still there. */
  poseFreshMs: 260,
  /** Body detections below this score must be seen twice before they count. */
  sureScore: 0.5,
  minIou: 0.22,
  /** A body box this recent vouches for the person and checks their pose. */
  bodyFreshMs: 700,
  /** Share of the body box a believable pose covers. */
  minCover: 0.55,
  /** A pose seen together with a body box follows that box for this long after the pose model lost it. */
  fitMs: 1500,
  /** Trust from the body detector needed to be shot at. A sure sighting gives 2, a weak one 1; not being there costs 2. */
  minTrust: 2,
  maxTrust: 4,
  /** Looks in a row that may miss a person before bullets pass through. */
  maxMisses: 1,
};

export interface Detected {
  person: Person;
  /** Detector confidence in [0, 1]. */
  score: number;
}

interface Track {
  id: number;
  person: Person;
  /** Which model gave `person` its place. */
  kind: "pose" | "body";
  score: number;
  seenAt: number;
  trust: number;
  misses: number;
  /** The last pose that a body box confirmed at the same moment. */
  fit: { pose: Person; box: Rect; at: number } | null;
  poseAt: number;
  /** Last confident body box. */
  body: { person: Person; box: Rect; at: number } | null;
  hits: number;
  /** Box centre speed, frame fractions per ms. */
  vx: number;
  vy: number;
}

const area = (r: Rect) => r.w * r.h;
const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export function iou(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (area(a) + area(b) - w * h);
}

/** Share of `of` that `by` covers, in [0, 1]. */
export function cover(of: Rect, by: Rect): number {
  const w = Math.min(of.x + of.w, by.x + by.w) - Math.max(of.x, by.x);
  const h = Math.min(of.y + of.h, by.y + by.h) - Math.max(of.y, by.y);
  return w <= 0 || h <= 0 || area(of) === 0 ? 0 : (w * h) / area(of);
}

/** Share of the size of `of` that `by` has, wherever the two are: people move between two looks. */
const sizeShare = (of: Rect, by: Rect) => Math.min(1, by.w / of.w) * Math.min(1, by.h / of.h);

/** IoU, or a passing grade when one box sits inside the other (half a body found by one model, all by the other). */
function affinity(a: Rect, b: Rect): number {
  const v = iou(a, b);
  const small = area(a) < area(b) ? a : b;
  const big = small === a ? b : a;
  const nested = contains(big, centre(small)) && area(small) > area(big) * 0.2 && Math.abs(centre(a).x - centre(b).x) < big.w * 0.3;
  return nested ? Math.max(v, TRACKER.minIou + 0.01) : v;
}

function shiftRect(r: Rect, dx: number, dy: number): Rect {
  return { ...r, x: r.x + dx, y: r.y + dy };
}

export function shiftPerson(p: Person, dx: number, dy: number): Person {
  if (dx === 0 && dy === 0) return p;
  return {
    ...p,
    bbox: shiftRect(p.bbox, dx, dy),
    landmarks: p.landmarks.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy })),
    ...(p.parts && {
      parts: {
        head: shiftRect(p.parts.head, dx, dy),
        torso: shiftRect(p.parts.torso, dx, dy),
        legs: shiftRect(p.parts.legs, dx, dy),
      },
    }),
  };
}

/** Moves and stretches a pose the way its body box went from `from` to `to`; null when the box changed its shape. */
export function warp(p: Person, from: Rect, to: Rect): Person | null {
  const [sx, sy] = [to.w / from.w, to.h / from.h];
  if (!(sx > 0 && sy > 0) || Math.abs(Math.log(sx / sy)) > 0.25) return null;
  const x = (v: number) => to.x + (v - from.x) * sx;
  const y = (v: number) => to.y + (v - from.y) * sy;
  return {
    ...p,
    bbox: { x: x(p.bbox.x), y: y(p.bbox.y), w: p.bbox.w * sx, h: p.bbox.h * sy },
    landmarks: p.landmarks.map((l) => ({ ...l, x: x(l.x), y: y(l.y) })),
  };
}

const WHOLE: Rect = { x: 0, y: 0, w: 1, h: 1 };

export class PersonTracker {
  private tracks: Track[] = [];
  private nextId = 1;

  /** `hasBody`: false when the body detector could not load; the pose model then has to be believed on its own. */
  constructor(private readonly hasBody = true) {}

  /** `area`: the part of the frame the model looked at. */
  update(source: "pose" | "body", found: readonly Detected[], now: number, area = WHOLE): void {
    const pairs: { track: Track; det: Detected; fit: number }[] = [];
    for (const track of this.tracks) {
      const at = this.predict(track, now).bbox;
      for (const det of found) {
        const fit = affinity(at, det.person.bbox);
        if (fit > TRACKER.minIou) pairs.push({ track, det, fit });
      }
    }
    pairs.sort((a, b) => b.fit - a.fit);
    const usedTracks = new Set<Track>();
    const usedDets = new Set<Detected>();
    for (const { track, det } of pairs) {
      if (usedTracks.has(track) || usedDets.has(det)) continue;
      usedTracks.add(track);
      usedDets.add(det);
      this.absorb(track, det, source, now);
    }
    for (const t of this.tracks) {
      if (usedTracks.has(t) || cover(this.predict(t, now).bbox, area) < 0.9) continue;
      if (source === "body") t.trust = Math.max(0, t.trust - 2);
      // The pose model never saw this one in the first place: its silence says nothing.
      else if (t.kind === "body") continue;
      t.misses += 1;
    }
    for (const det of found) {
      if (usedDets.has(det)) continue;
      this.tracks.push({
        id: this.nextId++,
        person: det.person,
        kind: source,
        score: det.score,
        seenAt: now,
        trust: this.trustIn(source, det),
        misses: 0,
        fit: null,
        poseAt: source === "pose" ? now : -Infinity,
        body: source === "body" && det.score >= TRACKER.sureScore ? { person: det.person, box: det.person.bbox, at: now } : null,
        hits: 1,
        vx: 0,
        vy: 0,
      });
    }
    this.tracks = this.tracks.filter((t) => now - t.seenAt <= TRACKER.holdMs);
    this.dropDoubles(now);
  }

  /**
   * The pose model sometimes finds one person twice. Two people the body detector tells apart are never merged; of two
   * tracks on the same spot, the one without a body box goes, or the newer one.
   */
  private dropDoubles(now: number): void {
    const vouched = (t: Track) => t.body !== null && now - t.body.at <= TRACKER.bodyFreshMs;
    const gone = new Set<Track>();
    for (const a of this.tracks) {
      for (const b of this.tracks) {
        if (a.id >= b.id || gone.has(a) || gone.has(b) || (vouched(a) && vouched(b))) continue;
        const [ra, rb] = [a.person.bbox, b.person.bbox];
        if (Math.max(cover(ra, rb), cover(rb, ra)) < 0.7) continue;
        gone.add(vouched(b) ? a : b);
      }
    }
    if (gone.size) this.tracks = this.tracks.filter((t) => !gone.has(t));
  }

  private trustIn(source: "pose" | "body", det: Detected): number {
    if (source === "pose") return this.hasBody ? 0 : 1;
    return det.score >= TRACKER.sureScore ? 2 : 1;
  }

  private absorb(t: Track, seen: Detected, source: "pose" | "body", now: number): void {
    const dt = now - t.seenAt;
    let det = seen;
    const box = seen.person.bbox;
    t.hits += 1;
    t.misses = 0;
    t.trust = Math.min(TRACKER.maxTrust, t.trust + this.trustIn(source, det));
    t.score = Math.max(t.score * 0.9, det.score);
    if (source === "body") {
      const poseHolds =
        now - t.poseAt < TRACKER.poseFreshMs && cover(box, t.person.bbox) >= TRACKER.minCover;
      if (poseHolds) {
        // The pose is still good: keep its shape at the predicted place.
        t.person = this.predict(t, now);
        t.seenAt = now;
        t.fit = { pose: t.person, box, at: now };
        if (det.score >= TRACKER.sureScore) t.body = { person: det.person, box, at: now };
        return;
      }
      const known = t.fit && now - t.fit.at <= TRACKER.fitMs ? warp(t.fit.pose, t.fit.box, box) : null;
      if (known) det = { ...det, person: known };
      if (det.score >= TRACKER.sureScore) t.body = { person: det.person, box, at: now };
    } else if (t.body && now - t.body.at <= TRACKER.bodyFreshMs) {
      if (sizeShare(t.body.box, box) < TRACKER.minCover) {
        // A broken skeleton still proves someone is there; their shape comes from the body box.
        if (t.kind === "pose") {
          const dt = now - t.body.at;
          t.person = shiftPerson(t.body.person, t.vx * dt, t.vy * dt);
          t.kind = "body";
        } else t.person = this.predict(t, now);
        t.poseAt = Math.min(t.poseAt, now - TRACKER.poseFreshMs);
        t.seenAt = now;
        return;
      }
    }
    // Speed only between boxes of the same model: the two models draw the box differently.
    if (t.kind === source && dt > 0) {
      const [a, b] = [centre(t.person.bbox), centre(det.person.bbox)];
      const k = 0.5;
      t.vx += k * ((b.x - a.x) / dt - t.vx);
      t.vy += k * ((b.y - a.y) / dt - t.vy);
    }
    t.person = det.person;
    t.kind = source;
    t.seenAt = now;
    if (source === "pose") t.poseAt = now;
  }

  private predict(t: Track, now: number): Person {
    const dt = Math.min(now - t.seenAt, TRACKER.holdMs);
    return dt <= 0 ? t.person : shiftPerson(t.person, t.vx * dt, t.vy * dt);
  }

  /** Everyone believed to be in view at `now`, each with their `trackId`. */
  persons(now: number): Person[] {
    return this.tracks
      .filter((t) => now - t.seenAt <= TRACKER.holdMs)
      .filter((t) => t.poseAt > -Infinity || t.score >= TRACKER.sureScore || t.hits >= 2)
      .map((t) => ({ ...this.predict(t, now), trackId: t.id, solid: this.solid(t) }));
  }

  private solid(t: Track): boolean {
    return t.trust >= TRACKER.minTrust && t.misses <= TRACKER.maxMisses;
  }

  /** The pose model has this person firmly, so the body detector is not needed much. */
  poseHolds(trackId: number | undefined): boolean {
    const t = this.tracks.find((x) => x.id === trackId);
    return t !== undefined && t.kind === "pose" && t.misses === 0 && this.solid(t);
  }

  reset(): void {
    this.tracks = [];
  }
}
