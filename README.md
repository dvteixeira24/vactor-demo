# Vactor

A voice-acting marketplace: **actor profiles with playable demo clips** (a
SoundCloud-style waveform player) and a **job board where roles are posted and
actors send offers**. Light, editorial, casting-directory aesthetic.

> No payments or messaging yet: offers are submitted in the app.

## Features

- Email/password auth (Better Auth) with profiles for voice actors.
- Real audio uploads with **client-side waveform extraction** — no server
  transcoding. Audio streams from disk with HTTP range support for seeking.
- A persistent global waveform player that survives navigation.
- Actor directory with filters (category, language, voice character).
- A job board + offer submission (one offer per actor per job, updateable).
- Responsive, accessible (skip link, keyboard-operable player, ARIA), with
  loading skeletons, empty states, error boundary, and a real 404.

## Deliberately out of scope

Every control in the UI works end to end — there are no dead buttons or fake
metrics. These features are intentionally **absent** rather than stubbed:

- **Likes / favourites** — play counts are the only engagement metric; there is
  no like button and no likes data.
- **Social links** — a profile links to a single website; there are no
  Instagram/YouTube fields.
- **Offer status workflow** — an offer is always `Submitted`; there is no
  shortlist / accept / decline flow.
- **Payments and messaging** — there is no checkout and no in-app chat; offers
  are submitted in the app.

## Stack

| Concern | Choice |
|---|---|
| Framework | Next.js 16 (App Router) + React 19 + TypeScript |
| Styling | Tailwind CSS v4, token-driven (`src/app/globals.css`) |
| Hosting | Node.js standalone server in Docker on the VPS, behind Caddy |
| Database | SQLite file via `better-sqlite3` + Drizzle ORM |
| Storage | Filesystem under `DATA_DIR/media` (audio, avatars, covers) |
| Auth | Better Auth (Drizzle adapter over SQLite) |
| Validation | Zod |

## Local development

Prerequisites: Node 20+, pnpm. `better-sqlite3` ships prebuilt binaries.

```bash
pnpm install

cp .env.example .env
# set BETTER_AUTH_SECRET and, if you want real auth email, RESEND_* values

pnpm db:migrate   # creates ./data/vactor.db and applies drizzle/
pnpm db:seed      # 10 actors, 30 playable clips, 10 jobs, tones on disk
pnpm dev
```

Open http://localhost:3000. Everything runs on Node: SQLite at
`$DATA_DIR/vactor.db` (default `./data`) and media at `$DATA_DIR/media`. No
wrangler, D1, R2 or other service is involved.

`pnpm db:seed` is for local development and the browser tests only. It uses
reserved `@seed.vactor.local` accounts and `seed-*` ids; migration `0009`
removes them from databases that already had them. Never seed production.

### Scripts

| Script | Purpose |
|---|---|
| `pnpm dev` | Next.js dev server |
| `pnpm build` | Production build (+ standalone static copy) |
| `pnpm start` | `node .next/standalone/server.js` |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | End-to-end smoke tests (Playwright) |
| `pnpm db:generate` | Generate a Drizzle migration from the schema |
| `pnpm db:migrate` | Apply pending migrations; a re-run is a no-op |
| `pnpm db:seed` | Regenerate + apply seed data |

## Architecture

```
src/
  app/                 routes (App Router)
    api/clips          POST upload -> media + SQLite
    api/audio/[clipId] GET range-aware audio stream (200/206/416)
    api/media/[...key] GET images from media/
    api/health         healthcheck used by Docker
    jobs, actors, dashboard, (auth)
  actions/             server actions (profile, clips, offers)
  components/          player, clips, jobs, profile, ui, layout
  db/                  Drizzle schema, SQLite client, migrations, queries
  lib/                 audio pipeline, storage, validation, taxonomy
drizzle/               generated SQL migrations (views and triggers included)
data/                  local SQLite + media (gitignored)
```

`src/db/index.ts` opens one `better-sqlite3` connection with WAL, foreign keys
and a 5s busy timeout, and applies `drizzle/` once per process. The atomic audio
budget guards run through a small D1-shaped statement adapter over the same
connection, so the existing SQL and its triggers are unchanged.

### Audio pipeline

1. The browser decodes the file with the Web Audio API and downsamples it to
   1000 peak buckets (see `src/lib/audio/peaks.ts`).
2. `/api/clips` streams the file to `$DATA_DIR/media/clips/...`; peaks and
   metadata are stored in SQLite.
3. Playback goes through `/api/audio/[clipId]`, which honours `Range` headers
   and reads only the requested bytes. `parseRange` is unit-tested, including
   416 cases.

## Testing

- **Unit** (`pnpm test`): peaks, range parsing, duration/budget formatting,
  validators, handle generation, ownership guard, migrations from zero and
  re-runs, storage path traversal, and the auth flows against SQLite.
