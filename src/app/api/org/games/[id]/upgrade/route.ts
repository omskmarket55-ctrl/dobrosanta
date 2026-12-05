import { technicalErrorResponse } from '@/lib/technical-errors';
import { requireCorporateTerm } from '@/lib/corporate-access';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { getSellerRequisites, issueInvoiceForOrder } from '@/lib/documents';
import { initTBankPayment } from '@/lib/tbank';
import { requireAcquiring } from '@/lib/acquiring-settings';

const upgradeSchema = z.object({
  targetPlanCode: z.enum(['BUSINESS', 'UNLIMITED']),
  paymentMethod: z.enum(['TBANK_CARD', 'BANK_TRANSFER']).default('TBANK_CARD'),
});

const PLAN_ORDER: Record<string, number> = {
  TEAM: 1,
  BUSINESS: 2,
  UNLIMITED: 3,
};

/**
 * Corporate tariff upgrade endpoint (TZ Section 08 & T08).
 * Pays only the difference (200, 1 000, or 1 200 RUB) before draw closes.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: gameId } = await context.params;
    const body = await req.json();
    const parsed = upgradeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Выберите корректный тариф для повышения' }, { status: 422 });
    }

    const game = await prisma.game.findUnique({
      where: { id: gameId },
      include: { organization: true },
    });
    if (!game || game.type !== 'CORPORATE') {
      return NextResponse.json({ error: 'Корпоративная игра не найдена' }, { status: 404 });
    }
    if (game.organization?.ownerId !== user.id) {
      return NextResponse.json({ error: 'Нет прав на изменение тарифа' }, { status: 403 });
    }
    await requireCorporateTerm(game);
    const acquiring = parsed.data.paymentMethod === 'TBANK_CARD' ? await requireAcquiring('corporate') : null;

    if (game.status !== 'OPEN') {
      return NextResponse.json(
        { error: 'Повышение тарифа возможно только для открытой игры до закрытия приёма' },
        { status: 409 },
      );
    }

    const currentCode = game.planCodeSnapshot ?? 'TEAM';
    if ((PLAN_ORDER[parsed.data.targetPlanCode] ?? 0) <= (PLAN_ORDER[currentCode] ?? 0)) {
      return NextResponse.json(
        { error: 'Можно выбрать только более высокий тариф' },
        { status: 422 },
      );
    }

    const [currentPlan, targetPlan] = await Promise.all([
      prisma.plan.findUnique({ where: { code: currentCode } }),
      prisma.plan.findUnique({ where: { code: parsed.data.targetPlanCode } }),
    ]);

    if (!currentPlan || !targetPlan) {
      return NextResponse.json({ error: 'Тариф не найден' }, { status: 404 });
    }

    const diffKopecks = targetPlan.priceKopecks - currentPlan.priceKopecks;
    if (diffKopecks <= 0) {
      return NextResponse.json({ error: 'Некорректная разница тарифа' }, { status: 422 });
    }

    const orderNumber = `ORD-UPG-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const order = await prisma.order.create({
      data: {
        orderNumber,
        type: 'CORPORATE_UPGRADE',
        status: parsed.data.paymentMethod === 'BANK_TRANSFER' ? 'AWAITING_TRANSFER' : 'PENDING',
        userId: user.id,
        organizationId: game.organizationId,
        gameId: game.id,
        planCode: targetPlan.code,
        amountKopecks: diffKopecks,
        paymentMethod: parsed.data.paymentMethod,
        buyerSnapshot: {
          name: game.organization?.name ?? '',
          inn: game.organization?.inn ?? '',
          kpp: game.organization?.kpp ?? '',
          address: game.organization?.legalAddress ?? '',
          email: game.organization?.docsEmail ?? '',
        },
        sellerSnapshot: getSellerRequisites() as object,
      },
    });

    if (parsed.data.paymentMethod === 'BANK_TRANSFER') {
      const invoice = await issueInvoiceForOrder(order.id);
      return NextResponse.json({ order, invoice }, { status: 201 });
    }

    const baseUrl = process.env.APP_URL ?? 'http://localhost:3000';
    const paymentInit = await initTBankPayment({
      orderId: order.orderNumber,
      amountKopecks: order.amountKopecks,
      description: `Повышение тарифа до «${targetPlan.name}» — ДоброСанта`,
      successUrl: `${baseUrl}/org/${game.id}?upgrade=pending`,
      failUrl: `${baseUrl}/org/${game.id}?upgrade=failed`,
      notificationUrl: `${baseUrl}/api/webhooks/tbank`,
      kind: 'corporate', receiptEmail: game.organization?.docsEmail ?? undefined,
    }, acquiring ?? undefined);

    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: 'TBANK',
        providerOrderId: order.orderNumber,
        paymentId: paymentInit.paymentId,
        paymentUrl: paymentInit.paymentUrl,
        amountKopecks: order.amountKopecks,
        status: paymentInit.status,
        acquiringMode: paymentInit.mode, acquiringCredentialId: paymentInit.credentialId,
      },
    });

    return NextResponse.json({
      order,
      paymentUrl: paymentInit.paymentUrl,
    }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/org/games/[id]/upgrade', 'Не удалось оформить повышение тарифа', 'POST');
  }
}
