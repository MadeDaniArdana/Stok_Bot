import { createHash, timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { readBoundedJson } from '@/lib/bounded-json';
import { TelegramService } from '@/services/telegram.service';
import { logError } from '@/lib/error-log';
import {
  answerTelegramCallbackQuery,
  editTelegramMessage,
  sendTelegramMessage,
} from '@/lib/telegram-client';

export const runtime = 'nodejs';

// Cegah flood request 401/500 memenuhi tabel ErrorLog di database (catat maksimal 1x per 60 detik per proses).
const AUTH_ERROR_LOG_COOLDOWN_MS = 60_000;
let lastBadSecretLogAt = 0;
let suppressedBadSecrets = 0;

function safeSecretEquals(received: string | null, expected: string): boolean {
  if (!received) return false;
  const receivedHash = createHash('sha256').update(received).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(receivedHash, expectedHash);
}

export async function POST(req: NextRequest) {
  let chatId: string | number | undefined;
  let callbackQueryId: string | undefined;

  try {
    // 1. Fail-closed: wajib konfigurasi TELEGRAM_WEBHOOK_SECRET dan cocokkan sebelum parse payload
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expectedSecret) {
      await logError({
        source: 'TELEGRAM',
        level: 'ERROR',
        error: 'Webhook ditolak: TELEGRAM_WEBHOOK_SECRET belum dikonfigurasi',
        location: 'POST /api/telegram/webhook',
      });
      return NextResponse.json({ error: 'Webhook belum dikonfigurasi.' }, { status: 500 });
    }

    const secretHeader = req.headers.get('x-telegram-bot-api-secret-token');
    if (!safeSecretEquals(secretHeader, expectedSecret)) {
      const now = Date.now();
      if (now - lastBadSecretLogAt >= AUTH_ERROR_LOG_COOLDOWN_MS) {
        const suppressed = suppressedBadSecrets;
        suppressedBadSecrets = 0;
        lastBadSecretLogAt = now;
        await logError({
          source: 'TELEGRAM',
          level: 'WARNING',
          error: 'Webhook ditolak: secret token tidak cocok',
          location: 'POST /api/telegram/webhook',
          context: suppressed > 0 ? { ditolakSebelumnyaDalam60Detik: suppressed } : undefined,
        });
      } else {
        suppressedBadSecrets += 1;
      }
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { body: payload, status } = await readBoundedJson(req, 512 * 1024);
    if (!payload) {
      return NextResponse.json({ error: status === 413 ? 'Payload too large' : 'Invalid JSON payload' }, { status });
    }
    const callback = payload.callback_query as { id?: string; message?: { chat?: { id?: string | number }; message_id?: number } } | undefined;
    const message = payload.message as { chat?: { id?: string | number } } | undefined;
    chatId = message?.chat?.id ?? callback?.message?.chat?.id;
    callbackQueryId = callback?.id;

    if (typeof payload.update_id !== 'number' && typeof payload.update_id !== 'string') {
      return NextResponse.json({ error: 'Invalid payload: update_id missing' }, { status: 400 });
    }

    // 2. Proses pesan bisnis
    const result = await TelegramService.handleWebhookUpdate(
      payload as unknown as Parameters<typeof TelegramService.handleWebhookUpdate>[0]
    );

    if (callbackQueryId) await answerTelegramCallbackQuery(callbackQueryId);

    // 3. Update pesan tombol atau kirim balasan baru
    if (chatId && result.replyText) {
      if (callback?.message?.message_id) {
        const edited = await editTelegramMessage(
          chatId,
          callback.message.message_id,
          result.replyText,
          result.replyMarkup
        );
        if (!edited) {
          await sendTelegramMessage(chatId, result.replyText, result.replyMarkup);
        }
      } else {
        await sendTelegramMessage(chatId, result.replyText, result.replyMarkup);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    await logError({
      source: 'TELEGRAM',
      error,
      location: 'POST /api/telegram/webhook',
      context: { chatId, callbackQueryId },
    });
    if (callbackQueryId) await answerTelegramCallbackQuery(callbackQueryId);

    // Beritahu pengguna di Telegram jika terjadi error server daripada diam tanpa balasan
    if (chatId) {
      await sendTelegramMessage(
        chatId,
        `⚠️ Terjadi kendala di server StockFlow. Error sudah tercatat di menu Log Error web.`
      );
    }

    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
