# AutoPost: agent instructions (Antigravity, Gemini, any coding agent)

AutoPost is a self-hosted platform that posts Reels / Shorts / posts to YouTube and Instagram for multiple accounts,
with a dashboard to schedule, edit and track every post.

## Before any work
1. Read `PLAN.md` in full. It is the source of truth for features, stack, data model and build phases.
2. Check `README.md` → "Progress" to see which phase is next.

## How to work
- Do **one phase at a time** (PLAN.md section 10). When its "Done when" check passes, stop, tell the human exactly how
  to run and verify it, and wait. Do not start the next phase on your own.
- Show your plan for the phase before writing code. Keep changes small and testable.
- Use the stack in PLAN.md sections 4 and 12 (TypeScript, Next.js, Prisma, PostgreSQL, BullMQ + Redis, R2).
  Ask before adding a new framework or swapping one.
- When a phase is done, tick it in `README.md` → "Progress".

## Rules (from PLAN.md section 5, always apply)
- Official YouTube and Instagram APIs only. No unofficial Instagram libraries, no browser automation.
- Secrets only in `.env` (never committed). Keep `.env.example` with placeholder names, no real values.
  Do not print, log or copy secret values, and never put tokens in URLs.
- Encrypt platform tokens at rest (AES-256-GCM, key from env).
- Idempotent publishing: save each platform id the moment you get it; a retry resumes from the saved step.
  One post must never go out twice.
- Store times in UTC, show them in IST.
- Check quota before every upload; refuse to schedule past the daily limit and say why.
- Never copy origin-paper-kit files into this repo (its license forbids re-uploading it). Read renders from the
  folder in `KIT_DIR` at runtime.
- Mock the platform APIs in tests.

## Environment
- Windows 11, PowerShell. The project path contains spaces (`D:\MCA Project\Youtube Automation`): always quote paths.
- Node.js 22+, Git, ffmpeg installed. Docker Desktop (WSL2) runs local Postgres + Redis.

## Git
- One branch per phase (`phase-0-spike`, `phase-1-skeleton`, ...), small commits with clear messages.
- Don't push, merge or force-push unless the human asks.
