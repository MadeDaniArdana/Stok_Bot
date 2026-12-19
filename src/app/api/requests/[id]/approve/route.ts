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
    const { body, status } = await readBoundedJson(req, 512 * 1024);
    if (status === 413) {
      return NextResponse.json({ error: 'Ukuran data persetujuan terlalu besar.' }, { status: 413 });
    }
    type ApproveInput = NonNullable<Parameters<typeof RequestService.approve>[2]>;
    const safeBody = body ?? {};
    const request = await RequestService.approve(id, auth.user, {
      items: safeBody.items as ApproveInput['items'],
      date: safeBody.date as ApproveInput['date'],
      recipientUnit: safeBody.recipientUnit as ApproveInput['recipientUnit'],
      storageLocation: safeBody.storageLocation as ApproveInput['storageLocation'],
      adminSignature: safeBody.adminSignature as ApproveInput['adminSignature'],
    });
    return NextResponse.json({ success: true, request });
  } catch (error) {
    if (isUserFacingError(error)) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'POST /api/requests/[id]/approve', req);
  }
}
