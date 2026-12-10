import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PrintToolbar } from '@/components/print/PrintToolbar';
import { getCurrentUser } from '@/lib/auth-server';
import { getStockGroup } from '@/lib/stock-groups';
import { DistributionService } from '@/services/distribution.service';
import { RequestService } from '@/services/request.service';
import { itemName, itemQty } from '@/components/requests/shared';
import { formatItemQuantity } from '@/lib/product-units';

const FONT = { fontFamily: 'Arial, Helvetica, sans-serif' };
const getDistribution = cache((id: string) => DistributionService.getById(id));
const getLinkedRequest = cache((id: string) => RequestService.getByDistributionId(id));
const getAuthUser = cache(() => getCurrentUser());

const safeFilePart = (value: string) =>
  value.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();

function buildDocumentTitle(distribution: { stockGroup: string; recipientUnit: string; number: string; status: string }) {
  const group = getStockGroup(distribution.stockGroup);
  const target = safeFilePart(distribution.recipientUnit);
  const cancelledSuffix = distribution.status === 'CANCELLED' ? ' - DIBATALKAN' : '';
  return `Form Distribusi ${group.shortLabel} - ${target} (${distribution.number})${cancelledSuffix}`;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const user = await getAuthUser();
  if (!user) return { title: 'Login - StockFlow' };
  const { id } = await params;
  const distribution = await getDistribution(id);
  if (!distribution) return { title: 'Dokumen Tidak Ditemukan - StockFlow' };
  return { title: buildDocumentTitle(distribution) };
}

