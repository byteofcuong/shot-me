import {
  decideFromScores,
  fuseScores,
  LAB_DISTANCES,
  LAB_LIGHTS,
  type EmbedderId,
  type FusionDecision,
  type LabDistance,
  type LabLight,
  type LabPrediction,
  type LabProfile,
  type LabSample,
} from "@shot-me/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { CameraStartError, startCamera, stopCamera } from "../camera/camera.js";
import { vi } from "../i18n/vi.js";
import type { Delegate } from "../vision/assets.js";
import { cropPerson } from "../vision/crop.js";
import { PersonDetector } from "../vision/detector.js";
import { colorEmbedder } from "../vision/embedders/color.js";
import { createMobilenetEmbedder } from "../vision/embedders/mobilenet.js";
import { createOsnetEmbedder } from "../vision/embedders/osnet.js";
import type { Embedder } from "../vision/embedders/types.js";
import type { Person } from "../vision/types.js";
import { coverTransform, findAimed, goodForEnrolment, hitZoneAt } from "../vision/zones.js";
import {
  buildExport,
  compact,
  deviceLabel,
  loadProfiles,
  loadSamples,
  loadVersions,
  mergeImport,
  predict,
  saveProfiles,
  saveSamples,
  saveVersions,
  shareOrDownload,
  type Versions,
} from "./store.js";
import "./lab.css";

const t = vi.lab;
const AIM = { x: 0.5, y: 0.5 };
const TARGET_FPS = 15;
const SCAN_MS = 8000;
const SCAN_INTERVAL_MS = 300;
const SCAN_MAX = 24;
const PREDICTION_MAX_AGE_MS = 600;

type Tab = "scan" | "identify" | "data";
type Phase = "setup" | "loading" | "running" | "error";

interface Stats {
  fps: number;
  detectMs: number;
  persons: number;
  embedMs: Partial<Record<EmbedderId, number>>;
}

interface Prediction {
  at: number;
  predictions: Partial<Record<EmbedderId, LabPrediction[]>>;
  embedMs: Partial<Record<EmbedderId, number>>;
  detectMs: number;
  fps: number;
}

interface ScanState {
  name: string;
  until: number;
  lastAt: number;
  embeddings: Partial<Record<EmbedderId, number[][]>>;
  count: number;
}

/** Best embedder available for the verdict preview: the combo when present. */
function verdictFor(
  preds: Partial<Record<EmbedderId, LabPrediction[]>>,
): { id: EmbedderId; d: FusionDecision } | null {
  const id = (["combo", "osnet", "mobilenet", "color"] as EmbedderId[]).find((k) => preds[k]?.length);
  if (!id) return null;
  const raw = preds[id]!.map((p) => ({ playerId: p.name, isEnemy: true, reid: p.cos, geo: 1 }));
  return { id, d: decideFromScores(fuseScores(raw)) };
}

