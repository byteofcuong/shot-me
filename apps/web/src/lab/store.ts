import {
  maxCosine,
  type EmbedderId,
  type LabExport,
  type LabPrediction,
  type LabProfile,
  type LabSample,
} from "@shot-me/shared";

const PROFILES_KEY = "shotme.lab.profiles.v1";
const SAMPLES_KEY = "shotme.lab.samples.v1";
const VERSIONS_KEY = "shotme.lab.versions.v1";

/** Weights for the "combo" score: cos_combo = Σ w² cos_i / Σ w² (cosine of the weighted concatenation). */
export const COMBO_WEIGHTS: Partial<Record<EmbedderId, number>> = { color: 1, mobilenet: 1, osnet: 2 };

export type Versions = Partial<Record<EmbedderId, string>>;

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

/** 4 decimals keeps cosine error < 1e-3 and the profiles within localStorage limits. */
export const compact = (v: Float32Array): number[] => Array.from(v, (x) => Math.round(x * 1e4) / 1e4);

export const loadProfiles = (): LabProfile[] => load(PROFILES_KEY, []);
export const saveProfiles = (p: LabProfile[]): void => save(PROFILES_KEY, p);
export const loadSamples = (): LabSample[] => load(SAMPLES_KEY, []);
export const saveSamples = (s: LabSample[]): void => save(SAMPLES_KEY, s);
export const loadVersions = (): Versions => load(VERSIONS_KEY, {});
export const saveVersions = (v: Versions): void => save(VERSIONS_KEY, v);

/** Cosine against every profile that has embeddings for each embedder, plus the combo score. */
export function predict(
  query: Partial<Record<EmbedderId, Float32Array>>,
  profiles: readonly LabProfile[],
): Partial<Record<EmbedderId, LabPrediction[]>> {
  const out: Partial<Record<EmbedderId, LabPrediction[]>> = {};
  for (const [id, vec] of Object.entries(query) as [EmbedderId, Float32Array][]) {
    const preds = profiles
      .filter((p) => p.embeddings[id]?.length && p.embeddings[id]![0]!.length === vec.length)
      .map((p) => ({ name: p.name, cos: maxCosine(vec, p.embeddings[id]!) }));
    if (preds.length) out[id] = preds.sort((a, b) => b.cos - a.cos);
  }
  const parts = (Object.keys(out) as EmbedderId[]).filter((id) => COMBO_WEIGHTS[id]);
  if (parts.length > 1) {
    const names = profiles.map((p) => p.name).filter((n) => parts.every((id) => out[id]!.some((x) => x.name === n)));
    const wsum = parts.reduce((s, id) => s + COMBO_WEIGHTS[id]! ** 2, 0);
    out.combo = names
      .map((name) => ({
        name,
        cos: parts.reduce((s, id) => s + COMBO_WEIGHTS[id]! ** 2 * out[id]!.find((x) => x.name === name)!.cos, 0) / wsum,
      }))
      .sort((a, b) => b.cos - a.cos);
  }
  return out;
}

export function buildExport(profiles: LabProfile[], samples: LabSample[], versions: Versions): LabExport {
  return { kind: "shotme-lab", version: 1, embedderVersions: versions, profiles, samples };
}

/**
 * Merges imported profiles (same name = replaced). Embeddings whose embedder version differs from ours are
 * dropped, because vectors from different models are not comparable (ontology I9).
 */
export function mergeImport(current: LabProfile[], data: unknown, versions: Versions): { profiles: LabProfile[]; added: number } {
  const d = data as Partial<LabExport>;
  if (d?.kind !== "shotme-lab" || !Array.isArray(d.profiles)) throw new Error("not a Shot Me lab file");
  const theirs = d.embedderVersions ?? {};
  const cleaned = d.profiles.map((p) => ({
    ...p,
    embeddings: Object.fromEntries(
      Object.entries(p.embeddings).filter(([id]) => theirs[id as EmbedderId] === versions[id as EmbedderId]),
    ),
  }));
  const names = new Set(cleaned.map((p) => p.name));
  return { profiles: [...current.filter((p) => !names.has(p.name)), ...cleaned], added: cleaned.length };
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** iOS Safari handles the share sheet better than downloads; fall back to a download link. */
export async function shareOrDownload(filename: string, data: unknown): Promise<void> {
  const file = new File([JSON.stringify(data)], filename, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return;
    }
  }
  downloadJson(filename, data);
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const m = ua.match(/iPhone OS [\d_]+|Android [\d.]+; [^;)]+|Mac OS X [\d_]+|Windows NT [\d.]+/);
  return (m?.[0] ?? ua.slice(0, 40)).replace(/_/g, ".");
}
