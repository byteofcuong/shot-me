import { shiftPerson } from "./tracker.js";
import type { Person } from "./types.js";

export interface Look {
  /** performance.now() of the moment the frame was taken from the video. */
  at: number;
  persons: Person[];
}

/** Looks further apart than this say nothing about the time between them. */
const MAX_GAP_MS = 600;
/** How far ahead of the last look a person's movement is carried on. */
const AHEAD_MS = 160;
const KEEP = 12;

const centre = (p: Person) => ({ x: p.bbox.x + p.bbox.w / 2, y: p.bbox.y + p.bbox.h / 2 });

/** `from` and `to` are the same person at two times; `k` = 0 at the first, 1 at the second, more = beyond it. */
function between(from: Person, to: Person, k: number): Person {
  const [a, b] = [centre(from), centre(to)];
  const base = k < 0.5 ? from : to;
  const c = centre(base);
  const moved = shiftPerson(base, a.x + (b.x - a.x) * k - c.x, a.y + (b.y - a.y) * k - c.y);
  return { ...moved, solid: to.solid ?? true };
}

/**
 * Where everybody was at a given moment. A look takes a while and comes only every 70 ms or so, but the picture never
 * stops moving: a shot is judged against the instant the trigger was pulled, from the looks before and after it.
 */
export class Timeline {
  private looks: Look[] = [];

  add(look: Look): void {
    this.looks.push(look);
    if (this.looks.length > KEEP) this.looks.shift();
  }

  get last(): Look | null {
    return this.looks[this.looks.length - 1] ?? null;
  }

  clear(): void {
    this.looks = [];
  }

  /** The first look taken at or after `t`, if it is in yet. */
  after(t: number): Look | null {
    return this.looks.find((l) => l.at >= t) ?? null;
  }

  at(t: number): Person[] {
    const i = this.looks.findIndex((l) => l.at >= t);
    const next = i < 0 ? null : this.looks[i]!;
    const prev = i < 0 ? this.last : (this.looks[i - 1] ?? null);
    if (next) {
      const usable = prev && next.at - prev.at <= MAX_GAP_MS ? prev : null;
      const k = usable ? (t - usable.at) / (next.at - usable.at) : 1;
      // Somebody missing from the later look had left, or was never there.
      return next.persons.map((p) => {
        const was = usable?.persons.find((q) => q.trackId === p.trackId);
        return was ? between(was, p, k) : p;
      });
    }
    if (!prev) return [];
    const older = this.looks[this.looks.length - 2];
    const span = older ? prev.at - older.at : 0;
    if (!older || span <= 0 || span > MAX_GAP_MS) return prev.persons;
    const ahead = Math.min(t - prev.at, AHEAD_MS);
    return prev.persons.map((p) => {
      const was = older.persons.find((q) => q.trackId === p.trackId);
      return was ? between(was, p, 1 + ahead / span) : p;
    });
  }
}
