import { technicalErrorResponse } from '@/lib/technical-errors';
import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { getSellerRequisites, issueInvoiceForOrder } from '@/lib/documents';

export async function POST(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const order = await prisma.$transaction(async (tx) => {
      // Serialize requests for this game, including concurrent double clicks.
      await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${id} FOR UPDATE`;
      const game = await tx.game.findUnique({ where: { id }, include: { organization: true } });
      if (!game || game.type !== 'CORPORATE' || !game.organization) {
        throw new AuthError('Компания не найдена', 404);
      }
      if (game.organization.ownerId !== user.id) throw new AuthError('Нет доступа к компании', 403);
      if (game.status !== 'AWAITING_PAYMENT') {
        throw new AuthError('Игра уже оплачена или закрыта для оплаты', 409);
      }
      const existing = await tx.order.findFirst({
        where: { gameId: id, type: 'CORPORATE_PLAN', status: { in: ['PENDING', 'AWAITING_TRANSFER', 'PAID'] } },
        orderBy: { createdAt: 'desc' },
      });
      if (existing) {
        if (existing.paymentMethod !== 'BANK_TRANSFER' || existing.status === 'PAID') {
          throw new AuthError('Для игры уже оформлен другой платёж. Завершите его в кабинете.', 409);
        }
        return existing;
      }
      const plan = await tx.plan.findUnique({ where: { code: game.planCodeSnapshot ?? 'TEAM' } });
      if (!plan?.isActive) throw new AuthError('Тариф недоступен', 409);
      const org = game.organization;
      return tx.order.create({
        data: {
          orderNumber: `ORD-CORP-${randomUUID()}`,
          type: 'CORPORATE_PLAN', status: 'AWAITING_TRANSFER', paymentMethod: 'BANK_TRANSFER',
          userId: user.id, organizationId: org.id, gameId: id,
          planCode: plan.code, amountKopecks: plan.priceKopecks,
          buyerSnapshot: { name: org.name, inn: org.inn, kpp: org.kpp, address: org.legalAddress, email: org.docsEmail, contactName: org.contactName },
          sellerSnapshot: getSellerRequisites() as object,
        },
      });
    });
    // The order persists if invoice generation fails, so a retry can finish it.
    const invoice = await issueInvoiceForOrder(order.id);
    return NextResponse.json({ order, invoice });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });

    return technicalErrorResponse(error, '/api/org/games/[id]/invoice', 'Не удалось сформировать счёт. Компания сохранена — попробуйте ещё раз.', 'POST');
  }
}
