import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/error-log';
import { isUserFacingError } from '@/lib/api-errors';
import { requireAdmin } from '@/lib/auth-server';
import { readBoundedJson } from '@/lib/bounded-json';
import { ProductService } from '@/services/product.service';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { id } = await params;

    const product = await ProductService.getProductById(id);
    if (!product) {
      return NextResponse.json({ error: 'Barang tidak ditemukan' }, { status: 404 });
    }
    return NextResponse.json(product);
  } catch (error: any) {
    return apiError(error, 'GET /api/products/[id]', req);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { id } = await params;

    const { body, status } = await readBoundedJson(req, 32 * 1024);
    if (!body) {
      return NextResponse.json(
        { error: status === 413 ? 'Ukuran data terlalu besar.' : 'Data barang tidak valid.' },
        { status }
      );
    }
    const updated = await ProductService.updateProduct(id, {
      name: typeof body.name === 'string' ? body.name : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      categoryId: body.categoryId === null || typeof body.categoryId === 'string' ? body.categoryId : undefined,
      unit: typeof body.unit === 'string' ? body.unit : undefined,
      minimumStock: body.minimumStock !== undefined ? Number(body.minimumStock) : undefined,
      subUnit: typeof body.subUnit === 'string' ? body.subUnit : undefined,
      packSize: body.packSize !== undefined ? Number(body.packSize) : undefined,
      packUnit: typeof body.packUnit === 'string' ? body.packUnit : undefined,
      removePack: typeof body.removePack === 'boolean' ? body.removePack : undefined,
    });
    return NextResponse.json({ success: true, product: updated });
  } catch (error: any) {
    if (isUserFacingError(error)) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'PATCH /api/products/[id]', req, 'Data barang gagal diperbarui. Detail tercatat di menu Log Error.');
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { id } = await params;

    // ?permanent=1 menghapus barang permanen; tanpa itu hanya aktif/nonaktif (soft delete).
    if (new URL(req.url).searchParams.get('permanent') === '1') {
      const deleted = await ProductService.deleteProduct(id);
      return NextResponse.json({ success: true, deleted: true, product: deleted });
    }
    const updated = await ProductService.toggleStatus(id);
    return NextResponse.json({ success: true, product: updated });
  } catch (error: any) {
    if (isUserFacingError(error)) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'DELETE /api/products/[id]', req, 'Status barang gagal diubah. Detail tercatat di menu Log Error.');
  }
}
