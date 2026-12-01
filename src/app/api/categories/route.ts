import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/error-log';
import { requireAdmin } from '@/lib/auth-server';
import { readBoundedJson } from '@/lib/bounded-json';
import { prisma } from '@/lib/prisma';
import { DEFAULT_STOCK_GROUP, isStockGroup, parseStockGroup } from '@/lib/stock-groups';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const stockGroup = parseStockGroup(new URL(req.url).searchParams.get('jenis'));
    const categories = await prisma.category.findMany({
      where: stockGroup ? { stockGroup } : undefined,
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { products: true },
        },
      },
    });
    return NextResponse.json(categories);
  } catch (error: any) {
    return apiError(error, 'GET /api/categories', req);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const { body, status } = await readBoundedJson(req, 16 * 1024);
    if (!body) {
      return NextResponse.json(
        { error: status === 413 ? 'Ukuran data terlalu besar.' : 'Data kategori tidak valid.' },
        { status }
      );
    }
    const { name, description, stockGroup } = body;
    if (typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Nama kategori wajib diisi' }, { status: 400 });
    }
    if (name.trim().length > 100) {
      return NextResponse.json({ error: 'Nama kategori maksimal 100 karakter.' }, { status: 400 });
    }
    if (description !== undefined && description !== null && (typeof description !== 'string' || description.trim().length > 300)) {
      return NextResponse.json({ error: 'Deskripsi kategori maksimal 300 karakter.' }, { status: 400 });
    }

    const existing = await prisma.category.findUnique({
      where: { name: name.trim() },
    });

    if (existing) {
      return NextResponse.json({ error: 'Kategori dengan nama tersebut sudah ada' }, { status: 400 });
    }

    const category = await prisma.category.create({
      data: {
        name: name.trim(),
        description: typeof description === 'string' && description.trim() ? description.trim() : null,
        stockGroup: isStockGroup(stockGroup) ? stockGroup : DEFAULT_STOCK_GROUP,
      },
    });

    return NextResponse.json({ success: true, category }, { status: 201 });
  } catch (error: any) {
    return apiError(error, 'POST /api/categories', req);
  }
}
