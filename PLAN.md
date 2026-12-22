# AutoPost: analysis and build plan

A self-hosted platform that posts Reels / Shorts / posts to **YouTube** and **Instagram**, for **multiple accounts**,
with a dashboard showing what is posted, scheduled and failed, and full manual control (create, edit, reschedule, cancel).

Built in **Antigravity** with Gemini writing the code. This file is written so the agent can follow it phase by phase:
**do one phase, stop at its "Done when" check, wait for the human.**

Status: analysis (2026-12-22). Platform facts below were checked against the official docs on that date; re-check
anything marked *verify* before building on it.

---

## 1. Blockers to start on first (they take weeks, not code)

1. **YouTube audit.** Videos uploaded with `videos.insert` from an unverified Google Cloud project (created after
   28 July 2020) are locked to **private**. To post public videos, the project must pass YouTube's API compliance
   audit (YouTube API Services audit form). Submit it in Phase 3, when the dashboard can upload and you can record a
   short demo; have the domain and privacy policy ready before then. Until approved, YouTube can only be tested with
   private uploads.
2. **Instagram account type and login path.** The API posts only to **Professional** accounts (Business or Creator).
   There are two login paths, and the choice matters for music (section 7):
   - **Instagram API with Facebook Login** (recommended): each Instagram account must be connected to a Facebook Page;
     permission `instagram_content_publish`. Supports the Instagram **Audio API** (attach Instagram library music).
   - Instagram API with Instagram Login: no Facebook Page needed; permission `instagram_business_content_publish`.
     The Audio API is **not** available on this path.
   Own accounts only → Standard Access is enough. Other people's accounts → App Review + Business Verification.

## 2. Platform rules that shape the design

