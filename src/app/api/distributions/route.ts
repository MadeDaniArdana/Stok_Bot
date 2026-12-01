import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/error-log';
import { isUserFacingError } from '@/lib/api-errors';
import { requireAdmin } from '@/lib/auth-server';
import { readBoundedJson } from '@/lib/bounded-json';
import { getCurrentReportMonth } from '@/lib/report-period';
import { parseStockGroup } from '@/lib/stock-groups';
import { DistributionService } from '@/services/distribution.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(req.url);
    const stockGroup = parseStockGroup(searchParams.get('jenis'));
    if (!stockGroup) return NextResponse.json({ error: 'Jenis stok tidak valid.' }, { status: 400 });

    const month = searchParams.get('month') || getCurrentReportMonth();
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: 'Bulan laporan tidak valid. Gunakan format YYYY-MM.' }, { status: 400 });
    }
    const status = searchParams.get('status');
    const page = Number(searchParams.get('page') || '1');
    const rawPageSize = Number(searchParams.get('pageSize') || '20');
    const pageSize = Number.isFinite(rawPageSize) ? Math.min(Math.max(Math.trunc(rawPageSize), 1), 100) : 20;

    const result = await DistributionService.list({
      stockGroup,
      month,
      search: searchParams.get('search') || undefined,
      status: status === 'COMPLETED' || status === 'CANCELLED' ? status : 'all',
      page: Number.isSafeInteger(page) && page > 0 ? page : 1,
      pageSize,
    });
    return NextResponse.json({ month, ...result });
  } catch (error) {
    return apiError(error, 'GET /api/distributions', req, 'Terjadi kesalahan pada server. Detail tercatat di menu Log Error.');
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { body, status } = await readBoundedJson(req, 128 * 1024);
  if (!body) {
    return NextResponse.json(
      { error: status === 413 ? 'Ukuran data form terlalu besar.' : 'Data form tidak valid.' },
      { status }
    );
  }

  try {
    const { distribution, proofToken } = await DistributionService.create({
      stockGroup: typeof body.stockGroup === 'string' ? body.stockGroup : '',
      recipientUnit: typeof body.recipientUnit === 'string' ? body.recipientUnit : '',
      orderNumber: typeof body.orderNumber === 'string' ? body.orderNumber : undefined,
      date: typeof body.date === 'string' ? body.date : undefined,
      storageLocation: typeof body.storageLocation === 'string' ? body.storageLocation : undefined,
      receiverName: typeof body.receiverName === 'string' ? body.receiverName : undefined,
      officerPhone: typeof body.officerPhone === 'string' ? body.officerPhone : undefined,
      handoverName: typeof body.handoverName === 'string' ? body.handoverName : '',
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      items: Array.isArray(body.items) ? (body.items as any) : [],
      actorUserId: auth.user.id,
    });
    return NextResponse.json({ success: true, distribution, proofToken }, { status: 201 });
  } catch (error: any) {
    // Pesan validasi (stok kurang, field kosong) ditampilkan apa adanya ke admin.
    if (isUserFacingError(error)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiError(error, 'POST /api/distributions', req, 'Terjadi kesalahan pada server. Detail tercatat di menu Log Error.');
  }
}
