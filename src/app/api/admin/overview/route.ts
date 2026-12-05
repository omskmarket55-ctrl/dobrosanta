import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';
import { previewGameDraw } from '@/lib/draw';
import { getAcquiringConfig, liveLedgerOrders } from '@/lib/acquiring-settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const staff = await requireRole(['MODERATOR', 'FINANCE', 'SUPERADMIN']);
    const ledger = liveLedgerOrders(await getAcquiringConfig());

    const [
      usersCount,
      games,
      pendingEvidences,
      openTickets,
      corporateRevenue,
      charityConfirmed,
      awaitingTransfers,
      auditLogs,
    ] = await Promise.all([
      prisma.user.count({ where: { isTestAccount: false } }),
      prisma.game.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          organization: { select: { name: true } },
          _count: { select: { memberships: true, wishes: true, pairs: true } },
          drawRuns: { orderBy: { startedAt: 'desc' }, take: 1 },
        },
      }),
      prisma.evidence.findMany({
        where: { verification: 'PENDING' },
        include: {
          assignment: {
            include: {
              pair: { select: { id: true, status: true } },
              wish: { select: { title: true, budgetTier: { select: { title: true } } } },
              giftOrder: { select: { provider: true, maskedOrderRef: true, storageUntil: true } },
              giver: { select: { firstName: true, lastName: true, email: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
        take: 40,
      }),
      prisma.ticket.findMany({
        where: { status: { in: ['OPEN', 'IN_REVIEW'] } },
        include: {
          author: { select: { firstName: true, lastName: true, email: true } },
          pair: { select: { id: true, status: true } },
        },
        orderBy: { createdAt: 'asc' },
        take: 40,
      }),
      prisma.order.aggregate({
        where: { type: { in: ['CORPORATE_PLAN', 'CORPORATE_UPGRADE'] }, status: 'PAID', ...ledger },
        _sum: { amountKopecks: true },
        _count: { id: true },
      }),
      prisma.donation.aggregate({
        where: { status: 'CONFIRMED', order: ledger },
        _sum: { amountKopecks: true },
        _count: { id: true },
      }),
      prisma.order.findMany({
        where: { status: 'AWAITING_TRANSFER' },
        include: { organization: true, invoices: true, game: { select: { id: true, title: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: { actor: { select: { email: true, login: true, role: true } } },
      }),
    ]);

    const publicGame = games.find((g) => g.type === 'PUBLIC');
    const publicDrawPreview = publicGame ? await previewGameDraw(publicGame.id) : null;

    return NextResponse.json({
      access: { canViewTechnicalErrors: staff.role === 'SUPERADMIN', canViewParticipants: ['SUPERADMIN', 'MODERATOR'].includes(staff.role) },
      metrics: {
        usersCount,
        gamesCount: games.length,
        pendingEvidencesCount: pendingEvidences.length,
        openTicketsCount: openTickets.length,
        // Strictly separated accounting!
        corporateRevenueKopecks: corporateRevenue._sum.amountKopecks ?? 0,
        corporatePaidOrders: corporateRevenue._count.id,
        charityCollectedKopecks: charityConfirmed._sum.amountKopecks ?? 0,
        charityDonationsCount: charityConfirmed._count.id,
      },
      publicDrawPreview,
      games,
      pendingEvidences,
      openTickets,
      awaitingTransfers,
      auditLogs,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/admin/overview', 'Ошибка загрузки админ-панели', 'GET');
  }
}
