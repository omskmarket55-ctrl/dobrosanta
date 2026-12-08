import { prisma } from './prisma';

export interface ReleaseCheckResult {
  released: boolean;
  reason?: string;
}

/**
 * Pure validation of pair release preconditions (Section 06 & 07, T06).
 * Both sides MUST be READY_VERIFIED, pair must not be on HOLD/CANCELLED,
 * no open tickets on pair, both pickup secrets present, non-revoked, and storageUntil > now.
 */
export function canReleasePair(params: {
  pairStatus: string;
  openTicketsCount: number;
  assignments: Array<{
    status: string;
    acceptedAt: Date | null;
    pickupSecret: { revokedAt: Date | null; storageUntil: Date | null } | null;
  }>;
  now: Date;
}): ReleaseCheckResult {
  if (params.pairStatus === 'HOLD') {
    return { released: false, reason: 'Пара на удержании из-за открытого спора' };
  }
  if (params.pairStatus === 'CANCELLED') {
    return { released: false, reason: 'Пара отменена' };
  }
  if (params.openTicketsCount > 0) {
    return { released: false, reason: 'По паре есть открытое обращение в поддержку' };
  }
  if (params.assignments.length !== 2) {
    return { released: false, reason: 'Некорректное количество назначений в паре' };
  }

  for (const a of params.assignments) {
    if (a.status !== 'READY_VERIFIED') {
      return { released: false, reason: 'Обе стороны должны пройти проверку доставки' };
    }
    if (!a.acceptedAt) {
      return { released: false, reason: 'Отсутствует подтверждение участия одной из сторон' };
    }
    if (!a.pickupSecret || a.pickupSecret.revokedAt) {
      return { released: false, reason: 'Отсутствуют действительные данные выдачи' };
    }
    if (!a.pickupSecret.storageUntil || a.pickupSecret.storageUntil <= params.now) {
      return { released: false, reason: 'Срок хранения одного из подарков истёк' };
    }
  }

  return { released: true };
}

/**
 * Atomically checks and releases pickup data for both sides of a mutual pair.
 * Never includes pickup codes in notifications or logs.
 */
export async function tryAtomicReleasePair(pairId: string, actorId?: string): Promise<ReleaseCheckResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${pairId} FOR UPDATE`;
    const pair = await tx.pair.findUnique({
      where: { id: pairId },
      include: {
        game: { select: { type: true } },
        assignments: {
          include: { pickupSecret: true },
        },
        tickets: {
          where: { status: { in: ['OPEN', 'IN_REVIEW'] } },
        },
      },
    });

    if (!pair) return { released: false, reason: 'Пара не найдена' };
    if (pair.status === 'RELEASED' || pair.status === 'COMPLETED') {
      return { released: true };
    }

    const now = new Date();
    const check = canReleasePair({
      pairStatus: pair.status,
      openTicketsCount: pair.tickets.length,
      assignments: pair.assignments,
      now,
    });

    if (!check.released) {
      return check;
    }

    await tx.pair.update({
      where: { id: pair.id },
      data: { status: 'RELEASED', releasedAt: now },
    });

    await tx.assignment.updateMany({
      where: { pairId: pair.id },
      data: { status: 'RELEASED', releasedAt: now },
    });

    // Notify both participants WITHOUT exposing any pickup codes
    await tx.notification.createMany({
      data: pair.assignments.map((a) => ({
        userId: a.recipientId,
        type: 'PICKUP_RELEASED',
        title: pair.game.type === 'CORPORATE' ? 'Обе доставки подтверждены' : 'Оба подарка проверены! Данные выдачи открыты',
        body: 'Ваш подарок ждёт вас в ПВЗ. Откройте личный кабинет, чтобы безопасно просмотреть данные для получения.',
        link: '/account',
      })),
    });

    await tx.auditLog.create({
      data: {
        actorId: actorId ?? null,
        action: 'PAIR_ATOMIC_RELEASED',
        entity: 'Pair',
        entityId: pair.id,
        metadata: { releasedAt: now.toISOString() },
      },
    });

    return { released: true };
  });
}
