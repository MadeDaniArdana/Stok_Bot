import { NextRequest, NextResponse } from 'next/server';
import { requireDivisi } from '@/lib/auth-server';
import { readBoundedJson } from '@/lib/bounded-json';
import { apiError } from '@/lib/error-log';
import { isUserFacingError } from '@/lib/api-errors';
import { RequestService } from '@/services/request.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await requireDivisi();
    if (auth.error) return auth.error;
    return NextResponse.json(await RequestService.listMine(auth.user.id));
  } catch (error) {
    return apiError(error, 'GET /api/divisi/requests');
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireDivisi();
    if (auth.error) return auth.error;
    const { body, status } = await readBoundedJson(req, 512 * 1024);
    if (!body) {
      return NextResponse.json(
        { error: status === 413 ? 'Ukuran data pengajuan terlalu besar.' : 'Data form tidak valid.' },
        { status }
      );
    }
    const request = await RequestService.create(auth.user, {
      stockGroup: body.stockGroup as Parameters<typeof RequestService.create>[1]['stockGroup'],
      notes: body.notes as Parameters<typeof RequestService.create>[1]['notes'],
      receiverName: body.receiverName as Parameters<typeof RequestService.create>[1]['receiverName'],
      divisionHeadName: body.divisionHeadName as Parameters<typeof RequestService.create>[1]['divisionHeadName'],
      signature: body.signature as Parameters<typeof RequestService.create>[1]['signature'],
      items: body.items as Parameters<typeof RequestService.create>[1]['items'],
    });
    return NextResponse.json({ success: true, request }, { status: 201 });
  } catch (error) {
    if (isUserFacingError(error)) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'POST /api/divisi/requests', req);
  }
}
