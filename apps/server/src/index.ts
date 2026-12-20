import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const corsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const { http } = await buildApp({ corsOrigins, logger: true });
await http.listen({ port, host: "0.0.0.0" });
