import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { Server as SocketServer } from "socket.io";

export interface AppOptions {
  /** Allowed web origins. Empty = allow any (dev only). */
  corsOrigins: string[];
  logger?: boolean;
}

export interface App {
  http: FastifyInstance;
  io: SocketServer;
}

export async function buildApp(opts: AppOptions): Promise<App> {
  const http = Fastify({ logger: opts.logger ?? false });
  const origin = opts.corsOrigins.length > 0 ? opts.corsOrigins : true;
  await http.register(cors, { origin });

  // Render free instances sleep; the web app pings this on load to wake the server.
  http.get("/health", async () => ({ ok: true, uptimeS: Math.round(process.uptime()) }));

  const io = new SocketServer(http.server, { cors: { origin } });
  io.on("connection", (socket) => {
    socket.emit("hello", { serverTime: Date.now() });
  });

  return { http, io };
}
