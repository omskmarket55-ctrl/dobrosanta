import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Safely wipes all synthetic demo data created by prisma/seed.ts
 * while preserving the Season, BudgetTiers, Plans, Public Game,
 * EmailSettings, PlatformSettings, and SUPERADMIN accounts.
 */
async function main() {
  console.log('Cleaning synthetic demo data...');

  await prisma.$transaction(async (tx) => {
    // 1. Delete demo donations, allocations, shelters
    await tx.allocation.deleteMany({
      where: { bankRef: { startsWith: 'ПП-SBX-' } },
    });
    await tx.allocation.deleteMany({
      where: { shelter: { name: { in: ['Приют «Тёплые лапы»', 'Фонд помощи животным «Доброе сердце»', 'Центр спасения «Хвостатый дом»'] } } },
    });
    await tx.shelter.deleteMany({
      where: { name: { in: ['Приют «Тёплые лапы»', 'Фонд помощи животным «Доброе сердце»', 'Центр спасения «Хвостатый дом»'] } },
    });
    await tx.donation.deleteMany({
      where: { order: { orderNumber: { startsWith: 'DON-2026-' } } },
    });
    await tx.order.deleteMany({
      where: { orderNumber: { startsWith: 'DON-2026-' } },
    });

    // 2. Delete demo corporate org "Студия Север" and its game/orders/invoices/acts
    const demoOrgs = await tx.organization.findMany({
      where: {
        OR: [
          { name: 'ООО «Студия Север»' },
          { docsEmail: { endsWith: '.local' } },
        ],
      },
      select: { id: true },
    });
    const demoOrgIds = demoOrgs.map((o) => o.id);
    if (demoOrgIds.length > 0) {
      await tx.order.deleteMany({ where: { organizationId: { in: demoOrgIds } } });
      await tx.game.deleteMany({ where: { organizationId: { in: demoOrgIds } } });
      await tx.organization.deleteMany({ where: { id: { in: demoOrgIds } } });
    }

    // 3. Delete all synthetic @dobrosanta.local non-SUPERADMIN users (cascades wishes, memberships, notifications)
    await tx.user.deleteMany({
      where: {
        email: { endsWith: '@dobrosanta.local' },
        role: { not: 'SUPERADMIN' },
      },
    });

    // 4. Reset document sequences if no real invoices/acts exist
    const invCount = await tx.invoice.count();
    if (invCount === 0) {
      await tx.documentSequence.updateMany({
        where: { id: 'INVOICE:DEFAULT' },
        data: { currentVal: 0 },
      });
    }
    const actCount = await tx.act.count();
    if (actCount === 0) {
      await tx.documentSequence.updateMany({
        where: { id: 'ACT:DEFAULT' },
        data: { currentVal: 0 },
      });
    }
  });

  console.log('Demo data removed! Platform is clean and ready for launch.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
