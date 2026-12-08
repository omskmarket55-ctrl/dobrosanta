import { loadPickupSummaries } from '@/lib/pickup-metadata';
import { technicalErrorResponse } from '@/lib/technical-errors';
import { allowedProviders } from '@/lib/corporate-options';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { corporatePartnerName, corporatePartnerSelect } from '@/lib/corporate-exchange';
import { pickupAccess, corporateReceiptAvailable } from '@/lib/pickup-access';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };

/**
 * Returns the authenticated user's dashboard state for a specific game.
 * Strictly respects privacy & release rules:
 * - Corporate members see their recipient's name; the giver's identity stays hidden.
 * - Public exchange retains anonymity and never selects partner names.
 * - Never includes PickupSecret ciphertext or code in this payload;
 *   recipients use the guarded pickup endpoint (corporate access has no mutual-release wait).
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
      return NextResponse.json({ error: 'Игра не найдена' }, { status: 404, headers });
    }

    const membership = await prisma.gameMembership.findUnique({
      where: { gameId_userId: { gameId: game.id, userId: user.id } },
    });

    // Tenant isolation for corporate games (T07)
    if (game.type === 'CORPORATE' && (!membership || membership.status === 'REMOVED')) {
      return NextResponse.json({ error: 'Нет доступа к этой корпоративной игре' }, { status: 403, headers });
    }

    const myWish = await prisma.wish.findUnique({
      where: { gameId_userId: { gameId: game.id, userId: user.id } },
      include: { budgetTier: true, pickupPoint: true },
    });

    // Assignment where I am the GIVER ("Я дарю")
    const givingAssignment = await prisma.assignment.findFirst({
      where: { gameId: game.id, giverId: user.id, status: { not: 'CANCELLED' } },
      include: {
        ...(game.type === 'CORPORATE' ? { recipient: { select: corporatePartnerSelect } } : {}),
        pair: { select: { id: true, status: true, holdReason: true, releasedAt: true, _count: { select: { tickets: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } } } } } },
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
          select: { id: true, detailsMetadata: true, storageUntil: true, version: true, revokedAt: true },
        },
      },
    });

    // Incoming gift data never selects the giver's identity.
    const receivingAssignment = await prisma.assignment.findFirst({
      where: { gameId: game.id, recipientId: user.id, status: { not: 'CANCELLED' } },
      select: {
        // This is the recipient's own wish; expose its pickup point only for corporate games below.
        wish: { select: { pickupPoint: { select: { provider: true, city: true, region: true, address: true, externalId: true, altAddress: true } } } },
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
        pair: { select: { id: true, status: true, holdReason: true, _count: { select: { tickets: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } } } } } },
        giftOrder: {
          select: {
            ...(game.type === 'CORPORATE' ? { maskedOrderRef: true } : {}),
            provider: true,
            estimatedArrival: true,
            storageUntil: true,
          },
        },
        pickupSecret: {
          select: {
            id: true, detailsMetadata: true,
            version: true,
            storageUntil: true,
            revokedAt: true,
          },
        },
      },
    });

    const summaries = await loadPickupSummaries([givingAssignment?.pickupSecret, receivingAssignment?.pickupSecret].filter((s): s is NonNullable<typeof s> => Boolean(s)));
    const pickupSummary = (secret: { id: string; storageUntil: Date | null; revokedAt: Date | null } | null) => secret ? { ...summaries.get(secret.id), storageUntil: secret.storageUntil?.toISOString() ?? null, revoked: Boolean(secret.revokedAt) } : null;
    const receivingAccess = receivingAssignment ? pickupAccess({ gameType: game.type, gameStatus: game.status, assignmentStatus: receivingAssignment.status, pairStatus: receivingAssignment.pair.status, openTicketsCount: receivingAssignment.pair._count.tickets, secret: receivingAssignment.pickupSecret, now: new Date() }) : null;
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
      giving: givingAssignment ? { ...givingAssignment,
        recipient: corporatePartnerName(game.type, givingAssignment.recipient),
        pair: { id: givingAssignment.pair.id, status: givingAssignment.pair.status, holdReason: givingAssignment.pair.holdReason, releasedAt: givingAssignment.pair.releasedAt, openTicketsCount: givingAssignment.pair._count.tickets },
        pickupSecret: givingAssignment.pickupSecret ? { id: givingAssignment.pickupSecret.id, storageUntil: givingAssignment.pickupSecret.storageUntil, version: givingAssignment.pickupSecret.version, revokedAt: givingAssignment.pickupSecret.revokedAt } : null,
        pickupSummary: pickupSummary(givingAssignment.pickupSecret),
      } : null,
      receiving: receivingAssignment
        ? {
            ...receivingAssignment,
            wish: undefined,
            pickupPoint: game.type === 'CORPORATE' ? receivingAssignment.wish?.pickupPoint ?? null : undefined,
            pair: { id: receivingAssignment.pair.id, status: receivingAssignment.pair.status, holdReason: receivingAssignment.pair.holdReason, openTicketsCount: receivingAssignment.pair._count.tickets },
            pickupSecret: receivingAssignment.pickupSecret ? { storageUntil: receivingAssignment.pickupSecret.storageUntil, revokedAt: receivingAssignment.pickupSecret.revokedAt, version: receivingAssignment.pickupSecret.version } : null,
            pickupSummary: pickupSummary(receivingAssignment.pickupSecret),
            pickupAccessReason: game.type === 'CORPORATE' ? receivingAccess?.reason : undefined,
            canConfirmReceived: game.type === 'CORPORATE' ? corporateReceiptAvailable({ gameStatus: game.status, assignmentStatus: receivingAssignment.status, pairStatus: receivingAssignment.pair.status, openTicketsCount: receivingAssignment.pair._count.tickets }) : receivingAssignment.status === 'RELEASED',
            canViewPickupSecret: Boolean(receivingAccess?.allowed && (game.type === 'CORPORATE' || receivingAssignment.status === 'RELEASED')),
          }
        : null,
    }, { headers });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers });
    }

    return technicalErrorResponse(error, '/api/games/[id]/dashboard', 'Ошибка загрузки кабинета игры', 'GET');
  }
}