const longDate = (date: Date) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'long', year: 'numeric' }).format(date);
const shortDate = (date: Date) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'numeric', year: '2-digit' }).format(date).replace(/\//g, '-');
const monthYear = (date: Date) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', month: 'short', year: 'numeric' }).format(date);

export default async function PrintDistributionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser();
  if (!user) redirect('/login');
  const { id } = await params;
  const [distribution, linkedRequest] = await Promise.all([getDistribution(id), getLinkedRequest(id)]);
  if (!distribution) notFound();
  const group = getStockGroup(distribution.stockGroup);
  const cancelled = distribution.status === 'CANCELLED';
  const isListrik = group.id === 'LISTRIK';
  // Form Distribusi ATK dari pengajuan divisi menampilkan kolom Jumlah Pengajuan vs Jumlah ACC + tanda tangan digital.
  const isFromRequest = group.id === 'ATK' && Boolean(linkedRequest);
  const documentTitle = buildDocumentTitle(distribution);
  const blankRows = 0;

  return (
    <>
      <style>{`@page { size: ${isListrik ? 'A4 landscape' : 'A4 portrait'}; margin: ${isListrik ? '10mm' : '12mm'}; }`}</style>
      <PrintToolbar backHref={`/distribution-reports/${group.slug}`} backLabel="Kembali ke Riwayat" documentTitle={documentTitle} />

      <article
        style={FONT}
        className={`relative mx-auto bg-white p-10 shadow-lg print:max-w-none print:p-0 print:shadow-none ${isListrik ? 'max-w-[277mm]' : 'max-w-[210mm]'}`}
      >
        {cancelled && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="rotate-[-20deg] rounded border-4 border-red-600/60 px-6 py-2 text-4xl font-bold tracking-widest text-red-600/60">DIBATALKAN</span>
          </div>
        )}

        {/* Kop */}
        <header className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-yayasan.png" alt="" className="h-11 w-11 object-contain" />
            <div>
              {isListrik ? (
                <>
                  <p className="text-[13px] font-bold uppercase leading-none">Universitas <span className="text-[#800020]">Teknokrat</span> Indonesia</p>
                  <p className="mt-0.5 text-[10px] italic leading-none">Bagian Rumah Tangga</p>
                </>
              ) : (
                <>
                  <p style={{ fontFamily: '"Times New Roman", Times, serif' }} className="text-[10px] font-bold uppercase leading-none tracking-wide">Yayasan Pendidikan</p>
                  <p className="text-[18px] font-black uppercase leading-none tracking-tight text-[#800020]">Teknokrat</p>
                </>
              )}
            </div>
          </div>
          {group.documentCode && (
            <table className="text-[11px]">
              <tbody>
                <tr><td className="pr-1">Kode Dok</td><td>: {group.documentCode}</td></tr>
                <tr><td className="pr-1">Revisi</td><td>: {group.documentRevision}</td></tr>
              </tbody>
            </table>
          )}
        </header>

        <h1 className="mt-4 text-center text-[15px] font-bold uppercase">{group.formTitle}</h1>
        <p className="text-center font-mono text-[10px] text-slate-500">{distribution.number}</p>

        {isListrik ? (
          <table className="print-grid mt-4 w-full border-collapse border border-black text-[12px]">
            <thead>
              <tr className="bg-slate-200 print:bg-slate-200">
                <th className="border border-black px-2 py-1">Tanggal</th>
                <th className="border border-black px-2 py-1">Alat</th>
                <th className="border border-black px-2 py-1">Ruang</th>
                <th className="border border-black px-2 py-1">Banyaknya</th>
                <th className="border border-black px-2 py-1">Nama</th>
              </tr>
            </thead>
            <tbody>
              {distribution.items.map((item) => (
                <tr key={item.id} className="break-inside-avoid">
                  <td className="border border-black px-2 py-1 text-center">{shortDate(distribution.distributedAt)}</td>
                  <td className="border border-black px-2 py-1">{item.product.name}</td>
                  <td className="border border-black px-2 py-1">{item.location || distribution.recipientUnit}</td>
                  <td className="border border-black px-2 py-1 text-center">{formatItemQuantity(item.quantity, item.unit, item.product)}</td>
                  <td className="border border-black px-2 py-1">{distribution.handoverName}</td>
                </tr>
              ))}
              {Array.from({ length: blankRows }).map((_, index) => (
                <tr key={`blank-${index}`}>
                  {Array.from({ length: 5 }).map((__, cell) => <td key={cell} className="border border-black px-2 py-1">&nbsp;</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ) : isFromRequest && linkedRequest ? (
          <>
            <table className="mt-4 text-[12px] font-bold">
              <tbody>
                <tr><td className="w-32 py-0.5">Kepada</td><td>: {distribution.recipientUnit}</td></tr>
                <tr><td className="py-0.5">No. Nota Pesanan</td><td>: -</td></tr>
                <tr><td className="py-0.5">Tgl Pesanan</td><td>: {longDate(linkedRequest.createdAt)}</td></tr>
              </tbody>
            </table>

            <table className="print-grid mt-3 w-full border-collapse border border-black text-[12px]">
              <thead>
                <tr className="bg-slate-200 print:bg-slate-200">
                  <th className="w-10 border border-black px-1 py-1">No</th>
                  <th className="border border-black px-2 py-1">Nama Barang</th>
                  <th className="w-24 border border-black px-2 py-1 leading-tight">Jumlah Pengajuan</th>
                  <th className="w-24 border border-black px-2 py-1 leading-tight">Jumlah ACC</th>
                  <th className="w-36 border border-black px-2 py-1 leading-tight">Tempat Penyimpanan</th>
                </tr>
              </thead>
              <tbody>
                {linkedRequest.items.map((item, index) => (
                  <tr key={item.id} className="break-inside-avoid">
                    <td className="border border-black px-1 py-0.5 text-center">{index + 1}</td>
                    <td className="border border-black px-2 py-0.5">{itemName(item)}</td>
                    <td className="border border-black px-2 py-0.5 text-center">{itemQty(item, item.quantity)}</td>
                    <td className="border border-black px-2 py-0.5 text-center">
                      {item.approvedQuantity !== null ? itemQty(item, item.approvedQuantity) : '-'}
                    </td>
                    {index === 0 && (
                      <td rowSpan={linkedRequest.items.length} className="border border-black px-2 py-1 text-center align-middle">
                        {distribution.storageLocation || distribution.recipientUnit}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <>
            <table className="mt-4 text-[12px] font-bold">
              <tbody>
                <tr><td className="w-32 py-0.5">Kepada</td><td>: {distribution.recipientUnit}</td></tr>
                {!group.hideOrderNumber && (
                  <tr><td className="py-0.5">No. Nota Pesanan</td><td>: {distribution.orderNumber || '-'}</td></tr>
                )}
                <tr><td className="py-0.5">Tgl Pesanan</td><td>: {longDate(distribution.distributedAt)}</td></tr>
              </tbody>
            </table>

            <table className="print-grid mt-3 w-full border-collapse border border-black text-[12px]">
              <thead>
                <tr className="bg-slate-200 print:bg-slate-200">
                  <th className="w-10 border border-black px-1 py-1">No</th>
                  <th className="border border-black px-2 py-1">Nama Barang</th>
                  <th className="w-28 border border-black px-2 py-1">Jumlah</th>
                  <th className="w-40 border border-black px-2 py-1">Tempat Penyimpanan</th>
                </tr>
              </thead>
              <tbody>
                {distribution.items.map((item, index) => (
                  <tr key={item.id} className="break-inside-avoid">
                    <td className="border border-black px-1 py-0.5 text-center">{index + 1}</td>
                    <td className="border border-black px-2 py-0.5">{item.product.name}</td>
                    <td className="border border-black px-2 py-0.5 text-center">{formatItemQuantity(item.quantity, item.unit, item.product)}</td>
                    {index === 0 && (
                      <td rowSpan={distribution.items.length + blankRows} className="border border-black px-2 py-1 text-center align-middle">
                        {distribution.storageLocation || distribution.recipientUnit}
                      </td>
                    )}
                  </tr>
                ))}
                {Array.from({ length: blankRows }).map((_, index) => (
                  <tr key={`blank-${index}`}>
                    <td className="border border-black px-1 py-0.5">&nbsp;</td>
                    <td className="border border-black px-2 py-0.5" />
                    <td className="border border-black px-2 py-0.5" />
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {distribution.notes && <p className="mt-2 text-[11px] italic">Catatan: {distribution.notes}</p>}
        {cancelled && <p className="mt-1 text-[11px] text-red-700">Dibatalkan: {distribution.cancelReason}</p>}

        {/* Tanda tangan */}
        <footer className="mt-6 grid break-inside-avoid grid-cols-2 gap-6 text-[12px]">
          <div>
            <p>&nbsp;</p>
            <p>Penerima,</p>
            <div className="flex h-16 items-center">
              {isFromRequest && linkedRequest?.requesterSignature && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={linkedRequest.requesterSignature} alt="Tanda tangan penerima" className="max-h-16 max-w-full object-contain" />
              )}
            </div>
            <p className="font-bold">
              {distribution.receiverName || (isFromRequest ? linkedRequest?.receiverName || linkedRequest?.requesterName : null) || '(.................................)'}
            </p>
          </div>
          <div className="text-left">
            <p>Bandarlampung, {isFromRequest || group.id === 'ATK' ? longDate(distribution.distributedAt) : monthYear(distribution.distributedAt)}</p>
            <p>{isListrik ? 'Petugas,' : 'Yang menyerahkan,'}</p>
            <div className="flex h-16 items-center">
              {isFromRequest && linkedRequest?.adminSignature && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={linkedRequest.adminSignature} alt="Tanda tangan penyerah" className="max-h-16 max-w-full object-contain" />
              )}
            </div>
            <p className="font-bold">{distribution.handoverName}</p>
          </div>
        </footer>
      </article>
    </>
  );
}
