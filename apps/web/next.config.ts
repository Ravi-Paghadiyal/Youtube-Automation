import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import type { NextConfig } from 'next';

// The single .env file lives at the repo root; Next.js only looks in apps/web by default.
// Values already set (e.g. by CI or the host) win over the file.
loadEnv({ path: path.resolve(process.cwd(), '../../.env') });

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@prisma/client', 'pino', 'bullmq', 'ioredis'],
};

export default nextConfig;
