'use client';

import Link from 'next/link';
import { CheckCircle2, ClipboardList, Plus, Printer } from 'lucide-react';
import { ProofLinkBox } from './ProofLinkBox';
import { formatItemQuantity } from '@/lib/product-units';

export interface SavedDistribution {
  id: string;
  number: string;
  recipientUnit: string;
  handoverName: string;
  officerPhone?: string | null;
  items: {
    id: string;
    quantity: number;
    unit: string;
    product: { name: string; unit?: string; packUnit?: string | null; packSize?: number | null };
  }[];
  /** Token link foto bukti (khusus Peralatan Listrik). */
  proofToken?: string | null;
}

interface DistributionSuccessCardProps {
  saved: SavedDistribution;
  groupSlug: string;
  onCreateAnother: () => void;
}

export function DistributionSuccessCard({ saved, groupSlug, onCreateAnother }: DistributionSuccessCardProps) {
  return (
    <div className="rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-soft sm:p-10">
      <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden="true" />
      <h2 className="mt-3 text-lg font-bold text-slate-900">Distribusi {saved.number} tersimpan</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
        {saved.items.length} barang untuk <strong>{saved.recipientUnit}</strong> sudah tercatat sebagai barang keluar dan stok telah diperbarui.
      </p>
      {saved.proofToken && (
        <div className="mx-auto mt-5 max-w-lg">
          <ProofLinkBox
            token={saved.proofToken}
            officerName={saved.handoverName}
            phone={saved.officerPhone}
            location={saved.recipientUnit}
            itemsLabel={saved.items.map((item) => `${item.product.name} (${formatItemQuantity(item.quantity, item.unit, item.product)})`).join(', ')}
          />
        </div>
      )}
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <a
          href={`/print/distribution/${saved.id}`}
          target="_blank"
          rel="noopener"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-maroon-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-maroon-900"
        >
          <Printer className="h-4 w-4" /> Cetak Form
        </a>
        <button
          type="button"
          onClick={onCreateAnother}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Plus className="h-4 w-4" /> Buat Form Baru
        </button>
        <Link
          href={`/distribution-reports/${groupSlug}`}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ClipboardList className="h-4 w-4" /> Lihat Riwayat
        </Link>
      </div>
    </div>
  );
}
