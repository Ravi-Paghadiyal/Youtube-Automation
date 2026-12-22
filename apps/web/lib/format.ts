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
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(date)
    .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
}

export function formatTimeIst(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(date)
    .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
}

/** "19:30" -> "7:30 PM" (slot times are stored as 24-hour IST strings). */
export function formatSlot12(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return hhmm;
  const h = Number(m[1]);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${suffix}`;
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

/** Next occurrence of an IST "HH:mm" slot, as a datetime-local string "YYYY-MM-DDTHH:mm" in IST. */
export function nextSlotIstInput(hhmm: string, now: Date = new Date()): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  const h = m ? Number(m[1]) : 19;
  const min = m ? Number(m[2]) : 30;
  const IST_OFFSET_MS = 330 * 60 * 1000;
  const istNow = new Date(now.getTime() + IST_OFFSET_MS); // UTC fields now read as IST wall time
  const slot = new Date(
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), h, min)
  );
  if (slot.getTime() <= istNow.getTime()) slot.setUTCDate(slot.getUTCDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${slot.getUTCFullYear()}-${pad(slot.getUTCMonth() + 1)}-${pad(slot.getUTCDate())}T${pad(
    slot.getUTCHours()
  )}:${pad(slot.getUTCMinutes())}`;
}
