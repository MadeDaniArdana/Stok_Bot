'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Edit2,
  Plus,
  Power,
  Search,
  Trash2,
} from 'lucide-react';
import { ModalOverlay } from '@/components/ui/ModalOverlay';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/components/layout/AuthContext';
import { cn } from '@/lib/cn';
import { fetchSwrJson, getSwrCache, invalidateSwrPrefix } from '@/lib/client-swr';
import { clearDistributionBootstrapCache } from '@/lib/distribution-bootstrap';
import { getCurrentReportMonth } from '@/lib/report-period';
import { getStockGroup, type StockGroup } from '@/lib/stock-groups';

// Form Barang Masuk & Modal Edit hanya dipakai saat modal dibuka, jadi dimuat malas agar bundel awal ringan.
const StockEntryForm = dynamic(
  () => import('@/components/products/StockEntryForm').then((mod) => mod.StockEntryForm),
  { ssr: false, loading: () => <p className="p-6 text-sm text-slate-500">Memuat formulir...</p> }
);

const ProductEditModal = dynamic(
  () => import('@/components/products/ProductEditModal').then((mod) => mod.ProductEditModal),
  { ssr: false }
);

/** Label bulan "2026-11" -> "November 2026". */
function monthLabel(value: string) {
  const [y, m] = value.split('-').map(Number);
  if (!y || !m) return value;
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15)));
}

