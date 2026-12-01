import { PrismaClient } from '@prisma/client';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hashPassword, generateSecureToken, sha256 } from '../src/lib/crypto';
const prisma = new PrismaClient();
const file = process.env.DEMO_ACCESS_FILE;
if (!file) throw new Error('Укажите DEMO_ACCESS_FILE вне Git-репозитория');
async function main() {
  let accessLoaded = false;
  let access: { organizer: { login: string; password: string }; employees: Array<{ login: string; password: string }>; cabinet?: string; invite?: string };
  try { access = JSON.parse(await readFile(file!, 'utf8')); accessLoaded = true; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    access = { organizer: { login: 'demo_company_2026', password: generateSecureToken(12) }, employees: [1, 2, 3, 4].map(n => ({ login: `demo_employee_${n}_2026`, password: generateSecureToken(12) })) };
  }
  const season = await prisma.season.findFirst({ orderBy: { createdAt: 'desc' } });
  if (!season) throw new Error('Сначала подготовьте сезон и тарифы приложения');
  const tier = await prisma.budgetTier.findFirst({ where: { seasonId: season.id, slug: '500-to-1000' } });
  if (!tier) throw new Error('Не найден бюджет 500–1000 рублей');
  const result = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('corporate-demo-2026'))`;
    const existingOwner = await tx.user.findUnique({ where: { login: access.organizer.login } });
    if (existingOwner && !accessLoaded) throw new Error('Демоаккаунт уже существует, но файл доступа не найден. Не создавайте новые пароли поверх существующих; используйте сохранённый файл или восстановление через администратора.');
    if (existingOwner && (!existingOwner.isTestAccount || existingOwner.role !== 'ORGANIZER')) throw new Error('Логин занят обычным аккаунтом; данные не изменены');
    const owner = await tx.user.upsert({ where: { login: access.organizer.login }, update: {}, create: {
      login: access.organizer.login, passwordHash: hashPassword(access.organizer.password), firstName: 'Тестовый', lastName: 'Организатор', role: 'ORGANIZER', isTestAccount: true, isAdultConfirmed: true,
    } });
    let org = await tx.organization.findFirst({ where: { ownerId: owner.id, name: 'Тестовая компания — ДоброСанта' } });
    if (!org) org = await tx.organization.create({ data: { ownerId: owner.id, name: 'Тестовая компания — ДоброСанта', inn: '0000000000', legalAddress: 'Демонстрационные реквизиты. Не для оплаты.', docsEmail: 'demo@example.invalid', contactName: 'Тестовый организатор' } });
    let game = await tx.game.findFirst({ where: { organizationId: org.id, title: 'Тестовый корпоративный обмен — 4 участника' } });
    const creatingGame = !game;
    if (!game) {
      const token = generateSecureToken(20);
      game = await tx.game.create({ data: {
        id: randomUUID(), seasonId: season.id, organizationId: org.id, type: 'CORPORATE', status: 'OPEN', title: 'Тестовый корпоративный обмен — 4 участника', welcomeText: 'Демонстрационная игра для проверки сервиса. Здесь только тестовые участники.',
        deliveryMode: 'HYBRID', allowedProviders: ['CORPORATE_OFFLINE', 'OZON', 'YANDEX_MARKET', 'WILDBERRIES'], allowedTierSlugs: [tier.slug], officeAddress: 'Тестовый офис, переговорная',
        maxParticipants: 30, planCodeSnapshot: 'TEAM', tariffExpiresAt: new Date(Date.now() + 30 * 86400000), registrationEndsAt: new Date(Date.now() + 7 * 86400000), drawScheduledAt: new Date(Date.now() + 8 * 86400000),
        inviteTokenHash: sha256(token), inviteTokenPreview: token, inviteExpiresAt: new Date(Date.now() + 7 * 86400000),
      } });
      await tx.auditLog.create({ data: { action: 'DEMO_COMPANY_CREATED', entity: 'Game', entityId: game.id, metadata: { withoutPayment: true, syntheticParticipants: 4 } } });
    }
    await tx.gameMembership.upsert({ where: { gameId_userId: { gameId: game.id, userId: owner.id } }, update: {}, create: { gameId: game.id, userId: owner.id, isOrganizer: true } });
    const names = ['Анна', 'Борис', 'Вера', 'Дмитрий'];
    for (let i = 0; i < access.employees.length; i++) {
      const a = access.employees[i];
      const existing = await tx.user.findUnique({ where: { login: a.login } });
      if (existing && (!existing.isTestAccount || existing.corporateOrganizationId !== org.id)) throw new Error('Тестовый логин занят другим аккаунтом; данные не изменены');
      const employee = await tx.user.upsert({ where: { login: a.login }, update: {}, create: { login: a.login, passwordHash: hashPassword(a.password), firstName: names[i], lastName: `Тестовый ${i + 1}`, corporateOnly: true, corporateOrganizationId: org.id, isAdultConfirmed: true, isTestAccount: true } });
      const membership = await tx.gameMembership.upsert({ where: { gameId_userId: { gameId: game.id, userId: employee.id } }, update: {}, create: { gameId: game.id, userId: employee.id } });
      const wish = await tx.wish.findUnique({ where: { gameId_userId: { gameId: game.id, userId: employee.id } } });
      if (!wish && creatingGame) await tx.wish.create({ data: {
        gameId: game.id, membershipId: membership.id, userId: employee.id, budgetTierId: tier.id, title: ['Книга для зимних вечеров', 'Термокружка для прогулок', 'Чайный набор', 'Настольная игра'][i], description: 'Тестовая заявка для просмотра интерфейса и проверки корпоративной жеребьёвки.', status: 'ACTIVE', productLinks: [],
        pickupPoint: { create: { provider: 'CORPORATE_OFFLINE', city: 'Офис', region: 'Компания', address: 'Тестовый офис, переговорная', confirmed: true } },
      } });
    }
    return game;
  }, { timeout: 30000 });
  const base = process.env.APP_URL ?? 'http://localhost:3000';
  access.cabinet = `${base}/org/${result.id}`; access.invite = `${base}/join/${result.inviteTokenPreview}`;
  await mkdir(dirname(file!), { recursive: true, mode: 0o700 });
  await writeFile(file!, JSON.stringify(access, null, 2) + '\n', { mode: 0o600 });
  console.log(`Тестовая компания подготовлена: 4 сотрудника с заявками и отдельный организатор. Доступ сохранён в ${file}. Пароли существующих аккаунтов не изменены.`);
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
