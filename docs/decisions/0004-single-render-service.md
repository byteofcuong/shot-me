# ADR 0004 — One Render service serves both the game server and the web app

- Status: accepted
- Date: 2026-12-20

## Context

The plan put the web app on Vercel and the game server on Render. The user could not verify their e-mail on
Vercel, and two hosts also meant two accounts, a build-time `VITE_SERVER_URL` and a `CORS_ORIGINS` list kept in
step by hand.

## Decision

The Render web service builds `apps/web` too and serves `apps/web/dist` with `@fastify/static` when `WEB_DIST`
is set. The web app talks to `location.origin` in production builds unless `VITE_SERVER_URL` is given.

- With `WEB_DIST` set and `CORS_ORIGINS` empty, no cross-origin access is granted.
- Without `WEB_DIST` (local development), an empty `CORS_ORIGINS` still allows any origin.
- Cache headers: hashed `/assets/*` immutable for 1 year, `/models` and `/mediapipe` for 7 days,
  everything else `no-cache`.

## Consequences

- One account, one URL, no environment variables to fill in.
- While the free instance sleeps, the page itself takes about a minute to load, not only the connection.
- The game server also serves the model and wasm files (about 25 MB per new phone), which counts against
  Render's 100 GB/month bandwidth.
- Splitting the web app out again (Vercel or any static host) still works: set `VITE_SERVER_URL` there and
  `CORS_ORIGINS` on Render.
