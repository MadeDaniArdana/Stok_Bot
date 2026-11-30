/**
 * Menambahkan kategori Souvenir dan 4 barang Goodie Bag awal (stok default 0)
 * dari dokumen "pengajuan barang cetakan.xlsx".
 *
 * Aman dijalankan berulang (idempotent): tidak menyentuh data ATK, Logistik, Peralatan Listrik,
 * mutasi stok, maupun stok barang Souvenir yang sudah diperbarui admin.
 *
 * Jalankan: npm run db:seed-souvenir
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const SOUVENIR_CATEGORY = {
  name: 'Souvenir',
  stockGroup: 'SOUVENIR',
  description: 'Goodie bag, barang cetakan, cinderamata, dan souvenir acara kampus.',
};

const SOUVENIR_PRODUCTS = [
  {
    sku: 'SUV-001',
    name: 'Goodie Bag Besar 45x38 cm + Sablon',
    unit: 'Pcs',
    minimumStock: 5,
    description: 'Goodie Bag ukuran besar (45x38 cm), warna merah, bahan kanvas, sablon logo UTI Gedung dan Prodi.',
  },
  {
    sku: 'SUV-002',
    name: 'Goodie Bag Sedang 40x30 cm + Sablon',
    unit: 'Pcs',
    minimumStock: 5,
    description: 'Goodie Bag ukuran sedang (40x30 cm), warna merah, bahan kanvas, sablon logo UTI Gedung dan Prodi.',
  },
  {
    sku: 'SUV-003',
    name: 'Goodie Bag Sedang 35x25 cm + Sablon',
    unit: 'Pcs',
    minimumStock: 5,
    description: 'Goodie Bag ukuran sedang (35x25 cm), warna merah, bahan kanvas, sablon logo UTI Gedung dan Prodi.',
  },
  {
    sku: 'SUV-004',
    name: 'Goodie Bag Kecil 21x29 cm + Sablon',
    unit: 'Pcs',
    minimumStock: 5,
    description: 'Goodie Bag ukuran kecil (21x29 cm), warna merah, bahan kanvas, sablon logo UTI Gedung dan Prodi.',
  },
];

async function main() {
  console.log('Menambahkan kategori & barang awal Souvenir (stok default 0)...');

  const category = await prisma.category.upsert({
    where: { name: SOUVENIR_CATEGORY.name },
    update: { stockGroup: SOUVENIR_CATEGORY.stockGroup, description: SOUVENIR_CATEGORY.description },
    create: SOUVENIR_CATEGORY,
  });

  let created = 0;
  let skipped = 0;

  for (const item of SOUVENIR_PRODUCTS) {
    const existing = await prisma.product.findFirst({
      where: {
        OR: [
          { sku: item.sku },
          { name: { equals: item.name, mode: 'insensitive' }, categoryId: category.id },
        ],
      },
      select: { id: true, name: true, sku: true, currentStock: true },
    });

    if (existing) {
      skipped += 1;
      console.log(`  [sudah ada] ${existing.sku} - ${existing.name} (stok: ${existing.currentStock})`);
      continue;
    }

    const product = await prisma.product.create({
      data: {
        sku: item.sku,
        name: item.name,
        categoryId: category.id,
        unit: item.unit,
        currentStock: 0,
        minimumStock: item.minimumStock,
        description: item.description,
        isActive: true,
      },
    });
    created += 1;
    console.log(`  [ditambahkan] ${product.sku} - ${product.name} (stok awal: 0 ${product.unit})`);
  }

  console.log(`Selesai: kategori "${category.name}" (SOUVENIR), ${created} barang baru ditambahkan, ${skipped} sudah ada.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
