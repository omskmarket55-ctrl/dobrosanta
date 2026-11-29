import { PrismaClient, MarketplaceProvider } from '@prisma/client';
import { hashPassword, sha256, generateSecureToken } from '../src/lib/crypto';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding DobroSanta database...');

  // 1. Season 2026-2027
  const season = await prisma.season.upsert({
    where: { code: '2026-2027' },
    update: {},
    create: {
      code: '2026-2027',
      title: 'Новогодний сезон 2026/2027',
      status: 'OPEN',
      registrationEndsAt: new Date('2026-12-18T20:59:59Z'), // 23:59:59 MSK
      drawScheduledAt: new Date('2026-12-18T21:00:00Z'), // 19.12.2026 00:00 MSK
      acceptHoursLimit: 24,
      shipHoursLimit: 72,
      seasonEndsAt: new Date('2027-01-31T20:59:59Z'),
    },
  });

  // 2. Budget Tiers (strict non-overlapping boundaries)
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

  const tiers = [];
  for (const t of tiersData) {
    const tier = await prisma.budgetTier.upsert({
      where: { seasonId_slug: { seasonId: season.id, slug: t.slug } },
      update: t,
      create: { seasonId: season.id, ...t },
    });
    tiers.push(tier);
  }

  // 3. Corporate Plans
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

  // 4. Document sequences
  await prisma.documentSequence.upsert({
    where: { id: 'INVOICE:DEFAULT' },
    update: {},
    create: { id: 'INVOICE:DEFAULT', prefix: 'ТС-', digits: 8, currentVal: 1 },
  });
  await prisma.documentSequence.upsert({
    where: { id: 'ACT:DEFAULT' },
    update: {},
    create: { id: 'ACT:DEFAULT', prefix: 'ТСА-', digits: 7, currentVal: 1 },
  });

  // 5. Public Main Game
  let publicGame = await prisma.game.findFirst({
    where: { seasonId: season.id, type: 'PUBLIC' },
  });
  if (!publicGame) {
    publicGame = await prisma.game.create({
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

  // 6. Demo Users
  const demoPass = hashPassword('DobroSanta2026!');
  const now = new Date();

  const admin = await prisma.user.upsert({
    where: { email: 'admin@dobrosanta.local' },
    update: {},
    create: {
      email: 'admin@dobrosanta.local',
      phone: '+79000000001',
      passwordHash: demoPass,
      firstName: 'Елена',
      lastName: 'Морозова',
      role: 'SUPERADMIN',
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      isAdultConfirmed: true,
      mfaEnabled: true,
    },
  });

  const organizer = await prisma.user.upsert({
    where: { email: 'organizer@dobrosanta.local' },
    update: {},
    create: {
      email: 'organizer@dobrosanta.local',
      phone: '+79000000002',
      passwordHash: demoPass,
      firstName: 'Дмитрий',
      lastName: 'Соколов',
      role: 'ORGANIZER',
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      isAdultConfirmed: true,
    },
  });

  const anna = await prisma.user.upsert({
    where: { email: 'anna@dobrosanta.local' },
    update: {},
    create: {
      email: 'anna@dobrosanta.local',
      phone: '+79000000003',
      passwordHash: demoPass,
      firstName: 'Анна',
      lastName: 'Снегирёва',
      role: 'USER',
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      isAdultConfirmed: true,
    },
  });

  // Synthetic participants across 3 budget tiers
  const syntheticParticipants = [
    { email: 'anna@dobrosanta.local', firstName: 'Анна', lastName: 'Снегирёва', phone: '+79000000003', tierIdx: 1, city: 'Москва', region: 'Москва', provider: 'OZON' as MarketplaceProvider, address: 'ул. Покровка, д. 28, стр. 2 (ПВЗ Ozon)', wishTitle: 'Керамическая кружка и зимний чай', wishDesc: 'Люблю уютные вечера с книгой и травяным чаем с облепихой или мятой. Буду рада красивой кружке ручной работы или ароматному чаю.' },
    { email: 'p1@dobrosanta.local', firstName: 'Максим', lastName: 'Волков', phone: '+79000000101', tierIdx: 0, city: 'Санкт-Петербург', region: 'Санкт-Петербург', provider: 'OZON' as MarketplaceProvider, address: 'Невский пр., д. 90 (ПВЗ Ozon)', wishTitle: 'Ароматическая свеча с хвойным запахом', wishDesc: 'Обожаю запах сосны и корицы зимой. Подойдёт любая небольшая свеча в стекле.' },
    { email: 'p2@dobrosanta.local', firstName: 'Ольга', lastName: 'Белова', phone: '+79000000102', tierIdx: 0, city: 'Омск', region: 'Омская область', provider: 'YANDEX_MARKET' as MarketplaceProvider, address: 'пр. Карла Маркса, д. 18 (ПВЗ Яндекс Маркет)', wishTitle: 'Набор зимнего какао и маршмеллоу', wishDesc: 'Люблю вкусный какао-напиток и уютные новогодние открытки с тёплым пожеланием.' },
    { email: 'p3@dobrosanta.local', firstName: 'Иван', lastName: 'Громов', phone: '+79000000103', tierIdx: 0, city: 'Казань', region: 'Татарстан', provider: 'OZON' as MarketplaceProvider, address: 'ул. Баумана, д. 44 (ПВЗ Ozon)', wishTitle: 'Тёплые шерстяные носки с орнаментом', wishDesc: 'Размер 42–43, люблю скандинавские узоры и спокойные зимние цвета.' },
    { email: 'p4@dobrosanta.local', firstName: 'Мария', lastName: 'Орлова', phone: '+79000000104', tierIdx: 0, city: 'Екатеринбург', region: 'Свердловская область', provider: 'YANDEX_MARKET' as MarketplaceProvider, address: 'ул. Вайнера, д. 15 (ПВЗ Яндекс Маркет)', wishTitle: 'Ежедневник на 2027 год', wishDesc: 'Недатированный блокнот в спокойной обложке, в клетку или точку.' },
    { email: 'p5@dobrosanta.local', firstName: 'Алексей', lastName: 'Кузнецов', phone: '+79000000105', tierIdx: 1, city: 'Новосибирск', region: 'Новосибирская область', provider: 'OZON' as MarketplaceProvider, address: 'Красный пр., д. 65 (ПВЗ Ozon)', wishTitle: 'Настольная игра для компании', wishDesc: 'Люблю быстрые карточные или логические игры на 2–5 человек.' },
    { email: 'p6@dobrosanta.local', firstName: 'Екатерина', lastName: 'Лисина', phone: '+79000000106', tierIdx: 1, city: 'Краснодар', region: 'Краснодарский край', provider: 'YANDEX_MARKET' as MarketplaceProvider, address: 'ул. Красная, д. 112 (ПВЗ Яндекс Маркет)', wishTitle: 'Книга современной прозы или детектив', wishDesc: 'Обожаю бумажные книги с красивым оформлением и закладки.' },
    { email: 'p7@dobrosanta.local', firstName: 'Сергей', lastName: 'Павлов', phone: '+79000000107', tierIdx: 1, city: 'Нижний Новгород', region: 'Нижегородская область', provider: 'OZON' as MarketplaceProvider, address: 'ул. Большая Покровская, д. 35 (ПВЗ Ozon)', wishTitle: 'Термокружка для зимних прогулок', wishDesc: 'Объём 350–450 мл, тёмного или зелёного цвета, чтобы долго держала тепло.' },
    { email: 'p8@dobrosanta.local', firstName: 'Татьяна', lastName: 'Зайцева', phone: '+79000000108', tierIdx: 2, city: 'Самара', region: 'Самарская область', provider: 'OZON' as MarketplaceProvider, address: 'ул. Куйбышева, д. 88 (ПВЗ Ozon)', wishTitle: 'Мягкий вязаный плед для дома', wishDesc: 'Мечтаю о тёплом пледе кремового или хвойного оттенка для зимних вечеров.' },
    { email: 'p9@dobrosanta.local', firstName: 'Артём', lastName: 'Лебедев', phone: '+79000000109', tierIdx: 2, city: 'Ростов-на-Дону', region: 'Ростовская область', provider: 'YANDEX_MARKET' as MarketplaceProvider, address: 'ул. Большая Садовая, д. 52 (ПВЗ Яндекс Маркет)', wishTitle: 'Подарочный набор свежеобжаренного кофе', wishDesc: 'В зёрнах, люблю мягкую арабику с ореховыми и шоколадными нотами.' },
    { email: 'p10@dobrosanta.local', firstName: 'Наталья', lastName: 'Соловьёва', phone: '+79000000110', tierIdx: 2, city: 'Воронеж', region: 'Воронежская область', provider: 'OZON' as MarketplaceProvider, address: 'пр. Революции, д. 33 (ПВЗ Ozon)', wishTitle: 'Набор для создания ароматических свечей', wishDesc: 'Очень хочу попробовать сделать свечи из соевого воска своими руками.' },
    { email: 'p11@dobrosanta.local', firstName: 'Виктор', lastName: 'Тихонов', phone: '+79000000111', tierIdx: 2, city: 'Пермь', region: 'Пермский край', provider: 'YANDEX_MARKET' as MarketplaceProvider, address: 'ул. Ленина, д. 60 (ПВЗ Яндекс Маркет)', wishTitle: 'Стильная настольная лампа-ночник', wishDesc: 'Тёплый свет, минималистичный дизайн, питание от USB.' },
  ];

  for (const p of syntheticParticipants) {
    const user = await prisma.user.upsert({
      where: { email: p.email },
      update: {},
      create: {
        email: p.email,
        phone: p.phone,
        passwordHash: demoPass,
        firstName: p.firstName,
        lastName: p.lastName,
        role: 'USER',
        emailVerifiedAt: now,
        phoneVerifiedAt: now,
        isAdultConfirmed: true,
      },
    });

    const membership = await prisma.gameMembership.upsert({
      where: { gameId_userId: { gameId: publicGame.id, userId: user.id } },
      update: {},
      create: {
        gameId: publicGame.id,
        userId: user.id,
        status: 'ACTIVE',
      },
    });

    const existingWish = await prisma.wish.findUnique({
      where: { gameId_userId: { gameId: publicGame.id, userId: user.id } },
    });

    if (!existingWish) {
      await prisma.wish.create({
        data: {
          gameId: publicGame.id,
          membershipId: membership.id,
          userId: user.id,
          budgetTierId: tiers[p.tierIdx].id,
          title: p.wishTitle,
          description: p.wishDesc,
          interests: 'Книги, зимний уют, путешествия',
          dislikes: 'Парфюмерия с резким запахом',
          productLinks: [],
          status: 'ACTIVE',
          pickupPoint: {
            create: {
              city: p.city,
              region: p.region,
              provider: p.provider,
              address: p.address,
              confirmed: true,
            },
          },
        },
      });
    }
  }

  // Test account (excluded from public stats per Section 04 / T02)
  const testUser = await prisma.user.upsert({
    where: { email: 'test-excluded@dobrosanta.local' },
    update: {},
    create: {
      email: 'test-excluded@dobrosanta.local',
      phone: '+79009999999',
      passwordHash: demoPass,
      firstName: 'Тест',
      lastName: 'Системный',
      role: 'USER',
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      isAdultConfirmed: true,
      isTestAccount: true,
    },
  });
  const testMembership = await prisma.gameMembership.upsert({
    where: { gameId_userId: { gameId: publicGame.id, userId: testUser.id } },
    update: {},
    create: { gameId: publicGame.id, userId: testUser.id, status: 'ACTIVE' },
  });
  await prisma.wish.upsert({
    where: { gameId_userId: { gameId: publicGame.id, userId: testUser.id } },
    update: {},
    create: {
      gameId: publicGame.id,
      membershipId: testMembership.id,
      userId: testUser.id,
      budgetTierId: tiers[0].id,
      title: 'Тестовое желание (не учитывается в счётчиках)',
      description: 'Служебная запись для проверки фильтрации статистики.',
      status: 'ACTIVE',
      pickupPoint: {
        create: {
          city: 'Москва',
          region: 'Москва',
          provider: 'OZON',
          address: 'Тестовый ПВЗ',
          confirmed: true,
        },
      },
    },
  });

  // 7. Sample Corporate Organization & Active Game (isolated from public stats!)
  let org = await prisma.organization.findFirst({ where: { ownerId: organizer.id } });
  if (!org) {
    org = await prisma.organization.create({
      data: {
        ownerId: organizer.id,
        name: 'ООО «Студия Север»',
        inn: '7701234567',
        kpp: '770101001',
        legalAddress: '125009, г. Москва, ул. Тверская, д. 12',
        docsEmail: 'docs@sever-studio.local',
        contactName: 'Дмитрий Соколов',
        contactPhone: '+79000000002',
      },
    });
  }

  let corpGame = await prisma.game.findFirst({ where: { organizationId: org.id } });
  if (!corpGame) {
    const inviteToken = 'sever-santa-2026-' + generateSecureToken(12);
    corpGame = await prisma.game.create({
      data: {
        seasonId: season.id,
        organizationId: org.id,
        type: 'CORPORATE',
        status: 'OPEN',
        title: 'Тайный Санта — Студия Север 2026',
        welcomeText: 'Коллеги, загадываем желания до 18 декабря! Обмен подарками пройдёт через ПВЗ или в офисе.',
        deliveryMode: 'HYBRID',
        allowedTierSlugs: ['500-to-1000', '1000-to-2000'],
        maxParticipants: 30,
        planCodeSnapshot: 'TEAM',
        inviteTokenHash: sha256(inviteToken),
        inviteTokenPreview: inviteToken,
        inviteExpiresAt: new Date('2026-12-18T20:59:59Z'),
        registrationEndsAt: new Date('2026-12-18T20:59:59Z'),
        drawScheduledAt: new Date('2026-12-18T21:00:00Z'),
      },
    });

    await prisma.gameMembership.create({
      data: {
        gameId: corpGame.id,
        userId: organizer.id,
        isOrganizer: true,
        status: 'ACTIVE',
      },
    });

    // Paid corporate order + Invoice + Act
    const corpOrder = await prisma.order.create({
      data: {
        orderNumber: 'ORD-CORP-2026-0001',
        type: 'CORPORATE_PLAN',
        status: 'PAID',
        userId: organizer.id,
        organizationId: org.id,
        gameId: corpGame.id,
        planCode: 'TEAM',
        amountKopecks: 79900,
        paymentMethod: 'TBANK_CARD',
        paidAt: now,
        buyerSnapshot: {
          name: org.name,
          inn: org.inn,
          kpp: org.kpp,
          address: org.legalAddress,
          email: org.docsEmail,
        },
      },
    });

    await prisma.invoice.create({
      data: {
        number: 'ТС-00000001',
        orderId: corpOrder.id,
        amountKopecks: 79900,
        dueDate: new Date(now.getTime() + 5 * 86400000),
        sellerSnapshot: { name: '[Оператор проекта — утверждается до запуска]', inn: '0000000000' },
        buyerSnapshot: { name: org.name, inn: org.inn, kpp: org.kpp },
        serviceTitle: 'Предоставление доступа к корпоративной игре «Тайный Санта» (тариф Команда)',
        status: 'PAID',
      },
    });

    await prisma.act.create({
      data: {
        number: 'ТСА-0000001',
        orderId: corpOrder.id,
        amountKopecks: 79900,
        sellerSnapshot: { name: '[Оператор проекта — утверждается до запуска]', inn: '0000000000' },
        buyerSnapshot: { name: org.name, inn: org.inn, kpp: org.kpp },
        serviceTitle: 'Предоставление доступа к корпоративной игре «Тайный Санта» (тариф Команда)',
        signingStatus: 'DRAFT_UNSIGNED',
      },
    });
  }

  // 8. Charity Shelters & Transparent Confirmed Accounting (separate from corporate revenue!)
  const existingShelters = await prisma.shelter.count();
  if (existingShelters === 0) {
    const s1 = await prisma.shelter.create({
      data: {
        name: 'Приют «Тёплые лапы»',
        city: 'Омск',
        description: 'Помощь бездомным собакам и кошкам: тёплые вольеры, зимний корм и ветеринарная забота.',
        verified: true,
      },
    });
    const s2 = await prisma.shelter.create({
      data: {
        name: 'Фонд помощи животным «Доброе сердце»',
        city: 'Казань',
        description: 'Закупка лечебного корма, утепление будок и стерилизация подопечных приюта.',
        verified: true,
      },
    });
    const s3 = await prisma.shelter.create({
      data: {
        name: 'Центр спасения «Хвостатый дом»',
        city: 'Екатеринбург',
        description: 'Реабилитация и поиск семьи для кошек и собак, спасённых в зимние морозы.',
        verified: true,
      },
    });

    // Confirmed demo donations (separate OrderType.DONATION)
    const demoDonations = [
      { amount: 50000, name: 'Анна С.', pub: true },
      { amount: 30000, name: 'Дмитрий К.', pub: true },
      { amount: 50000, name: null, pub: false },
      { amount: 20000, name: 'Мария О.', pub: true },
      { amount: 40000, name: null, pub: false },
      { amount: 10000, name: 'Иван Г.', pub: true },
    ];

    for (let i = 0; i < demoDonations.length; i++) {
      const d = demoDonations[i];
      const ord = await prisma.order.create({
        data: {
          orderNumber: `DON-2026-000${i + 1}`,
          type: 'DONATION',
          status: 'PAID',
          amountKopecks: d.amount,
          paymentMethod: 'TBANK_CARD',
          paidAt: now,
        },
      });
      await prisma.donation.create({
        data: {
          orderId: ord.id,
          amountKopecks: d.amount,
          feeKopecks: 0,
          feePaidByOp: true,
          displayName: d.name,
          showPublicly: d.pub,
          status: 'CONFIRMED',
          confirmedAt: now,
        },
      });
    }

    await prisma.allocation.createMany({
      data: [
        {
          shelterId: s1.id,
          amountKopecks: 80000,
          purpose: 'Закупка сухого зимнего корма (2 мешка) и тёплых подстилок',
          status: 'CONFIRMED',
          bankRef: 'ПП-SBX-2026-001',
          reportSummary: 'Корм доставлен в приют, отчётные документы проверены финансовым администратором.',
          transferredAt: now,
        },
        {
          shelterId: s2.id,
          amountKopecks: 50000,
          purpose: 'Ветеринарные препараты и утепление вольеров',
          status: 'CONFIRMED',
          bankRef: 'ПП-SBX-2026-002',
          reportSummary: 'Средства перечислены по целевому запросу, подтверждено платёжным поручением.',
          transferredAt: now,
        },
        {
          shelterId: s3.id,
          amountKopecks: 30000,
          purpose: 'Наполнитель и корм для кошачьего отделения',
          status: 'APPROVED',
          reportSummary: 'Заявка одобрена, готовится к перечислению.',
        },
      ],
    });
  }

  // Welcome notification for Anna
  const annaNotifs = await prisma.notification.count({ where: { userId: anna.id } });
  if (annaNotifs === 0) {
    await prisma.notification.create({
      data: {
        userId: anna.id,
        type: 'WISH_ACTIVE',
        title: 'Ваше желание допущено к жеребьёвке!',
        body: 'Контакты и пункт выдачи подтверждены. Жеребьёвка состоится 19 декабря в 00:00 МСК.',
        link: '/account',
      },
    });
  }

  console.log('Seed completed successfully! Admin:', admin.email, 'Organizer:', organizer.email, 'User:', anna.email);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
