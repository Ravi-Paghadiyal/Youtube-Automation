import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: [
      'accessToken',
      'refreshToken',
      'access_token',
      'refresh_token',
      'client_secret',
      'clientSecret',
      'authorization',
      '*.accessToken',
      '*.refreshToken',
      '*.secret',
      '*.token',
    ],
    censor: '[REDACTED]',
  },
});
