import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyTBankWebhookToken } from '@/lib/tbank';
import { paidTariffExpiry } from '@/lib/corporate-access';
import { issueActForPaidOrder } from '@/lib/documents';

/**
 * T-Bank Acquiring webhook handler (Section 09 & T09).
 * - Verifies SHA-256 Token using terminal password.
 * - Verifies TerminalKey, OrderId, Amount (kopecks).
 * - Idempotent: repeated CONFIRMED webhooks do NOT double-activate or create duplicate acts.
 * - Strictly separates CORPORATE_PLAN / CORPORATE_UPGRADE from DONATION.
 * - Responds with plain text "OK" per official T-Bank protocol.
 */
export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json()) as Record<string, unknown>;

    const terminalKey = String(payload.TerminalKey ?? '');
    const expectedTerminal = process.env.TBANK_TERMINAL_KEY ?? 'DemoTerminalKey';
    if (terminalKey !== expectedTerminal) {
      return NextResponse.json({ error: 'Invalid TerminalKey' }, { status: 403 });
    }

    if (!verifyTBankWebhookToken(payload)) {
      return NextResponse.json({ error: 'Invalid Token signature' }, { status: 403 });
    }

    const orderNumber = String(payload.OrderId ?? '');
    const paymentId = String(payload.PaymentId ?? '');
    const status = String(payload.Status ?? '');
    const amountKopecks = Number(payload.Amount ?? 0);

    const order = await prisma.order.findUnique({
      where: { orderNumber },
      include: { game: true, donation: true },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    if (order.amountKopecks !== amountKopecks) {
      await prisma.auditLog.create({
        data: {
          action: 'TBANK_AMOUNT_MISMATCH',
          entity: 'Order',
          entityId: order.id,
          metadata: { expected: order.amountKopecks, received: amountKopecks, paymentId },
        },
      });
      return NextResponse.json({ error: 'Amount mismatch' }, { status: 400 });
    }

    const now = new Date();

    // Update Payment record
    await prisma.payment.upsert({
      where: { paymentId: paymentId || `evt_${order.id}` },
      create: {
        orderId: order.id,
        provider: 'TBANK',
        providerOrderId: orderNumber,
        paymentId: paymentId || `evt_${order.id}`,
        amountKopecks,
        status,
        rawPayload: payload as object,
      },
      update: {
        status,
        rawPayload: payload as object,
      },
    });

    if (status === 'CONFIRMED') {
      // Idempotency check
      if (order.status === 'PAID') {
        return new NextResponse('OK', { status: 200 });
      }

      await prisma.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: order.id },
          data: { status: 'PAID', paidAt: now },
        });

        if (order.type === 'CORPORATE_PLAN' && order.gameId) {
          await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${order.gameId} FOR UPDATE`;
          const game = await tx.game.findUniqueOrThrow({ where: { id: order.gameId } });
          await tx.game.update({
            where: { id: order.gameId },
            data: { status: game.status === 'AWAITING_PAYMENT' ? 'OPEN' : game.status, tariffExpiresAt: paidTariffExpiry(now, game.tariffExpiresAt) },
          });
          await tx.invoice.updateMany({
            where: { orderId: order.id },
            data: { status: 'PAID' },
          });
        } else if (order.type === 'CORPORATE_UPGRADE' && order.gameId && order.planCode) {
          const upgradedPlan = await tx.plan.findUnique({ where: { code: order.planCode } });
          if (upgradedPlan) {
            await tx.game.update({
              where: { id: order.gameId },
              data: {
                planCodeSnapshot: upgradedPlan.code,
                maxParticipants: upgradedPlan.maxParticipants,
              },
            });
          }
          await tx.invoice.updateMany({
            where: { orderId: order.id },
            data: { status: 'PAID' },
          });
        } else if (order.type === 'DONATION') {
          await tx.donation.updateMany({
            where: { orderId: order.id },
            data: { status: 'CONFIRMED', confirmedAt: now },
          });
        }

        await tx.auditLog.create({
          data: {
            action: 'TBANK_PAYMENT_CONFIRMED',
            entity: 'Order',
            entityId: order.id,
            metadata: { orderType: order.type, amountKopecks, paymentId },
          },
        });
      });

      // Automatically issue Act for paid corporate access (Section 10)
      if (order.type === 'CORPORATE_PLAN' || order.type === 'CORPORATE_UPGRADE') {
        await issueActForPaidOrder(order.id);
      }
    } else if (status === 'REJECTED' || status === 'DEADLINE_EXPIRED') {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: status === 'REJECTED' ? 'FAILED' : 'EXPIRED' },
      });
      if (order.type === 'DONATION') {
        await prisma.donation.updateMany({
          where: { orderId: order.id },
          data: { status: 'FAILED' },
        });
      }
    } else if (status === 'REFUNDED') {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'REFUNDED' },
      });
      if (order.type === 'DONATION') {
        await prisma.donation.updateMany({
          where: { orderId: order.id },
          data: { status: 'REFUNDED', refundedAt: now },
        });
      }
    }

    return new NextResponse('OK', { status: 200 });
  } catch (error) {

    return technicalErrorResponse(error, '/api/webhooks/tbank', 'Webhook processing error', 'POST');
  }
}
