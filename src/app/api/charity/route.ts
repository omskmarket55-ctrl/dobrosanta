import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { initTBankPayment } from '@/lib/tbank';

export const dynamic = 'force-dynamic';

const ALLOWED_DONATION_AMOUNTS_KOPECKS = [10000, 20000, 30000, 40000, 50000] as const;

export async function GET() {
  try {
    const [confirmed, refunded, allocations, shelters, publicDonors] = await Promise.all([
      prisma.donation.aggregate({
        where: { status: 'CONFIRMED' },
        _sum: { amountKopecks: true, feeKopecks: true },
        _count: { id: true },
      }),
      prisma.donation.aggregate({
        where: { status: 'REFUNDED' },
        _sum: { amountKopecks: true },
      }),
      prisma.allocation.findMany({
        include: { shelter: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.shelter.findMany({
        where: { verified: true },
        orderBy: { city: 'asc' },
      }),
      prisma.donation.findMany({
        where: { status: 'CONFIRMED', showPublicly: true, displayName: { not: null } },
        select: { id: true, displayName: true, amountKopecks: true, confirmedAt: true },
        orderBy: { confirmedAt: 'desc' },
        take: 12,
      }),
    ]);

    const collectedKopecks = confirmed._sum.amountKopecks ?? 0;
    const refundedKopecks = refunded._sum.amountKopecks ?? 0;
    // Fee reduces balance only when NOT paid by operator
    const donorPaidFees = await prisma.donation.aggregate({
      where: { status: 'CONFIRMED', feePaidByOp: false },
      _sum: { feeKopecks: true },
    });
    const feesFromFundKopecks = donorPaidFees._sum.feeKopecks ?? 0;
    const transferredKopecks = allocations
      .filter((a) => a.status === 'CONFIRMED')
      .reduce((sum, a) => sum + a.amountKopecks, 0);

    const balanceKopecks =
      collectedKopecks - refundedKopecks - feesFromFundKopecks - transferredKopecks;

    return NextResponse.json({
      paymentsEnabled: process.env.CHARITY_PAYMENTS_ENABLED === 'true',
      sandboxMode: process.env.TBANK_MODE !== 'live',
      summary: {
        collectedKopecks,
        refundedKopecks,
        feesFromFundKopecks,
        transferredKopecks,
        balanceKopecks,
        donationsCount: confirmed._count.id,
      },
      shelters,
      allocations,
      publicDonors,
    });
  } catch (error) {
    console.error('Charity GET error:', error);
    return NextResponse.json({ error: 'Ошибка загрузки отчётов помощи' }, { status: 500 });
  }
}

const donationSchema = z.object({
  amountKopecks: z
    .number()
    .int()
    .refine(
      (v) => (ALLOWED_DONATION_AMOUNTS_KOPECKS as readonly number[]).includes(v),
      'Выберите одну из пяти сумм: 100, 200, 300, 400 или 500 ₽',
    ),
  displayName: z.string().trim().max(60).optional().default(''),
  showPublicly: z.boolean().optional().default(false),
  acceptOffer: z.literal(true, {
    errorMap: () => ({ message: 'Подтвердите ознакомление с условиями добровольной помощи' }),
  }),
});

export async function POST(req: NextRequest) {
  try {
    const paymentsEnabled = process.env.CHARITY_PAYMENTS_ENABLED === 'true';
    const isSandbox = process.env.TBANK_MODE !== 'live';

    if (!paymentsEnabled && !isSandbox) {
      return NextResponse.json(
        {
          error:
            'Приём реальных пожертвований временно отключён до утверждения юридической и банковской схемы (CHARITY_PAYMENTS_ENABLED=false).',
        },
        { status: 503 },
      );
    }

    const body = await req.json();
    const parsed = donationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректная сумма взноса' },
        { status: 422 },
      );
    }

    const user = await getCurrentUser();
    const data = parsed.data;
    const orderNumber = `DON-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const order = await prisma.$transaction(async (tx) => {
      const createdOrder = await tx.order.create({
        data: {
          orderNumber,
          type: 'DONATION',
          status: 'PENDING',
          userId: user?.id ?? null,
          amountKopecks: data.amountKopecks,
          paymentMethod: 'TBANK_CARD',
        },
      });

      await tx.donation.create({
        data: {
          orderId: createdOrder.id,
          userId: user?.id ?? null,
          amountKopecks: data.amountKopecks,
          displayName: data.showPublicly && data.displayName ? data.displayName : null,
          showPublicly: Boolean(data.showPublicly && data.displayName),
          status: 'PENDING',
        },
      });

      return createdOrder;
    });

    const baseUrl = process.env.APP_URL ?? 'http://localhost:3000';
    const paymentInit = await initTBankPayment({
      orderId: order.orderNumber,
      amountKopecks: order.amountKopecks,
      description: 'Добровольная помощь животным — ДоброСанта',
      successUrl: `${baseUrl}/charity?thanks=1`,
      failUrl: `${baseUrl}/charity?failed=1`,
      notificationUrl: `${baseUrl}/api/webhooks/tbank`,
    });

    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: 'TBANK',
        providerOrderId: order.orderNumber,
        paymentId: paymentInit.paymentId,
        paymentUrl: paymentInit.paymentUrl,
        amountKopecks: order.amountKopecks,
        status: paymentInit.status,
      },
    });

    return NextResponse.json(
      {
        orderNumber: order.orderNumber,
        paymentUrl: paymentInit.paymentUrl,
        paymentMode: paymentInit.mode,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('Charity POST error:', error);
    return NextResponse.json({ error: 'Не удалось создать взнос' }, { status: 500 });
  }
}
