# CivicPulse deployment

Production configuration is generated in [`.env.production`](./.env.production)
(gitignored). It contains a unique 48-byte `JWT_ACCESS_SECRET`; do not commit
it, paste it into chat, or bake it into a public image.

## What is already generated

- `JWT_ACCESS_SECRET` — unique to this deployment.
- Secure cookie settings, proxy trust, rate limiting, scheduler and socket
  defaults.
- Production-safe demo flags (`DEMO_MODE=false`, `SEED_DEMO_DATA=false`).
- Local media storage layout (`data/uploads`), with an S3/R2 block ready to
  enable.
- Environment-aware loading: in production the API reads `.env.production`
  instead of the development `.env`.

## What still has to be supplied

| Value | Where |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas (M0 is enough) or a managed MongoDB. Whitelist the host IP. |
| `API_PUBLIC_URL` | Final public HTTPS origin, no trailing slash. |
| `WEB_ORIGIN` | Same origin as `API_PUBLIC_URL` (Express serves both UI and API). |
| Storage choice | Keep local storage **only** with a persistent volume, otherwise fill the S3/R2 block. |
| Hosting | Railway / Render / Fly.io token, VPS SSH access, or a Docker host. |

The placeholder `https://civicpulse.invalid` is deliberately unusable so a
missing URL cannot silently ship. The app will parse configuration with it,
but login cookies, media URLs and links will be wrong until it is replaced.

## Deploy

```bash
# 1. Install and build API + Angular app
npm ci
npm run build

# 2. Load the demo dataset once (safe to re-run; it is idempotent)
#    Use the production env file so it talks to the production database.
NODE_ENV=production npm run seed:prod

# 3. Start the API; it also serves the built Angular app
NODE_ENV=production npm start
```

On Windows PowerShell, set `$env:NODE_ENV='production'` before the command.
On a PaaS, set the values from `.env.production` as service environment
variables; platform variables override the file. The start command is
`npm start`, the port is `PORT` (default `4000`), and the health endpoint is
`GET /health`.

The API also loads an explicit file via `ENV_FILE` (for example
`ENV_FILE=/etc/civicpulse/production.env`).

## Production checks

- `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`.
- TLS terminates at the platform/reverse proxy; forward `X-Forwarded-*`.
- `MONGODB_URI` points at persistent storage; in-memory mode is rejected.
- Uploads survive restarts. On Railway/Render attach a volume at
  `apps/api/data/uploads` (the API workspace directory); on a VPS keep that
  directory on the persistent disk.
- Atlas network access includes the API host, and backups are enabled.
- `GET /health`, `/api/v1/docs`, `/`, `/login`, `/issues`, `/map`,
  `/operations`, and `/analytics` all respond on the public origin.
- Demo logins still work after seeding:
  `admin@civicpulse.demo` / `Admin@12345`, and the other seeded accounts with
  `CivicPulse@123`.

## Notes

- Rotating `JWT_ACCESS_SECRET` invalidates all access/refresh tokens and
  short-lived signed media links. Plan it as a global sign-out.
- The demo dataset and service targets are synthetic. Keep the in-app
  demonstration disclaimers visible.
- The Cloudflare quick tunnel used during development is **not** a production
  deployment: it stops with this machine/process and its URL changes.
