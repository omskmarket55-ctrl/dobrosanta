import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, getCurrentUser } from '@/lib/auth';
import { initTBankPayment } from '@/lib/tbank';
import { getAcquiringConfig, requireAcquiring, charityPaymentsAvailable, liveLedgerOrders } from '@/lib/acquiring-settings';
import { randomUUID } from 'node:crypto';

export const dynamic = 'force-dynamic';

const ALLOWED_DONATION_AMOUNTS_KOPECKS = [10000, 20000, 30000, 40000, 50000] as const;

export async function GET() {
  try {
    const acquiring = await getAcquiringConfig();
    const ledger = { order: liveLedgerOrders(acquiring) };
    const [confirmed, refunded, allocations, shelters, publicDonors] = await Promise.all([
      prisma.donation.aggregate({
        where: { status: { in: ['CONFIRMED', 'REFUNDED'] }, ...ledger },
        _sum: { amountKopecks: true, feeKopecks: true },
        _count: { id: true },
      }),
      prisma.donation.aggregate({
        where: { status: 'REFUNDED', ...ledger },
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
        where: { status: 'CONFIRMED', showPublicly: true, displayName: { not: null }, ...ledger },
        select: { id: true, displayName: true, amountKopecks: true, confirmedAt: true },
        orderBy: { confirmedAt: 'desc' },
        take: 12,
      }),
    ]);

    const collectedKopecks = confirmed._sum.amountKopecks ?? 0;
    const refundedKopecks = refunded._sum.amountKopecks ?? 0;
    // Fee reduces balance only when NOT paid by operator
    const donorPaidFees = await prisma.donation.aggregate({
      where: { status: 'CONFIRMED', feePaidByOp: false, ...ledger },
      _sum: { feeKopecks: true },
    });
    const feesFromFundKopecks = donorPaidFees._sum.feeKopecks ?? 0;
    const transferredKopecks = allocations
      .filter((a) => a.status === 'CONFIRMED')
      .reduce((sum, a) => sum + a.amountKopecks, 0);

    const balanceKopecks =
      collectedKopecks - refundedKopecks - feesFromFundKopecks - transferredKopecks;

    return NextResponse.json({
      paymentsEnabled: charityPaymentsAvailable(acquiring),
      sandboxMode: acquiring.mode !== 'live',
      receiptEmailRequired: acquiring.mode !== 'sandbox' && acquiring.donationReceipts,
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

    return technicalErrorResponse(error, '/api/charity', 'Ошибка загрузки отчётов помощи', 'GET');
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
  receiptEmail: z.string().email('Укажите корректный email для чека').max(64).optional().or(z.literal('')),
});

export async function POST(req: NextRequest) {
  try {
    const acquiring = await requireAcquiring('charity');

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
    if (acquiring.mode !== 'sandbox' && acquiring.donationReceipts && !data.receiptEmail) throw new AuthError('Укажите email для получения чека', 422);
    const orderNumber = `DON-${randomUUID().replace(/-/g, '')}`;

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
      kind: 'charity', receiptEmail: data.receiptEmail || undefined,
    }, acquiring);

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

    return NextResponse.json(
      {
        orderNumber: order.orderNumber,
        paymentUrl: paymentInit.paymentUrl,
        paymentMode: paymentInit.mode,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return technicalErrorResponse(error, '/api/charity', 'Не удалось создать взнос', 'POST');
  }
}
