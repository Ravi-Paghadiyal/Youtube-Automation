import Link from 'next/link';

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#FFF6E5] px-4 py-10 text-[#111111]">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="nb-card flex flex-wrap items-center justify-between gap-4 bg-white p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center border-[3px] border-[#111111] bg-[#FFD23F] rounded-[8px] font-display text-base font-bold">
              AP
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold">Terms of Service</h1>
              <p className="font-mono text-xs font-bold">AutoPost · Last updated 22 Dec 2026</p>
            </div>
          </div>
          <nav className="flex flex-wrap gap-2">
            <Link
              href="/privacy"
              className="nb-btn inline-flex min-h-[44px] items-center bg-white px-3.5 py-2 text-sm font-bold"
            >
              Privacy Policy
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
            <h2 className="font-display text-xl font-bold">1. Acceptance of Terms</h2>
            <p>
              By accessing or using AutoPost, you agree to be bound by these Terms of Service as well as the{' '}
              <a
                href="https://www.youtube.com/t/terms"
                target="_blank"
                rel="noreferrer"
                className="font-bold underline"
              >
                YouTube Terms of Service
              </a>{' '}
              and{' '}
              <a
                href="https://developers.facebook.com/terms/"
                target="_blank"
                rel="noreferrer"
                className="font-bold underline"
              >
                Meta Platform Terms
              </a>
              .
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold">2. Authorized Use & Content Responsibility</h2>
            <p>
              You may connect only YouTube channels and Instagram Professional accounts that you own or are explicitly authorized to manage. You are solely responsible for all videos, audio tracks, captions, copyright clearances, and synthetic-media disclosures published through AutoPost.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold">3. Platform Quotas & Availability</h2>
            <p>
              Publishing is subject to official YouTube Data API and Instagram Graph API rate limits, daily upload quotas, and compliance rules. AutoPost is provided &ldquo;as is&rdquo; without warranty regarding uninterrupted delivery or third-party API availability.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold">4. Termination & Data Deletion</h2>
            <p>
              You may stop using AutoPost and remove your tokens and media at any time as described in our{' '}
              <Link href="/privacy#data-deletion" className="font-bold underline">
                Privacy Policy Data Deletion section
              </Link>
              .
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
