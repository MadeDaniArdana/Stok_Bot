import { FallbackAIProvider } from './fallback';
import { GeminiProvider } from './gemini';
import { OpenAICompatibleProvider } from './openai-compatible';
import type { AIProvider } from './types';

export type { AIProvider, AITool, ChatTurn, ToolCall } from './types';
export { ToolsNotSupportedError } from './types';

const PRIMARY_TIMEOUT_WITH_BACKUP_MS = 25_000;
const BACKUP_TIMEOUT_MS = 30_000;

/**
 * Memilih penyedia AI dari AI_PROVIDER:
 * - "openai": API berformat OpenAI (OPENAI_BASE_URL, OPENAI_API_KEY, OPENAI_MODEL),
 *   dengan dukungan server cadangan opsional (OPENAI_BACKUP_BASE_URL, OPENAI_BACKUP_API_KEY, OPENAI_BACKUP_MODEL)
 *   yang otomatis dipakai bila server utama gangguan.
 * - "gemini": Google Gemini (GEMINI_API_KEY, GEMINI_MODEL)
 * Default: "openai" jika OPENAI_BASE_URL terisi, selain itu "gemini".
 */
export function getAIProvider(): AIProvider {
  const provider = (process.env.AI_PROVIDER || (process.env.OPENAI_BASE_URL ? 'openai' : 'gemini')).toLowerCase();

  switch (provider) {
    case 'openai':
    case 'local':
    case 'qwen': {
      const baseUrl = process.env.OPENAI_BASE_URL?.trim();
      const model = process.env.OPENAI_MODEL?.trim();
      if (!baseUrl || !model) throw new Error('OPENAI_BASE_URL dan OPENAI_MODEL wajib diisi untuk AI_PROVIDER=openai.');
      const reasoningEffort = process.env.OPENAI_REASONING_EFFORT?.trim() || undefined;

      const backupBaseUrl = process.env.OPENAI_BACKUP_BASE_URL?.trim();
      const backupModel = process.env.OPENAI_BACKUP_MODEL?.trim();
      if (backupBaseUrl && backupModel) {
        const backupReasoningEffort = process.env.OPENAI_BACKUP_REASONING_EFFORT?.trim() || undefined;
        const primary = new OpenAICompatibleProvider(
          baseUrl,
          process.env.OPENAI_API_KEY || '',
          model,
          reasoningEffort,
          PRIMARY_TIMEOUT_WITH_BACKUP_MS
        );
        const backup = new OpenAICompatibleProvider(
          backupBaseUrl,
          process.env.OPENAI_BACKUP_API_KEY || '',
          backupModel,
          backupReasoningEffort,
          BACKUP_TIMEOUT_MS
        );
        return new FallbackAIProvider([
          { label: `utama (${model})`, provider: primary },
          { label: `cadangan (${backupModel})`, provider: backup },
        ]);
      }

      return new OpenAICompatibleProvider(baseUrl, process.env.OPENAI_API_KEY || '', model, reasoningEffort);
    }
    case 'gemini': {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error('GEMINI_API_KEY belum diisi. Tambahkan di .env / Environment Variables Vercel.');
      return new GeminiProvider(apiKey, process.env.GEMINI_MODEL || undefined);
    }
    default:
      throw new Error(`AI_PROVIDER "${provider}" belum didukung.`);
  }
}
