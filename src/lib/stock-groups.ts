/**
 * Empat jenis stok StockFlow. Setiap kategori memiliki satu jenis stok, dan barang
 * mengikuti jenis kategorinya. Label form mengikuti formulir kertas yang dipakai bagian umum.
 */
export type StockGroup = 'LISTRIK' | 'LOGISTIK' | 'ATK' | 'SOUVENIR';

export interface StockGroupConfig {
  id: StockGroup;
  /** Nilai di URL, contoh ?jenis=listrik */
  slug: string;
  label: string;
  shortLabel: string;
  description: string;
  /** Judul formulir cetak */
  formTitle: string;
  /** Kode dokumen di pojok kanan atas formulir cetak (kosong = tidak ditampilkan) */
  documentCode?: string;
  documentRevision?: string;
  /** Label kolom tujuan: "Kepada" untuk unit, "Ruang" untuk peralatan listrik */
  recipientLabel: string;
  recipientPlaceholder: string;
  /** Label orang yang menyerahkan / memasang */
  handoverLabel: string;
  /** Prefix nomor dokumen */
  numberPrefix: string;
  /** Kelas warna Tailwind untuk badge/tab */
  badgeClass: string;
  /**
   * Isian awal "Yang Menyerahkan": 'admin' = nama admin yang login,
   * 'last' = nama terakhir yang dipakai di jenis ini (penanda tangan bisa orang lain, mis. Logistik).
   */
  handoverDefault?: 'admin' | 'last';
  /** Daftar pilihan nama petugas tetap untuk jenis ini (selain input manual). */
  handoverOptions?: string[];
  /** Daftar pilihan nama penerima tetap untuk jenis ini (nama lain tetap bisa diketik). */
  receiverOptions?: string[];
}

export const STOCK_GROUPS: StockGroupConfig[] = [
  {
    id: 'LISTRIK',
    slug: 'listrik',
    label: 'Peralatan Listrik',
    shortLabel: 'Listrik',
    description: 'Lampu, kabel, stop kontak, dan perlengkapan instalasi listrik.',
    formTitle: 'Form Distribusi Peralatan Listrik',
    recipientLabel: 'Ruang',
    recipientPlaceholder: 'Contoh: Perpustakaan, Lorong Gd. A, Toilet Lt. 3',
    handoverLabel: 'Nama Petugas',
    numberPrefix: 'LST',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    handoverOptions: ['Aswindra', 'Hendrik', 'Mastoni', 'Riki', 'Vicky'],
  },
  {
    id: 'LOGISTIK',
    slug: 'logistik',
    label: 'Logistik',
    shortLabel: 'Logistik',
    description: 'Logistik satpam, perlengkapan petugas kebersihan, dan konsumsi.',
    formTitle: 'Form Distribusi Barang Logistik',
    documentCode: 'F-RUT-0204',
    documentRevision: '3',
    recipientLabel: 'Kepada',
    recipientPlaceholder: 'Contoh: Satpam Pos Utama, Petugas Kebersihan Gd. B',
    handoverLabel: 'Yang Menyerahkan',
    numberPrefix: 'LOG',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    handoverDefault: 'last',
    receiverOptions: [
      'Aswindra', 'Erna', 'Erni', 'Hendrik', 'Maida', 'Mala Dewi', 'Mastoni',
      'Murlina', 'Neneng', 'Riki', 'Rumlah', 'Uli', 'Vicky', 'Wilyati',
      'AI CENTER', 'Satpam', 'Marbot Masjid Asmaul Yusuf',
    ],
  },
  {
    id: 'ATK',
    slug: 'atk',
    label: 'ATK',
    shortLabel: 'ATK',
    description: 'Alat tulis kantor, kertas, map, tinta, dan perlengkapan administrasi.',
    formTitle: 'Form Distribusi Barang',
    documentCode: 'F-RUT-0204',
    documentRevision: '3',
    recipientLabel: 'Kepada',
    recipientPlaceholder: 'Contoh: Tata Usaha BAAK FTIK',
    handoverLabel: 'Yang Menyerahkan',
    numberPrefix: 'ATK',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    handoverDefault: 'admin',
  },
  {
    id: 'SOUVENIR',
    slug: 'souvenir',
    label: 'Souvenir',
    shortLabel: 'Souvenir',
    description: 'Goodie bag, barang cetakan, cinderamata, dan souvenir acara kampus.',
    formTitle: 'Form Distribusi Barang Souvenir',
    documentCode: 'F-RUT-0204',
    documentRevision: '3',
    recipientLabel: 'Kepada',
    recipientPlaceholder: 'Contoh: Panitia Wisuda, Humas UTI, Tamu Kunjungan',
    handoverLabel: 'Yang Menyerahkan',
    numberPrefix: 'SUV',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    handoverDefault: 'last',
  },
];

export const DEFAULT_STOCK_GROUP: StockGroup = 'ATK';

export function isStockGroup(value: unknown): value is StockGroup {
  return value === 'LISTRIK' || value === 'LOGISTIK' || value === 'ATK' || value === 'SOUVENIR';
}

export function getStockGroup(id: string | null | undefined): StockGroupConfig {
  return STOCK_GROUPS.find((group) => group.id === id) ?? STOCK_GROUPS.find((group) => group.id === DEFAULT_STOCK_GROUP)!;
}

/** Terima slug (listrik) atau id (LISTRIK); null bila tidak dikenal. */
export function parseStockGroup(value: string | null | undefined): StockGroup | null {
  if (!value) return null;
  const normalized = value.trim().toUpperCase();
  return isStockGroup(normalized) ? normalized : null;
}
