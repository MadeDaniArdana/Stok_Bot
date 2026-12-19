import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth-server';
import { readBoundedJson } from '@/lib/bounded-json';
import { apiError } from '@/lib/error-log';
import { isUserFacingError } from '@/lib/api-errors';
import { RequestService } from '@/services/request.service';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { id } = await params;
    const { body, status } = await readBoundedJson(req, 16 * 1024);
    if (status === 413) {
      return NextResponse.json({ error: 'Ukuran data penolakan terlalu besar.' }, { status: 413 });
    }
    const reason = typeof body?.reason === 'string' ? body.reason : '';
    const request = await RequestService.reject(id, reason, auth.user);
    return NextResponse.json({ success: true, request });
  } catch (error) {
    if (isUserFacingError(error)) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'POST /api/requests/[id]/reject', req);
  }
}
