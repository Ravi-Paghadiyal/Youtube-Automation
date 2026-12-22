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
- [ ] Phase 2: Database + Accounts (Postgres, login, connect YouTube and Instagram accounts)
- [ ] Phase 3: Library + Post now (+ submit the YouTube audit)
- [ ] Phase 4: Scheduler (calendar, retries, quota meter, alerts)
- [ ] Phase 5: Deploy (VPS, auto-deploy from GitHub)
- [ ] Phase 6: Kit integration + autopilot
- [ ] Phase 7: Music
- [ ] Phase 8: Analytics + best-time engine

## Setup
1. Install Node.js 22+ and run `npm install` at the repository root.
2. Start the Phase 1 UI (uses sample data in `apps/web/mock/`):
   ```powershell
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).
3. Run checks:
   ```powershell
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```
4. Phase 0 spike scripts (optional, requires `.env` copied from `.env.example`):
   ```powershell
   npx tsx "scripts/spike/youtube-upload.ts" --file "C:\path\to\reel.mp4"
   npx tsx "scripts/spike/instagram-reel.ts" --file "C:\path\to\reel.mp4"
   ```
