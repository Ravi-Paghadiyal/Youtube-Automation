import type { AppSettings } from '@/lib/types';

export const MOCK_SETTINGS: AppSettings = {
  timezone: 'Asia/Kolkata',
  kitDir: 'D:\\MCA Project\\origin-paper-kit',
  defaultYtPrivacy: 'private',
  youtubeSlotIst: '18:00',
  instagramSlotIst: '19:30',
  weekendSlotIst: '20:30',
  alertsTelegramEnabled: true,
  alertsTelegramHandle: '@autopost_alerts_bot',
  alertsEmailEnabled: false,
  alertsEmailAddress: 'ops@example.com',
  autopilotEnabled: true,
  autopilotApproveFirst: true,
  autopilotMaxPerDay: 2,
  missedJobPolicy: 'run_late',
  missedGraceMinutes: 120,
};
