import { allowedProviders } from '@/lib/corporate-options';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Returns the authenticated user's dashboard state for a specific game.
 * Strictly respects privacy & release rules:
 * - Never leaks giver's identity (PII) to recipient.
 * - Never includes PickupSecret ciphertext or code in this payload;
 *   recipient must fetch /api/assignments/:id/pickup only when RELEASED.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: gameId } = await context.params;

    const game = await prisma.game.findUnique({
      where: { id: gameId },
      include: {
        season: {
          include: {
            budgetTiers: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
          },
        },
        organization: { select: { id: true, name: true } },
      },
    });

    if (!game) {
      return NextResponse.json({ error: 'Игра не найдена' }, { status: 404 });
    }

    const membership = await prisma.gameMembership.findUnique({
      where: { gameId_userId: { gameId: game.id, userId: user.id } },
    });

    // Tenant isolation for corporate games (T07)
    if (game.type === 'CORPORATE' && (!membership || membership.status === 'REMOVED')) {
      return NextResponse.json({ error: 'Нет доступа к этой корпоративной игре' }, { status: 403 });
    }

    const myWish = await prisma.wish.findUnique({
      where: { gameId_userId: { gameId: game.id, userId: user.id } },
      include: { budgetTier: true, pickupPoint: true },
    });

    // Assignment where I am the GIVER ("Я дарю")
    const givingAssignment = await prisma.assignment.findFirst({
      where: { gameId: game.id, giverId: user.id, status: { not: 'CANCELLED' } },
      include: {
        pair: { select: { id: true, status: true, holdReason: true, releasedAt: true } },
        wish: {
          include: {
            budgetTier: true,
            pickupPoint: true,
          },
        },
        giftOrder: true,
        evidences: {
          select: { id: true, stage: true, verification: true, description: true, createdAt: true },
        },
        pickupSecret: {
          select: { id: true, storageUntil: true, version: true, revokedAt: true },
        },
      },
    });

    // Assignment where I am the RECIPIENT ("Мне дарят") — zero giver PII & zero secret here!
    const receivingAssignment = await prisma.assignment.findFirst({
      where: { gameId: game.id, recipientId: user.id, status: { not: 'CANCELLED' } },
      select: {
        id: true,
        status: true,
        acceptDeadlineAt: true,
        shipDeadlineAt: true,
        acceptedAt: true,
        shippedAt: true,
        arrivedAt: true,
        verifiedAt: true,
        releasedAt: true,
        receivedAt: true,
        pair: { select: { id: true, status: true, holdReason: true } },
        giftOrder: {
          select: {
            provider: true,
            estimatedArrival: true,
            storageUntil: true,
          },
        },
        pickupSecret: {
          select: {
            storageUntil: true,
            revokedAt: true,
          },
        },
      },
    });

    return NextResponse.json({
      serverTime: new Date().toISOString(),
      game: {
        id: game.id,
        type: game.type,
        status: game.status,
        title: game.title,
        welcomeText: game.welcomeText,
        deliveryMode: game.deliveryMode,
        allowedProviders: allowedProviders(game, process.env.WILDBERRIES_DELEGATION_ENABLED === 'true'),
        officeAddress: game.officeAddress,
        allowedTierSlugs: game.allowedTierSlugs,
        registrationEndsAt: game.registrationEndsAt.toISOString(),
        drawScheduledAt: game.drawScheduledAt.toISOString(),
        acceptHoursLimit: game.acceptHoursLimit,
        shipHoursLimit: game.shipHoursLimit,
        organization: game.organization,
      },
      budgetTiers: game.season.budgetTiers.filter(
        (t) => game.allowedTierSlugs.length === 0 || game.allowedTierSlugs.includes(t.slug),
      ),
      myWish,
      giving: givingAssignment,
      receiving: receivingAssignment
        ? {
            ...receivingAssignment,
            canViewPickupSecret:
              receivingAssignment.status === 'RELEASED' &&
              receivingAssignment.pair.status === 'RELEASED' &&
              Boolean(receivingAssignment.pickupSecret?.storageUntil) &&
              !receivingAssignment.pickupSecret?.revokedAt &&
              new Date(receivingAssignment.pickupSecret!.storageUntil!) > new Date(),
          }
        : null,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Game dashboard error:', error);
    return NextResponse.json({ error: 'Ошибка загрузки кабинета игры' }, { status: 500 });
  }
}
