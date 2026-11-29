# Backend architecture

## Entry points

- `server.js` validates production configuration, connects MongoDB, Redis and storage, creates the HTTP server, initializes Socket.IO and starts listening.
- `app.js` composes middleware and mounts `routes/index.js` under `API_PREFIX`.

## Layers

| Layer | Directory | Notes |
|---|---|---|
| Routes | `routes/` | Thin; attach middleware and async handlers |
| Controllers | `controllers/` | HTTP concerns, call services, shape responses |
| Services | `services/` | Reusable security/business logic, no HTTP coupling |
| Models | `models/` | Schemas, indexes, append-only audit hooks |
| Middleware | `middleware/` | Cross-cutting request controls |
| Validators | `validators/` | Zod schemas, strict object shapes |
| Utils | `utils/` | Errors, request helpers, validation wrapper |
| Sockets | `sockets/` | Cookie-authenticated rooms |

## Design rules

- Controllers must not trust request data: every body is Zod-parsed; IDs are validated as 24-character hex before becoming ObjectIds.
- Services do not read cookies or write responses (except session/notification helpers), so they can be unit tested.
- Audit and detection failures are logged but do not fail the primary operation; security telemetry must not break functionality.
- Malware scan failure fails closed in production and is skipped explicitly in development with a UI warning.
