import { corporateExpiry, requireCorporateTerm } from '@/lib/corporate-access';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, isAdminRole, requireUser } from '@/lib/auth';
import { generateSecureToken, sha256 } from '@/lib/crypto';
import { executeGameDraw, previewGameDraw } from '@/lib/draw';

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
            select: { id: true, firstName: true, lastName: true, email: true },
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

  if (!game || game.type !== 'CORPORATE') {
    throw new AuthError('Корпоративная игра не найдена', 404);
  }

  // Strict tenant isolation (T07): only org owner or admin
  if (game.organization?.ownerId !== userId && !isAdminRole(role as never)) {
    throw new AuthError('Нет доступа к кабинету этой корпоративной игры', 403);
  }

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
      where: { gameId: game.id },
      select: { giverId: true, status: true },
    });
    const assignmentStatusByUser = new Map(assignments.map((a) => [a.giverId, a.status]));

    const participants = game.memberships.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      name: `${m.user.firstName} ${m.user.lastName}`,
      email: m.user.email,
      isOrganizer: m.isOrganizer,
      joinedAt: m.joinedAt,
      wishStatus: m.wish?.status ?? 'NO_WISH',
      budgetTier: m.wish?.budgetTier?.title ?? null,
      exchangeStatus: assignmentStatusByUser.get(m.user.id) ?? null,
    }));

    const drawPreview = await previewGameDraw(game.id);

    return NextResponse.json({
      access: { isAdmin: isAdminRole(user.role), canEdit: (!isAdminRole(user.role) && (!expiry || expiry > new Date())) || (user.role === 'SUPERADMIN' && req.nextUrl.searchParams.get('adminMode') === 'edit') },
      game: {
        id: game.id,
        title: game.title,
        welcomeText: game.welcomeText,
        status: game.status,
        deliveryMode: game.deliveryMode,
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
      participants,
      orders: game.orders,
      drawPreview,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Get org game error:', error);
    return NextResponse.json({ error: 'Ошибка загрузки кабинета организатора' }, { status: 500 });
  }
}

const patchOrgSchema = z.discriminatedUnion('action', [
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
    console.error('Patch org game error:', error);
    return NextResponse.json({ error: 'Не удалось обновить корпоративную игру' }, { status: 500 });
  }
}
