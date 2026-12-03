import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, getCurrentUser, requireUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null });
  }

  const [memberships, notifications, organizations, donations] = await Promise.all([
    prisma.gameMembership.findMany({
      where: { userId: user.id, status: { not: 'REMOVED' } },
      include: {
        game: {
          include: {
            organization: { select: { id: true, name: true } },
          },
        },
        wish: {
          include: { budgetTier: true, pickupPoint: true },
        },
      },
      orderBy: { joinedAt: 'desc' },
    }),
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
    prisma.organization.findMany({
      where: { ownerId: user.id },
      include: {
        games: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            title: true,
            status: true,
            planCodeSnapshot: true,
            maxParticipants: true,
            _count: { select: { memberships: true } },
          },
        },
      },
    }),
    prisma.donation.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
  ]);

  return NextResponse.json({
    user,
    memberships,
    notifications,
    organizations,
    donations,
  });
}

const patchMeSchema = z.object({
  firstName: z.string().trim().min(2).max(80).optional(),
  lastName: z.string().trim().min(2).max(80).optional(),
  middleName: z.string().trim().max(80).optional().nullable(),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = await req.json();
    const parsed = patchMeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Некорректные данные профиля' }, { status: 422 });
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: parsed.data,
      select: {
        id: true,
        email: true,
        phone: true,
        firstName: true,
        lastName: true,
        middleName: true,
        role: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
      },
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/me', 'Ошибка обновления профиля', 'PATCH');
  }
}
