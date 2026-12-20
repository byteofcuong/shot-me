/**
 * Reads one or more /lab export files and prints accuracy per embedder, distance and light,
 * suggested fusion thresholds, and the Phase 0 gate verdict.
 *
 *   pnpm analyze-lab path/to/shotme-lab-*.json [more.json ...]
 */
import { readFileSync } from "node:fs";
import { analyzeLab, type AccuracyCell, type LabExport, type LabSample } from "@shot-me/shared";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: pnpm analyze-lab <export.json> [...]");
  process.exit(1);
}

const samples: LabSample[] = files.flatMap((f) => {
  const data = JSON.parse(readFileSync(f, "utf8")) as LabExport;
  if (data.kind !== "shotme-lab") throw new Error(`${f}: not a Shot Me lab export`);
  return data.samples;
});

const pct = (c: AccuracyCell | undefined) =>
  c && c.n ? `${(c.accuracy * 100).toFixed(0)}% (${c.correct}/${c.n})` : "—";
const r = analyzeLab({ samples });

console.log(
  `\nSamples: ${r.samples} · mean FPS ${r.meanFps.toFixed(1)} · mean detect ${r.meanDetectMs.toFixed(0)} ms\n`,
);
console.table(
  Object.fromEntries(
    r.embedders.map((e) => [
      e.embedder,
      {
        top1: pct(e.top1),
        "3m": pct(e.byDistance["3m"]),
        "8m": pct(e.byDistance["8m"]),
        "15m": pct(e.byDistance["15m"]),
        sun: pct(e.byLight.sun),
        shade: pct(e.byLight.shade),
        indoor: pct(e.byLight.indoor),
        "embed ms": e.meanEmbedMs.toFixed(1),
      },
    ]),
  ),
);

console.log("\nSuggested fusion params (objective = correct hits − 3 × wrong hits, geo neutral):");
console.table(
  Object.fromEntries(
    r.embedders
      .filter((e) => e.calibration)
      .map((e) => [
        e.embedder,
        {
          ...e.calibration!.params,
          "hit rate": `${(e.calibration!.hitRate * 100).toFixed(0)}%`,
          "wrong rate": `${(e.calibration!.wrongRate * 100).toFixed(1)}%`,
        },
      ]),
  ),
);

const verdict = {
  pass: "PASS — keep fusion as the default mode",
  fail: "FAIL — make AprilTag the default, re-ID becomes a helper",
  "insufficient-data": "NOT ENOUGH DATA — collect more samples before deciding",
}[r.gate.status];
console.log(`\nPhase 0 gate: ${verdict}`);
for (const reason of r.gate.reasons) console.log(`  - ${reason}`);
