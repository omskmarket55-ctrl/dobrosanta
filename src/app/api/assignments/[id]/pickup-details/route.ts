import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { encryptPickupSecret } from '@/lib/crypto';
import { decodePickupDetails, encodePickupDetails, mergePickupDetails, pickupDetailsMetadata, PICKUP_EDIT_STATUSES, readPickupUpdate, visiblePickupDetails } from '@/lib/pickup-details';
import { PICKUP_QR_WARNING, pickupQrTiming } from '@/lib/pickup-time';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store, max-age=0' };
type Context = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: Context) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const assignment = await prisma.assignment.findUnique({ where: { id }, include: { pickupSecret: true, game: { select: { type: true } } } });
    if (!assignment) throw new AuthError('Назначение не найдено', 404);
    if (assignment.giverId !== user.id) throw new AuthError('Просматривать свои данные выдачи может только даритель', 403);
    if (assignment.game.type === 'CORPORATE') {
      const membership = await prisma.gameMembership.findUnique({ where: { gameId_userId: { gameId: assignment.gameId, userId: user.id } }, select: { status: true } });
      if (!membership || membership.status === 'REMOVED') throw new AuthError('Нет доступа к этой корпоративной игре', 403);
    }
    const now = new Date();
    return NextResponse.json({ ...visiblePickupDetails(decodePickupDetails(assignment.pickupSecret), now), serverTime: now.toISOString() }, { headers });
  } catch (error) { return handleError(error); }
}

export async function POST(req: NextRequest, context: Context) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const assignment = await prisma.assignment.findUnique({ where: { id }, select: { giverId: true, pairId: true, gameId: true, game: { select: { type: true } } } });
    if (!assignment) throw new AuthError('Назначение не найдено', 404);
    if (assignment.giverId !== user.id) throw new AuthError('Изменять данные выдачи может только даритель', 403);
    if (assignment.game.type === 'CORPORATE') {
      const membership = await prisma.gameMembership.findUnique({ where: { gameId_userId: { gameId: assignment.gameId, userId: user.id } }, select: { status: true } });
      if (!membership || membership.status === 'REMOVED') throw new AuthError('Нет доступа к этой корпоративной игре', 403);
    }
    const update = await readPickupUpdate(req);
    const result = await prisma.$transaction(async tx => {
      // Serialize updates and hold/cancellation changes on this pair.
      await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${assignment.pairId} FOR UPDATE`;
      const current = await tx.assignment.findUniqueOrThrow({ where: { id }, include: { pickupSecret: true, pair: { include: { tickets: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } } } } } });
      if (!PICKUP_EDIT_STATUSES.includes(current.status) || !['ACTIVE', 'RELEASED'].includes(current.pair.status) || current.pair.tickets.length > 0) {
        throw new AuthError('Сейчас изменить данные выдачи нельзя: проверьте статус подарка и обращения в поддержку', 409);
      }
      const now = new Date();
      const details = mergePickupDetails(decodePickupDetails(current.pickupSecret), update, now);
      const encrypted = encryptPickupSecret(encodePickupDetails(details));
      await tx.pickupSecret.upsert({
        where: { assignmentId: id },
        create: { assignmentId: id, ...encrypted, detailsMetadata: { ...pickupDetailsMetadata(details) } },
        update: { ...encrypted, detailsMetadata: { ...pickupDetailsMetadata(details) }, version: { increment: 1 }, revokedAt: null },
      });
      const qrUploaded = Boolean(update.pickupQr);
      const warning = qrUploaded && pickupQrTiming(now).isLate ? PICKUP_QR_WARNING : null;
      await tx.auditLog.create({ data: { actorId: user.id, action: 'PICKUP_DETAILS_UPDATED', entity: 'Assignment', entityId: id, metadata: { qrUpdated: update.pickupQr !== undefined, codeUpdated: update.pickupCode !== undefined } } });
      await tx.notification.create({ data: {
        userId: current.recipientId, type: 'PICKUP_DETAILS_UPDATED', title: 'Данные получения подарка обновлены',
        body: `${qrUploaded ? 'QR-код обычно действует до 00:00 МСК ближайшей ночи. ' : ''}${assignment.game.type === 'CORPORATE' || (current.status === 'RELEASED' && current.pair.status === 'RELEASED') ? 'Актуальные данные уже доступны в вашем личном кабинете.' : 'Данные откроются в личном кабинете после взаимной проверки доставок.'}`,
        link: `/account?gameId=${assignment.gameId}`,
      } });
      return { ...visiblePickupDetails(details, now), serverTime: now.toISOString(), warning, message: 'Данные получения сохранены. Получателю отправлено уведомление в личный кабинет.' };
    });
    return NextResponse.json(result, { headers });
  } catch (error) { return handleError(error); }
}

function handleError(error: unknown) {
  if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status, headers });

  return technicalErrorResponse(error, '/api/assignments/[id]/pickup-details', 'Не удалось сохранить данные получения', 'UNKNOWN');
}
