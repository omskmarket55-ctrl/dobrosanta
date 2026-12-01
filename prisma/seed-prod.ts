import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/crypto';

const prisma = new PrismaClient();

/**
 * Production-only bootstrap seed:
 * Creates ONLY structural data (Season 2026/2027, 3 Budget Tiers, 3 Corporate Plans,
 * Document Sequences starting at 0, empty Public Game, and initial SUPERADMIN if none exists).
 * Contains ZERO demo participants, wishes, corporate games, or fake donations.
 */
async function main() {
  console.log('Running production bootstrap seed...');

  const season = await prisma.season.upsert({
    where: { code: '2026-2027' },
    update: {},
    create: {
      code: '2026-2027',
      title: 'Новогодний сезон 2026/2027',
      status: 'OPEN',
      registrationEndsAt: new Date('2026-12-18T20:59:59Z'),
      drawScheduledAt: new Date('2026-12-18T21:00:00Z'),
      acceptHoursLimit: 24,
      shipHoursLimit: 72,
      seasonEndsAt: new Date('2027-01-31T20:59:59Z'),
    },
  });

  const tiersData = [
    {
      slug: 'up-to-500',
      title: 'До 500 ₽',
      description: 'Тёплый знак внимания: открытка, сладости, ароматный чай, свеча или уютная мелочь.',
      minKopecks: 0,
      maxKopecks: 50000,
      sortOrder: 1,
    },
    {
      slug: '500-to-1000',
      title: 'От 500 до 1 000 ₽',
      description: 'Самый популярный диапазон: книги, настольные игры, термокружки, наборы для творчества.',
      minKopecks: 50000,
      maxKopecks: 100000,
      sortOrder: 2,
    },
    {
      slug: '1000-to-2000',
      title: 'От 1 000 до 2 000 ₽',
      description: 'Щедрый новогодний сюрприз: плед, подарочный набор кофе, стильный аксессуар или декор.',
      minKopecks: 100000,
      maxKopecks: 200000,
      sortOrder: 3,
    },
  ];

  for (const t of tiersData) {
    await prisma.budgetTier.upsert({
      where: { seasonId_slug: { seasonId: season.id, slug: t.slug } },
      update: t,
      create: { seasonId: season.id, ...t },
    });
  }

  const plansData = [
    {
      code: 'TEAM',
      name: 'Команда',
      priceKopecks: 79900,
      maxParticipants: 30,
      description: 'Идеально для отдела, студии или стартапа до 30 участников.',
    },
    {
      code: 'BUSINESS',
      name: 'Бизнес',
      priceKopecks: 99900,
      maxParticipants: 50,
      description: 'Для растущей компании до 50 сотрудников с единым кабинетом организатора.',
    },
    {
      code: 'UNLIMITED',
      name: 'Безлимит',
      priceKopecks: 199900,
      maxParticipants: null,
      description: 'Для крупных компаний и холдингов без ограничений по числу участников тарифа.',
    },
  ];

  for (const p of plansData) {
    await prisma.plan.upsert({
      where: { code: p.code },
      update: p,
      create: p,
    });
  }

  await prisma.documentSequence.upsert({
    where: { id: 'INVOICE:DEFAULT' },
    update: {},
    create: { id: 'INVOICE:DEFAULT', prefix: 'ТС-', digits: 8, currentVal: 0 },
  });
  await prisma.documentSequence.upsert({
    where: { id: 'ACT:DEFAULT' },
    update: {},
    create: { id: 'ACT:DEFAULT', prefix: 'ТСА-', digits: 7, currentVal: 0 },
  });

  const existingPublic = await prisma.game.findFirst({
    where: { seasonId: season.id, type: 'PUBLIC' },
  });
  if (!existingPublic) {
    await prisma.game.create({
      data: {
        seasonId: season.id,
        type: 'PUBLIC',
        status: 'OPEN',
        title: 'Общий новогодний обмен 2026/2027',
        welcomeText: 'Подари чудо — получи чудо. Все участники обмениваются подарками во взаимных парах.',
        deliveryMode: 'PICKUP_POINT',
        allowedTierSlugs: ['up-to-500', '500-to-1000', '1000-to-2000'],
        registrationEndsAt: season.registrationEndsAt,
        drawScheduledAt: season.drawScheduledAt,
        acceptHoursLimit: 24,
        shipHoursLimit: 72,
      },
    });
  }

  // Ensure SUPERADMIN account exists on info@dobrosanta.ru (migrate old admin@dobrosanta.local if present)
  const targetAdminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'info@dobrosanta.ru').toLowerCase();
  const existingTarget = await prisma.user.findUnique({ where: { email: targetAdminEmail } });
  if (!existingTarget) {
    const legacyAdmin = await prisma.user.findUnique({ where: { email: 'admin@dobrosanta.local' } });
    if (legacyAdmin) {
      await prisma.user.update({
        where: { id: legacyAdmin.id },
        data: {
          email: targetAdminEmail,
          firstName: 'Артём',
          lastName: 'Ганжа',
          role: 'SUPERADMIN',
        },
      });
      console.log(`Migrated SUPERADMIN email to ${targetAdminEmail}`);
    } else {
      const now = new Date();
      const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || 'DobroSanta2026!';
      await prisma.user.create({
        data: {
          email: targetAdminEmail,
          phone: '+79000000001',
          passwordHash: hashPassword(adminPassword),
          firstName: 'Артём',
          lastName: 'Ганжа',
          role: 'SUPERADMIN',
          emailVerifiedAt: now,
          phoneVerifiedAt: now,
          isAdultConfirmed: true,
          mfaEnabled: true,
        },
      });
      console.log(`Created SUPERADMIN: ${targetAdminEmail}`);
    }
  } else if (existingTarget.role !== 'SUPERADMIN') {
    await prisma.user.update({
      where: { id: existingTarget.id },
      data: { role: 'SUPERADMIN' },
    });
    console.log(`Promoted ${targetAdminEmail} to SUPERADMIN`);
  }

  await prisma.platformSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      operatorName: 'ИНДИВИДУАЛЬНЫЙ ПРЕДПРИНИМАТЕЛЬ ГАНЖА АРТЁМ ИВАНОВИЧ',
      inn: '552502972993',
      kpp: '',
      ogrn: '325554300003845',
      legalAddress: 'Российская Федерация, Омская область',
      contactEmail: 'info@dobrosanta.ru',
      bankName: 'АО «ТБанк»',
      bic: '044525974',
      checkingAccount: '40802810000008859670',
      corrAccount: '30101810145250000974',
      vatMode: 'Без НДС (УСН)',
      signerTitle: 'Индивидуальный предприниматель',
      signerName: 'Ганжа Артём Иванович',
    },
  });

  console.log('Production bootstrap completed cleanly (0 demo records).');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
