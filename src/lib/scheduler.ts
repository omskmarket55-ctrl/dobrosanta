import { corporateExpiry } from './corporate-access';
import { prisma } from './prisma';
import { executeGameDraw } from './draw';

export interface SchedulerReport {
  closedGames: number;
  drawnGames: number;
  remindersSent: number;
  expiredAssignments: number;
}

/**
 * Idempotent background scheduler tick (TZ Section 15):
 * 1. Lock games past registrationEndsAt.
 * 2. Execute mutual-pair draw for games past drawScheduledAt.
 * 3. Send deduplicated reminders (12h before 24h accept, 24h/6h before 72h ship, 48h/24h before storageUntil).
 * 4. Mark expired unaccepted assignments and place pair on HOLD for support/reserve handling.
 */
export async function runSchedulerTick(now = new Date()): Promise<SchedulerReport> {
  let closedGames = 0;
  let drawnGames = 0;
  let remindersSent = 0;
  let expiredAssignments = 0;

  // 1. Close registration for OPEN games past registrationEndsAt
  const gamesToClose = await prisma.game.findMany({
    where: {
      status: 'OPEN',
      registrationEndsAt: { lte: now },
    },
    select: { id: true },
  });

  for (const g of gamesToClose) {
    await prisma.$transaction([
      prisma.game.update({ where: { id: g.id }, data: { status: 'LOCKED' } }),
      prisma.wish.updateMany({
        where: { gameId: g.id, status: 'ACTIVE' },
        data: { status: 'LOCKED' },
      }),
    ]);
    closedGames++;
  }

  // 2. Execute draw for LOCKED/OPEN games past drawScheduledAt
  const gamesToDraw = await prisma.game.findMany({
    where: {
      status: { in: ['OPEN', 'LOCKED'] },
      drawScheduledAt: { lte: now },
    },
    select: { id: true, type: true, tariffExpiresAt: true },
  });

  for (const g of gamesToDraw) {
    const expiry = g.type === 'CORPORATE' ? await corporateExpiry(g) : null;
    if (expiry && expiry <= now) continue;
    const res = await executeGameDraw(g.id);
    if (!res.alreadyExecuted) {
      drawnGames++;
    }
  }

  // 3. Deduplicated deadline reminders
  const activeAssignments = await prisma.assignment.findMany({
    where: { status: { in: ['ASSIGNED', 'ACCEPTED', 'ORDERED', 'RELEASED'] } },
    include: { pickupSecret: true },
  });

  for (const a of activeAssignments) {
    const msToAccept = a.acceptDeadlineAt.getTime() - now.getTime();
    if (a.status === 'ASSIGNED' && msToAccept <= 0) {
      // Expired 24h accept window -> mark EXPIRED and HOLD pair
      const expired = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${a.pairId} FOR UPDATE`;
        const result = await tx.assignment.updateMany({ where: { id: a.id, status: 'ASSIGNED', pair: { status: 'ACTIVE' } }, data: { status: 'EXPIRED' } });
        if (result.count) await tx.pair.update({ where: { id: a.pairId }, data: { status: 'HOLD', holdReason: 'Истёк 24-часовой срок принятия обязательства' } });
        return result.count;
      });
      expiredAssignments += expired;
      continue;
    }

    if (a.status === 'ASSIGNED' && msToAccept > 0 && msToAccept <= 12 * 3600 * 1000) {
      const sent = await sendDeduplicatedReminder(
        `rem:accept12h:${a.id}`,
        a.giverId,
        'Напоминание: примите желание в течение 12 часов',
        'Подтвердите участие в личном кабинете, чтобы не потерять пару.',
      );
      if (sent) remindersSent++;
    }

    const msToShip = a.shipDeadlineAt.getTime() - now.getTime();
    if (['ACCEPTED', 'ORDERED'].includes(a.status) && msToShip > 0) {
      if (msToShip <= 6 * 3600 * 1000) {
        const sent = await sendDeduplicatedReminder(
          `rem:ship6h:${a.id}`,
          a.giverId,
          'Срочно: осталось менее 6 часов на отправку подарка',
          'Оформите заказ и укажите подтверждение отправки в личном кабинете.',
        );
        if (sent) remindersSent++;
      } else if (msToShip <= 24 * 3600 * 1000) {
        const sent = await sendDeduplicatedReminder(
          `rem:ship24h:${a.id}`,
          a.giverId,
          'Напоминание: 24 часа до дедлайна отправки подарка',
          'Пожалуйста, оформите и предоплатите подарок для вашего получателя.',
        );
        if (sent) remindersSent++;
      }
    }

    if (a.status === 'RELEASED' && a.pickupSecret?.storageUntil && !a.pickupSecret.revokedAt) {
      const msToExpire = a.pickupSecret.storageUntil.getTime() - now.getTime();
      if (msToExpire > 0 && msToExpire <= 24 * 3600 * 1000) {
        const sent = await sendDeduplicatedReminder(
          `rem:storage24h:${a.id}`,
          a.recipientId,
          'Осталось 24 часа хранения подарка в ПВЗ!',
          'Успейте забрать подарок из пункта выдачи до окончания срока хранения.',
        );
        if (sent) remindersSent++;
      } else if (msToExpire > 0 && msToExpire <= 48 * 3600 * 1000) {
        const sent = await sendDeduplicatedReminder(
          `rem:storage48h:${a.id}`,
          a.recipientId,
          'Напоминание: 48 часов до окончания хранения в ПВЗ',
          'Ваш подарок ждёт вас в пункте выдачи.',
        );
        if (sent) remindersSent++;
      }
    }
  }

  return { closedGames, drawnGames, remindersSent, expiredAssignments };
}

async function sendDeduplicatedReminder(
  idempotencyKey: string,
  userId: string,
  title: string,
  body: string,
): Promise<boolean> {
  const exists = await prisma.outboxEvent.findUnique({ where: { idempotencyKey } });
  if (exists) return false;

  await prisma.$transaction([
    prisma.outboxEvent.create({
      data: {
        idempotencyKey,
        eventType: 'REMINDER',
        payload: { userId, title },
        status: 'SENT',
        processedAt: new Date(),
      },
    }),
    prisma.notification.create({
      data: {
        userId,
        type: 'REMINDER',
        title,
        body,
        link: '/account',
      },
    }),
  ]);
  return true;
}
