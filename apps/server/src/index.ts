import { buildApp } from "./app.js";
import { parseCorsOrigins } from "./cors.js";

const port = Number(process.env.PORT ?? 3001);
const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);

const { http } = await buildApp({ corsOrigins, logger: true });
await http.listen({ port, host: "0.0.0.0" });
if (corsOrigins.length === 0) http.log.warn("CORS_ORIGINS is empty: any website may connect. Set it in production.");
