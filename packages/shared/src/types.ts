/** Names follow docs/ontology.md. */

export type TeamId = "red" | "blue";

export type HitZone = "head" | "torso" | "limb";

/** GPS + compass reading at one moment. Sent to the server, never stored after a match. */
export interface GeoPose {
  lat: number;
  lng: number;
  /** GPS horizontal accuracy, metres (1 sigma as reported by the browser). */
  accuracyM: number;
  /** Compass heading the camera is pointing at, degrees clockwise from true north. Null when unknown. */
  headingDeg: number | null;
  /** Reported or estimated heading error, degrees. Null when unknown. */
  headingAccuracyDeg: number | null;
  /** Client timestamp, ms since epoch. */
  t: number;
}

/** L2-normalised appearance embedding. */
export type Embedding = readonly number[] | Float32Array;
