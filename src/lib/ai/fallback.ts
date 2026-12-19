import type { AIProvider, AITool, ChatTurn, ToolCall } from './types';
import { ToolsNotSupportedError } from './types';

export interface NamedAIProvider {
  label: string;
  provider: AIProvider;
}

/**
 * Mencoba penyedia AI secara berurutan (utama → cadangan).
 * Jika penyedia utama gagal karena gangguan jaringan, timeout, atau error server,
 * percakapan otomatis dilanjutkan oleh penyedia cadangan.
 */
export class FallbackAIProvider implements AIProvider {
  constructor(private providers: NamedAIProvider[]) {
    if (!providers.length) {
      throw new Error('Minimal satu penyedia AI harus dikonfigurasi.');
    }
  }

  async chat(params: {
    system: string;
    history: ChatTurn[];
    tools: AITool[];
    runTool: (call: ToolCall) => Promise<unknown>;
    maxToolRounds?: number;
  }): Promise<string> {
    const errors: Array<{ label: string; error: Error }> = [];

    for (let i = 0; i < this.providers.length; i++) {
      const { label, provider } = this.providers[i];
      try {
        return await provider.chat(params);
      } catch (error) {
        // Jika penyedia aktif tetapi hanya tidak mendukung tool calling, biarkan pemanggil fallback ke ringkasan data.
        if (error instanceof ToolsNotSupportedError) throw error;

        const err = error instanceof Error ? error : new Error(String(error));
        errors.push({ label, error: err });
        if (i < this.providers.length - 1) {
          console.warn(`AI ${label} gagal (${err.message}), beralih ke ${this.providers[i + 1].label}.`);
        }
      }
    }

    if (errors.length === 1) throw errors[0].error;
    const detail = errors.map(({ label, error }) => `${label}: ${error.message}`).join(' | ');
    throw new Error(`Semua server AI gagal merespons (${detail}).`);
  }
}
