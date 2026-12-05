import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAcquiringConfig, charityPaymentsAvailable, liveLedgerOrders } from '@/lib/acquiring-settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const acquiring = await getAcquiringConfig();
    const season = await prisma.season.findFirst({
      orderBy: { createdAt: 'desc' },
      include: {
        budgetTiers: {
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!season) {
      return NextResponse.json({ error: 'Активный сезон не найден' }, { status: 404 });
    }

    const publicGame = await prisma.game.findFirst({
      where: { seasonId: season.id, type: 'PUBLIC' },
    });

    const isAfterClose = publicGame
      ? publicGame.status === 'LOCKED' ||
        publicGame.status === 'DRAWN' ||
        publicGame.status === 'COMPLETED'
      : false;

    // Count eligible wishes strictly per Section 04:
    // Exclude drafts, cancelled, test accounts, and corporate games.
    const tierCounts = await Promise.all(
      season.budgetTiers.map(async (tier) => {
        if (!publicGame) {
          return {
            id: tier.id,
            slug: tier.slug,
            title: tier.title,
            description: tier.description,
            minKopecks: tier.minKopecks,
            maxKopecks: tier.maxKopecks,
            activeWishes: 0,
          };
        }

        const count = await prisma.wish.count({
          where: {
            gameId: publicGame.id,
            budgetTierId: tier.id,
            status: isAfterClose
              ? { in: ['LOCKED', 'MATCHED', 'WAITLISTED', 'COMPLETED'] }
              : 'ACTIVE',
            user: {
              status: 'ACTIVE',
              isTestAccount: false,
              emailVerifiedAt: { not: null },
              phoneVerifiedAt: { not: null },
            },
            pickupPoint: {
              is: { confirmed: true },
            },
          },
        });

        return {
          id: tier.id,
          slug: tier.slug,
          title: tier.title,
          description: tier.description,
          minKopecks: tier.minKopecks,
          maxKopecks: tier.maxKopecks,
          activeWishes: count,
        };
      }),
    );

    // Exchange progress metrics (post-draw)
    let exchangeStats = {
      matchedPairs: 0,
      shippedCount: 0,
      readyCount: 0,
      completedCount: 0,
    };

    if (publicGame) {
      const [matchedPairs, shippedCount, readyCount, completedCount] = await Promise.all([
        prisma.pair.count({ where: { gameId: publicGame.id, status: { not: 'CANCELLED' } } }),
        prisma.assignment.count({
          where: {
            gameId: publicGame.id,
            status: { in: ['SHIPPED', 'ARRIVED', 'READY_VERIFIED', 'RELEASED', 'RECEIVED', 'COMPLETED'] },
          },
        }),
        prisma.assignment.count({
          where: {
            gameId: publicGame.id,
            status: { in: ['RELEASED', 'RECEIVED', 'COMPLETED'] },
          },
        }),
        prisma.assignment.count({
          where: {
            gameId: publicGame.id,
            status: { in: ['RECEIVED', 'COMPLETED'] },
          },
        }),
      ]);
      exchangeStats = { matchedPairs, shippedCount, readyCount, completedCount };
    }

    // Charity transparent summary (completely separated from corporate revenue)
    const [confirmedDonations, refundedDonations, confirmedAllocations] = await Promise.all([
      prisma.donation.aggregate({
        where: { status: { in: ['CONFIRMED', 'REFUNDED'] }, order: liveLedgerOrders(acquiring) },
        _sum: { amountKopecks: true, feeKopecks: true },
        _count: { id: true },
      }),
      prisma.donation.aggregate({
        where: { status: 'REFUNDED', order: liveLedgerOrders(acquiring) },
        _sum: { amountKopecks: true },
      }),
      prisma.allocation.aggregate({
        where: { status: 'CONFIRMED' },
        _sum: { amountKopecks: true },
        _count: { id: true },
      }),
    ]);

    const collectedKopecks = confirmedDonations._sum.amountKopecks ?? 0;
    const refundedKopecks = refundedDonations._sum.amountKopecks ?? 0;
    const transferredKopecks = confirmedAllocations._sum.amountKopecks ?? 0;

    return NextResponse.json({
      serverTime: new Date().toISOString(),
      season: {
        code: season.code,
        title: season.title,
        status: season.status,
        registrationEndsAt: season.registrationEndsAt.toISOString(),
        drawScheduledAt: season.drawScheduledAt.toISOString(),
        acceptHoursLimit: season.acceptHoursLimit,
        shipHoursLimit: season.shipHoursLimit,
        seasonEndsAt: season.seasonEndsAt.toISOString(),
      },
      publicGame: publicGame
        ? {
            id: publicGame.id,
            status: publicGame.status,
            isAfterClose,
          }
        : null,
      tiers: tierCounts,
      totalActiveWishes: tierCounts.reduce((sum, t) => sum + t.activeWishes, 0),
      exchangeStats,
      charity: {
        paymentsEnabled: charityPaymentsAvailable(acquiring),
        collectedKopecks,
        refundedKopecks,
        transferredKopecks,
        balanceKopecks: Math.max(0, collectedKopecks - refundedKopecks - transferredKopecks),
        donationsCount: confirmedDonations._count.id,
        allocationsCount: confirmedAllocations._count.id,
      },
    });
  } catch (error) {

    return technicalErrorResponse(error, '/api/public/stats', 'Не удалось загрузить статистику', 'GET');
  }
}