export function LabPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<PersonDetector | null>(null);
  const embeddersRef = useRef<Embedder[]>([]);
  const rafRef = useRef(0);
  const profilesRef = useRef<LabProfile[]>(loadProfiles());
  const scanRef = useRef<ScanState | null>(null);
  const predictionRef = useRef<Prediction | null>(null);
  const tabRef = useRef<Tab>("scan");

  const [phase, setPhase] = useState<Phase>("setup");
  const [error, setError] = useState("");
  const [delegate, setDelegate] = useState<Delegate>("GPU");
  const [usedDelegate, setUsedDelegate] = useState<Delegate | null>(null);
  const [osnetMissing, setOsnetMissing] = useState(false);
  const [tab, setTab] = useState<Tab>("scan");
  const [profiles, setProfiles] = useState<LabProfile[]>(profilesRef.current);
  const [samples, setSamples] = useState<LabSample[]>(loadSamples);
  const [stats, setStats] = useState<Stats>({ fps: 0, detectMs: 0, persons: 0, embedMs: {} });
  const [live, setLive] = useState<Prediction | null>(null);
  const [scanName, setScanName] = useState("");
  const [scanProgress, setScanProgress] = useState<{ count: number; active: boolean } | null>(null);
  const [distance, setDistance] = useState<LabDistance>("3m");
  const [light, setLight] = useState<LabLight>("sun");
  const [toast, setToast] = useState("");

  tabRef.current = tab;

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 1800);
  }, []);

  const updateProfiles = useCallback((next: LabProfile[]) => {
    profilesRef.current = next;
    saveProfiles(next);
    setProfiles(next);
  }, []);

  const updateSamples = useCallback((next: LabSample[]) => {
    saveSamples(next);
    setSamples(next);
  }, []);

  // ---- frame loop -------------------------------------------------------------------------------------
  const loop = useCallback(() => {
    let processing = false;
    let lastFrame = 0;
    let lastPublish = 0;
    let fps = 0;

    const draw = (persons: Person[], aimed: number) => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
      if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const map = coverTransform(video.videoWidth, video.videoHeight, w, h);
      persons.forEach((p, i) => {
        const a = map({ x: p.bbox.x, y: p.bbox.y });
        const b = map({ x: p.bbox.x + p.bbox.w, y: p.bbox.y + p.bbox.h });
        ctx.lineWidth = i === aimed ? 3 : 1.5;
        ctx.strokeStyle = i === aimed ? "#ff4d3d" : "rgba(255,255,255,0.7)";
        ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.fillStyle = "rgba(120,220,255,0.9)";
        for (const l of p.landmarks) {
          if (l.visibility < 0.5) continue;
          const q = map(l);
          ctx.fillRect(q.x - 2, q.y - 2, 4, 4);
        }
        if (i === aimed) {
          ctx.fillStyle = "#ff4d3d";
          ctx.font = "600 14px system-ui";
          ctx.fillText(hitZoneAt(p, AIM) ?? "", a.x + 4, a.y - 6);
        }
      });
    };

    const tick = async (now: number) => {
      rafRef.current = requestAnimationFrame(tick);
      const video = videoRef.current;
      const detector = detectorRef.current;
      if (processing || !video || !detector || video.readyState < 2) return;
      if (now - lastFrame < 1000 / TARGET_FPS - 2) return;
      processing = true;
      try {
        const dt = now - lastFrame;
        lastFrame = now;
        fps = fps === 0 ? 1000 / dt : fps * 0.9 + (1000 / dt) * 0.1;

        const det = detector.detect(video, now);
        const aimed = findAimed(det.persons, AIM);
        draw(det.persons, aimed);

        const scan = scanRef.current;
        const wantScan = scan !== null && now - scan.lastAt >= SCAN_INTERVAL_MS;
        const wantIdentify = tabRef.current === "identify" && profilesRef.current.length > 0;
        const target = aimed >= 0 ? det.persons[aimed]! : null;
        const embedMs: Partial<Record<EmbedderId, number>> = {};
        let vectors: Partial<Record<EmbedderId, Float32Array>> | null = null;

        if (target && (wantScan ? goodForEnrolment(target) : wantIdentify)) {
          const crop = cropPerson(video, target);
          // Start every embedder synchronously (they read the shared crop before awaiting), then await.
          const jobs = embeddersRef.current.map((e) => {
            const t0 = performance.now();
            return Promise.resolve(e.embed(crop)).then((v) => {
              embedMs[e.id] = performance.now() - t0;
              return [e.id, v] as const;
            });
          });
          vectors = Object.fromEntries(await Promise.all(jobs));
        }

        if (scan) {
          if (vectors && wantScan) {
            for (const [id, v] of Object.entries(vectors) as [EmbedderId, Float32Array][]) {
              (scan.embeddings[id] ??= []).push(compact(v));
            }
            scan.count++;
            scan.lastAt = now;
          }
          const done = performance.now() > scan.until || scan.count >= SCAN_MAX;
          setScanProgress({ count: scan.count, active: !done });
          if (done) {
            scanRef.current = null;
            if (scan.count > 0) {
              const profile: LabProfile = {
                name: scan.name,
                device: deviceLabel(),
                embeddings: scan.embeddings,
              };
              updateProfiles([...profilesRef.current.filter((p) => p.name !== scan.name), profile]);
            }
          }
        }

        if (vectors && wantIdentify) {
          predictionRef.current = {
            at: performance.now(),
            predictions: predict(vectors, profilesRef.current),
            embedMs,
            detectMs: det.ms,
            fps,
          };
        } else if (!target) {
          predictionRef.current = null;
        }

        if (now - lastPublish > 250) {
          lastPublish = now;
          setStats({ fps, detectMs: det.ms, persons: det.persons.length, embedMs });
          setLive(predictionRef.current);
        }
      } finally {
        processing = false;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [updateProfiles]);

  const start = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setPhase("loading");
    try {
      streamRef.current = await startCamera(video);
    } catch (e) {
      setError(t.errors[e instanceof CameraStartError ? e.code : "unknown"] ?? t.errors.unknown!);
      setPhase("error");
      return;
    }
    try {
      const detector = await PersonDetector.create(delegate);
      detectorRef.current = detector;
      setUsedDelegate(detector.delegate);
      const [mobilenet, osnet] = await Promise.all([
        createMobilenetEmbedder(detector.delegate).catch(
          (e) => (console.warn("mobilenet unavailable", e), null),
        ),
        createOsnetEmbedder().catch((e) => (console.warn("osnet unavailable", e), null)),
      ]);
      setOsnetMissing(osnet === null);
      const embedders = [colorEmbedder, mobilenet, osnet].filter((e): e is Embedder => e !== null);
      embeddersRef.current = embedders;
      const versions: Versions = Object.fromEntries(embedders.map((e) => [e.id, e.version]));
      const previous = loadVersions();
      // Profiles from another model version are not comparable: drop those embeddings.
      const stale = (Object.keys(previous) as EmbedderId[]).filter((id) => previous[id] !== versions[id]);
      if (stale.length) {
        updateProfiles(
          profilesRef.current.map((p) => ({
            ...p,
            embeddings: Object.fromEntries(
              Object.entries(p.embeddings).filter(([id]) => !stale.includes(id as EmbedderId)),
            ),
          })),
        );
      }
      saveVersions(versions);
      setPhase("running");
      loop();
    } catch (e) {
      console.error(e);
      setError(t.errors.model!);
      setPhase("error");
    }
  }, [delegate, loop, updateProfiles]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      stopCamera(streamRef.current, videoRef.current);
      detectorRef.current?.close();
      embeddersRef.current.forEach((e) => e.close?.());
    },
    [],
  );

  // ---- actions ---------------------------------------------------------------------------------------
  const startScan = () => {
    const name = scanName.trim();
    if (!name) return;
    scanRef.current = { name, until: performance.now() + SCAN_MS, lastAt: 0, embeddings: {}, count: 0 };
    setScanProgress({ count: 0, active: true });
  };

  const label = (truth: string | null) => {
    const p = predictionRef.current;
    if (!p || performance.now() - p.at > PREDICTION_MAX_AGE_MS) {
      flash(t.identify.noTarget);
      return;
    }
    const sample: LabSample = {
      t: Date.now(),
      truth,
      distance,
      light,
      device: deviceLabel(),
      predictions: p.predictions,
      detectMs: Math.round(p.detectMs * 10) / 10,
      embedMs: Object.fromEntries(Object.entries(p.embedMs).map(([k, v]) => [k, Math.round(v * 10) / 10])),
      fps: Math.round(p.fps * 10) / 10,
    };
    updateSamples([...samples, sample]);
    if (navigator.vibrate) navigator.vibrate(30);
    flash(t.identify.saved(truth ?? t.identify.nobody));
  };

  const exportAll = () =>
    shareOrDownload(
      `shotme-lab-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`,
      buildExport(profiles, samples, loadVersions()),
    );
  const exportProfiles = () =>
    shareOrDownload("shotme-profiles.json", buildExport(profiles, [], loadVersions()));
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const r = mergeImport(profilesRef.current, JSON.parse(await file.text()), loadVersions());
      updateProfiles(r.profiles);
      flash(t.data.imported(r.added));
    } catch {
      flash(t.data.importError);
    }
  };

  // ---- render ----------------------------------------------------------------------------------------
  const verdict = live ? verdictFor(live.predictions) : null;

  return (
    <div className="lab">
      <video ref={videoRef} className="lab-video" playsInline muted />
      <canvas ref={canvasRef} className="lab-overlay" />
      {phase === "running" && <div className="crosshair" aria-hidden />}

      {phase !== "running" && (
        <div className="lab-setup">
          <a href="#/" className="link">
            {t.back}
          </a>
          <h1>{t.title}</h1>
          <p className="muted">{t.intro}</p>
          <fieldset>
            <legend>{t.delegate}</legend>
            {(["GPU", "CPU"] as Delegate[]).map((d) => (
              <label key={d} className="radio">
                <input type="radio" checked={delegate === d} onChange={() => setDelegate(d)} />
                {d === "GPU" ? t.gpu : t.cpu}
              </label>
            ))}
          </fieldset>
          {phase === "error" && <p className="error">{error}</p>}
          <button className="btn primary" onClick={start} disabled={phase === "loading"}>
            {phase === "loading" ? t.loading : t.start}
          </button>
          <p className="note">{vi.privacy}</p>
        </div>
      )}

      {phase === "running" && (
        <>
          <div className="lab-stats">
            <span>
              {t.stats.fps} {stats.fps.toFixed(0)}
            </span>
            <span>
              {t.stats.detect} {stats.detectMs.toFixed(0)}ms
            </span>
            <span>
              {t.stats.persons} {stats.persons}
            </span>
            <span>{usedDelegate}</span>
            {Object.entries(stats.embedMs).map(([id, ms]) => (
              <span key={id}>
                {id} {ms!.toFixed(0)}ms
              </span>
            ))}
          </div>
          {osnetMissing && <div className="lab-banner">{t.osnetMissing}</div>}
          {toast && <div className="toast">{toast}</div>}

          <section className="lab-panel">
            <nav className="tabs">
              {(Object.keys(t.tabs) as Tab[]).map((k) => (
                <button key={k} className={k === tab ? "active" : ""} onClick={() => setTab(k)}>
                  {t.tabs[k]}
                </button>
              ))}
            </nav>

            {tab === "scan" && (
              <div className="tab-body">
                <div className="row">
                  <input
                    value={scanName}
                    onChange={(e) => setScanName(e.target.value)}
                    placeholder={t.scan.namePlaceholder}
                    aria-label={t.scan.name}
                    disabled={scanProgress?.active}
                  />
                  <button
                    className="btn primary small"
                    onClick={startScan}
                    disabled={!scanName.trim() || scanProgress?.active}
                  >
                    {t.scan.start}
                  </button>
                </div>
                {scanProgress?.active && (
                  <p className="muted">
                    {t.scan.scanning} · {t.scan.captured(scanProgress.count)}
                    {stats.persons === 0 && <> · {t.scan.needPerson}</>}
                  </p>
                )}
                <h3>{t.scan.profiles}</h3>
                {profiles.length === 0 && <p className="muted">{t.scan.empty}</p>}
                <ul className="profiles">
                  {profiles.map((p) => (
                    <li key={p.name}>
                      <b>{p.name}</b>
                      <span className="muted">
                        {t.scan.samples(
                          Math.max(0, ...Object.values(p.embeddings).map((e) => e?.length ?? 0)),
                        )}
                      </span>
                      <button
                        className="link"
                        onClick={() => updateProfiles(profiles.filter((x) => x.name !== p.name))}
                      >
                        {t.scan.remove}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {tab === "identify" && (
              <div className="tab-body">
                {profiles.length < 2 ? (
                  <p className="muted">{t.identify.needProfiles}</p>
                ) : (
                  <>
                    <div className="ranking">
                      {!live && <p className="muted">{t.identify.noTarget}</p>}
                      {verdict && (
                        <p className={`verdict ${verdict.d.kind}`}>
                          {t.identify.verdict[verdict.d.kind]}{" "}
                          {verdict.d.kind === "hit" ? verdict.d.targetId : verdict.d.reason}{" "}
                          <small>({verdict.id})</small>
                        </p>
                      )}
                      {live &&
                        (Object.entries(live.predictions) as [EmbedderId, LabPrediction[]][]).map(
                          ([id, preds]) => (
                            <div key={id} className="rank-row">
                              <span className="rank-id">{id}</span>
                              {preds.slice(0, 3).map((p) => (
                                <span key={p.name}>
                                  {p.name} <b>{p.cos.toFixed(2)}</b>
                                </span>
                              ))}
                            </div>
                          ),
                        )}
                    </div>
                    <p className="muted small">{t.identify.label}</p>
                    <div className="label-grid">
                      {profiles.map((p) => (
                        <button key={p.name} className="btn" onClick={() => label(p.name)}>
                          {p.name}
                        </button>
                      ))}
                      <button className="btn" onClick={() => label(null)}>
                        {t.identify.nobody}
                      </button>
                    </div>
                    <div className="row chips">
                      <span className="muted">{t.identify.distance}</span>
                      {LAB_DISTANCES.map((d) => (
                        <button
                          key={d}
                          className={d === distance ? "chip on" : "chip"}
                          onClick={() => setDistance(d)}
                        >
                          {t.identify.distances[d]}
                        </button>
                      ))}
                    </div>
                    <div className="row chips">
                      <span className="muted">{t.identify.light}</span>
                      {LAB_LIGHTS.map((l) => (
                        <button
                          key={l}
                          className={l === light ? "chip on" : "chip"}
                          onClick={() => setLight(l)}
                        >
                          {t.identify.lights[l]}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {tab === "data" && (
              <div className="tab-body">
                <p>
                  {t.data.samples(samples.length)} · {t.data.profiles(profiles.length)}
                </p>
                <button className="btn primary" onClick={exportAll}>
                  {t.data.export}
                </button>
                <button className="btn" onClick={exportProfiles}>
                  {t.data.exportProfiles}
                </button>
                <label className="btn file">
                  {t.data.import}
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => importFile(e.target.files?.[0])}
                  />
                </label>
                <button className="btn" onClick={() => confirm(t.data.confirmClear) && updateSamples([])}>
                  {t.data.clearSamples}
                </button>
                <button
                  className="btn danger"
                  onClick={() => {
                    if (!confirm(t.data.confirmClear)) return;
                    updateSamples([]);
                    updateProfiles([]);
                  }}
                >
                  {t.data.clearAll}
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
