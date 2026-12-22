import type { Person, Rect } from "./types.js";
import { contains } from "./zones.js";

/**
 * Follows people across frames and merges the two detectors (ADR 0007). Pure: time comes in as an argument.
 *
 * - A pose and a body box of the same person become one track, and the pose wins while it is fresh, because its zones
 *   are exact. With the head hidden the pose model often returns a squashed or doubled skeleton, though, so a pose that
 *   covers too little of a recent body box is thrown away and the body box is used instead.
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
};

export interface Detected {
  person: Person;
  /** Detector confidence in [0, 1]. */
  score: number;
}

interface Track {
  id: number;
  person: Person;
  score: number;
  seenAt: number;
  poseAt: number;
  /** Last confident body box. */
  body: { person: Person; at: number } | null;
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

export class PersonTracker {
  private tracks: Track[] = [];
  private nextId = 1;

  update(source: "pose" | "body", found: readonly Detected[], now: number): void {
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
    for (const det of found) {
      if (usedDets.has(det)) continue;
      this.tracks.push({
        id: this.nextId++,
        person: det.person,
        score: det.score,
        seenAt: now,
        poseAt: source === "pose" ? now : -Infinity,
        body: source === "body" && det.score >= TRACKER.sureScore ? { person: det.person, at: now } : null,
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

  private absorb(t: Track, det: Detected, source: "pose" | "body", now: number): void {
    const dt = now - t.seenAt;
    t.hits += 1;
    t.score = Math.max(t.score * 0.9, det.score);
    if (source === "body") {
      if (det.score >= TRACKER.sureScore) t.body = { person: det.person, at: now };
      const poseHolds =
        now - t.poseAt < TRACKER.poseFreshMs && cover(det.person.bbox, t.person.bbox) >= TRACKER.minCover;
      if (poseHolds) {
        // The pose is still good: keep its shape at the predicted place.
        t.person = this.predict(t, now);
        t.seenAt = now;
        return;
      }
    } else if (t.body && now - t.body.at <= TRACKER.bodyFreshMs) {
      if (cover(t.body.person.bbox, det.person.bbox) < TRACKER.minCover) {
        // A broken skeleton still proves someone is there; their shape comes from the body box.
        if (t.person.landmarks.length > 0) {
          t.person = t.body.person;
          t.vx = t.vy = 0;
        } else t.person = this.predict(t, now);
        t.poseAt = Math.min(t.poseAt, now - TRACKER.poseFreshMs);
        t.seenAt = now;
        return;
      }
    }
    // Speed only between boxes of the same model: the two models draw the box differently.
    const sameKind = t.person.landmarks.length > 0 === (source === "pose");
    if (sameKind && dt > 0) {
      const [a, b] = [centre(t.person.bbox), centre(det.person.bbox)];
      const k = 0.5;
      t.vx += k * ((b.x - a.x) / dt - t.vx);
      t.vy += k * ((b.y - a.y) / dt - t.vy);
    }
    t.person = det.person;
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
      .map((t) => ({ ...this.predict(t, now), trackId: t.id }));
  }

  reset(): void {
    this.tracks = [];
  }
}
