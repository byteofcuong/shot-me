/**
 * Parses CORS_ORIGINS ("https://a.vercel.app,https://shot-me-*.vercel.app") into what Fastify and
 * Socket.IO accept. A `*` matches one DNS label part, so preview deployments can be allowed by pattern.
 * Empty input, or a lone "*", means "allow any origin" (local development and first deploy only).
 */
export function parseCorsOrigins(raw: string | undefined): Array<string | RegExp> {
  const entries = (raw ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (entries.includes("*")) return [];
  return entries.map((entry) => {
    if (!entry.includes("*")) return entry;
    const escaped = entry.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[a-z0-9-]*");
    return new RegExp(`^${escaped}$`, "i");
  });
}
