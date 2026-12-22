import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#FFF6E5] px-4 py-10 text-[#111111]">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="nb-card flex flex-wrap items-center justify-between gap-4 bg-white p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center border-[3px] border-[#111111] bg-[#FFD23F] rounded-[8px] font-display text-base font-bold">
              AP
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold">Privacy Policy</h1>
              <p className="font-mono text-xs font-bold">AutoPost · Last updated 22 Dec 2026</p>
            </div>
          </div>
          <nav className="flex flex-wrap gap-2">
            <Link
              href="/terms"
              className="nb-btn inline-flex min-h-[44px] items-center bg-white px-3.5 py-2 text-sm font-bold"
            >
              Terms of Service
            </Link>
            <Link
              href="/login"
              className="nb-btn inline-flex min-h-[44px] items-center bg-[#FFD23F] px-3.5 py-2 text-sm font-bold"
            >
              Dashboard Login
            </Link>
          </nav>
        </header>

        <main className="nb-card space-y-6 bg-white p-6 text-sm leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold">1. Overview</h2>
            <p>
              AutoPost is a self-hosted scheduling and publishing tool for creators managing their own YouTube channels and Instagram Professional accounts. AutoPost only uses official platform APIs (YouTube Data API v3 and Instagram Graph API via Facebook Login).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold">2. Data We Access and Store</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Connected Account Metadata:</strong> channel/account IDs, display names, handles, and profile avatars needed to display your connected accounts in the dashboard.
              </li>
              <li>
                <strong>OAuth Tokens:</strong> access and refresh tokens required solely to publish videos/Reels you authorize and check daily quota/token health. All platform tokens are encrypted at rest with AES-256-GCM and are never logged or exposed in URLs.
              </li>
              <li>
                <strong>Uploaded Media & Post Copy:</strong> video files, audio tracks, titles, captions, and schedule times you create inside AutoPost.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold">3. Google API Services & YouTube Compliance</h2>
            <p>
              AutoPost&rsquo;s use and transfer of information received from Google APIs adheres to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noreferrer"
                className="font-bold underline"
              >
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements. By using AutoPost to connect a YouTube channel, you also agree to the{' '}
              <a
                href="https://www.youtube.com/t/terms"
                target="_blank"
                rel="noreferrer"
                className="font-bold underline"
              >
                YouTube Terms of Service
              </a>
              . We never sell, rent, or transfer your Google or Meta data to third parties or use it for advertising.
            </p>
          </section>

          <section
            id="data-deletion"
            className="nb-card-sm space-y-2.5 bg-[#FFF6E5] p-4"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold">4. Data Deletion</h2>
            </div>
            <p>
              You retain full control over all connected accounts and stored media at all times:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Disconnect an Account:</strong> Open <strong>Accounts</strong> in AutoPost and click the disconnect (trash) button next to any YouTube or Instagram account. This immediately deletes the encrypted OAuth tokens, account record, and associated scheduled targets from PostgreSQL.
              </li>
              <li>
                <strong>Revoke Platform Permissions Externally:</strong> You may also revoke access anytime from{' '}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold underline"
                >
                  Google Account Permissions
                </a>{' '}
                or your Facebook Settings → Business Integrations page.
              </li>
              <li>
                <strong>Delete Media, Audio & Variants:</strong> Deleting a video in <strong>Library</strong>, an audio file in <strong>Music library</strong>, or a post/target in <strong>Posts</strong> removes both the database rows and the underlying media/variant files from storage (local disk or Cloudflare R2).
              </li>
              <li>
                <strong>Full Data Wipe / Contact:</strong> To delete all user records on a hosted instance, contact the instance administrator listed in your deployment settings or clear the PostgreSQL database and storage bucket directly.
              </li>
            </ul>
          </section>
        </main>
      </div>
    </div>
  );
}
