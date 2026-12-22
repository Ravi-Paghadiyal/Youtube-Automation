import 'dotenv/config';
import { PrismaClient, LicenseType, Platform } from '@prisma/client';
import { hashPassword } from '../src/crypto.js';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@autopost.local').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'change-me-local-admin-password';

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      passwordHash: hashPassword(adminPassword),
      name: 'Admin',
    },
    create: {
      email: adminEmail,
      name: 'Admin',
      passwordHash: hashPassword(adminPassword),
      role: 'admin',
    },
  });

  await prisma.appSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      timezone: 'Asia/Kolkata',
      kitDir: process.env.KIT_DIR || '',
      defaultYtPrivacy: 'private',
      youtubeSlotIst: '18:00',
      instagramSlotIst: '19:30',
      weekendSlotIst: '20:30',
      alertsTelegramEnabled: false,
      alertsEmailEnabled: false,
      autopilotEnabled: false,
      autopilotApproveFirst: true,
      missedJobPolicy: 'run_late',
    },
  });

  const baselineTracks: Array<{
    id: string;
    title: string;
    artist: string;
    fileKey: string;
    source: string;
    licenseType: LicenseType;
    allowedPlatforms: Platform[];
    attributionText?: string;
    durationSec: number;
    bpm: number;
    notes: string;
  }> = [
    {
      id: 'trk-01',
      title: 'Monsoon Lanterns (Lo-Fi Sitar)',
      artist: 'Studio Original (ElevenLabs)',
      fileKey: 'music/monsoon-lanterns.mp3',
      source: 'ElevenLabs Music',
      licenseType: 'own',
      allowedPlatforms: ['youtube', 'instagram'],
      durationSec: 65,
      bpm: 84,
      notes: 'Cleared for commercial use on both YouTube and Instagram.',
    },
    {
      id: 'trk-03',
      title: 'Brass Clockwork Documentary',
      artist: 'YouTube Audio Library',
      fileKey: 'music/brass-clockwork.mp3',
      source: 'YT Audio Library (Standard)',
      licenseType: 'youtube_standard',
      allowedPlatforms: ['youtube'],
      durationSec: 90,
      bpm: 100,
      notes: 'YouTube only. Blocked on Instagram by license guard.',
    },
    {
      id: 'trk-04',
      title: 'Paper Boats in Rain',
      artist: 'Kevin MacLeod',
      fileKey: 'music/paper-boats.mp3',
      source: 'YT Audio Library (CC BY 4.0)',
      licenseType: 'youtube_cc_by',
      allowedPlatforms: ['youtube', 'instagram'],
      attributionText: 'Music: "Paper Boats in Rain" by Kevin MacLeod (CC BY 4.0).',
      durationSec: 68,
      bpm: 78,
      notes: 'Requires attribution line in YouTube description.',
    },
    {
      id: 'trk-05',
      title: 'Midnight Metro Pulse',
      artist: 'Meta Sound Collection',
      fileKey: 'music/midnight-metro.mp3',
      source: 'Meta Sound Collection',
      licenseType: 'meta_sound_collection',
      allowedPlatforms: ['instagram'],
      durationSec: 60,
      bpm: 108,
      notes: 'Meta products only. Blocked on YouTube by license guard.',
    },
  ];

  // The sample catalog points at files that only exist in development; keep it out of production.
  const sampleTracks = process.env.NODE_ENV === 'production' ? [] : baselineTracks;
  for (const track of sampleTracks) {
    await prisma.musicTrack.upsert({
      where: { id: track.id },
      update: {},
      create: track,
    });
  }

  console.log(`Seeded admin (${adminEmail}), default settings, and baseline music catalog.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
