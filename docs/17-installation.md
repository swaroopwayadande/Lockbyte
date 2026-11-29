# Installation

## Prerequisites

- Node.js 20+ and npm
- MongoDB (local or hosted)
- Redis (optional for local development, required in production)
- ClamAV daemon (optional for local development, required in production)

## Steps

```bash
cd lockbyte
npm run setup
cp .env.example .env
```

Fill in `.env`:

```bash
openssl rand -base64 48   # FILE_ENCRYPTION_MASTER_KEY
openssl rand -hex 32      # JWT_ACCESS_SECRET
```

Start MongoDB. Optionally start Redis and `clamd`. Then:

```bash
npm run dev
```

- API: <http://localhost:5000/api/health>
- SPA: <http://localhost:5173>

Register the first account from `/register`; it becomes the organization `ADMIN`.

## Production

- Set `NODE_ENV=production`, `COOKIE_SECURE=true`, real `CLIENT_ORIGIN`/`ALLOWED_ORIGINS`, real secrets, `REDIS_ENABLED=true`, `MALWARE_SCANNING_ENABLED=true`.
- Terminate TLS at a reverse proxy and serve the built SPA (`npm run build`) from a static host.
- `npm start` runs the API in production mode.
- Provision a persistent volume for `storage/` and MongoDB.

Docker Compose is provided in `docker-compose.yml` for MongoDB, Redis and ClamAV infrastructure.
