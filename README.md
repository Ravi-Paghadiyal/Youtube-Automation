# AutoPost

Auto-posting platform for **YouTube** and **Instagram**: multiple accounts, scheduling, a calendar dashboard,
music, and best-time suggestions learned from each account's own results.

Full analysis and build plan: [PLAN.md](PLAN.md). Rules for coding agents: [AGENTS.md](AGENTS.md).

## Stack
TypeScript · Next.js · Tailwind + shadcn/ui · PostgreSQL + Prisma · BullMQ + Redis · Cloudflare R2 ·
Docker Compose · GitHub Actions · YouTube Data API v3 · Instagram Graph API

## Progress
- [ ] Phase 0: Spike + paperwork (one reel posted to each platform by script)
- [x] Phase 1: UI first (every screen in neo-brutalism style with sample data, CI)
- [x] Phase 2: Database + Accounts (Postgres, login, connect YouTube and Instagram accounts)
- [ ] Phase 3: Library + Post now (+ submit the YouTube audit)
- [ ] Phase 4: Scheduler (calendar, retries, quota meter, alerts)
- [ ] Phase 5: Deploy (VPS, auto-deploy from GitHub)
- [ ] Phase 6: Kit integration + autopilot
- [ ] Phase 7: Music
- [ ] Phase 8: Analytics + best-time engine

## Local Setup
1. Install Node.js 22+ and Docker Desktop, then copy `.env.example` to `.env` and fill in your values:
   - Generate a 32-byte hex `TOKEN_ENCRYPTION_KEY` and a random `AUTH_SECRET`
   - Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` for dashboard login
   - Set `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `META_APP_ID`, `META_APP_SECRET`
   - Media storage defaults to `STORAGE_DRIVER=local` (stores files in git-ignored `uploads/` and `music/`, served through authenticated API routes). Set `STORAGE_DRIVER=r2` for Cloudflare R2.
2. Install dependencies and start local Postgres + Redis:
   ```powershell
   npm install
   docker compose up -d
   ```
3. Generate Prisma client, apply migrations, and seed the admin user + baseline music catalog:
   ```powershell
   npm run db:generate
   npm --workspace=@autopost/db run migrate:deploy
   npm run db:seed
   ```
   *(If upgrading an existing local database previously created with `db:push`, mark the initial migration applied once via `npx --workspace=@autopost/db prisma migrate resolve --applied 0001_init`.)*
4. Start the dashboard and worker (in two terminals):
   ```powershell
   npm run dev
   npm run dev:worker
   ```
   Open [http://localhost:3000](http://localhost:3000) and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

### Connect accounts (local)
Register these exact OAuth redirect URIs before connecting accounts on **Accounts**:
- **Google (YouTube Data API v3):** `http://localhost:3000/api/oauth/youtube/callback`
- **Meta (Facebook Login for Instagram):** `http://localhost:3000/api/oauth/instagram/callback`

### Checks
```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

---

## Production Deployment (Railway + Cloudflare R2)

### 1. Railway project services
Create a Railway project with 4 services:
1. **PostgreSQL** (Railway managed Postgres plugin → provides `DATABASE_URL`)
2. **Redis** (Railway managed Redis plugin → provides `REDIS_URL`)
3. **web** (deploy from this GitHub repo using `Dockerfile.web`, healthcheck `/api/health`)
   - On startup, `Dockerfile.web` runs `npm --workspace=@autopost/db run migrate:deploy` before starting Next.js (never `prisma db push` in production).
4. **worker** (deploy from this GitHub repo using `Dockerfile.worker`, includes `ffmpeg` + `ffprobe`)

### 2. Cloudflare R2 bucket & CORS
1. Create an R2 bucket (e.g. `autopost-media`) and an **R2 API Token** (Object Read & Write).
2. Add a CORS policy on the bucket allowing direct browser uploads (`PUT`) and video/audio playback (`GET`, `HEAD`) from your live HTTPS origin:
   ```json
   [
     {
       "AllowedOrigins": ["https://<your-live-domain>"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

### 3. Production environment checklist (set on both `web` and `worker`)
- `DATABASE_URL` (from Railway Postgres)
- `REDIS_URL` (from Railway Redis)
- `STORAGE_DRIVER=r2`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`
- `AUTH_SECRET` (new random 32+ char secret)
- `AUTH_URL=https://<your-live-domain>`
- `AUTH_TRUST_HOST=true`
- `ADMIN_EMAIL` and strong `ADMIN_PASSWORD` (first login or `npm run db:seed` creates the admin user)
- `TOKEN_ENCRYPTION_KEY` (new 64-char hex 32-byte key — back this up safely)
- `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REDIRECT_URI=https://<your-live-domain>/api/oauth/youtube/callback`, `YT_OAUTH_TESTING=true`
- `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI=https://<your-live-domain>/api/oauth/instagram/callback`, `IG_GRAPH_VERSION=v27.0`
- Optional: `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` for failure alerts

### 4. Live OAuth redirect URIs & audit URLs
Register these exact URLs for your live domain (`https://<your-live-domain>`):
- **Google Cloud OAuth Authorized redirect URI:** `https://<your-live-domain>/api/oauth/youtube/callback`
- **Meta Valid OAuth Redirect URI:** `https://<your-live-domain>/api/oauth/instagram/callback`
- **Public Privacy Policy (includes Data Deletion section):** `https://<your-live-domain>/privacy`
- **Public Terms of Service:** `https://<your-live-domain>/terms`
- **Healthcheck endpoint:** `https://<your-live-domain>/api/health`
