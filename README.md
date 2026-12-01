# Vactor

A voice-acting marketplace demo: **actor profiles with playable demo clips** (a
SoundCloud-style waveform player) and a **job board with offers**. Built as a
portfolio piece — light, editorial, casting-directory aesthetic.

> Not a real marketplace: no payments, no messaging, jobs are seeded.

## Features

- Email/password auth (Better Auth) with profiles for voice actors.
- Real audio uploads with **client-side waveform extraction** — no server
  transcoding. Audio streams from R2 with HTTP range support for seeking.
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
- **Payments, messaging, client accounts** — jobs are seeded and read-only on
  the client side; there is no in-app chat or checkout.

## Stack

| Concern | Choice |
|---|---|
| Framework | Next.js 16 (App Router) + React 19 + TypeScript |
| Styling | Tailwind CSS v4, token-driven (`src/app/globals.css`) |
| Hosting | Cloudflare Workers via `@opennextjs/cloudflare` |
| Database | Cloudflare D1 (SQLite) via Drizzle ORM |
| Storage | Cloudflare R2 (audio, avatars, covers) |
| Auth | Better Auth (Drizzle adapter over D1) |
| Validation | Zod |

## Local development

Prerequisites: Node 20+, pnpm.

```bash
pnpm install

# Apply the schema to the local D1 database
pnpm db:migrate

# Seed 10 actors, 30 playable clips, and 10 jobs
pnpm db:seed

pnpm dev
```

Open http://localhost:3000. Bindings (D1, R2) are provided to `next dev`
through the OpenNext dev bridge — no Docker or external services required.

### Scripts

| Script | Purpose |
|---|---|
| `pnpm dev` | Next.js dev server with D1/R2 bindings |
| `pnpm build` | Production build |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | End-to-end smoke tests (Playwright) |
| `pnpm db:generate` | Generate a Drizzle migration from the schema |
| `pnpm db:migrate` | Apply migrations to local D1 |
| `pnpm db:seed` | Regenerate + apply seed data (local) |
| `pnpm cf-typegen` | Regenerate `CloudflareEnv` binding types |
| `pnpm preview` | Build + preview the Worker locally (Wrangler) |
| `pnpm deploy` | Build + deploy to Cloudflare |

## Architecture

```
src/
  app/                 routes (App Router)
    api/clips          POST upload -> R2 + D1
    api/audio/[clipId] GET range-aware audio stream (200/206/416)
    api/media/[...key] GET images from R2
    jobs, actors, dashboard, (auth)
  actions/             server actions (profile, clips, offers)
  components/          player, clips, jobs, profile, ui, layout
  db/                  Drizzle schema, client (getDb), queries, seed data
  lib/                 audio pipeline, storage, validation, taxonomy
drizzle/               generated migrations
.seed/                 generated seed SQL, tones and R2 upload scripts (gitignored)
```

### Audio pipeline

1. The browser decodes the file with the Web Audio API and downsamples it to
   1000 peak buckets (see `src/lib/audio/peaks.ts`).
2. The file streams to a Worker route (`/api/clips`) and into R2; peaks and
   metadata are stored in D1.
3. Playback goes through `/api/audio/[clipId]`, which honours `Range` headers
   so scrubbing works. `parseRange` is unit-tested, including 416 cases.

## Testing

- **Unit** (`pnpm test`): peaks, range parsing, duration/budget formatting,
  validators, handle generation, ownership guard.
- **E2E** (`pnpm test:e2e`): home + player, actor profile, job board.

## Deploying to Cloudflare

> The OpenNext Worker bundle must be built on Linux (WSL is fine). On Windows
> the bundling step fails on pnpm symlinks and native `sharp` binaries;
> `next build` on its own still works.

You need a Cloudflare account. Then:

```bash
# 1. Authenticate
npx wrangler login

# 2. Create the resources and copy the printed ids into wrangler.jsonc
npx wrangler d1 create vactor-db
npx wrangler r2 bucket create vactor-audio
# -> set d1_databases[0].database_id in wrangler.jsonc

# 3. Set the auth and email secrets; enter secret values only at the prompts
openssl rand -base64 32 | npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM

# 4. Apply schema + seed to the remote database
pnpm db:migrate:remote
pnpm db:seed:remote

# 5. Deploy
pnpm deploy
```

