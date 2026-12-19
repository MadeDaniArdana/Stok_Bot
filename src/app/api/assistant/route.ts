import { NextRequest, NextResponse } from 'next/server';
import { AssistantService, MAX_HISTORY, MAX_MESSAGE_LENGTH } from '@/services/assistant.service';
import type { ChatTurn } from '@/lib/ai';
import { requireAdmin } from '@/lib/auth-server';
import { readBoundedJson } from '@/lib/bounded-json';
import { logError } from '@/lib/error-log';
import { consumeRateLimit, RateLimitError } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ASSISTANT_MAX_BODY_BYTES = 64 * 1024;
const ASSISTANT_WINDOW_MS = 5 * 60 * 1000; // 5 menit
const ASSISTANT_MAX_REQUESTS = 20;

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const { body, status } = await readBoundedJson(req, ASSISTANT_MAX_BODY_BYTES);
    if (!body) {
      return NextResponse.json(
        { error: status === 413 ? 'Ukuran pesan terlalu besar.' : 'Format pesan tidak valid.' },
        { status }
      );
    }

    const messages: unknown = body.messages;
    if (!Array.isArray(messages) || !messages.length) {
      return NextResponse.json({ error: 'Pesan wajib diisi.' }, { status: 400 });
    }

    const history: ChatTurn[] = messages.slice(-MAX_HISTORY).map((message) => ({
      role: message?.role === 'assistant' ? 'assistant' : 'user',
      content: String(message?.content ?? '').slice(0, MAX_MESSAGE_LENGTH),
    }));
    if (history[history.length - 1].role !== 'user' || !history[history.length - 1].content.trim()) {
      return NextResponse.json({ error: 'Pesan terakhir harus berupa pertanyaan.' }, { status: 400 });
    }

    await consumeRateLimit([
      { key: `assistant:${auth.user.id}`, limit: ASSISTANT_MAX_REQUESTS, windowMs: ASSISTANT_WINDOW_MS },
    ]);

    const reply = await AssistantService.ask(history);
    return NextResponse.json({ reply });
  } catch (error) {
    if (error instanceof RateLimitError) {
      return NextResponse.json(
        { error: 'Terlalu banyak pertanyaan ke Asisten AI. Silakan tunggu sebentar lalu coba lagi.' },
        { status: 429, headers: { 'Retry-After': String(error.retryAfter) } }
      );
    }
    await logError({
      source: 'AI',
      error,
      location: `Asisten AI (${process.env.AI_PROVIDER || 'default'})`,
      context: {
        model: process.env.OPENAI_MODEL || process.env.GEMINI_MODEL || null,
        backupModel: process.env.OPENAI_BACKUP_MODEL || null,
      },
    });
    return NextResponse.json(
      {
        error:
          'Asisten AI masih dalam pengembangan dan belum bisa menjawab saat ini. Detail kendala sudah tercatat di menu Log Error.',
      },
      { status: 503 }
    );
  }
}
