/**
 * Menyiapkan kategori "Pakan Hewan" (jenis stok PAKAN_HEWAN) agar menu Master Barang,
 * Distribusi, dan Laporan Pakan Hewan langsung bisa dipakai. Isi barangnya sengaja kosong:
 * admin menambahkannya sendiri lewat Master Barang Pakan Hewan.
 *
 * Aman dijalankan berulang (idempotent) dan tidak menyentuh data jenis stok lain.
 *
 * Jalankan: npm run db:seed-pakan-hewan
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const PAKAN_CATEGORY = {
  name: 'Pakan Hewan',
  stockGroup: 'PAKAN_HEWAN',
  description: 'Pakan dan perlengkapan perawatan hewan milik kampus.',
};

async function main() {
  const existing = await prisma.category.findUnique({ where: { name: PAKAN_CATEGORY.name } });
  if (existing && existing.stockGroup !== PAKAN_CATEGORY.stockGroup) {
    throw new Error(`Kategori "${PAKAN_CATEGORY.name}" sudah ada dengan jenis stok ${existing.stockGroup}. Ubah dulu lewat menu Kategori.`);
  }
  const category = await prisma.category.upsert({
    where: { name: PAKAN_CATEGORY.name },
    update: { description: PAKAN_CATEGORY.description },
    create: PAKAN_CATEGORY,
  });
  console.log(`Kategori "${category.name}" (${category.stockGroup}) ${existing ? 'sudah ada' : 'ditambahkan'}. Barang diisi admin nanti.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
