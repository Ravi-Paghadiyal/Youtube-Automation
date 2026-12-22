import { logger } from './logger.js';

export interface FailureAlertPayload {
  title: string;
  platform: 'youtube' | 'instagram';
  accountHandle: string;
  error: string;
}

export async function sendFailureAlert(
  payload: FailureAlertPayload,
  fetchFn: typeof fetch = fetch
): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) {
    logger.warn(
      {
        platform: payload.platform,
        accountHandle: payload.accountHandle,
        title: payload.title,
      },
      'Publish failed (Telegram alert vars not configured)'
    );
    return;
  }

  const text = [
    `AutoPost failure (${payload.platform.toUpperCase()})`,
    `Account: ${payload.accountHandle}`,
    `Post: ${payload.title}`,
    `Error: ${payload.error}`,
  ].join('\n');

  try {
    const res = await fetchFn(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      }
    );
    if (!res.ok) {
      logger.warn({ status: res.status }, 'Failed to deliver Telegram alert');
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'Telegram alert delivery error'
    );
  }
}
