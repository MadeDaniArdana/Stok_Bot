import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth-server';
import { readBoundedJson } from '@/lib/bounded-json';
import { apiError } from '@/lib/error-log';
import { isUserFacingError } from '@/lib/api-errors';
import { InventoryService } from '@/services/inventory.service';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const { body, status } = await readBoundedJson(req, 16 * 1024);
    if (!body) {
      return NextResponse.json(
        { error: status === 413 ? 'Ukuran data terlalu besar.' : 'Data barang masuk tidak valid.' },
        { status }
      );
    }
    const result = await InventoryService.recordStockIn({
      productId: typeof body.productId === 'string' ? body.productId : '',
      quantity: Number(body.quantity),
      actorUserId: auth.user.id,
      source: 'WEB',
      notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : undefined,
      referenceId: typeof body.referenceId === 'string' ? body.referenceId.slice(0, 150) : undefined,
    });

    return NextResponse.json({
      success: true,
      message: 'Barang masuk berhasil dicatat. Stok telah diperbarui.',
      data: result,
    });
  } catch (error: any) {
    if (isUserFacingError(error)) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'POST /api/stock/in', req, 'Barang masuk gagal dicatat. Detail tercatat di menu Log Error.');
  }
}