`BETTER_AUTH_URL` is the canonical origin used in email links. Set it to
`https://vactor.d99.xyz` when the custom domain is live. The checked-in Worker
variable uses `https://vactor.dvt24.workers.dev`; keep that value until the custom
domain is bound and serving the app. Both origins are trusted for auth requests.
If you change the variable in the Cloudflare dashboard, check it after each
Wrangler deploy, which can restore the checked-in value.
On an existing Worker, keep the current `BETTER_AUTH_SECRET` unless you intend
to invalidate existing sessions and verification links.

In Resend, add and verify your sending domain using the DNS records supplied
by Resend (including DKIM and SPF). Create a **Sending access** API key for
that domain and use it as `RESEND_API_KEY`. Set `EMAIL_FROM` to a sender on the
verified domain, for example `Vactor <accounts@your-verified-domain.example>`.
The sandbox sender `onboarding@resend.dev` cannot deliver to arbitrary inboxes.
In the Resend sending domain's settings, disable **Click Tracking** and **Open
Tracking** for transactional mail. Click tracking rewrites links and can expose
reset tokens to tracking. A Resend acceptance event does not guarantee inbox
delivery; check the delivery event, spam folder, and suppressions if needed.

### Check signup and recovery with a real inbox

For a local run, copy `.dev.vars.example` to `.dev.vars`, set
`BETTER_AUTH_SECRET` to a fresh random 32-byte secret, `BETTER_AUTH_URL` to
`http://localhost:3000`, and fill `RESEND_API_KEY` and `EMAIL_FROM` as above.
Run `pnpm db:migrate` and `pnpm dev` on port 3000 on the same computer where you
open the links. For a deployed run, apply `pnpm db:migrate:remote` before the
new code serves traffic and set the four Worker variables/secrets described above.
Without `RESEND_API_KEY` and `EMAIL_FROM`, sign-up and resend return HTTP 503 and
no verification account is created. If Resend rejects a send, sign-up also
returns 503 but the account may exist, so use the verification screen's resend
action after delivery is fixed. Sends retry twice on 429 and 5xx responses with
the same idempotency key. Migration `0007` deletes sessions belonging to
unverified users so legacy cookies cannot reach Better Auth endpoints.

1. In a private browser window, open `/signup?callbackUrl=%2Fdashboard%2Fprofile`.
   Try an address on an unlisted domain and confirm the provider list is shown.
   Then use a fresh address you control at an accepted provider. Confirm signup
   shows **Check your email**, not the dashboard.
2. Before opening the email, load `/dashboard` directly; it should redirect to
   sign-in. Try signing in with the new credentials; it should take you to the
   verification screen. Request another email there, then check that resend is
   disabled for a minute and the request does not disclose account existence.
3. In Resend's email log, confirm the verification message was delivered to your
   test address. Open the original link in the private browser and check the
   canonical origin. The page should say **Email verified** and offer **Sign in**.
   Reopening the unexpired link should show the same result. Sign in and confirm
   you reach the profile page from the original callback.
4. Keep that signed-in window open. In another browser context, open
   `/forgot-password` and request a reset for the same email. Confirm the message
   is neutral, then confirm the reset email was delivered in Resend. Open its
   link and save a new password. Verify the old window can no longer load the
   dashboard, the old password fails, the new password succeeds, and reopening
   the used link offers a fresh reset. An untouched reset link should fail after
   30 minutes, and a verification link after one hour.

The allowlist applies only to new registrations. Existing unverified accounts
keep their addresses and use the same verification screen; seed accounts stay
verified. Better Auth stores rate limits in D1, per client IP and route: five
signups/15 minutes, ten sign-ins/minute, one resend/minute, three reset requests/
15 minutes, and five reset submissions/15 minutes. The stricter mail limits
protect sending quota; the sign-in limit leaves room for ordinary typos. Shared
IPs share a bucket, and these limits do not stop distributed abuse.
