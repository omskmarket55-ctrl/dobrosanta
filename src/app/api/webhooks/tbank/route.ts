import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { verifyTBankWebhookToken } from '@/lib/tbank';
import { getAcquiringConfig, paymentCredentials } from '@/lib/acquiring-settings';
import { paidTariffExpiry } from '@/lib/corporate-access';
import { issueActForPaidOrder } from '@/lib/documents';

const schema = z.object({ TerminalKey: z.string().min(1).max(64), OrderId: z.string().min(1).max(80), PaymentId: z.union([z.string().min(1).max(80), z.number().int().positive()]), Amount: z.number().int().positive(), Status: z.string().min(1).max(40), Token: z.string().regex(/^[a-f0-9]{64}$/i), Success: z.boolean().optional() }).passthrough();
const ok = () => new NextResponse('OK', { status: 200 });
export async function POST(req: NextRequest) {
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid notification' }, { status: 403 });
    const payload = parsed.data;
    const paymentId = String(payload.PaymentId);
    // Bind to the exact payment initiated by this site, never create payments from callbacks.
    const payment = await prisma.payment.findUnique({ where: { paymentId }, include: { order: true } });
    if (!payment || payment.provider !== 'TBANK' || payment.providerOrderId !== payload.OrderId || payment.amountKopecks !== payload.Amount || payment.order.amountKopecks !== payload.Amount || payment.order.paymentMethod !== 'TBANK_CARD') return NextResponse.json({ error: 'Unknown payment or amount' }, { status: 403 });
    const credentials = await paymentCredentials(payment);
    if (!credentials || credentials.terminalKey !== payload.TerminalKey || !verifyTBankWebhookToken(payload, credentials.password)) return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
    const current = await getAcquiringConfig();
    const originalMode = payment.acquiringMode === 'legacy' ? (process.env.TBANK_MODE === 'live' ? 'live' : 'sandbox') : payment.acquiringMode;
    // Old demo/test notifications cannot activate orders once real payments are enabled.
    if (originalMode !== 'live' && originalMode !== current.mode) return NextResponse.json({ error: 'Payment environment mismatch' }, { status: 403 });
    const status = payload.Status;
    if (['CONFIRMED', 'REFUNDED'].includes(status) && payload.Success !== true) return NextResponse.json({ error: 'Unsuccessful notification' }, { status: 403 });
    const safePayload = { TerminalKey: payload.TerminalKey, OrderId: payload.OrderId, PaymentId: paymentId, Amount: payload.Amount, Status: status, ...(payload.Success !== undefined ? { Success: payload.Success } : {}) };
    const now = new Date();
    await prisma.$transaction(async tx => {
      if (payment.order.gameId) await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${payment.order.gameId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${payment.orderId} FOR UPDATE`;
      const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
      // Duplicate/out-of-order callbacks cannot extend a tariff twice or undo a refund.
      if (['REFUNDED', 'PARTIAL_REFUND'].includes(order.status) || (order.status === 'PAID' && status !== 'REFUNDED')) return;
      await tx.payment.update({ where: { id: payment.id }, data: { status, rawPayload: safePayload } });
      if (status === 'CONFIRMED') {
        if (order.status === 'CANCELLED') return;
        await tx.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: now } });
        if (order.type === 'CORPORATE_PLAN' && order.gameId) {
          await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${order.gameId} FOR UPDATE`;
          const game = await tx.game.findUniqueOrThrow({ where: { id: order.gameId } });
          await tx.game.update({ where: { id: game.id }, data: { status: game.status === 'AWAITING_PAYMENT' ? 'OPEN' : game.status, tariffExpiresAt: paidTariffExpiry(now, game.tariffExpiresAt) } });
          await tx.invoice.updateMany({ where: { orderId: order.id }, data: { status: 'PAID' } });
        } else if (order.type === 'CORPORATE_UPGRADE' && order.gameId && order.planCode) {
          const plan = await tx.plan.findUniqueOrThrow({ where: { code: order.planCode } });
          await tx.game.update({ where: { id: order.gameId }, data: { planCodeSnapshot: plan.code, maxParticipants: plan.maxParticipants } });
          await tx.invoice.updateMany({ where: { orderId: order.id }, data: { status: 'PAID' } });
        } else if (order.type === 'DONATION') {
          await tx.donation.updateMany({ where: { orderId: order.id }, data: { status: 'CONFIRMED', confirmedAt: now } });
        }
        await tx.auditLog.create({ data: { action: 'TBANK_PAYMENT_CONFIRMED', entity: 'Order', entityId: order.id, metadata: { orderType: order.type, amountKopecks: order.amountKopecks, paymentId, mode: originalMode } } });
      } else if (['REJECTED', 'DEADLINE_EXPIRED', 'CANCELED', 'REVERSED'].includes(status)) {
        await tx.order.update({ where: { id: order.id }, data: { status: status === 'DEADLINE_EXPIRED' ? 'EXPIRED' : 'FAILED' } });
        if (order.type === 'DONATION') await tx.donation.updateMany({ where: { orderId: order.id }, data: { status: 'FAILED' } });
      } else if (status === 'REFUNDED') {
        await tx.order.update({ where: { id: order.id }, data: { status: 'REFUNDED' } });
        if (order.type === 'DONATION') await tx.donation.updateMany({ where: { orderId: order.id }, data: { status: 'REFUNDED', refundedAt: now } });
      }
    });
    // Retry act issuance after a duplicate CONFIRMED if a previous attempt failed after commit.
    if (status === 'CONFIRMED' && ['CORPORATE_PLAN', 'CORPORATE_UPGRADE'].includes(payment.order.type)) {
      const paid = await prisma.order.findUnique({ where: { id: payment.orderId }, select: { status: true } });
      if (paid?.status === 'PAID') await issueActForPaidOrder(payment.orderId);
    }
    return ok();
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    return technicalErrorResponse(error, '/api/webhooks/tbank', 'Webhook processing error', 'POST');
  }
}
