import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sha256 } from '@/lib/crypto';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const game = await prisma.game.findUnique({
    where: { inviteTokenHash: sha256(token) },
    select: {
      id: true,
      title: true,
      welcomeText: true,
      status: true,
      deliveryMode: true,
      maxParticipants: true,
      registrationEndsAt: true,
      drawScheduledAt: true,
      allowedEmailDomain: true,
      organization: { select: { name: true } },
      _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
    },
  });

  if (!game) {
    return NextResponse.json({ error: 'Приглашение не найдено или было отозвано' }, { status: 404 });
  }

  return NextResponse.json({
    game: {
      id: game.id,
      title: game.title,
      welcomeText: game.welcomeText,
      status: game.status,
      deliveryMode: game.deliveryMode,
      organizationName: game.organization?.name ?? 'Компания',
      currentParticipants: game._count.memberships,
      maxParticipants: game.maxParticipants,
      registrationEndsAt: game.registrationEndsAt,
      drawScheduledAt: game.drawScheduledAt,
      allowedEmailDomain: game.allowedEmailDomain,
    },
  });
}
