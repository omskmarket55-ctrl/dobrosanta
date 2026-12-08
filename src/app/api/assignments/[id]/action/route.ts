import { technicalErrorResponse } from '@/lib/technical-errors';
import { allowedProviders } from '@/lib/corporate-options';
import { corporateReceiptAvailable } from '@/lib/pickup-access';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { MarketplaceProvider } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { encryptPickupSecret } from '@/lib/crypto';
import { decodePickupDetails, encodePickupDetails, mergePickupDetails, pickupDetailsMetadata } from '@/lib/pickup-details';

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accept') }),
  z.object({ action: z.literal('decline'), reason: z.string().trim().max(500).optional() }),
  z.object({
    action: z.literal('shipped'),
    provider: z.enum(['OZON', 'YANDEX_MARKET', 'WILDBERRIES', 'CORPORATE_OFFLINE']),
    maskedOrderRef: z.string().trim().min(3, 'Укажите номер или маску заказа').max(80),
    estimatedArrival: z.string().optional(),
  }),
  z.object({
    action: z.literal('arrived'),
    storageUntil: z.string().min(8, 'Укажите дату окончания хранения в ПВЗ'),
    pickupCode: z.string().trim().max(200).optional(),
    instructions: z.string().trim().max(400).optional(),
    evidenceNote: z.string().trim().min(4, 'Опишите подтверждение прибытия в ПВЗ').max(500),
  }),
  z.object({
    action: z.literal('received'),
    thankYouNote: z.string().trim().max(500).optional(),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: assignmentId } = await context.params;
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректные данные' },
        { status: 422 },
      );
    }

    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { game: { select: { type: true, status: true } }, pair: { include: { assignments: true } } },
    });

    if (!assignment) {
      return NextResponse.json({ error: 'Назначение не найдено' }, { status: 404 });
    }

    const payload = parsed.data;
    const now = new Date();

    // Action: recipient confirms gift received
    if (payload.action === 'received') {
      if (assignment.recipientId !== user.id) {
        return NextResponse.json({ error: 'Подтвердить получение может только получатель' }, { status: 403 });
      }
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${assignment.pairId} FOR UPDATE`;
        const current = await tx.assignment.findUniqueOrThrow({ where: { id: assignment.id }, include: { game: { select: { type: true, status: true } }, pair: { include: { tickets: { where: { status: { in: ['OPEN','IN_REVIEW'] } } } } } } });
        if (current.game.type === 'CORPORATE') {
          const membership = await tx.gameMembership.findUnique({ where: { gameId_userId: { gameId: current.gameId, userId: user.id } }, select: { status: true } });
          if (!membership || membership.status === 'REMOVED') throw new AuthError('Нет доступа к этой корпоративной игре', 403);
          if (['RECEIVED','COMPLETED'].includes(current.status)) return { alreadyReceived: true, pairCompleted: current.pair.status === 'COMPLETED' };
          if (!corporateReceiptAvailable({ gameStatus: current.game.status, assignmentStatus: current.status, pairStatus: current.pair.status, openTicketsCount: current.pair.tickets.length })) throw new AuthError('Подтвердить получение можно после отметки отправки подарка, когда обмен активен', 409);
        } else if (current.status !== 'RELEASED') {
          throw new AuthError('Подтвердить получение можно только после открытия данных выдачи', 409);
        }
        const updated = await tx.assignment.update({
          where: { id: assignment.id },
          data: { status: 'RECEIVED', receivedAt: now },
        });

        // Check if sibling assignment is also RECEIVED -> complete pair!
        const sibling = await tx.assignment.findFirst({
          where: { pairId: assignment.pairId, id: { not: assignment.id } },
        });

        let pairCompleted = false;
        if (sibling && (sibling.status === 'RECEIVED' || sibling.status === 'COMPLETED')) {
          await tx.assignment.updateMany({
            where: { pairId: assignment.pairId },
            data: { status: 'COMPLETED' },
          });
          await tx.pair.update({
            where: { id: assignment.pairId },
            data: { status: 'COMPLETED', completedAt: now },
          });
          pairCompleted = true;
        }

        await tx.notification.create({
          data: {
            userId: assignment.giverId,
            type: 'GIFT_RECEIVED',
            title: 'Получатель забрал ваш подарок!',
            body: payload.thankYouNote
              ? `Тёплые слова от получателя: «${payload.thankYouNote}»`
              : 'Спасибо за новогоднее чудо! Ваш подарок успешно получен.',
            link: '/account',
          },
        });

        return { updated, pairCompleted };
      });

      return NextResponse.json(result);
    }

    // All other actions are performed by the GIVER only
    if (assignment.giverId !== user.id) {
      return NextResponse.json({ error: 'Нет прав на изменение этого назначения' }, { status: 403 });
    }

    if (assignment.pair.status === 'HOLD') {
      return NextResponse.json(
        { error: 'Пара находится на удержании модератором. Ожидайте решения по обращению.' },
        { status: 409 },
      );
    }

    if (payload.action === 'accept') {
      if (assignment.status !== 'ASSIGNED') {
        return NextResponse.json({ error: 'Обязательство уже обработано' }, { status: 409 });
      }
      const updated = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${assignment.pairId} FOR UPDATE`;
        const current = await tx.assignment.findUniqueOrThrow({ where: { id: assignment.id }, include: { pair: true } });
        if (current.status !== 'ASSIGNED' || current.pair.status !== 'ACTIVE') throw new AuthError('Назначение изменилось. Обновите страницу.', 409);
        return tx.assignment.update({ where: { id: assignment.id }, data: { status: 'ACCEPTED', acceptedAt: now } });
      });
      return NextResponse.json({ assignment: updated });
    }

    if (payload.action === 'decline') {
      // Section 05 & T05: Only allowed before purchase; after purchase must go through dispute
      if (!['ASSIGNED', 'ACCEPTED'].includes(assignment.status)) {
        return NextResponse.json(
          { error: 'После оформления заказа отказ невозможен — создайте обращение в поддержку.' },
          { status: 409 },
        );
      }
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${assignment.pairId} FOR UPDATE`;
        const current = await tx.assignment.findUniqueOrThrow({ where: { id: assignment.id }, include: { pair: true } });
        if (!['ASSIGNED', 'ACCEPTED'].includes(current.status) || current.pair.status !== 'ACTIVE') throw new AuthError('Назначение изменилось. Обновите страницу.', 409);
        await tx.assignment.update({
          where: { id: assignment.id },
          data: { status: 'DECLINED' },
        });
        await tx.pair.update({
          where: { id: assignment.pairId },
          data: { status: 'HOLD', holdReason: 'Одна из сторон отказалась до покупки — требуется проверка резерва' },
        });
        await tx.ticket.create({
          data: {
            authorId: user.id,
            pairId: assignment.pairId,
            category: 'DECLINE',
            subject: 'Отказ от исполнения до покупки',
            message: payload.reason || 'Участник отказался от исполнения назначения до покупки.',
          },
        });
      });
      return NextResponse.json({ declined: true });
    }

    if (payload.action === 'shipped') {
      const game = await prisma.game.findUniqueOrThrow({ where: { id: assignment.gameId } });
      if (!allowedProviders(game, process.env.WILDBERRIES_DELEGATION_ENABLED === 'true').includes(payload.provider)) throw new AuthError('Этот способ выдачи отключён для игры', 422);
      if (!['ACCEPTED', 'ORDERED'].includes(assignment.status)) {
        return NextResponse.json(
          { error: 'Сначала подтвердите обязательство («Желание будет исполнено»)' },
          { status: 409 },
        );
      }

      const eta = payload.estimatedArrival ? new Date(payload.estimatedArrival) : null;

      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${assignment.pairId} FOR UPDATE`;
        const current = await tx.assignment.findUniqueOrThrow({ where: { id: assignment.id }, include: { pair: true } });
        if (!['ACCEPTED', 'ORDERED'].includes(current.status) || current.pair.status !== 'ACTIVE') throw new AuthError('Назначение изменилось. Обновите страницу.', 409);
        await tx.giftOrder.upsert({
          where: { assignmentId: assignment.id },
          create: {
            assignmentId: assignment.id,
            provider: payload.provider as MarketplaceProvider,
            maskedOrderRef: payload.maskedOrderRef,
            estimatedArrival: eta,
            prepaidConfirmed: false,
          },
          update: {
            provider: payload.provider as MarketplaceProvider,
            maskedOrderRef: payload.maskedOrderRef,
            estimatedArrival: eta,
          },
        });

        await tx.evidence.create({
          data: {
            assignmentId: assignment.id,
            stage: 'ORDER_PROOF',
            fileRef: `private://evidence/${assignment.id}/order-${Date.now()}`,
            mimeType: 'text/plain',
            description: `Участник отметил отправку заказа ${payload.maskedOrderRef}`,
            verification: 'PENDING',
          },
        });

        await tx.assignment.update({
          where: { id: assignment.id },
          data: { status: 'SHIPPED', shippedAt: now },
        });

        await tx.notification.create({
          data: {
            userId: assignment.recipientId,
            type: 'GIFT_SHIPPED',
            title: 'Ваш подарок заказан и уже в пути!',
            body: assignment.game.type === 'CORPORATE' ? 'Даритель оформил доставку. Данные получения доступны в вашем кабинете по мере добавления дарителем.' : 'Даритель оформил доставку. Когда оба подарка в паре прибудут и пройдут проверку, данные выдачи откроются одновременно.',
            link: '/account',
          },
        });
      });

      return NextResponse.json({ status: 'SHIPPED' });
    }

    if (payload.action === 'arrived') {
      if (!['SHIPPED', 'ACCEPTED', 'ORDERED', 'ARRIVED'].includes(assignment.status)) {
        return NextResponse.json(
          { error: 'Отметить прибытие в ПВЗ можно только после отправки подарка' },
          { status: 409 },
        );
      }

      const storageDate = new Date(payload.storageUntil);
      if (Number.isNaN(storageDate.getTime()) || storageDate <= now) {
        return NextResponse.json(
          { error: 'Дата окончания хранения должна быть в будущем' },
          { status: 422 },
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${assignment.pairId} FOR UPDATE`;
        const current = await tx.assignment.findUniqueOrThrow({ where: { id: assignment.id }, include: { pickupSecret: true, pair: true } });
        if (!['SHIPPED', 'ACCEPTED', 'ORDERED', 'ARRIVED'].includes(current.status) || current.pair.status !== 'ACTIVE') {
          throw new AuthError('Статус подарка изменился. Обновите страницу.', 409);
        }
        const details = mergePickupDetails(decodePickupDetails(current.pickupSecret), { pickupCode: payload.pickupCode }, now);
        const encrypted = encryptPickupSecret(encodePickupDetails(details));
        await tx.pickupSecret.upsert({
          where: { assignmentId: assignment.id },
          create: {
            assignmentId: assignment.id,
            detailsMetadata: { ...pickupDetailsMetadata(details) },
            ciphertext: encrypted.ciphertext,
            iv: encrypted.iv,
            authTag: encrypted.authTag,
            instructions: payload.instructions || null,
            storageUntil: storageDate,
          },
          update: {
            detailsMetadata: { ...pickupDetailsMetadata(details) },
            ciphertext: encrypted.ciphertext,
            iv: encrypted.iv,
            authTag: encrypted.authTag,
            instructions: payload.instructions || null,
            storageUntil: storageDate,
            version: { increment: 1 },
            revokedAt: null,
          },
        });

        await tx.giftOrder.updateMany({
          where: { assignmentId: assignment.id },
          data: { storageUntil: storageDate },
        });

        await tx.evidence.create({
          data: {
            assignmentId: assignment.id,
            stage: 'ARRIVAL_PROOF',
            fileRef: `private://evidence/${assignment.id}/arrival-${Date.now()}`,
            mimeType: 'text/plain',
            description: payload.evidenceNote,
            verification: 'PENDING',
          },
        });

        // Per Section 06 & T06: Never jump straight to RELEASED; stays ARRIVED until verified!
        await tx.assignment.update({
          where: { id: assignment.id },
          data: { status: 'ARRIVED', arrivedAt: now },
        });
      });

      return NextResponse.json({
        status: 'ARRIVED',
        message:
          assignment.game.type === 'CORPORATE' ? 'Данные получения сохранены и уже доступны получателю в личном кабинете.' : 'Данные выдачи зашифрованы и отправлены на проверку модератору. Открытие произойдёт одновременно для обеих сторон после проверки.',
      });
    }

    return NextResponse.json({ error: 'Неизвестное действие' }, { status: 400 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/assignments/[id]/action', 'Не удалось обновить статус назначения', 'POST');
  }
}
