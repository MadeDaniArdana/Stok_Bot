'use client';

import { memo, useCallback } from 'react';
import { Trash2 } from 'lucide-react';
import { ProductPicker } from '@/components/products/ProductPicker';
import { cn } from '@/lib/cn';
import type { DistributionProductOption as ProductOption } from '@/lib/distribution-bootstrap';
import { formatStock, toBaseQuantity } from '@/lib/product-units';

export interface DistributionFormRow {
  key: number;
  productId: string;
  quantity: string;
  /** Satuan input; kosong = satuan dasar. Hanya relevan untuk barang berkemasan. */
  unit?: string;
  /** Lokasi pemasangan (khusus listrik); kosong = sama dengan isian Ruang di atas. */
  location?: string;
}

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 focus:border-maroon-700 focus:outline-none focus:ring-2 focus:ring-maroon-500/20 disabled:bg-slate-50';

interface DistributionRowProps {
  row: DistributionFormRow;
  index: number;
  product: ProductOption | undefined;
  options: ProductOption[];
  invalidQuantity: boolean;
  overStock: boolean;
  inputUnit: string;
  highlight: boolean;
  qtyPlaceholder: string;
  isSingleRow: boolean;
  isListrik: boolean;
  productsLoading: boolean;
  recipientUnit: string;
  onUpdateRow: (key: number, patch: Partial<DistributionFormRow>) => void;
  onRemoveRow: (key: number) => void;
}

/** Baris item dimemoisasi agar mengetik jumlah di satu baris tidak merender ulang 35+ baris checklist lain. */
export const DistributionRow = memo(function DistributionRow({
  row,
  index,
  product,
  options,
  invalidQuantity,
  overStock,
  inputUnit,
  highlight,
  qtyPlaceholder,
  isSingleRow,
  isListrik,
  productsLoading,
  recipientUnit,
  onUpdateRow,
  onRemoveRow,
}: DistributionRowProps) {
  const handleProductChange = useCallback(
    (productId: string) => onUpdateRow(row.key, { productId, unit: '' }),
    [onUpdateRow, row.key]
  );

  return (
    <div
      className={cn(
        'grid grid-cols-[auto_1fr_auto] items-start gap-3 px-5 py-3 sm:grid-cols-[2rem_1fr_9rem_2.5rem]',
        highlight && 'bg-maroon-50/40'
      )}
    >
      <span className="pt-2.5 text-xs font-bold text-slate-400">{index + 1}</span>
      <div className="min-w-0">
        <ProductPicker
          id={`dist-product-${row.key}`}
          products={options}
          value={row.productId}
          onChange={handleProductChange}
          loading={productsLoading}
          showHint={false}
          required={isSingleRow}
          placeholder={isListrik ? 'Cari alat, contoh: lampu LED' : 'Cari barang, contoh: kertas A4'}
        />
        {isListrik && (
          <input
            aria-label={`Lokasi pemasangan baris ${index + 1}`}
            value={row.location ?? ''}
            onChange={(e) => onUpdateRow(row.key, { location: e.target.value })}
            placeholder={recipientUnit ? `Lokasi pemasangan (kosong = ${recipientUnit})` : 'Lokasi pemasangan (opsional)'}
            maxLength={150}
            className={cn(inputClass, 'mt-1.5')}
          />
        )}
        {product && (
          <p className={cn('mt-1 text-[11px]', product.currentStock === 0 ? 'text-rose-600' : 'text-slate-500')}>
            Stok tersedia: {formatStock(product, product.currentStock)}
          </p>
        )}
      </div>
      <div className="col-span-2 col-start-2 flex items-start gap-2 sm:col-span-1 sm:col-start-auto">
        <div className="flex-1">
          <label htmlFor={`dist-qty-${row.key}`} className="sr-only">Jumlah baris {index + 1}</label>
          <div className="relative">
            <input
              id={`dist-qty-${row.key}`}
              type="number"
              inputMode={product?.packUnit ? 'decimal' : 'numeric'}
              min={0}
              step={product?.packUnit ? 'any' : 1}
              max={product?.packUnit || !product?.currentStock ? undefined : product.currentStock}
              value={row.quantity}
              onChange={(e) => onUpdateRow(row.key, { quantity: e.target.value })}
              placeholder={qtyPlaceholder}
              aria-invalid={overStock || invalidQuantity}
              className={cn(inputClass, 'pr-14', overStock && 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20')}
            />
            {!product?.packUnit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">{product?.unit || ''}</span>}
          </div>
          {product?.packUnit && (
            <div className="mt-1 space-y-1">
              <select
                aria-label={`Satuan baris ${index + 1}`}
                value={inputUnit}
                onChange={(e) => onUpdateRow(row.key, { unit: e.target.value })}
                className={cn(inputClass, 'py-1.5')}
              >
                <option value={product.packUnit}>{product.packUnit}</option>
                <option value={product.unit}>{product.unit}</option>
              </select>
              {product.packUnit === 'kg' && (
                <div className="flex flex-wrap gap-1">
                  {[['¼', '0.25'], ['½', '0.5'], ['¾', '0.75'], ['1', '1']].map(([label, value]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => onUpdateRow(row.key, { unit: 'kg', quantity: value })}
                      className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-maroon-50 hover:text-maroon-800"
                    >
                      {label} kg
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {product?.packUnit && product.packSize && inputUnit === product.packUnit && row.quantity !== '' && (() => {
            const base = toBaseQuantity(product, Number(row.quantity), inputUnit);
            return base ? <p className="mt-1 text-[11px] font-medium text-slate-600">= {base.toLocaleString('id-ID')} {product.unit}</p> : null;
          })()}
          {invalidQuantity && <p className="mt-1 text-[11px] text-rose-600">Jumlah tidak valid (hasil harus bilangan bulat {product?.unit}).</p>}
          {overStock && <p className="mt-1 text-[11px] text-rose-600">Melebihi stok.</p>}
        </div>
        <button
          type="button"
          onClick={() => onRemoveRow(row.key)}
          aria-label={`Hapus baris ${index + 1}`}
          className="action-button action-icon action-danger mt-0.5 sm:hidden"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <button
        type="button"
        onClick={() => onRemoveRow(row.key)}
        aria-label={`Hapus baris ${index + 1}`}
        className="action-button action-icon action-danger mt-0.5 hidden sm:inline-flex"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
});
