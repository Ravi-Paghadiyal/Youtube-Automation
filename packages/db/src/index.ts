import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export {
  PrismaClient,
  Platform,
  AccountHealth,
  MediaSource,
  TargetStatus,
  AudioMode,
  LicenseType,
  type User,
  type SocialAccount,
  type MediaAsset,
  type Post,
  type PostTarget,
  type MusicTrack,
  type JobLog,
  type QuotaUsage,
  type Metric,
  type AudienceActivity,
  type AppSetting,
} from '@prisma/client';
export {
  decryptToken,
  encryptToken,
  hashPassword,
  parseEncryptionKey,
  verifyPassword,
} from './crypto.js';
export {
  computeTokenHealth,
  type TokenHealthInput,
  type TokenHealthResult,
} from './health.js';