| | YouTube (Data API v3) | Instagram (Graph API) |
|---|---|---|
| Daily limit | 10,000 quota units per Google Cloud **project** per day; one upload = 1,600 units → **about 6 uploads/day shared by all connected channels**. More needs a quota increase request. Resets at midnight Pacific. | **50 API posts per account per 24 h** (Meta's pages disagree, 50 vs 100: read the live `content_publishing_limit` endpoint). A carousel counts as 1. |
| Scheduling | Native: upload with `privacyStatus=private` + `status.publishAt`; YouTube publishes on time even if our server is off. | **None in the API.** Our worker must publish at the exact time, so the server must be always on. |
| Upload | Resumable upload from our server. | Two steps: create a container (`media_type=REELS`) from a **public `video_url`** or a resumable upload to `rupload.facebook.com` → poll until `status_code=FINISHED` → `media_publish`. |
| Tokens | While the OAuth consent screen is in **Testing**, refresh tokens expire after **7 days** (weekly reconnect). Moving to Production needs verification of the `youtube.upload` scope. | Long-lived token = 60 days. Instagram Login path: refresh with `GET graph.instagram.com/refresh_access_token` (token ≥ 24 h old). Facebook Login path has no such refresh endpoint (*verify* its re-auth flow). Alert before expiry either way. |
| Shorts / formats | No separate Shorts API: vertical video ≤ 3 min is treated as a Short. Our 9:16 ≤ 59 s reels qualify. | Reels, single images, carousels (*verify* Stories support). |
| Music | No API to add YouTube's music library: music must be mixed into the file. | Mixed into the file, **or** an Instagram library track attached with the Audio API (Reels, Facebook Login path only). |
| After publishing | Title, description, tags, privacy can be updated (`videos.update`). | Very little is editable via API (*verify*). Get it right before it goes out. |
| AI label | Video resource has an altered/synthetic content flag (*verify* field name). | *Verify* whether the API exposes the AI label before auto-posting AI-made reels. |

What this means for the design:
- **Two scheduling strategies:** YouTube = upload early, let YouTube publish. Instagram = delayed job fires at the time.
- **Always-on server**, not a laptop.
- **Object storage with public / presigned URLs** for Instagram's `video_url`.
- **Quota meter**: the 6 YouTube uploads/day are shared across every connected channel.

## 3. Features

### MVP
1. **Accounts**: connect YouTube channels and Instagram accounts by OAuth. Show token health ("expires in 5 days"),
   a Reconnect button, quota left today.
2. **Content library**: upload a video, or import from origin-paper-kit (section 6). Finished reels appear as ready drafts.
3. **Composer**: pick a video → tick target accounts → per-platform fields, pre-filled and editable:
   - YouTube: title (≤ 100 chars), description, tags, privacy, made-for-kids, AI/synthetic flag.
   - Instagram: caption (≤ 2,200 chars), hashtags, cover frame, share to feed.
4. **Scheduling**: Post now / pick date and time / "next free slot" (per-account slots, e.g. 19:00 IST daily).
5. **Calendar + list views**: everything posted, scheduled, failed. Drag to reschedule; edit or cancel before posting.
6. **Status per post per account**: `draft → scheduled → uploading → processing → published` (with link) or
   `failed` (with reason + Retry button).
7. **Alerts**: email or Telegram on failure and on tokens about to expire.

### Phase 2
- Analytics: views, likes, watch time, reach per post (YouTube Analytics API, Instagram Insights), pulled daily, charted.
- Autopilot rules: "every new render → queue to accounts X, Y at next free slot", with an optional approve-first step.
- Music: licensed music library, per-platform mixing, Instagram library tracks (section 7).
- Best-time engine: audience heatmaps and slot suggestions learned from your own results (section 8).
- Bulk scheduling (a week at once / CSV), first comment, team roles.
- Optional **Gemini inside the platform** (Gemini API): caption variants per account, title rewrites, hashtag ideas.
- Later platforms: Facebook Reels; TikTok (has its own audit).

## 4. Architecture

```
 origin-paper-kit                     Server (always on)
 rendered/<name>/<name>.mp4 ──push──▶ API (Node + TypeScript) ──▶ PostgreSQL
 reels/<name>/script.json                   │                └──▶ R2 / S3 storage (videos, presigned URLs)
                                            ▼
 Dashboard (Next.js) ◀──────────────▶ Worker: BullMQ + Redis
                                       delayed publish jobs, retries with backoff,
                                       token refresh, quota counter, metrics pull
                                            │
                             YouTube Data API v3     Instagram Graph API
```

### Stack
| Part | Pick | Why |
|---|---|---|
| Language | Node.js + TypeScript | Same as origin-paper-kit (`op.mjs`); one language everywhere |
| Dashboard | Next.js + Tailwind + shadcn/ui, FullCalendar | Fast to build, good-looking defaults |
| Database | PostgreSQL + Prisma (Neon or Supabase free tier) | Relational data, easy migrations |
| Jobs | BullMQ + Redis | Delayed jobs, retries, Bull Board dashboard |
| Storage | Cloudflare R2 | S3-compatible, free tier, no egress fees, presigned URLs |
| Hosting | Small VPS (Ubuntu 24.04) + Docker Compose + Caddy (auto HTTPS); Railway as the no-server-admin alternative | Must run 24/7 for Instagram timing (section 12) |
| Auth (dashboard) | Auth.js, single admin user first | Multi-user later only if needed |

### Data model
- `users`
- `social_accounts`: platform, external id (channel id / IG user id), name, avatar, `access_token_enc`,
  `refresh_token_enc`, `expires_at`, status (`ok`, `expiring`, `reconnect_needed`)
- `media_assets`: storage key, size, duration, width/height, checksum, source (`upload` / `kit`), kit reel name
- `posts`: shared copy (title, caption, hashtags), media id, created by
- `post_targets`: one row per post × account: platform options (JSON), `scheduled_at` (UTC), status,
  current step, platform ids (YouTube video id / IG container id / IG media id), permalink, error, attempts,
  audio mode (`original` / `mix` / `ig_library`), music track id or IG audio id, audio/video volume, rendered variant key
- `music_tracks`: title, artist, file key, source, license type, allowed platforms, attribution text, notes
- `job_logs`: every API call result per target (no tokens)
- `quota_usage`: date (Pacific for YouTube), project, units used; IG posts per account per 24 h
- `metrics`: target id, hours since publish (1 / 24 / 72), views, reach, likes, comments, shares, saves, watch time
- `audience_activity`: account, weekday, hour (IST), value (from Instagram `online_followers` or entered by hand)

### Publish flows
- **YouTube** (runs as soon as the post is scheduled): resumable upload → set snippet + status
  (`private` + `publishAt` if future, else chosen privacy) → save video id → status `scheduled` → after
  `publishAt`, confirm it is public → `published`.
- **Instagram** (job fires at `scheduled_at` minus a few minutes): check `content_publishing_limit` → create
  REELS container (presigned R2 URL or resumable upload) → save container id → poll `status_code` until
  `FINISHED` → at `scheduled_at` call `media_publish` → save media id + permalink → `published`.

## 5. Rules for the coding agent (apply in every phase)
- Official APIs only. No unofficial Instagram libraries, no browser automation: they get accounts banned.
- Encrypt tokens at rest (AES-256-GCM, key from env). Never log tokens or put them in URLs.
- Secrets in `.env` (never committed); keep a `.env.example` with placeholder names only.
- **Idempotent retries:** save each platform id the moment you get it; a retry resumes from the saved step and
  never re-uploads or re-publishes blindly. One post must never go out twice.
- Store all times in UTC; show them in the user's time zone (IST).
- Count quota before calling; refuse to schedule past the daily limit and say why.
- Every failure is shown in the dashboard with the platform's error message, plus a Retry button.
- Small, testable steps; mock the platform APIs in tests.
- Never copy origin-paper-kit files into this repo; read them from `KIT_DIR` at runtime.

## 6. origin-paper-kit integration
Each finished reel already has everything the composer needs:
- Video: `rendered/<name>/<name>.mp4` (9:16, ≤ 59 s, ~80–90 MB)
- Copy: `reels/<name>/script.json` → `post.caption`, `post.hashtags` (4), `post.yt.title`, `post.yt.description`
  (also `rendered/<name>/post.md`)

Plan: a small CLI (`node push.mjs <name>`, or later a folder watcher) uploads the mp4 to the platform API with that copy,
creating a draft. Optional later: a `node op.mjs publish <name>` command in the kit.

## 7. Music and songs

### Two ways to add music
**A. Mix it into the video file before upload (works on both platforms).**
The worker runs ffmpeg: narration + track, music ducked under the voice (sidechain), fade in/out, loudness normalized
(about -14 LUFS is a common target), saved as a per-platform mp4 variant in storage. Kit reels already carry a music bed
(`bed` in `script.json`), so this is mainly for other videos, or to swap the track per platform.

**B. Attach an Instagram library track (Instagram Reels only).**
Instagram Audio API (Facebook Login path, Business/Creator account with a connected Facebook Page):
1. Search: `GET /ig_audio?audio_type=music&search_query=<words>&user_id=<ig-user-id>` (no `search_query` = trending).
   Returns `audio_id`, `title`, `display_artist`, `duration_in_ms`, a preview link and a temporary `download_url`.
2. Attach: when creating the Reels container (`POST /<ig-user-id>/media`, `media_type=REELS`), add
   `audio_configuration={"audio_id": "...", "audio_volume": 1-100, "video_volume": 1-100}` (both default 100).
3. Publish as usual with `media_publish`.
- Only tracks "authorized for third party use"; the choice can differ from the Instagram app.
- For narrated reels: upload a version with the voice only (no bed), `video_volume` 100, `audio_volume` about 15–25
  (tune by ear so the narration stays clear).
- A popular track can also bring extra reach: the reel is linked to that song's audio page.

**YouTube:** no API to attach YouTube's own music library. Music must be mixed into the file (way A).

### License rules (the platform must enforce them)
| Music source | YouTube | Instagram | Note |
|---|---|---|---|
| Your own / generated with ElevenLabs Music | yes | yes | check your plan's commercial-use terms |
| Paid libraries (Epidemic Sound, Artlist, …) | if your plan covers it | if your plan covers it | register your channels/accounts with the service to avoid false claims |
| YouTube Audio Library, standard license | yes | **no** | YouTube only |
| YouTube Audio Library, Creative Commons (CC BY) | yes | yes | credit required in the description |
| Meta Sound Collection | **no** | yes | Meta products only |
| Instagram library via Audio API | n/a | yes | only tracks Instagram offers to the API |
| Film / Bollywood songs downloaded from anywhere | **no** | **no** | YouTube Content ID claims (revenue goes to the owner, or the video is blocked); Instagram mutes or blocks. Never auto-post these. |

### Features
- **Music library page:** each track has its file, source, license type, allowed platforms and attribution text.
- **Composer, per account:** "Keep video audio" / "Mix a library track" / "Instagram track" (search, preview, volume sliders).
- **License guard:** a track can't be scheduled to a platform it isn't cleared for; the needed credit line is added
  to the YouTube description automatically.
- Per-platform audio variants are rendered once and cached in storage.

## 8. Best time to post

### What studies say (they disagree; use only as a starting point)
| | India / IST sources | Global studies (your local time) |
|---|---|---|
| Instagram Reels | Evenings **7–10 PM IST** cited most; weekday afternoons 2–5 PM second; Saturday ~8:30 PM | Sprout Social: Mon–Thu midday to afternoon, weekends weakest. HubSpot: 9 AM–12 PM, Friday best. Buffer: Wed 12 PM, Thu 9 AM. |
| YouTube Shorts | **12–4 PM IST** and **7–9 PM IST**, midweek often cited | YouTube hasn't said how upload time affects Shorts reach |

### Starting slots for an Indian Hinglish audience
- Instagram Reels: **19:30 IST** daily (main), 13:00 IST (test).
- YouTube Shorts: publish **12:30 IST** or **18:00 IST** (a little before the evening peak, so it has time to pick up).
- Weekend test slot: Saturday 20:30 IST.

### Best-time engine (learns each account's own best times)
1. **Instagram audience:** pull `online_followers` (followers online per hour, last 30 days; needs ≥ 100 followers)
   for each account → 7 × 24 heatmap → suggested slots.
2. **YouTube audience:** "When your viewers are on YouTube" is in YouTube Studio → Analytics → Audience. It was not found
   in the API (*verify*), so enter it by hand, or rely on step 3.
3. **Own results:** save each post's numbers at 1 h, 24 h and 72 h after publishing. Instagram: use `views`, `reach`,
   `shares`, `saved`, `total_interactions` (`plays` and `impressions` were deprecated in 2025). YouTube: views, likes,
   average view duration (YouTube Analytics API). Group by weekday × hour.
4. **Test plan:** rotate 3–4 candidate slots for 3–4 weeks (at least 5 posts per slot before trusting it), then lock the
   top 2 and keep about 20% of posts on an "explore" slot so the system notices when the audience changes.
5. **Fair comparison:** one viral reel makes any slot look great; rank slots by the median, not the average.

Dashboard: per-account heatmap + "suggested next slot" in the composer.

Timing helps, but the hook in the first 1–2 seconds, how long people keep watching, and posting regularly matter more
than the exact minute.

## 9. Risks
- Posting the same video to many accounts can be flagged as spam or reused content on both platforms: vary copy per account.
- YouTube audit can take weeks; YouTube stays private-only until then.
- 7-day YouTube token expiry while the consent screen is in Testing.
- Server downtime = missed Instagram posts → alert on missed jobs, run them late or mark them failed (setting).
- Existing tools (Buffer, Metricool, Ayrshare) already passed these audits; building our own gives control, kit
  integration and a portfolio project, but the same API rules apply.

## 10. Build phases (one at a time)

**Phase 0: Spike + paperwork (week 1)**
- Google Cloud project, enable YouTube Data API v3, OAuth consent screen, OAuth client.
- Meta developer app with the Instagram use case; switch the Instagram account to Professional if needed.
- Two plain scripts: upload one reel to YouTube (private), publish one reel to Instagram.
- In parallel (needed before Phase 3): buy a domain; put a simple homepage + privacy policy + terms page on it
  (Cloudflare Pages or GitHub Pages). Google's OAuth verification, the YouTube audit and the Meta app all ask for these URLs.
- Done when: both scripts post a real reel (YouTube as private).
- Run the scripts with `npx tsx "scripts/spike/<script>.ts" --file "<video>"`, not `npm run <script> -- ...`:
  in PowerShell, `npm` is a `.ps1` script and PowerShell drops the `--`.

**Phase 1: UI first (neo-brutalism, sample data)**
- Monorepo (npm workspaces): `apps/web` (Next.js), `apps/worker` (empty for now), `scripts/` (kept from Phase 0).
- Design system from section 13: Tailwind theme tokens + shadcn/ui restyled neo-brutalist (or the MIT-licensed
  neobrutalism.dev components, which are built on shadcn/ui).
- Every screen, clickable, with sample data from `apps/web/mock/*.ts` (no database, no Docker yet):
  Dashboard, Calendar (week/month, drag to reschedule), Library (9:16 video grid), New post (composer),
  Posts list, Accounts, Music library, Analytics (heatmap + charts), Settings. Works at phone width.
- GitHub Actions CI on every push (lint, typecheck, tests).
- Done when: `npm run dev` shows every screen in the neo-brutalism style, matching the design reference, and CI is green.

**Phase 2: Database + Accounts**
- `packages/db` (Prisma) + Docker Compose for local Postgres + Redis; admin login (Auth.js); swap the sample data for
  real queries screen by screen.
- OAuth connect for YouTube channels and Instagram accounts; encrypted token storage; token health; refresh job.
- Done when: two accounts of each platform are connected and listed with expiry dates.

**Phase 3: Library + Post now**
- Upload to R2, media list with preview; composer; immediate publish to selected accounts; status per target.
- Submit the YouTube audit form: a short screen recording of uploading from the dashboard, plus the homepage,
  privacy policy and terms URLs.
- Done when: one video goes to a YouTube channel and an Instagram account from the dashboard, both links shown, and
  the YouTube audit is submitted.

**Phase 4: Scheduler**
- Delayed jobs, YouTube `publishAt`, Instagram timed publish, retries, quota meter, calendar and list views,
  edit / reschedule / cancel, failure alerts.
- Done when: posts scheduled for 3 accounts at 3 times all go out on time; a forced failure shows and retries cleanly
  without a duplicate post.

**Phase 5: Deploy**
- VPS + Docker Compose (web, worker, postgres, redis, caddy) on `app.<your-domain>`, GitHub Actions deploy on push to
  `main`, Prisma migrations on deploy, nightly database backup to R2, uptime + worker heartbeat alert.
- Switch OAuth redirect URIs (Google + Meta) to the live HTTPS domain.
- Done when: a push to `main` updates the live site by itself, and a post scheduled on the live site goes out while
  your PC is off.

**Phase 6: Kit integration + autopilot**
- `push.mjs` import from origin-paper-kit, per-account posting slots, autopilot rules with approve-first option.
- Done when: a fresh render appears as a draft with its copy filled, and an approved draft lands in the next slot.

**Phase 7: Music**
- Music library with license fields, license guard, ffmpeg mixing into per-platform variants, Instagram Audio API
  search + attach (Facebook Login path).
- Done when: one video goes out with a YouTube-cleared track on YouTube and an Instagram library track on Instagram,
  and the guard blocks a track that isn't cleared for a platform.

**Phase 8: Analytics + best-time engine (+ optional Gemini helpers)**
- Metrics at 1 h / 24 h / 72 h, per-post and per-account charts, `online_followers` heatmap, slot ranking and
  "suggested next slot"; Gemini caption variants.
- Done when: each account shows its heatmap and suggested slots, and views/likes per post for the last 30 days.

## 11. Decisions still open
1. Own accounts only, or other creators too? (Others = multi-user SaaS + App Review + Business Verification.)
2. How many accounts, how many posts per day? (Is 6 YouTube uploads/day enough?)
3. Hosting: always-on server (recommended) or your PC only.
4. Autopilot: fully automatic, or always approve first.
5. Instagram login path: Facebook Login (needed for Instagram music via API) or Instagram Login.
6. Music sources: which licensed libraries to use for YouTube and for Instagram.

## 12. Languages, tools, GitHub and deployment

### Languages
| Language | Used for |
|---|---|
| **TypeScript** (main) | Everything: dashboard (Next.js / React), API, worker, kit push CLI |
| SQL (PostgreSQL) | Database, written mostly through the Prisma schema |
| HTML + CSS (Tailwind) | Dashboard UI, inside `.tsx` files |
| YAML | `docker-compose.yml`, GitHub Actions workflows |
| Dockerfile | Building the web and worker images |
| Bash | Small server scripts (setup, backups) |
| ffmpeg commands | Music mixing, called from TypeScript |

### Main libraries
Next.js (App Router), React, Tailwind, shadcn/ui, FullCalendar, Recharts, Prisma, BullMQ, Auth.js, `googleapis`
(YouTube), plain `fetch` for the Instagram Graph API, `@aws-sdk/client-s3` (R2), zod (input validation),
pino (logs), Vitest (tests).

### On your PC
- Node.js LTS (22 works; 24 LTS recommended), Git, ffmpeg: already installed.
- **Docker Desktop**: needs WSL2 on Windows (`wsl --install`, restart, then install Docker Desktop).
- Antigravity (the IDE), optional GitHub CLI.
- Project folder: `D:\MCA Project\Youtube Automation` (outside OneDrive, which is slow with `node_modules` and locks
  files). The path has spaces, so always quote it in commands and scripts.

### Accounts and services
| Service | For | Cost |
|---|---|---|
| GitHub | Code, CI/CD (Actions), container images (ghcr.io) | Free |
| Google Cloud | YouTube Data API + OAuth | Free |
| Meta for Developers + a Facebook Page per Instagram account | Instagram API (Facebook Login path) | Free |
| Domain (e.g. Cloudflare Registrar) | HTTPS site, privacy policy, OAuth redirect URLs | ~yearly fee |
| Cloudflare | DNS, R2 video storage, Pages for the privacy page | Free tier |
| VPS (Hetzner, DigitalOcean, …) | Runs web + worker + database 24/7 | ~$5/month |
| Telegram bot or Resend | Failure / token alerts | Free |
| Google AI Studio (optional) | Gemini API key for caption helpers | Free tier |

### GitHub
- **Separate private repo** (e.g. `autopost`). Never put origin-paper-kit files in it: the kit's license forbids
  re-uploading it or putting it in a public repository. The push CLI reads the kit's location from `KIT_DIR` in `.env`.
- `.gitignore`: `node_modules`, `.env*` (except `.env.example`), Google `client_secret*.json` downloads, `uploads/`,
  `*.mp4`, build output.
- One branch per phase (`phase-1-skeleton`, …) → pull request → CI must pass → merge to `main`.
- Secrets live in `.env` locally, in GitHub Actions secrets (server host, SSH key), and in the server's `.env`. Never in code.
- To show it on your resume later: make it public only after checking the whole history has no secrets, with a
  README, screenshots and an architecture diagram.

### Deployment
```
 GitHub push to main
   └─ GitHub Actions: lint + typecheck + tests → build Docker images → push to ghcr.io
        └─ SSH to VPS → docker compose pull → prisma migrate deploy → docker compose up -d

 VPS (Ubuntu 24.04, Docker Compose)
   caddy (HTTPS, app.<domain>) → web (Next.js)
   worker (BullMQ)   postgres   redis
   nightly pg_dump → R2      uptime check + worker heartbeat → Telegram alert
```
- Easier alternative: Railway (web, worker, Postgres, Redis in one project, deploys from GitHub by itself), usage-based price.

### Working in Antigravity
- Open the repo folder. `AGENTS.md` at its root tells the agent to read `PLAN.md`, follow section 5, do one phase at a
  time and stop at its "Done when" check. Progress is ticked in `README.md`.
- For each phase: ask for that phase → review the agent's plan before it codes → run it locally → check "Done when"
  → commit → push → open a pull request.

## 13. UI design: neo-brutalism

Design reference (two screens, clickable): https://claude.ai/artifact/LRT9nh4jxfGNXZv7G3uW94 (Dashboard, New post).

| Token | Value |
|---|---|
| Page background | cream `#FFF6E5`; cards white `#FFFFFF` |
| Ink (text, borders, shadows) | `#111111` |
| Borders | 3 px solid ink on every card, button, input, chip (2 px on small chips) |
| Shadows | hard offset, no blur: cards `6px 6px 0 #111`, buttons `4px 4px 0 #111` |
| Radius | 8–10 px (cards, buttons), 6 px (chips), pill for filter buttons |
| Accents | yellow `#FFD23F` (primary / active), pink `#FF90E8` (Instagram, music), red `#FF6B6B` (YouTube, failed), blue `#7CC4FF` (scheduled), green `#8BE28B` (published), orange `#FF8A3D` (heatmap peak) |
| Type | headings Space Grotesk 700; body Inter 400/500/700; times and numbers Space Mono 700 |

- Status colours: Scheduled = blue, Processing = yellow, Published = green, Failed = red, Draft = white.
- Buttons press in: hover moves 2 px and the shadow shrinks to 2 px; active moves 5 px and the shadow disappears.
  Turn the motion off under `prefers-reduced-motion`.
- No gradients, no blur, no soft shadows, no emoji icons (use an icon set, e.g. lucide-react).
- Accessibility: black text on the bright accents (passes contrast), visible blue focus ring (`3px solid #2563EB`),
  real buttons, labels on every input, touch targets ≥ 44 px.
- Layout: sidebar + content that stacks on a phone; stat cards wrap; wide tables scroll inside their card.

## Sources
- YouTube quota costs: https://developers.google.com/youtube/v3/determine_quota_cost
- YouTube videos.insert (private lock, scopes): https://developers.google.com/youtube/v3/docs/videos/insert
- YouTube audits: https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits
- Instagram content publishing: https://developers.facebook.com/docs/instagram-platform/content-publishing/
- Instagram publishing limit: https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit
- Instagram resumable uploads: https://developers.facebook.com/documentation/instagram-platform/content-publishing/resumable-uploads
- Instagram API with Instagram Login: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login
- Instagram App Review: https://developers.facebook.com/docs/instagram-platform/app-review
- Instagram token refresh: https://developers.facebook.com/documentation/instagram-platform/reference/refresh_access_token
- Google 7-day Testing refresh token (forum): https://discuss.google.dev/t/oauth2-refresh-token-expiration-and-youtube-api-v3/160874
- Instagram Audio API: https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/
- Instagram account insights (`online_followers`): https://developers.facebook.com/docs/instagram-platform/api-reference/instagram-user/insights
- Instagram changelog (2025 metric deprecations): https://developers.facebook.com/docs/instagram-platform/changelog
- YouTube Audio Library: https://support.google.com/youtube/answer/3376882
- Instagram Sound Collection (help): https://help.instagram.com/ipad-app/402084904469945
- Best times, India Reels: https://www.socialpilot.co/insights/best-time-to-post-reels-on-instagram ,
  https://recurpost.com/blog/best-times-to-post-on-instagram/ , https://www.wscubetech.com/blog/instagram-post-time/
- Best times, Shorts: https://www.backstage.com/magazine/article/best-times-to-post-youtube-shorts-78595/ ,
  https://fluxnote.io/guides/best-time-to-post-youtube-shorts-india-2026 , https://www.shopify.com/blog/best-time-to-post-youtube-shorts
- Best times, global: https://sproutsocial.com/insights/best-times-to-post-on-instagram/ ,
  https://blog.hubspot.com/marketing/instagram-best-time-post , https://buffer.com/library/best-time-to-post-on-instagram