function ProductsContent({ stockGroup }: { stockGroup: StockGroup | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const group = stockGroup ? getStockGroup(stockGroup) : null;
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'ADMIN';

  const [search, setSearch] = useState('');
  // Kata kunci yang benar-benar dikirim ke API, menunggu 300 ms setelah berhenti mengetik.
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [stockStatus, setStockStatus] = useState(searchParams.get('stockStatus') || 'all');
  const [status, setStatus] = useState('all');

  const currentMonth = useMemo(() => getCurrentReportMonth(), []);
  const [periodMonth, setPeriodMonth] = useState(currentMonth);
  const isCurrentMonth = periodMonth === currentMonth;

  const buildProductsUrl = (opts?: { s?: string; cat?: string; ss?: string; st?: string }) => {
    const query = new URLSearchParams({
      search: opts?.s ?? debouncedSearch,
      categoryId: opts?.cat ?? categoryId,
      stockStatus: opts?.ss ?? stockStatus,
      status: opts?.st ?? status,
      limit: '500',
      ...(stockGroup ? { jenis: stockGroup } : {}),
      stockMonth: periodMonth,
    }).toString();
    return `/api/products?${query}`;
  };

  const initialProductsUrl = buildProductsUrl({ s: '', cat: 'all', ss: searchParams.get('stockStatus') || 'all', st: 'all' });
  const [products, setProducts] = useState<any[]>(() => getSwrCache<any>(initialProductsUrl)?.items || []);
  const [openingBalance, setOpeningBalance] = useState<{ month: string; label: string } | null>(() => {
    const label = getSwrCache<any>(initialProductsUrl)?.openingBalanceLabel;
    return label ? { month: periodMonth, label } : null;
  });
  const openingBalanceLabel = openingBalance?.month === periodMonth ? openingBalance.label : null;
  const [categories, setCategories] = useState<any[]>(() => getSwrCache<any[]>('/api/categories') || []);
  const [loading, setLoading] = useState(() => !getSwrCache<any>(initialProductsUrl));

  // Halaman per jenis (/products/atk, dst.) hanya menampilkan kategori & barang jenis tersebut.
  const visibleCategories = useMemo(
    () => (stockGroup ? categories.filter((c) => c.stockGroup === stockGroup) : categories),
    [categories, stockGroup]
  );

  // Modals
  const [stockEntry, setStockEntry] = useState<{ productId?: string; mode: 'existing' | 'new' } | null>(null);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);

  const entryParam = searchParams.get('entry');
  const entryProductId = searchParams.get('productId') || '';
  const entryMode = searchParams.get('mode') === 'new' ? 'new' : 'existing';

  useEffect(() => {
    if (entryParam === 'stock' || entryProductId || entryMode === 'new') {
      setStockEntry({ productId: entryProductId, mode: entryMode });
    } else {
      setStockEntry(null);
    }
  }, [entryParam, entryProductId, entryMode]);

  const closeStockEntry = () => {
    setStockEntry(null);
    if (!searchParams.has('entry') && !searchParams.has('productId') && !searchParams.has('mode')) return;
    const query = new URLSearchParams(searchParams.toString());
    query.delete('entry');
    query.delete('productId');
    query.delete('mode');
    router.replace(`${pathname}${query.size ? `?${query.toString()}` : ''}`, { scroll: false });
  };

  // Penanda permintaan terbaru + AbortController agar respons lama tidak menimpa hasil filter terbaru.
  const latestRequest = useRef(0);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchProducts = async (force = false) => {
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    const requestId = ++latestRequest.current;
    const url = buildProductsUrl();
    const cached = getSwrCache<any>(url);
    if (cached && !force) {
      setProducts(cached.items || []);
      setOpeningBalance(cached.openingBalanceLabel ? { month: periodMonth, label: cached.openingBalanceLabel } : null);
      setLoading(false);
    } else {
      setLoading(true);
      setProducts([]);
    }
    try {
      const data = await fetchSwrJson<any>(url, { force, signal: controller.signal });
      if (requestId === latestRequest.current) {
        setProducts(data.items || []);
        setOpeningBalance(data.openingBalanceLabel ? { month: periodMonth, label: data.openingBalanceLabel } : null);
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') console.error(e);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchSwrJson<any[]>('/api/categories')
      .then((data) => setCategories(data || []))
      .catch((e) => console.error(e));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    fetchProducts();
    return () => fetchAbortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, categoryId, stockStatus, status, stockGroup, periodMonth]);

  const invalidateAndReload = (includeStockPrefix = false) => {
    invalidateSwrPrefix('/api/products');
    invalidateSwrPrefix('/api/reports');
    if (includeStockPrefix) invalidateSwrPrefix('/api/stock');
    clearDistributionBootstrapCache();
    fetchProducts(true);
  };

  // Toggle Aktif/Nonaktif (soft deactivation)
  const handleToggleStatus = async (p: any) => {
    const actionLabel = p.isActive ? 'menonaktifkan' : 'mengaktifkan kembali';
    if (!confirm(`Apakah Anda yakin ingin ${actionLabel} barang "${p.name}"?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/products/${p.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      showToast(
        p.isActive ? 'Barang Dinonaktifkan' : 'Barang Diaktifkan',
        p.isActive
          ? 'Barang tidak dapat dipilih pada transaksi baru, namun histori tetap tersimpan.'
          : 'Barang kembali aktif untuk transaksi.'
      );
      invalidateAndReload();
    } catch (e: any) {
      showToast('Gagal', e.message, 'error');
    }
  };

  // Hapus permanen (hanya barang yang belum dipakai di distribusi / tugas pemasangan).
  const handleDelete = async (p: any) => {
    if (!confirm(`Hapus permanen barang "${p.name}"?\n\nRiwayat stok barang ini ikut terhapus dan tidak bisa dikembalikan. Jika barang sudah dipakai di dokumen distribusi atau tugas, hapus akan ditolak (gunakan Nonaktifkan).`)) {
      return;
    }

    try {
      const res = await fetch(`/api/products/${p.id}?permanent=1`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Barang gagal dihapus.');

      showToast('Barang Dihapus', `"${p.name}" telah dihapus permanen.`);
      invalidateAndReload();
    } catch (e: any) {
      showToast('Tidak Bisa Dihapus', e.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold text-slate-900 tracking-tight text-balance">
            {group ? `Master Barang ${group.label}` : 'Semua Barang'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {group
              ? `${group.description} Kelola data barang, tambah stok, dan batas minimum persediaan.`
              : 'Seluruh barang dari jenis Peralatan Listrik, Logistik, ATK, Souvenir, dan Pakan Hewan'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setStockEntry({ mode: 'existing' })}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-maroon-800 hover:bg-maroon-900 active:bg-maroon-950 text-white text-xs font-semibold shadow-soft hover:shadow-maroon transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Barang / Stok</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-soft space-y-3">
        <div className={cn('grid grid-cols-1 sm:grid-cols-2 gap-3', isAdmin ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Nama Barang atau SKU..."
              className="w-full text-xs pl-9 pr-3 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700"
            />
          </div>

          <div>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700 bg-white"
            >
              <option value="all">Semua Kategori</option>
              {visibleCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={stockStatus}
              onChange={(e) => setStockStatus(e.target.value)}
              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700 bg-white"
            >
              <option value="all">Semua Kondisi Stok</option>
              <option value="safe">🟢 Stok Aman (&gt; Min)</option>
              <option value="low">🟡 Stok Rendah (&le; Min)</option>
              <option value="empty">🔴 Stok Habis (0)</option>
            </select>
          </div>

          <div>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700 bg-white"
            >
              <option value="all">Status: Semua</option>
              <option value="active">Aktif Saja</option>
              <option value="inactive">Nonaktif Saja</option>
            </select>
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2">
              <input
                type="month"
                value={periodMonth}
                max={currentMonth}
                onChange={(e) => e.target.value && setPeriodMonth(e.target.value)}
                aria-label="Periode stok per bulan"
                title="Periode stok per bulan"
                className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700 bg-white"
              />
              {!isCurrentMonth && (
                <button
                  type="button"
                  onClick={() => setPeriodMonth(currentMonth)}
                  className="shrink-0 text-[11px] font-semibold text-maroon-700 hover:underline"
                >
                  Bulan ini
                </button>
              )}
            </div>
          )}
        </div>
        {isAdmin && (
          <p className="text-[11px] text-slate-500">
            Periode <strong>{monthLabel(periodMonth)}</strong>. {openingBalanceLabel
              ? `Barang Masuk dan Barang Keluar dihitung sejak ${openingBalanceLabel}. Transaksi sebelumnya masuk saldo awal.`
              : 'Barang Masuk dan Barang Keluar dihitung untuk periode yang dipilih.'}
            {loading && ' Memuat...'}
          </p>
        )}
      </div>

      {/* Table Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="bg-slate-50 text-xs text-slate-500 uppercase font-semibold border-b border-slate-100">
              <tr>
                <th className="py-3 px-3">Barang</th>
                {isAdmin ? (
                  <>
                    <th className="py-3 px-2 text-center w-[5.5rem] whitespace-normal leading-tight">Barang Masuk</th>
                    <th className="py-3 px-2 text-center w-[5.5rem] whitespace-normal leading-tight">Barang Keluar</th>
                    <th className="py-3 px-2 text-center w-[5.5rem] whitespace-normal leading-tight">{isCurrentMonth ? 'Stok Saat Ini' : 'Stok Akhir'}</th>
                  </>
                ) : (
                  <th className="py-3 px-2 text-center w-[5.5rem] whitespace-normal leading-tight">Stok Saat Ini</th>
                )}
                <th className="py-3 px-2 text-center">Satuan</th>
                <th className="py-3 px-2 text-center">Status</th>
                <th className="py-3 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 5} className="py-12 text-center text-slate-400">
                    Memuat data barang...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 5} className="py-12 text-center text-slate-400">
                    Belum ada data barang yang cocok dengan kriteria pencarian.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const isZero = p.currentStock === 0;
                  const isLow = p.currentStock > 0 && p.currentStock <= p.minimumStock;

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3 min-w-[12rem]">
                        <div className="font-semibold text-slate-900 leading-snug">{p.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                          <span className="font-mono text-[11px] text-slate-400">{p.sku}</span>
                          <span className="text-slate-300">·</span>
                          <span>{p.category?.name || 'Tanpa Kategori'}</span>
                          {!stockGroup && p.category && (
                            <span className={cn('rounded border px-1.5 py-0 text-[10px] font-semibold', getStockGroup(p.category.stockGroup).badgeClass)}>
                              {getStockGroup(p.category.stockGroup).shortLabel}
                            </span>
                          )}
                        </div>
                        {p.description && (
                          <p className="mt-0.5 text-xs text-slate-400 line-clamp-1">{p.description}</p>
                        )}
                      </td>
                      {isAdmin ? (
                        (() => {
                          const pos = p.monthPosition;
                          const cell = (value: number | undefined, prefix = '') =>
                            value === undefined ? <span className="text-slate-300">-</span> : <span className="whitespace-nowrap">{prefix}{value}</span>;
                          const closing = isCurrentMonth ? p.currentStock : pos?.closingStock;
                          const incoming = pos?.inQty;
                          const outgoing = pos?.outQty;
                          return (
                            <>
                              <td className="py-2.5 px-2 text-center text-emerald-700 font-medium">
                                {cell(incoming, incoming && incoming > 0 ? '+' : '')}
                              </td>
                              <td className="py-2.5 px-2 text-center text-rose-700 font-medium">
                                {cell(outgoing, outgoing && outgoing > 0 ? '-' : '')}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <div className={cn('font-bold', isCurrentMonth ? (isZero ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-slate-900') : 'text-slate-900')}>
                                  {cell(closing)}
                                </div>
                                <span className="mt-0.5 block whitespace-nowrap text-xs text-slate-400">
                                  Min: {p.minimumStock}
                                </span>
                                {pos?.adjustment ? (
                                  <span className="mt-0.5 block text-[11px] font-medium text-sky-700 whitespace-nowrap">
                                    ±{pos.adjustment > 0 ? '+' : '-'}{Math.abs(pos.adjustment)}
                                  </span>
                                ) : null}
                              </td>
                            </>
                          );
                        })()
                      ) : (
                        <td className="py-2.5 px-2.5 text-center">
                          <div className={cn('font-bold', isZero ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-slate-900')}>
                            <span className="whitespace-nowrap">{p.currentStock}</span>
                          </div>
                          <span className="mt-0.5 block whitespace-nowrap text-xs text-slate-400">
                            Min: {p.minimumStock}
                          </span>
                        </td>
                      )}
                      <td className="py-2.5 px-2 text-center">
                        <span className="inline-block font-medium bg-slate-100 px-2 py-0.5 rounded text-xs text-slate-700 whitespace-nowrap">
                          {p.unit}
                        </span>
                        {p.packUnit && p.packSize ? (
                          <span className="mt-0.5 flex flex-col items-center text-[11px] leading-tight text-slate-500">
                            <span className="whitespace-nowrap">1 {p.packUnit}</span>
                            <span className="whitespace-nowrap">= {p.packSize} {p.unit}</span>
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1">
                          {isZero ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              <AlertCircle className="w-3 h-3" />
                              Habis
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <AlertTriangle className="w-3 h-3" />
                              Rendah
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" />
                              Aman
                            </span>
                          )}
                          {p.isActive ? (
                            <span className="text-[11px] font-medium text-emerald-700">
                              Aktif
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              Nonaktif
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {isAdmin && (
                            <>
                              <button
                                onClick={() => setEditingProduct(p)}
                                className="action-button action-icon action-edit"
                                aria-label={`Edit ${p.name}`}
                                title="Edit Master Barang"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => handleToggleStatus(p)}
                                className={cn('action-button action-icon', p.isActive ? 'action-danger' : 'action-success')}
                                aria-label={`${p.isActive ? 'Nonaktifkan' : 'Aktifkan'} ${p.name}`}
                                title={p.isActive ? 'Nonaktifkan Barang' : 'Aktifkan Kembali'}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => handleDelete(p)}
                                className="action-button action-icon action-danger"
                                aria-label={`Hapus ${p.name}`}
                                title="Hapus Barang Permanen"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {stockEntry && (
        <ModalOverlay
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-entry-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6"
        >
          <div className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-2xl sm:p-6">
            <StockEntryForm
              key={`${stockEntry.mode}:${stockEntry.productId || ''}`}
              initialProductId={stockEntry.productId}
              initialMode={stockEntry.mode}
              stockGroup={stockGroup}
              onCancel={closeStockEntry}
              onSaved={() => {
                closeStockEntry();
                invalidateAndReload(true);
              }}
            />
          </div>
        </ModalOverlay>
      )}

      {editingProduct && (
        <ProductEditModal
          key={editingProduct.id}
          product={editingProduct}
          categories={categories}
          onClose={() => setEditingProduct(null)}
          onStockAdjusted={(nextStock) => {
            setEditingProduct((prev: any) => (prev ? { ...prev, currentStock: nextStock } : null));
            invalidateAndReload(true);
          }}
          onUpdated={() => {
            setEditingProduct(null);
            invalidateAndReload();
          }}
        />
      )}
    </div>
  );
}

/** Dipakai oleh /products (semua jenis) dan /products/[jenis]. */
export function ProductsView({ stockGroup }: { stockGroup: StockGroup | null }) {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat Master Barang...</div>}>
      <ProductsContent key={stockGroup ?? 'all'} stockGroup={stockGroup} />
    </Suspense>
  );
}
