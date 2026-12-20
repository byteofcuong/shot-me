import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { io as connect } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp, type App } from "../src/app.js";

let app: App;
let url: string;
let root: string;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "shotme-web-"));
  mkdirSync(join(root, "assets"));
  mkdirSync(join(root, "models"));
  writeFileSync(join(root, "index.html"), "<!doctype html><title>Shot Me</title>");
  writeFileSync(join(root, "assets", "index-abc123.js"), "console.log(1)");
  writeFileSync(join(root, "models", "pose.task"), "model");
  app = await buildApp({ corsOrigins: [], webRoot: root });
  await app.http.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.http.server.address();
  if (addr === null || typeof addr === "string") throw new Error("no port");
  url = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await app.http.close();
  rmSync(root, { recursive: true, force: true });
});

describe("serving the web app from the game server", () => {
  it("serves index.html without long caching", async () => {
    const res = await fetch(`${url}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(await res.text()).toContain("Shot Me");
  });

  it("caches hashed assets forever and models for a week", async () => {
    const asset = await fetch(`${url}/assets/index-abc123.js`);
    expect(asset.headers.get("cache-control")).toContain("immutable");
    const model = await fetch(`${url}/models/pose.task`);
    expect(model.headers.get("cache-control")).toBe("public, max-age=604800");
  });

  it("keeps /health and Socket.IO working", async () => {
    const health = (await (await fetch(`${url}/health`)).json()) as { ok: boolean };
    expect(health.ok).toBe(true);
    const c = connect(url, { transports: ["websocket"], forceNew: true });
    await new Promise<void>((resolve) => c.once("connect", () => resolve()));
    c.close();
  });

  it("answers 404 for missing files", async () => {
    expect((await fetch(`${url}/nope.js`)).status).toBe(404);
  });

  it("does not grant cross-origin access when CORS_ORIGINS is empty", async () => {
    const res = await fetch(`${url}/health`, { headers: { Origin: "https://evil.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
