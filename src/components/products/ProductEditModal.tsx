'use client';

import React, { useState } from 'react';
import { Edit2, Scale, X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/ModalOverlay';
import { UnitInput } from '@/components/products/UnitInput';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { formatStock } from '@/lib/product-units';
import { getStockGroup } from '@/lib/stock-groups';
import { checkPackSetup, type PackCheck } from '@/lib/unit-guard';

interface ProductEditModalProps {
  product: any;
  categories: any[];
  onClose: () => void;
  onUpdated: () => void;
  onStockAdjusted: (nextStock: number) => void;
}

/** Modal Edit Master Barang + Penyesuaian Stok (dipisah agar ketikan di modal tidak merender ulang tabel produk). */
export function ProductEditModal({
  product,
  categories,
  onClose,
  onUpdated,
  onStockAdjusted,
}: ProductEditModalProps) {
  const { showToast } = useToast();

  // State form master barang (diinisialisasi sekali per barang karena modal di-mount dengan key={product.id}).
  const [formName, setFormName] = useState<string>(product.name);
  const [formCategoryId, setFormCategoryId] = useState<string>(product.categoryId || '');
  const [formUnit, setFormUnit] = useState<string>(product.unit);
  const [formSubUnit, setFormSubUnit] = useState('');
  const [formPackSize, setFormPackSize] = useState<string>(product.packSize ? String(product.packSize) : '');
  const [formPackUnit, setFormPackUnit] = useState<string>(product.packUnit || '');
  const [formRemovePack, setFormRemovePack] = useState(false);
  const [formUsePack, setFormUsePack] = useState(false);
  const [formStockInManual, setFormStockInManual] = useState<'beli' | 'dasar' | null>(null);
  const [formMinStock, setFormMinStock] = useState<string>(String(product.minimumStock));
  const [formDesc, setFormDesc] = useState<string>(product.description || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Penyesuaian stok (stok opname) di dalam modal edit.
  const [adjQty, setAdjQty] = useState('');
  const [adjUnit, setAdjUnit] = useState<'base' | 'pack'>('base');
  const [adjReason, setAdjReason] = useState('');
  const [adjSubmitting, setAdjSubmitting] = useState(false);

  // Stok fisik yang diisi, dikonversi ke satuan dasar.
  const adjActual = (() => {
    if (adjQty.trim() === '') return null;
    const n = Number(adjQty);
    if (!Number.isFinite(n) || n < 0) return null;
    const factor = adjUnit === 'pack' && product.packSize ? product.packSize : 1;
    const base = n * factor;
    return Number.isSafeInteger(base) ? base : null;
  })();
  const adjDiff = adjActual === null ? null : adjActual - product.currentStock;

  const handleAdjust = async () => {
    if (adjActual === null || !adjDiff) return;
    if (!adjReason.trim()) {
      showToast('Alasan Wajib Diisi', 'Tulis alasan penyesuaian, mis. hasil stok opname, barang rusak, atau salah input.', 'error');
      return;
    }
    const sign = adjDiff > 0 ? '+' : '-';
    if (
      !confirm(
        `Sesuaikan stok "${product.name}"?\n\n${formatStock(product, product.currentStock)} -> ${formatStock(product, adjActual)} (${sign}${formatStock(product, Math.abs(adjDiff))})\n\nAlasan: ${adjReason.trim()}`
      )
    ) {
      return;
    }

    try {
      setAdjSubmitting(true);
      const res = await fetch('/api/stock/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product.id, actualStock: adjActual, reason: adjReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Penyesuaian gagal disimpan.');

      showToast('Stok Disesuaikan', `Stok "${product.name}" sekarang ${formatStock(product, adjActual)}.`);
      setAdjQty('');
      setAdjReason('');
      onStockAdjusted(adjActual);
    } catch (err: any) {
      showToast('Gagal Menyesuaikan', err.message, 'error');
    } finally {
      setAdjSubmitting(false);
    }
  };

  // Satuan stok sekarang: otomatis "beli" bila nama satuan beli sama dengan satuan barang saat ini.
  const stockIn: 'beli' | 'dasar' =
    formStockInManual ??
    (formPackUnit.trim().toLowerCase() === String(product.unit).toLowerCase() ? 'beli' : 'dasar');

  // Pengaturan kemasan yang sedang diisi: "1 <pack> = <size> <base>".
  const packDraft: { pack: string; size: number; base: string; stock: number } | null = (() => {
    const size = Number(formPackSize);
    if (product.packSize) {
      return formRemovePack ? null : { pack: formPackUnit, size, base: formUnit, stock: product.currentStock };
    }
    if (formUsePack && formPackUnit.trim() && formSubUnit.trim()) {
      const factor = stockIn === 'beli' && Number.isFinite(size) && size > 0 ? size : 1;
      return { pack: formPackUnit, size, base: formSubUnit, stock: product.currentStock * factor };
    }
    return null;
  })();
  const packCheck = packDraft && formPackSize ? checkPackSetup(packDraft.pack, packDraft.size, packDraft.base) : null;

  // Tukar kemasan <-> satuan dasar bila tertukar.
  const swapPack = () => {
    if (product.packSize) {
      const pack = formPackUnit;
      setFormPackUnit(formUnit);
      setFormUnit(pack);
    } else if (formUsePack) {
      setFormPackUnit(formSubUnit);
      setFormSubUnit(formPackUnit);
      // Angka stok tetap milik nama satuan yang sama, jadi perannya ikut berpindah.
      setFormStockInManual(stockIn === 'beli' ? 'dasar' : 'beli');
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (packCheck?.errors.length) {
      showToast('Periksa Satuan Kemasan', packCheck.errors[0], 'error');
      return;
    }
    if (packCheck?.warnings.length && packDraft) {
      const ok = confirm(
        `Periksa lagi pengaturan kemasan:\n\n1 ${packDraft.pack} = ${packDraft.size} ${packDraft.base}\n\n- ${packCheck.warnings.join('\n- ')}\n\nTetap simpan?`
      );
      if (!ok) return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch(`/api/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formName.trim(),
          description: formDesc.trim(),
          categoryId: formCategoryId || null,
          ...(!product.packSize && formUsePack && formPackUnit.trim() && formSubUnit.trim()
            ? {}
            : { unit: formUnit.trim().toLowerCase() }),
          minimumStock: Number(formMinStock),
          ...(product.packSize
            ? formRemovePack
              ? { removePack: true }
              : { packUnit: formPackUnit.trim().toLowerCase(), packSize: Number(formPackSize) }
            : formUsePack && formPackUnit.trim() && formSubUnit.trim()
              ? stockIn === 'beli'
                ? // Angka sekarang dalam satuan beli -> dikalikan isi menjadi satuan dasar.
                  { unit: formPackUnit.trim().toLowerCase(), subUnit: formSubUnit.trim().toLowerCase(), packSize: Number(formPackSize) }
                : // Angka sekarang sudah dalam satuan dasar -> tidak dikonversi.
                  { unit: formSubUnit.trim().toLowerCase(), packUnit: formPackUnit.trim().toLowerCase(), packSize: Number(formPackSize) }
              : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui data');

      showToast('Berhasil Diperbarui', `Informasi barang "${formName}" telah disimpan. SKU: ${data.product.sku}.`);
      onUpdated();
    } catch (err: any) {
      showToast('Gagal Edit', err.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalOverlay className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Edit2 className="w-5 h-5 text-maroon-800" />
            Edit Master: {product.name}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal edit"
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleUpdate} className="space-y-4 pt-4 text-sm">
          <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-amber-800 text-[11px] leading-relaxed">
            Stok saat ini: <strong>{formatStock(product, product.currentStock)}</strong>. Penerimaan dicatat lewat <strong>Tambah Barang / Stok</strong>, stok keluar lewat <strong>Form Distribusi</strong>. Jika jumlah fisik di gudang berbeda (stok opname, rusak, salah input), gunakan <strong>Penyesuaian Stok</strong> di bawah.
          </div>

          <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3">
            <p className="flex items-center gap-1.5 font-semibold text-slate-700">
              <Scale className="h-4 w-4 text-sky-700" />
              Penyesuaian Stok (stok opname)
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Isi jumlah fisik yang benar-benar ada. Selisihnya dicatat di riwayat sebagai penyesuaian, bukan barang masuk/keluar.
            </p>
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <input
                type="number"
                min="0"
                step="1"
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
                placeholder="Stok sebenarnya"
                aria-label="Stok sebenarnya"
                onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                disabled={adjSubmitting}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700"
              />
              {product.packUnit && product.packSize ? (
                <select
                  value={adjUnit}
                  onChange={(e) => setAdjUnit(e.target.value as 'base' | 'pack')}
                  aria-label="Satuan stok sebenarnya"
                  disabled={adjSubmitting}
                  className="px-2 py-2 border border-slate-200 rounded-lg bg-white text-xs"
                >
                  <option value="base">{product.unit}</option>
                  <option value="pack">{product.packUnit}</option>
                </select>
              ) : (
                <FixedUnit unit={product.unit} />
              )}
            </div>
            {adjQty.trim() !== '' && adjActual === null && (
              <p className="mt-1 text-[11px] text-rose-600">
                Jumlah harus bilangan bulat 0 atau lebih{adjUnit === 'pack' ? ` (hasil dalam ${product.unit} harus bulat)` : ''}.
              </p>
            )}
            {adjActual !== null && adjDiff !== null && (
              <p className={cn('mt-1 text-[11px] font-medium', adjDiff === 0 ? 'text-slate-500' : adjDiff > 0 ? 'text-emerald-700' : 'text-rose-700')}>
                {adjDiff === 0
                  ? 'Sama dengan stok sistem, tidak ada selisih.'
                  : `${formatStock(product, product.currentStock)} -> ${formatStock(product, adjActual)} (selisih ${adjDiff > 0 ? '+' : '-'}${formatStock(product, Math.abs(adjDiff))})`}
              </p>
            )}
            <input
              type="text"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="Alasan, mis. hasil stok opname / barang rusak / salah input"
              aria-label="Alasan penyesuaian"
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
              maxLength={200}
              disabled={adjSubmitting}
              className="mt-2 w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={handleAdjust}
                disabled={adjSubmitting || adjActual === null || !adjDiff || !adjReason.trim()}
                className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {adjSubmitting ? 'Menyimpan...' : 'Simpan Penyesuaian'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Kode SKU (otomatis)
              </label>
              <div className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 font-mono text-slate-600">
                {product.sku}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Kategori
              </label>
              <select
                required={Boolean(product.categoryId)}
                value={formCategoryId}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700 bg-white"
              >
                {!product.categoryId && <option value="">Pilih Kategori...</option>}
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({getStockGroup(c.stockGroup).shortLabel})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-500">
                SKU otomatis mengikuti kategori jika kategori barang diubah.
              </p>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Nama Barang <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={200}
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {!product.packSize && !formUsePack && (
              <div>
                <label htmlFor="edit-product-unit" className="block font-semibold text-slate-700 mb-1">
                  Satuan Barang
                </label>
                <UnitInput id="edit-product-unit" value={formUnit} onChange={setFormUnit} disabled={isSubmitting} />
              </div>
            )}
            <div className={product.packSize || formUsePack ? 'col-span-2' : ''}>
              <label className="block font-semibold text-slate-700 mb-1">
                Batas Minimum Stok <span className="font-normal text-slate-500">(dalam {!product.packSize && formUsePack ? (stockIn === 'beli' ? formPackUnit : formSubUnit) || product.unit : formUnit || product.unit})</span>
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={formMinStock}
                onChange={(e) => setFormMinStock(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700"
              />
              {product.packSize && !formRemovePack && Number(formPackSize) >= 2 && formMinStock !== '' && (
                <p className="mt-1 text-[11px] text-slate-500">
                  = {formatStock({ unit: formUnit, packUnit: formPackUnit, packSize: Number(formPackSize) }, Number(formMinStock))}
                </p>
              )}
            </div>
          </div>

          {product.packSize ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="font-semibold text-slate-700">Satuan beli &amp; satuan dasar</p>
                <button
                  type="button"
                  onClick={() => setFormRemovePack((v) => !v)}
                  disabled={isSubmitting}
                  className="text-[11px] font-semibold text-maroon-700 hover:underline"
                >
                  {formRemovePack ? 'Batal hapus satuan beli' : 'Hapus satuan beli'}
                </button>
              </div>
              {formRemovePack ? (
                <div>
                  <label htmlFor="edit-product-unit" className="block text-[11px] text-slate-500 mb-1">Satuan barang</label>
                  <UnitInput id="edit-product-unit" value={formUnit} onChange={setFormUnit} disabled={isSubmitting} />
                  <p className="mt-2 text-[11px] text-amber-700">
                    Satuan beli akan dihapus. Stok tetap dicatat dalam <strong>{formUnit || product.unit}</strong>, angkanya tidak berubah.
                  </p>
                </div>
              ) : (
                <>
                  <PackSentence
                    packField={<UnitInput id="edit-product-packunit" value={formPackUnit} onChange={setFormPackUnit} disabled={isSubmitting} compact />}
                    sizeValue={formPackSize}
                    onSizeChange={setFormPackSize}
                    baseField={<UnitInput id="edit-product-unit" value={formUnit} onChange={setFormUnit} disabled={isSubmitting} compact />}
                    onSwap={swapPack}
                    disabled={isSubmitting}
                  />
                  <PackCheckPanel
                    draft={packDraft}
                    check={packCheck}
                    onSwap={swapPack}
                    onUseSize={(size) => setFormPackSize(String(size))}
                    note="Mengubah nama satuan atau isi tidak mengubah angka stok yang tersimpan; hanya cara tampilnya."
                  />
                </>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={formUsePack}
                  disabled={isSubmitting}
                  onChange={(e) => {
                    setFormUsePack(e.target.checked);
                    setFormStockInManual(null);
                    setFormPackSize('');
                    setFormPackUnit('');
                    setFormSubUnit(e.target.checked ? formUnit : '');
                  }}
                  className="mt-0.5 h-4 w-4 accent-maroon-800"
                />
                <span>
                  <span className="block font-semibold text-slate-700">Pakai satuan beli (opsional)</span>
                  <span className="block text-[11px] text-slate-500">
                    Jika barang dibeli dalam satuan lain dari saat distribusi, mis. beli per dus / liter, keluar per pcs / ml.
                  </span>
                </span>
              </label>

              {formUsePack && (
                <div className="mt-3">
                  <PackSentence
                    packField={<UnitInput id="edit-product-packunit" value={formPackUnit} onChange={setFormPackUnit} disabled={isSubmitting} compact />}
                    sizeValue={formPackSize}
                    onSizeChange={setFormPackSize}
                    baseField={<UnitInput id="edit-product-subunit" value={formSubUnit} onChange={setFormSubUnit} disabled={isSubmitting} compact />}
                    onSwap={swapPack}
                    disabled={isSubmitting}
                  />

                  {formPackUnit.trim() && formSubUnit.trim() && (
                    <fieldset className="mt-3 rounded-md border border-slate-200 bg-white px-2.5 py-2">
                      <legend className="px-1 text-[11px] font-semibold text-slate-600">
                        Stok sekarang ({product.currentStock}) dihitung dalam:
                      </legend>
                      <div className="flex flex-wrap gap-4 text-xs">
                        {(['beli', 'dasar'] as const).map((role) => (
                          <label key={role} className="inline-flex cursor-pointer items-center gap-1.5">
                            <input
                              type="radio"
                              name="stock-in"
                              checked={stockIn === role}
                              onChange={() => setFormStockInManual(role)}
                              className="accent-maroon-800"
                            />
                            <strong>{role === 'beli' ? formPackUnit : formSubUnit}</strong>
                            <span className="text-slate-500">({role === 'beli' ? 'satuan beli' : 'satuan dasar'})</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}

                  <PackCheckPanel
                    draft={packDraft}
                    check={packCheck}
                    onSwap={swapPack}
                    onUseSize={(size) => setFormPackSize(String(size))}
                    note={
                      stockIn === 'beli'
                        ? `Stok, batas minimum, dan riwayat akan dikalikan ${formPackSize || '?'} dan dicatat dalam ${formSubUnit || 'satuan dasar'}. Tidak bisa dibatalkan.`
                        : `Angka stok tetap; dicatat dalam ${formSubUnit || 'satuan dasar'} tanpa konversi.`
                    }
                    noteTone={stockIn === 'beli' ? 'warn' : 'muted'}
                  />
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Deskripsi
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-maroon-500/20 focus:border-maroon-700 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={Boolean(packCheck?.errors.length) || isSubmitting}
              className="px-4 py-2 rounded-lg bg-maroon-800 hover:bg-maroon-900 active:bg-maroon-950 text-white font-semibold transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </ModalOverlay>
  );
}

/** Kalimat kemasan: "1 [kemasan] berisi [isi] [satuan dasar]" dengan label besar/kecil yang jelas. */
function PackSentence({
  packField,
  sizeValue,
  onSizeChange,
  baseField,
  onSwap,
  disabled,
}: {
  packField: React.ReactNode;
  sizeValue: string;
  onSizeChange: (value: string) => void;
  baseField: React.ReactNode;
  onSwap: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_5.5rem_minmax(0,1fr)] items-start gap-2">
      <span className="pt-2.5 text-sm font-bold text-slate-700">1</span>
      <div>
        {packField}
        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Satuan beli (saat tambah stok)</p>
      </div>
      <div className="flex flex-col items-center">
        <span className="pt-2.5 text-xs text-slate-500">berisi</span>
        <button
          type="button"
          onClick={onSwap}
          disabled={disabled}
          title="Tukar satuan beli dan satuan dasar"
          className="mt-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
        >
          ⇄ Tukar
        </button>
      </div>
      <div>
        <input
          type="number"
          min="2"
          step="1"
          required
          value={sizeValue}
          onChange={(e) => onSizeChange(e.target.value)}
          placeholder="isi"
          aria-label="Isi per kemasan"
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2.5 text-center text-slate-800 focus:border-maroon-700 focus:outline-none focus:ring-2 focus:ring-maroon-500/20"
        />
        <p className="mt-0.5 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-500">Isi</p>
      </div>
      <div>
        {baseField}
        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Satuan dasar (kecil)</p>
      </div>
    </div>
  );
}

/** Satuan yang tidak bisa diubah di mode ini (mis. satuan barang saat ini). */
function FixedUnit({ unit }: { unit: string }) {
  return (
    <div className="flex h-[42px] items-center rounded-lg border border-slate-200 bg-slate-100 px-3 font-semibold text-slate-700">
      {unit || '-'}
    </div>
  );
}

/** Ringkasan + pemeriksaan kemasan: kalimat hasil, contoh tampilan stok, error/peringatan dengan tombol perbaikan. */
function PackCheckPanel({
  draft,
  check,
  onSwap,
  onUseSize,
  note,
  noteTone = 'muted',
}: {
  draft: { pack: string; size: number; base: string; stock: number } | null;
  check: PackCheck | null;
  onSwap: () => void;
  onUseSize: (size: number) => void;
  note: string;
  noteTone?: 'muted' | 'warn';
}) {
  const pack = draft?.pack.trim().toLowerCase() || '';
  const base = draft?.base.trim().toLowerCase() || '';
  const valid = Boolean(draft && pack && base && Number.isSafeInteger(draft.size) && draft.size >= 2);
  return (
    <div className="mt-3 space-y-2 text-[11px]">
      {valid && draft && (
        <div className={cn('rounded-md border px-2.5 py-2', check?.errors.length ? 'border-rose-200 bg-rose-50' : check?.warnings.length ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50')}>
          <p className="text-[13px] font-bold text-slate-900">
            1 {pack} = {draft.size} {base}
          </p>
          <p className="text-slate-600">
            Stok sekarang akan tampil: <strong>{formatStock({ unit: base, packUnit: pack, packSize: draft.size }, draft.stock)}</strong>
            {' '}· contoh 1.5 {pack} = {formatStock({ unit: base, packUnit: pack, packSize: draft.size }, Math.round(draft.size * 1.5))}
          </p>
        </div>
      )}
      {check?.errors.map((msg) => (
        <p key={msg} className="rounded-md bg-rose-50 px-2 py-1 font-medium text-rose-700">✖ {msg}</p>
      ))}
      {check?.warnings.map((msg) => (
        <p key={msg} className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">⚠ {msg}</p>
      ))}
      {(check?.maybeSwapped || check?.suggestedSize) && (
        <div className="flex flex-wrap gap-2">
          {check.maybeSwapped && (
            <button type="button" onClick={onSwap} className="rounded-md border border-maroon-200 bg-white px-2 py-1 font-semibold text-maroon-800 hover:bg-maroon-50">
              ⇄ Tukar satuan beli &amp; satuan dasar
            </button>
          )}
          {check.suggestedSize && (
            <button type="button" onClick={() => onUseSize(check.suggestedSize!)} className="rounded-md border border-maroon-200 bg-white px-2 py-1 font-semibold text-maroon-800 hover:bg-maroon-50">
              Pakai isi {check.suggestedSize}
            </button>
          )}
        </div>
      )}
      <p className={noteTone === 'warn' ? 'text-amber-700' : 'text-slate-500'}>{note}</p>
    </div>
  );
}
