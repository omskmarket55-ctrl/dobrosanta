import { technicalErrorResponse } from '@/lib/technical-errors';
import { assertOrgGameAccess } from '@/lib/org-game-access';
import { corporateExpiry, requireCorporateTerm } from '@/lib/corporate-access';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, isAdminRole, requireUser } from '@/lib/auth';
import { hashPassword, generateSecureToken, sha256 } from '@/lib/crypto';
import { executeGameDraw, previewGameDraw } from '@/lib/draw';
import { getAcquiringConfig } from '@/lib/acquiring-settings';

export const dynamic = 'force-dynamic';

async function loadAuthorizedOrgGame(gameId: string, userId: string, role: string) {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: {
      organization: true,
      memberships: {
        where: { status: { not: 'REMOVED' } },
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true, login: true, corporateOnly: true, corporateOrganizationId: true, role: true },
          },
          wish: {
            select: {
              id: true,
              status: true,
              budgetTier: { select: { slug: true, title: true } },
            },
          },
        },
        orderBy: { joinedAt: 'asc' },
      },
      orders: {
        orderBy: { createdAt: 'desc' },
        include: { invoices: true, acts: true, payments: true },
      },
    },
  });

  assertOrgGameAccess(game, userId, role);
  if (!game) throw new AuthError('Игра не найдена', 404);

  return game;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: gameId } = await context.params;
    const game = await loadAuthorizedOrgGame(gameId, user.id, user.role);

    const expiry = await corporateExpiry(game);
    // Stage progress stats WITHOUT exposing pickup codes, addresses, or pairings!
    const assignments = await prisma.assignment.findMany({
      where: { gameId: game.id, status: { not: 'CANCELLED' } },
      select: { giverId: true, status: true },
    });
    const assignmentStatusByUser = new Map(assignments.map((a) => [a.giverId, a.status]));

    const participants = game.memberships.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      name: `${m.user.firstName} ${m.user.lastName}`,
      email: m.user.email,
      login: m.user.login,
      canResetPassword: m.user.corporateOnly && m.user.corporateOrganizationId === game.organizationId && m.user.role === 'USER' && !m.isOrganizer,
      wishId: m.wish?.id ?? null,
      isOrganizer: m.isOrganizer,
      joinedAt: m.joinedAt,
      wishStatus: m.wish?.status ?? 'NO_WISH',
      budgetTier: m.wish?.budgetTier?.title ?? null,
      exchangeStatus: assignmentStatusByUser.get(m.user.id) ?? null,
    }));

    const drawPreview = await previewGameDraw(game.id);

    return NextResponse.json({
      cardPaymentsAvailable: await getAcquiringConfig().then(c => c.enabled && c.corporateEnabled),
      access: { isAdmin: isAdminRole(user.role), canEdit: (!isAdminRole(user.role) && (!expiry || expiry > new Date())) || (user.role === 'SUPERADMIN' && req.nextUrl.searchParams.get('adminMode') === 'edit') },
      game: {
        id: game.id,
        title: game.title,
        welcomeText: game.welcomeText,
        status: game.status,
        deliveryMode: game.deliveryMode,
        allowedProviders: game.allowedProviders,
        allowedTierSlugs: game.allowedTierSlugs,
        officeAddress: game.officeAddress,
        planCodeSnapshot: game.planCodeSnapshot,
        maxParticipants: game.maxParticipants,
        inviteTokenPreview: game.inviteTokenPreview,
        inviteExpiresAt: game.inviteExpiresAt,
        allowedEmailDomain: game.allowedEmailDomain,
        registrationEndsAt: game.registrationEndsAt,
        drawScheduledAt: game.drawScheduledAt,
        organization: game.organization,
        tariffExpiresAt: expiry,
      },
      budgetTiers: await prisma.budgetTier.findMany({ where: { seasonId: game.seasonId, isActive: true }, orderBy: { sortOrder: 'asc' } }),
      participants,
      orders: game.orders,
      drawPreview,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/org/games/[id]', 'Ошибка загрузки кабинета организатора', 'GET');
  }
}

const patchOrgSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('configure_game'), title: z.string().trim().min(3).max(160), welcomeText: z.string().max(1000),
    allowedTierSlugs: z.array(z.string()).min(1).max(3), allowedProviders: z.array(z.enum(['OZON', 'YANDEX_MARKET', 'WILDBERRIES', 'CORPORATE_OFFLINE'])).min(1).max(4),
    officeAddress: z.string().trim().max(300), registrationEndsAt: z.string().datetime(), drawScheduledAt: z.string().datetime(),
  }),
  z.object({ action: z.literal('delete_wish'), wishId: z.string().uuid() }),
  z.object({ action: z.literal('reset_password'), membershipId: z.string().uuid() }),
  z.object({
    action: z.literal('update_settings'),
    title: z.string().trim().min(3).max(160),
    welcomeText: z.string().trim().max(1000).optional(),
    allowedEmailDomain: z.string().trim().max(120).optional().nullable(),
  }),
  z.object({ action: z.literal('rotate_invite') }),
  z.object({
    action: z.literal('remove_member'),
    membershipId: z.string().uuid(),
  }),
  z.object({ action: z.literal('run_draw') }),
  z.object({ action: z.literal('repeat_draw'), previousDrawRunId: z.string().uuid(), confirmed: z.literal(true) }),
]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: gameId } = await context.params;
    const game = await loadAuthorizedOrgGame(gameId, user.id, user.role);
    if (isAdminRole(user.role)) {
      if (user.role !== 'SUPERADMIN' || req.nextUrl.searchParams.get('adminMode') !== 'edit') throw new AuthError('Кабинет открыт только для просмотра', 403);
    } else {
      await requireCorporateTerm(game);
    }

    const body = await req.json();
    const parsed = patchOrgSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Некорректные параметры' }, { status: 422 });
    }

    const payload = parsed.data;
    if (isAdminRole(user.role)) {
      await prisma.auditLog.create({ data: { actorId: user.id, action: 'ADMIN_COMPANY_ACTION', entity: 'Game', entityId: game.id, metadata: { action: payload.action } } });
    }

    if (payload.action === 'reset_password') {
      const member = game.memberships.find(m => m.id === payload.membershipId);
      if (!member || member.isOrganizer || !member.user.corporateOnly || member.user.corporateOrganizationId !== game.organizationId || member.user.role !== 'USER') throw new AuthError('Можно сбросить пароль только корпоративного сотрудника этой компании', 403);
      const password = generateSecureToken(12);
      await prisma.$transaction(async tx => {
        await tx.user.update({ where: { id: member.userId }, data: { passwordHash: hashPassword(password) } });
        await tx.session.deleteMany({ where: { userId: member.userId } });
        await tx.auditLog.create({ data: { actorId: user.id, action: 'CORPORATE_PASSWORD_RESET', entity: 'User', entityId: member.userId, metadata: { gameId, organizationId: game.organizationId } } });
      });
      return NextResponse.json({ login: member.user.login, password });
    }

    if (payload.action === 'configure_game' || payload.action === 'delete_wish') {
      const updated = await prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${gameId}))`;
        await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;
        const current = await tx.game.findUniqueOrThrow({ where: { id: gameId } });
        if (['DRAWN', 'COMPLETED', 'CANCELLED'].includes(current.status) || await tx.drawRun.count({ where: { gameId, status: 'COMPLETED' } })) throw new AuthError('Изменения доступны только до жеребьёвки', 409);
        if (payload.action === 'delete_wish') {
          const wish = await tx.wish.findFirst({ where: { id: payload.wishId, gameId } });
          if (!wish) throw new AuthError('Заявка не найдена в этой игре', 404);
          if (await tx.assignment.count({ where: { wishId: wish.id } })) throw new AuthError('Заявка уже участвует в обмене', 409);
          await tx.wish.delete({ where: { id: wish.id } });
          await tx.auditLog.create({ data: { actorId: user.id, action: 'CORPORATE_WISH_DELETED', entity: 'Wish', entityId: wish.id, metadata: { gameId, userId: wish.userId, title: wish.title } } });
          return { deleted: true };
        }
        if (new Date(payload.drawScheduledAt) < new Date(payload.registrationEndsAt)) throw new AuthError('Жеребьёвка должна быть не раньше закрытия заявок', 422);
        const tiers = await tx.budgetTier.findMany({ where: { seasonId: current.seasonId, isActive: true, slug: { in: payload.allowedTierSlugs } } });
        if (tiers.length !== new Set(payload.allowedTierSlugs).size) throw new AuthError('Недоступный диапазон стоимости', 422);
        const providers = [...new Set(payload.allowedProviders)];
        const incompatible = await tx.wish.count({ where: { gameId, status: { in: ['ACTIVE', 'LOCKED'] }, OR: [ { budgetTier: { slug: { notIn: payload.allowedTierSlugs } } }, { pickupPoint: { is: { provider: { notIn: providers } } } } ] } });
        if (incompatible) throw new AuthError('Есть заявки с исключаемым бюджетом или способом выдачи. Сначала исправьте или удалите эти заявки.', 409);
        const deliveryMode = providers.length === 1 && providers[0] === 'CORPORATE_OFFLINE' ? 'CORPORATE_OFFLINE' : providers.includes('CORPORATE_OFFLINE') ? 'HYBRID' : 'PICKUP_POINT';
        const result = await tx.game.update({ where: { id: gameId }, data: {
          title: payload.title, welcomeText: payload.welcomeText, allowedTierSlugs: [...new Set(payload.allowedTierSlugs)], allowedProviders: providers, officeAddress: payload.officeAddress || null,
          deliveryMode, registrationEndsAt: new Date(payload.registrationEndsAt), drawScheduledAt: new Date(payload.drawScheduledAt), inviteExpiresAt: new Date(payload.registrationEndsAt),
          status: current.status === 'LOCKED' && new Date(payload.registrationEndsAt) > new Date() ? 'OPEN' : current.status,
        } });
        await tx.auditLog.create({ data: { actorId: user.id, action: 'CORPORATE_SETTINGS_UPDATED', entity: 'Game', entityId: gameId, metadata: { before: { allowedTierSlugs: current.allowedTierSlugs, allowedProviders: current.allowedProviders, deliveryMode: current.deliveryMode, registrationEndsAt: current.registrationEndsAt.toISOString(), drawScheduledAt: current.drawScheduledAt.toISOString() }, after: payload } } });
        return result;
      });
      return NextResponse.json({ game: updated });
    }

    if (payload.action === 'rotate_invite') {
      const newToken = generateSecureToken(20);
      await prisma.game.update({
        where: { id: game.id },
        data: {
          inviteTokenHash: sha256(newToken),
          inviteTokenPreview: newToken,
        },
      });
      return NextResponse.json({ inviteTokenPreview: newToken });
    }

    if (payload.action === 'update_settings') {
      if (game.status === 'DRAWN' || game.status === 'COMPLETED') {
        return NextResponse.json(
          { error: 'Настройки игры зафиксированы после жеребьёвки' },
          { status: 409 },
        );
      }
      const updated = await prisma.game.update({
        where: { id: game.id },
        data: {
          title: payload.title,
          welcomeText: payload.welcomeText ?? null,
          allowedEmailDomain: payload.allowedEmailDomain || null,
        },
      });
      return NextResponse.json({ game: updated });
    }

    if (payload.action === 'remove_member') {
      if (game.status !== 'OPEN') {
        return NextResponse.json(
          { error: 'Исключить участника можно только до начала жеребьёвки' },
          { status: 409 },
        );
      }
      await prisma.gameMembership.updateMany({
        where: { id: payload.membershipId, gameId: game.id, isOrganizer: false },
        data: { status: 'REMOVED' },
      });
      return NextResponse.json({ removed: true });
    }

    if (payload.action === 'repeat_draw') {
      return NextResponse.json(await executeGameDraw(game.id, user.id, { previousDrawRunId: payload.previousDrawRunId }), { headers: { 'Cache-Control': 'private, no-store' } });
    }

    if (payload.action === 'run_draw') {
      if (game.status !== 'OPEN') {
        return NextResponse.json(
          { error: 'Жеребьёвка возможна только для оплаченной открытой игры' },
          { status: 409 },
        );
      }
      const result = await executeGameDraw(game.id, user.id);
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: 'Неизвестное действие' }, { status: 400 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/org/games/[id]', 'Не удалось обновить корпоративную игру', 'PATCH');
  }
}
