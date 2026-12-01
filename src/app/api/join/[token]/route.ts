import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sha256 } from '@/lib/crypto';
import { getCurrentUser } from '@/lib/auth';
import { corporateExpiry } from '@/lib/corporate-access';
import { invitationUnavailable } from '@/lib/invitation-status';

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
      type: true,
      tariffExpiresAt: true,
      inviteExpiresAt: true,
      title: true,
      welcomeText: true,
      status: true,
      deliveryMode: true,
      maxParticipants: true,
      registrationEndsAt: true,
      drawScheduledAt: true,
      allowedEmailDomain: true,
      organization: { select: { name: true } },
      season: { select: { title: true } },
      _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
    },
  });

  if (!game || game.type !== 'CORPORATE') {
    return NextResponse.json({ error: 'Приглашение не найдено или было отозвано' }, { status: 404 });
  }

  const user = await getCurrentUser();
  const membership = user ? await prisma.gameMembership.findUnique({
    where: { gameId_userId: { gameId: game.id, userId: user.id } }, select: { status: true },
  }) : null;
  const expiresAt = await corporateExpiry(game);
  const unavailableReason = invitationUnavailable({ ...game, tariffExpiresAt: expiresAt, currentParticipants: game._count.memberships });

  return NextResponse.json({
    game: {
      id: game.id,
      seasonTitle: game.season.title,
      isMember: Boolean(membership && membership.status !== 'REMOVED'),
      canJoin: unavailableReason === null,
      unavailableReason,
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
