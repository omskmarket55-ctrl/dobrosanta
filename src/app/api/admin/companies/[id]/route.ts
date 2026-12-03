import { technicalErrorResponse } from '@/lib/technical-errors';
import { allowedProviders } from '@/lib/corporate-options';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';
import { corporateExpiry } from '@/lib/corporate-access';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('organization'), reason: z.string().trim().min(3, 'Укажите причину изменения (минимум 3 символа)').max(500),
    name: z.string().trim().min(2).max(160), inn: z.string().regex(/^(\d{10}|\d{12})$/),
    kpp: z.string().regex(/^(\d{9})?$/), legalAddress: z.string().trim().min(5).max(300),
    docsEmail: z.string().email(), contactName: z.string().trim().min(2).max(120), contactPhone: z.string().max(40),
  }),
  z.object({ action: z.literal('game'), reason: z.string().trim().min(3, 'Укажите причину изменения (минимум 3 символа)').max(500), gameId: z.string().uuid(),
    title: z.string().trim().min(3).max(160), welcomeText: z.string().max(1000),
    deliveryMode: z.enum(['PICKUP_POINT', 'CORPORATE_OFFLINE', 'HYBRID']),
    allowedEmailDomain: z.string().trim().max(120).regex(/^$|^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/),
    registrationEndsAt: z.string().datetime(), drawScheduledAt: z.string().datetime(),
  }),
  z.object({ action: z.literal('grant_tariff'), reason: z.string().trim().min(3, 'Укажите причину изменения (минимум 3 символа)').max(500),
    gameId: z.string().uuid(), planCode: z.enum(['TEAM', 'BUSINESS', 'UNLIMITED']), expiresAt: z.string().datetime(),
  }),
]);

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const staff = await requireRole(['SUPERADMIN']);
    const { id } = await context.params;
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Проверьте поля' }, { status: 422 });
    const p = parsed.data;
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${id} FOR UPDATE`;
      const org = await tx.organization.findUnique({ where: { id } });
      if (!org) throw new AuthError('Компания не найдена', 404);
      if (p.action === 'organization') {
        const reason = p.reason;
        const fields = { name: p.name, inn: p.inn, kpp: p.kpp, legalAddress: p.legalAddress, docsEmail: p.docsEmail, contactName: p.contactName, contactPhone: p.contactPhone };
        await tx.organization.update({ where: { id }, data: fields });
        await tx.auditLog.create({ data: { actorId: staff.id, action: 'ADMIN_COMPANY_UPDATED', entity: 'Organization', entityId: id,
          metadata: { reason, before: { name: org.name, inn: org.inn, kpp: org.kpp, legalAddress: org.legalAddress, docsEmail: org.docsEmail, contactName: org.contactName, contactPhone: org.contactPhone }, after: fields } } });
        return;
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${p.gameId}))`;
      await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${p.gameId} FOR UPDATE`;
      const game = await tx.game.findFirst({ where: { id: p.gameId, organizationId: id, type: 'CORPORATE' } });
      if (!game) throw new AuthError('Игра компании не найдена', 404);
      if (p.action === 'grant_tariff') {
        const expiresAt = new Date(p.expiresAt);
        const currentExpiry = await corporateExpiry(game);
        if (expiresAt <= new Date() || (currentExpiry && expiresAt < currentExpiry)) throw new AuthError('Новый срок должен быть в будущем и не раньше действующего срока', 422);
        if (game.status === 'CANCELLED' || game.status === 'COMPLETED') throw new AuthError('Завершённую или отменённую игру нельзя активировать. Создайте новую игру.', 409);
        const plan = await tx.plan.findUnique({ where: { code: p.planCode } });
        if (!plan?.isActive) throw new AuthError('Тариф недоступен', 422);
        const count = await tx.gameMembership.count({ where: { gameId: game.id, status: 'ACTIVE' } });
        if (plan.maxParticipants !== null && count > plan.maxParticipants) throw new AuthError('Участников больше лимита выбранного тарифа', 409);
        const after = { tariffExpiresAt: expiresAt, planCodeSnapshot: plan.code, maxParticipants: plan.maxParticipants,
          status: game.status === 'AWAITING_PAYMENT' || game.status === 'DRAFT' ? 'OPEN' as const : game.status };
        await tx.game.update({ where: { id: game.id }, data: after });
        await tx.auditLog.create({ data: { actorId: staff.id, action: 'ADMIN_TARIFF_GRANTED', entity: 'Game', entityId: game.id,
          metadata: { organizationId: id, reason: p.reason, withoutPayment: true, before: { expiresAt: currentExpiry?.toISOString() ?? null, planCode: game.planCodeSnapshot, status: game.status }, after: { ...after, tariffExpiresAt: expiresAt.toISOString() } } } });
      } else {
        if (['DRAWN', 'COMPLETED', 'CANCELLED'].includes(game.status)) throw new AuthError('Настройки игры зафиксированы после жеребьёвки или закрытия', 409);
        if (new Date(p.drawScheduledAt) < new Date(p.registrationEndsAt)) throw new AuthError('Жеребьёвка не может быть раньше окончания регистрации', 422);
        const providers = game.deliveryMode === p.deliveryMode ? allowedProviders(game) : allowedProviders({ ...game, deliveryMode: p.deliveryMode, allowedProviders: [] });
        if (await tx.wish.count({ where: { gameId: game.id, status: { in: ['ACTIVE', 'LOCKED'] }, pickupPoint: { is: { provider: { notIn: providers as ('OZON' | 'YANDEX_MARKET' | 'WILDBERRIES' | 'CORPORATE_OFFLINE')[] } } } } })) throw new AuthError('Есть заявки с отключаемым способом выдачи. Сначала измените или удалите эти заявки.', 409);
        const after = { allowedProviders: providers as ('OZON' | 'YANDEX_MARKET' | 'WILDBERRIES' | 'CORPORATE_OFFLINE')[], title: p.title, welcomeText: p.welcomeText, deliveryMode: p.deliveryMode, allowedEmailDomain: p.allowedEmailDomain || null,
          registrationEndsAt: new Date(p.registrationEndsAt), drawScheduledAt: new Date(p.drawScheduledAt), inviteExpiresAt: new Date(p.registrationEndsAt) };
        await tx.game.update({ where: { id: game.id }, data: after });
        await tx.auditLog.create({ data: { actorId: staff.id, action: 'ADMIN_COMPANY_GAME_UPDATED', entity: 'Game', entityId: game.id,
          metadata: { organizationId: id, reason: p.reason, before: { title: game.title, welcomeText: game.welcomeText, deliveryMode: game.deliveryMode, allowedEmailDomain: game.allowedEmailDomain, registrationEndsAt: game.registrationEndsAt.toISOString(), drawScheduledAt: game.drawScheduledAt.toISOString() }, after: { ...after, registrationEndsAt: p.registrationEndsAt, drawScheduledAt: p.drawScheduledAt, inviteExpiresAt: p.registrationEndsAt } } } });
      }
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });

    return technicalErrorResponse(error, '/api/admin/companies/[id]', 'Не удалось сохранить компанию', 'PATCH');
  }
}
