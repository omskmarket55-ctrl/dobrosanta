import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';
import { paidTariffExpiry } from '@/lib/corporate-access';

export async function GET() {
  try {
    const staff = await requireRole(['MODERATOR', 'FINANCE', 'SUPERADMIN']);
    const companies = await prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        owner: { select: { id: true, email: true, login: true, firstName: true, lastName: true } },
        games: { orderBy: { createdAt: 'desc' }, include: {
          _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
          orders: { where: { type: 'CORPORATE_PLAN', status: 'PAID', paidAt: { not: null } }, orderBy: { paidAt: 'desc' }, take: 1, select: { paidAt: true } },
        } },
      },
    });
    return NextResponse.json({ canEdit: staff.role === 'SUPERADMIN', companies: companies.map(org => ({
      ...org, games: org.games.map(({ orders, ...game }) => ({
        ...game, tariffExpiresAt: game.tariffExpiresAt ?? (orders[0]?.paidAt ? paidTariffExpiry(orders[0].paidAt) : null),
      })),
    })) });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });

    return technicalErrorResponse(error, '/api/admin/companies', 'Не удалось загрузить компании', 'GET');
  }
}