- **E2E** (`pnpm test:e2e`): home + player, actor profile, job board.
  Playwright's global setup creates a temporary `DATA_DIR`, runs the migrations
  and the seed into it, starts `next dev` on port 3100, and deletes the
  directory after the run. It never reads `data/` or a hand-seeded database, so
  it works on a machine that has never run the app. Install the browser once
  with `pnpm exec playwright install chromium`; on CI use
  `pnpm exec playwright install --with-deps chromium`. Set `E2E_PORT` to use a
  different port.

## Auth email (Resend)

`BETTER_AUTH_URL` is the canonical origin used in email links. In production set
it to `https://vactor.d99.xyz`. Both that origin and the retired
`https://vactor.dvt24.workers.dev` origin are trusted, so old links and cookies
keep working.

In Resend, add and verify your sending domain using the DNS records supplied by
Resend (including DKIM and SPF). Create a **Sending access** API key for that
domain and use it as `RESEND_API_KEY`. Set `EMAIL_FROM` to a sender on the
verified domain, for example `Vactor <accounts@your-verified-domain.example>`.
The sandbox sender `onboarding@resend.dev` cannot deliver to arbitrary inboxes.
In the sending domain's settings, disable **Click Tracking** and **Open
Tracking** for transactional mail; click tracking rewrites links and can expose
reset tokens.

Without `RESEND_API_KEY` and `EMAIL_FROM`, sign-up and resend return HTTP 503 and
no verification account is created. If Resend rejects a send, sign-up also
returns 503 but the account may exist, so use the verification screen's resend
action after delivery is fixed. Sends retry twice on 429 and 5xx responses with
the same idempotency key. Password-reset sends run after the response and log
failures instead of failing the request. Migration `0007` deletes sessions
belonging to unverified users so legacy cookies cannot reach auth endpoints.

The allowlist applies only to new registrations. Existing unverified accounts
keep their addresses and use the same verification screen; seed accounts stay
verified. Better Auth stores rate limits in SQLite, per client IP and route:
five signups/15 minutes, ten sign-ins/minute, one resend/minute, three reset
requests/15 minutes, and five reset submissions/15 minutes. Behind Cloudflare,
`CF-Connecting-IP` is the client address; direct access to the origin shares one
bucket, and these limits do not stop distributed abuse.

## Deploying to the VPS

CI (`.github/workflows/docker.yml`) builds `ghcr.io/dvteixeira24/vactor:latest`
on every push to `main`. The server only pulls; never build on the server.

```bash
# once, on the VPS
mkdir -p deploy/certs
# put a Cloudflare Origin Certificate for vactor.d99.xyz here:
#   deploy/certs/origin.pem  and  deploy/certs/origin.key
cp .env.example .env       # BETTER_AUTH_SECRET, BETTER_AUTH_URL, RESEND_*
docker compose pull
docker compose up -d
```

`docker-compose.yml` runs three services on one `vactor-data` volume. A fresh
volume plus `docker compose up -d` gives an empty, migrated database: the app
applies `drizzle/` on start. Never run `pnpm db:seed` against the server.

- `vactor`: the app image, internal port 3000, non-root, `restart:
  unless-stopped`, healthcheck on `/api/health`. ffmpeg is installed for a later
  encoder phase; nothing uses it yet.
- `caddy`: the only published ports, 80/443, TLS with the origin certificate.
- `backup`: runs `scripts/backup.sh` once at start and then every 24 hours.

### TLS and DNS

The `d99.xyz` zone is proxied through Cloudflare, so the browser terminates TLS
at Cloudflare and Cloudflare connects to this origin over HTTPS. Use a
**Cloudflare Origin Certificate** (15-year, host `vactor.d99.xyz`) with Caddy,
and set Cloudflare SSL/TLS to **Full (strict)**. Caddy is chosen over a
Cloudflare Tunnel because the VPS already has a public address: it needs no
extra daemon or account token, and only ports 80/443 are open to the world.
Tunnel is the better pick if the origin must have no inbound ports.

Keep the existing proxied DNS record for `vactor.d99.xyz` pointing at this VPS;
this repository does not change DNS. `BETTER_AUTH_URL` must stay
`https://vactor.d99.xyz` so cookies and email links use the public origin.

### Backups and offsite copy

The `backup` service writes `$DATA_DIR/backups/db/<date>.db` with
`VACUUM INTO` and `$DATA_DIR/backups/media/<date>.tar.gz`, then deletes files
older than seven days. Both live inside the volume, so they survive container
recreation but not loss of the disk.

Offsite is **not configured** and remains the operator's choice. Once chosen,
run it from the host (not the app container), for example a nightly `restic` or
`rclone` copy of `/var/lib/docker/volumes/<project>_vactor-data/_data/backups`
to Backblaze B2 or S3, with its own retention. Test a restore: copy a snapshot
back to `vactor.db` while the app is stopped, start it, and check a profile,
a clip and a login.
