import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { buildApp } from "./app.js";
import { parseCorsOrigins } from "./cors.js";

const port = Number(process.env.PORT ?? 3001);
const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);
// WEB_DIST (set on Render) makes this one service host both the game server and the web app.
const webRoot = process.env.WEB_DIST ? resolve(process.env.WEB_DIST) : undefined;
if (webRoot && !existsSync(resolve(webRoot, "index.html"))) {
  throw new Error(`WEB_DIST=${webRoot} has no index.html; build apps/web first.`);
}

const { http } = await buildApp({ corsOrigins, webRoot, logger: true });
await http.listen({ port, host: "0.0.0.0" });
if (corsOrigins.length === 0 && !webRoot) {
  http.log.warn("CORS_ORIGINS is empty: any website may connect. Set it in production.");
}
