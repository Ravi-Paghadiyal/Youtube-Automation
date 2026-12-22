import type { AccountHealth, MusicTrack, Platform, TargetStatus } from './types';

export const YOUTUBE_TITLE_MAX = 100;
export const INSTAGRAM_CAPTION_MAX = 2200;
export const YOUTUBE_DAILY_UPLOADS_MAX = 6;
export const YOUTUBE_UNITS_PER_UPLOAD = 1600;
export const YOUTUBE_DAILY_UNITS_MAX = 10000;

export const STATUS_STYLES: Record<
  TargetStatus,
  { label: string; bgClass: string }
> = {
  draft: { label: 'Draft', bgClass: 'bg-white text-[#111111]' },
  scheduled: { label: 'Scheduled', bgClass: 'bg-[#7CC4FF] text-[#111111]' },
  uploading: { label: 'Uploading', bgClass: 'bg-[#FFD23F] text-[#111111]' },
  processing: { label: 'Processing', bgClass: 'bg-[#FFD23F] text-[#111111]' },
  published: { label: 'Published', bgClass: 'bg-[#8BE28B] text-[#111111]' },
  failed: { label: 'Failed', bgClass: 'bg-[#FF6B6B] text-[#111111]' },
};

export const HEALTH_STYLES: Record<
  AccountHealth,
  { label: string; bgClass: string }
> = {
  ok: { label: 'Healthy', bgClass: 'bg-[#8BE28B] text-[#111111]' },
  expiring: { label: 'Expiring soon', bgClass: 'bg-[#FFD23F] text-[#111111]' },
  reconnect_needed: { label: 'Reconnect', bgClass: 'bg-[#FF6B6B] text-[#111111]' },
};

export function formatDateTimeIst(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date) + ' IST';
}

export function formatTimeIst(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatDateIstInput(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '2026-12-22T19:30';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

export function istInputToUtcIso(istLocal: string): string {
  // Input format YYYY-MM-DDTHH:mm treated as Asia/Kolkata (+05:30)
  const [datePart, timePart = '19:30'] = istLocal.split('T');
  const isoWithOffset = `${datePart}T${timePart}:00+05:30`;
  const parsed = new Date(isoWithOffset);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }
  return parsed.toISOString();
}

export function isTrackAllowedOnPlatform(
  track: Pick<MusicTrack, 'allowedPlatforms'>,
  platform: Platform
): boolean {
  return track.allowedPlatforms.includes(platform);
}
