import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { io as connect, type Socket } from "socket.io-client";
import { buildApp, type App } from "../src/app.js";

let app: App;
let url: string;

beforeAll(async () => {
  app = await buildApp({ corsOrigins: [] });
  await app.http.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.http.server.address();
  if (addr === null || typeof addr === "string") throw new Error("no port");
  url = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  app.io.close();
  await app.http.close();
});

describe("server", () => {
  it("answers /health", async () => {
    const res = await app.http.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true });
  });

  it("greets a socket client", async () => {
    const client: Socket = connect(url, { transports: ["websocket"] });
    const hello = await new Promise<{ serverTime: number }>((resolve) => client.once("hello", resolve));
    client.close();
    expect(hello.serverTime).toBeGreaterThan(0);
  });
});
