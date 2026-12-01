export type BoundedJsonResult =
  | { body: Record<string, unknown>; status: 200 }
  | { body: null; status: 400 | 413 };

/** Baca JSON objek dengan batas byte, termasuk permintaan tanpa Content-Length. */
export async function readBoundedJson(request: Request, maxBytes: number): Promise<BoundedJsonResult> {
  if (Number(request.headers.get('content-length')) > maxBytes) return { body: null, status: 413 };
  if (!request.body) return { body: null, status: 400 };

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => undefined);
        return { body: null, status: 413 };
      }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { body: null, status: 400 };
    return { body, status: 200 };
  } catch {
    void reader.cancel().catch(() => undefined);
    return { body: null, status: 400 };
  } finally {
    reader.releaseLock();
  }
}
