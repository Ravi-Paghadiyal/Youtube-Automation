# AutoPost: YouTube Shorts and Instagram Reels scheduler

AutoPost is a self-hosted dashboard for posting short videos to **YouTube** and **Instagram**. It handles
several accounts and channels from one place. You upload a reel once, add a song if you want one, and
either post it now or schedule it. A background worker publishes it on time, retries when something
fails, and shows each post's status on the dashboard.

Built as an MCA project with TypeScript, Next.js, PostgreSQL, Redis and BullMQ, using only the platforms'
official APIs.

> **Status:** YouTube publishing (post now, scheduled, with a mixed-in song) works end to end and has been
> tested with live uploads. Instagram publishing is implemented and covered by mocked tests; the live
> connection is waiting on the Meta developer account. See [Roadmap](#roadmap).

---

## Features

| Area | What it does |
|---|---|
| **Accounts** | Connect several YouTube channels and Instagram professional accounts through official OAuth. Tokens are stored encrypted (AES-256-GCM) and a worker checks their health every 6 hours. |
| **Library** | Upload 9:16 videos up to 512 MB with a progress bar, preview them in the browser, and delete them. |
| **Composer** | Separate title, description, tags, privacy, category and AI-content label for YouTube; caption and hashtags for Instagram. |
| **Music** | Upload your own songs, play the song to find the part you want, press **Use from here** to pick it, and see a coverage bar that shows whether the song covers the whole video. ffmpeg mixes it in with fades, ducking under the voice and −14 LUFS loudness. YouTube and Instagram can each get a different song. |
| **Scheduler** | Post now, use the next best-time slot, or pick a date and time (shown in IST 12-hour AM/PM). Jobs are delayed BullMQ jobs; dragging a post on the calendar reschedules it. |
| **Kit & Autopilot** | Reads finished MP4s + `script.json` from `KIT_DIR` at runtime (never copies kit files into this repo), dedupes by size + mtime (`New` vs `Updated`), defaults YouTube AI label ON, and optionally drafts/auto-schedules renders per quota & daily cap (`autopilotApproveFirst` defaults on). |
| **Analytics** | Worker syncs YouTube `statistics` and Instagram insights (`views, reach, likes, comments, saved, shares`) every 6 hours, compares snapshots nearest ~24h and ~72h, and learns the top 2 median slots + ~20% explore slot per account (gracefully falling back to own results when `online_followers` is unavailable). |
| **Reliability** | Each target is tried 3 times with exponential backoff before it is marked failed (with a Retry button). Retries resume from the last saved platform ID, so a retry never creates a duplicate post. When the worker restarts, posts it missed by up to 2 hours run late and older ones are marked failed. |
| **Quotas** | Checks YouTube's 10,000 units/day (about 6 uploads) and Instagram's 50 posts/24 h before it accepts a post. |
| **Dashboard** | Scheduled, published and failed counts, the upcoming queue, account health and the quota meter. Pages update live (every 4 s while a post is publishing or about to, otherwise every 15 s, and as soon as you return to the tab); no refresh needed. |
| **Legal pages** | Public `/privacy` (including data deletion) and `/terms` pages, needed for the Google and Meta app reviews. |
| **Design** | Neo-brutalism UI: thick borders, hard shadows, bold colours; keyboard focus rings and reduced-motion support. |

<!-- Screenshots: add PNGs to docs/screenshots/ and uncomment.
![Dashboard](docs/screenshots/dashboard.png)
![New post with song picker](docs/screenshots/new-post.png)
![Calendar](docs/screenshots/calendar.png)
-->

---

## Architecture

```mermaid
flowchart LR
  U[Browser<br/>dashboard] -->|login, upload, schedule| W[apps/web<br/>Next.js App Router + API routes]
  W --> DB[(PostgreSQL<br/>Prisma)]
  W --> S[(Storage<br/>local uploads/ or Cloudflare R2)]
  W -->|delayed publish jobs| R[(Redis<br/>BullMQ)]
  R --> K[apps/worker<br/>BullMQ worker + ffmpeg]
  K --> DB
  K --> S
  K -->|videos.insert| YT[YouTube Data API v3]
  K -->|Reels container + publish| IG[Instagram Graph API]
```

- **apps/web**: the dashboard and REST API routes, with Auth.js admin login. A proxy protects every
  page and API route except `/login`, `/privacy`, `/terms` and `/api/health`.
- **apps/worker**: publishes videos, mixes audio with ffmpeg, refreshes tokens, recovers missed jobs and
  sends optional Telegram alerts.
- **packages/db**: the Prisma schema, migrations, token encryption and the seed script.
- **packages/storage**: one storage interface, either local disk for development or Cloudflare R2 (S3 API)
  for production.

### Data model
`User` · `SocialAccount` · `MediaAsset` · `Post` → `PostTarget` (one per account, with its own status, schedule,
audio settings and platform IDs) · `MusicTrack` · `JobLog` · `QuotaUsage` · `Metric` · `AudienceActivity` · `AppSetting`

---

## Tech stack

| Layer | Tools |
|---|---|
| Language | TypeScript (Node.js 22) |
| Web | Next.js 16 (App Router), React, Tailwind CSS, lucide-react, FullCalendar, Recharts |
| Auth | Auth.js (credentials, single admin), scrypt password hashing |
| Data | PostgreSQL 16, Prisma ORM with migrations |
| Jobs | BullMQ on Redis 7 |
| Media | ffmpeg / ffprobe, Web Audio API (waveform) |
| Storage | Local disk or Cloudflare R2 (AWS SDK v3) |
| APIs | YouTube Data API v3 (googleapis), Instagram Graph API (Facebook Login) |
| Quality | Vitest + Testing Library (40 tests), ESLint, `tsc --noEmit`, GitHub Actions CI |
| Deploy | Docker Compose + Caddy on a Linux server (or Railway + Cloudflare R2) |

---

## Run it locally

**You need:** Node.js 22+, Docker Desktop, ffmpeg on your PATH, and a Google Cloud OAuth client
(Meta app keys too if you want Instagram).

```powershell
git clone https://github.com/Ravi-Paghadiyal/Youtube-Automation.git
cd Youtube-Automation
npm install
copy .env.example .env      # then fill in the values (see below)
docker compose up -d        # PostgreSQL + Redis
npm run db:generate
npm --workspace=@autopost/db run migrate:deploy
npm run db:seed             # creates the admin user from ADMIN_EMAIL / ADMIN_PASSWORD
```

Start the dashboard and the worker in two terminals:

```powershell
npm run dev          # http://localhost:3000
npm run dev:worker   # publishes posts; keep it running
```

### Environment variables (`.env`)
| Variable | What to put |
|---|---|
| `DATABASE_URL`, `REDIS_URL` | The defaults in `.env.example` match `docker-compose.yml` |
| `AUTH_SECRET`, `TOKEN_ENCRYPTION_KEY` | Two different random 32-byte hex strings: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your dashboard login. Wrap the password in `"quotes"` if it contains `#` or spaces |
| `YT_CLIENT_ID`, `YT_CLIENT_SECRET` | Google Cloud → OAuth client (Web application) with YouTube Data API v3 enabled |
| `META_APP_ID`, `META_APP_SECRET` | Meta for Developers app (Instagram use case, Facebook Login) |
| `STORAGE_DRIVER` | `local` for development, `r2` for production (plus the `R2_*` keys) |

`.env` is git-ignored. Never commit it or paste its values anywhere.

### OAuth redirect URIs (local)
- Google: `http://localhost:3000/api/oauth/youtube/callback`
- Meta: `http://localhost:3000/api/oauth/instagram/callback`

Instagram needs a **Professional (Creator or Business)** account linked to a Facebook Page. Nothing is
posted to the Page; Meta's API just requires the link.

### Checks
```powershell
npm run lint
npm run typecheck
npm test
npm run build
```
CI runs the same checks on every push to `main` and `phase-*` branches.

---

## Deploy

**One server with Docker (recommended):** [deploy/DEPLOY.md](deploy/DEPLOY.md) runs PostgreSQL, Redis, web, worker
and Caddy (automatic HTTPS) on any Ubuntu server, e.g. Oracle Cloud Always Free.

### Railway (one service, no Cloudflare needed)
`railway.json` + `Dockerfile.railway` run the web dashboard and the worker in one container with a Railway
volume at `/data/uploads`. Add Railway **PostgreSQL** and **Redis**, set the variables from
`deploy/.env.production.example` (with `DATABASE_URL`/`REDIS_URL` referenced from those services and
`AUTH_URL=https://<railway-domain>`, `AUTH_TRUST_HOST=true`), and deploy from GitHub.

### Alternative: Railway with separate web/worker + Cloudflare R2

1. **Railway project** with four services: PostgreSQL, Redis, `web` (`Dockerfile.web`, health check
   `/api/health`) and `worker` (`Dockerfile.worker`, which includes ffmpeg). The web container runs
   `prisma migrate deploy` on start.
2. **Cloudflare R2** bucket plus an API token (Object Read & Write). Add a CORS rule that allows `GET`, `PUT`
   and `HEAD` from your live domain.
3. **Environment variables** on both `web` and `worker`: everything above, plus `STORAGE_DRIVER=r2`,
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `AUTH_URL=https://<domain>`
   and `AUTH_TRUST_HOST=true`. Optional: `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` for failure alerts.
4. **Register live URLs** in Google Cloud and Meta: `https://<domain>/api/oauth/youtube/callback`,
   `https://<domain>/api/oauth/instagram/callback`, `https://<domain>/privacy`, `https://<domain>/terms`.

---

## Platform limits to know

- **YouTube:** each upload costs 1,600 of the default 10,000 quota units per day, so about **6 uploads a day**
  shared across all channels. Google may restrict API uploads from unverified projects to private until the
  project passes the YouTube API compliance audit. While the OAuth consent screen is in *Testing* mode,
  refresh tokens expire after 7 days, and the Accounts page shows a Reconnect button when that happens.
- **Instagram:** at most 50 published posts per account in 24 hours. The API has no native scheduling;
  AutoPost schedules posts itself. Library songs can be attached through the Audio API, but the API doesn't
  let you choose which part of the song plays, so to pick an exact part, mix your own track instead.
- **Music rights:** you are responsible for the music you add. Copyrighted songs can trigger a Content ID
  claim, get muted or get a strike. AutoPost shows a warning badge on tracks marked *copyrighted*.

---

## Project structure

```
apps/
  web/        Next.js dashboard + API routes (app/, components/, lib/, tests/)
  worker/     BullMQ worker: publish, audio-mix, recovery, token-refresh, alerts
packages/
  db/         Prisma schema, migrations, seed, AES-256-GCM token crypto
  storage/    Local / Cloudflare R2 storage driver
scripts/spike/  First standalone upload scripts for YouTube and Instagram
PLAN.md       Full analysis and phase plan
```

---

## Roadmap

- [x] Phase 0: Standalone spike scripts for both APIs
- [x] Phase 1: Neo-brutalism UI for all screens
- [x] Phase 2: PostgreSQL, admin login, connect accounts with encrypted tokens
- [x] Phase 3: Media library and Post now, with quota guards and duplicate-safe retries
- [x] Phase 4: Scheduler (delayed jobs, calendar rescheduling, retries, recovery after restarts)
- [x] Phase 5: Deploy setup (Dockerfiles, migrations, privacy and terms pages); the live Railway deploy is still to do
- [x] Phase 7: Music (song upload, pick the part by ear, per-platform mix with ffmpeg)
- [ ] Instagram live connection (waiting on the Meta developer account)
- [x] Phase 6: Import finished renders automatically and post them on autopilot
- [x] Phase 8: Analytics and a best-time engine that learns from each account's results
- [ ] Submit the YouTube API compliance audit (after the live deploy)

---

## Security notes

- The project uses only official APIs. It never stores Instagram or Google passwords; it only keeps OAuth tokens.
- Tokens are encrypted at rest. Secrets live in `.env` (git-ignored) or the host's environment variables.
- Tokens are never logged or put in URLs. Instagram calls send them in an `Authorization` header.
- Upload routes require login, check paths against traversal, and refuse files that arrive incomplete.
