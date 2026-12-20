import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import type { ClientToServerEvents, ServerToClientEvents } from "@shot-me/shared";
import { Server as SocketServer } from "socket.io";
import { RoomManager } from "./rooms/manager.js";

export interface AppOptions {
  /** Allowed web origins (exact or pattern). Empty = allow any (dev only). */
  corsOrigins: Array<string | RegExp>;
  logger?: boolean;
}

export interface App {
  http: FastifyInstance;
  io: SocketServer<ClientToServerEvents, ServerToClientEvents>;
  rooms: RoomManager;
}

export async function buildApp(opts: AppOptions): Promise<App> {
  const http = Fastify({ logger: opts.logger ?? false });
  const origin = opts.corsOrigins.length > 0 ? opts.corsOrigins : true;
  await http.register(cors, { origin });

  // Render free instances sleep; the web app pings this on load to wake the server.
  const io = new SocketServer<ClientToServerEvents, ServerToClientEvents>(http.server, {
    cors: { origin },
    // Phones on the move drop for a few seconds; Socket.IO's own reconnect handles that.
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });
  const rooms = new RoomManager(io);

  http.get("/health", async () => ({ ok: true, uptimeS: Math.round(process.uptime()), rooms: rooms.roomCount }));
  http.addHook("onClose", async () => {
    rooms.close();
    io.close();
  });

  return { http, io, rooms };
}
