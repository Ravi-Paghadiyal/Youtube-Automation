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

## Setup
1. Install Node.js 22+ and Docker Desktop, then copy `.env.example` to `.env` and fill in your values:
   - Generate a 32-byte hex `TOKEN_ENCRYPTION_KEY` and a random `AUTH_SECRET`
   - Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` for dashboard login
   - Set `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `META_APP_ID`, `META_APP_SECRET`
2. Install dependencies and start local Postgres + Redis:
   ```powershell
   npm install
   docker compose up -d
   ```
3. Push the Prisma schema (or run migrations) and seed the admin user + baseline music catalog:
   ```powershell
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```
4. Start the dashboard and worker (in two terminals):
   ```powershell
   npm run dev
   npm run dev:worker
   ```
   Open [http://localhost:3000](http://localhost:3000) and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

### Connect accounts
Register these exact OAuth redirect URIs before connecting accounts on the **Accounts** page:
- **Google (YouTube Data API v3):** `http://localhost:3000/api/oauth/youtube/callback`
- **Meta (Facebook Login for Instagram):** `http://localhost:3000/api/oauth/instagram/callback`

### Checks
```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

### Phase 0 spike scripts (optional)
Requires `.env` values for `YT_REFRESH_TOKEN` / `IG_USER_ID` / `IG_ACCESS_TOKEN`:
```powershell
npx tsx "scripts/spike/youtube-upload.ts" --file "C:\path\to\reel.mp4"
npx tsx "scripts/spike/instagram-reel.ts" --file "C:\path\to\reel.mp4"
```
