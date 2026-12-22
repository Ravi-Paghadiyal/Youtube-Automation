import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@autopost/db'],
  serverExternalPackages: ['@prisma/client', 'pino'],
};

export default nextConfig;
