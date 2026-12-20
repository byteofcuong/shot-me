import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import type { ClientToServerEvents, ServerToClientEvents } from "@shot-me/shared";
import { Server as SocketServer } from "socket.io";
import { RoomManager } from "./rooms/manager.js";

export interface AppOptions {
  /**
   * Allowed cross-origin web origins (exact or pattern). Empty = allow any origin in development, or no
   * cross-origin access at all when this server serves the web app itself (`webRoot`).
   */
  corsOrigins: Array<string | RegExp>;
  /** Built web app (apps/web/dist) to serve from the same origin. Omit in development. */
  webRoot?: string;
  logger?: boolean;
  /** Clock for game rules; tests inject a fake one. */
  now?: () => number;
}

export interface App {
  http: FastifyInstance;
  io: SocketServer<ClientToServerEvents, ServerToClientEvents>;
  rooms: RoomManager;
}

export async function buildApp(opts: AppOptions): Promise<App> {
  const http = Fastify({ logger: opts.logger ?? false });
  const origin = opts.corsOrigins.length > 0 ? opts.corsOrigins : !opts.webRoot;
  await http.register(cors, { origin });
  if (opts.webRoot) await serveWeb(http, opts.webRoot);

  // Render free instances sleep; the web app pings this on load to wake the server.
  const io = new SocketServer<ClientToServerEvents, ServerToClientEvents>(http.server, {
    cors: { origin },
    // Phones on the move drop for a few seconds; Socket.IO's own reconnect handles that.
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });
  const rooms = new RoomManager(io, opts.now);

  http.get("/health", async () => ({ ok: true, uptimeS: Math.round(process.uptime()), rooms: rooms.roomCount }));
  http.addHook("onClose", async () => {
    rooms.close();
    io.close();
  });

  return { http, io, rooms };
}

/** Serves the built web app. Hash routing means only real files are requested, so no SPA fallback is needed. */
async function serveWeb(http: FastifyInstance, root: string): Promise<void> {
  await http.register(fastifyStatic, {
    root,
    wildcard: true,
    setHeaders(reply, path) {
      const file = path.replaceAll("\\", "/");
      if (file.includes("/assets/")) {
        // Vite adds a content hash to these names.
        reply.header("cache-control", "public, max-age=31536000, immutable");
      } else if (file.includes("/models/") || file.includes("/mediapipe/")) {
        reply.header("cache-control", "public, max-age=604800");
      } else {
        reply.header("cache-control", "no-cache");
      }
    },
  });
}
