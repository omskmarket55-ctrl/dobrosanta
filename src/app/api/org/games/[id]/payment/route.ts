import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { appBaseUrl, requireAcquiring } from '@/lib/acquiring-settings';
import { initTBankPayment } from '@/lib/tbank';
import { getSellerRequisites } from '@/lib/documents';
import { technicalErrorResponse } from '@/lib/technical-errors';

export async function POST(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const game = await prisma.game.findUnique({ where: { id }, include: { organization: true } });
    if (!game?.organization || game.type !== 'CORPORATE') throw new AuthError('Компания не найдена', 404);
    if (game.organization.ownerId !== user.id) throw new AuthError('Нет доступа к оплате компании', 403);
    const config = await requireAcquiring('corporate');
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${id} FOR UPDATE`;
      const current = await tx.game.findUniqueOrThrow({ where: { id } });
      if (current.status !== 'AWAITING_PAYMENT') throw new AuthError('Игра уже оплачена или закрыта для оплаты', 409);
      let order = await tx.order.findFirst({ where: { gameId: id, type: 'CORPORATE_PLAN', status: { in: ['PENDING', 'AWAITING_TRANSFER', 'CREATED'] } }, orderBy: { createdAt: 'desc' } });
      if (!order) {
        const plan = await tx.plan.findUnique({ where: { code: current.planCodeSnapshot ?? 'TEAM' } });
        if (!plan?.isActive) throw new AuthError('Тариф недоступен', 409);
        order = await tx.order.create({ data: { orderNumber: `CRP-${randomUUID().replace(/-/g, '')}`, type: 'CORPORATE_PLAN', status: 'PENDING', paymentMethod: 'TBANK_CARD',
          userId: user.id, organizationId: game.organization!.id, gameId: id, planCode: plan.code, amountKopecks: plan.priceKopecks,
          buyerSnapshot: { name: game.organization!.name, inn: game.organization!.inn, email: game.organization!.docsEmail }, sellerSnapshot: getSellerRequisites() as object } });
      }
      const existing = await tx.payment.findFirst({ where: { orderId: order.id, status: { in: ['NEW', 'FORM_SHOWED', 'AUTHORIZING', 'AUTHORIZED', 'CONFIRMING', '3DS_CHECKING', '3DS_CHECKED'] } }, orderBy: { createdAt: 'desc' } });
      if (existing?.acquiringMode === 'live' && config.mode !== 'live') throw new AuthError('Для игры уже открыт реальный платёж. Завершите его или отмените в банке.', 409);
      if (existing?.paymentUrl && (existing.acquiringMode === 'live' || (existing.acquiringMode === config.mode && existing.acquiringCredentialId === config.credentialId))) return { paymentUrl: existing.paymentUrl, paymentMode: existing.acquiringMode };
      const base = appBaseUrl();
      // UUID is at most 36 characters even for orders with long invoice-facing numbers.
      const bankOrderId = order.id;
      const payment = await initTBankPayment({ orderId: bankOrderId, amountKopecks: order.amountKopecks, description: 'Корпоративная игра «ДоброСанта» — доступ по тарифу',
        successUrl: `${base}/org/${id}?payment=pending`, failUrl: `${base}/org/${id}?payment=failed`, notificationUrl: `${base}/api/webhooks/tbank`, kind: 'corporate', receiptEmail: game.organization!.docsEmail ?? undefined }, config);
      await tx.order.update({ where: { id: order.id }, data: { paymentMethod: 'TBANK_CARD', status: 'PENDING' } });
      await tx.payment.create({ data: { orderId: order.id, provider: 'TBANK', providerOrderId: bankOrderId, paymentId: payment.paymentId, paymentUrl: payment.paymentUrl, amountKopecks: order.amountKopecks, status: payment.status, acquiringMode: payment.mode, acquiringCredentialId: payment.credentialId } });
      return { paymentUrl: payment.paymentUrl, paymentMode: payment.mode };
    }, { timeout: 25000 });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return technicalErrorResponse(error, '/api/org/games/[id]/payment', 'Не удалось открыть оплату. Компания сохранена — попробуйте ещё раз.', 'POST');
  }
}
