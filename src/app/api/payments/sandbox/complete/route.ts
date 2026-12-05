import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { computeTBankToken } from '@/lib/tbank';
import { getAcquiringConfig } from '@/lib/acquiring-settings';

const completeSchema = z.object({
  orderId: z.string().min(3),
  paymentId: z.string().min(3),
  outcome: z.enum(['CONFIRMED', 'REJECTED']),
});

/**
 * Sandbox-only checkout completion helper.
 * Disabled automatically when TBANK_MODE=live.
 * Generates a real T-Bank SHA-256 Token and invokes the internal webhook handler.
 */
export async function POST(req: NextRequest) {
  const config = await getAcquiringConfig();
  if (config.mode !== 'sandbox' || !config.enabled) {
    return NextResponse.json({ error: 'Sandbox disabled in live mode' }, { status: 403 });
  }

  const body = await req.json();
  const parsed = completeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Некорректные параметры sandbox-оплаты' }, { status: 422 });
  }

  const payment = await prisma.payment.findUnique({
    where: { paymentId: parsed.data.paymentId }, include: { order: true },
  });
  if (!payment || payment.providerOrderId !== parsed.data.orderId || !payment.paymentId?.startsWith('sbx_') || !['sandbox', 'legacy'].includes(payment.acquiringMode)) {
    return NextResponse.json({ error: 'Заказ не найден' }, { status: 404 });
  }
  const order = payment.order;

  const terminalKey = 'DemoTerminalKey';
  const password = 'DemoTerminalPassword';

  const webhookPayload: Record<string, unknown> = {
    TerminalKey: terminalKey,
    OrderId: payment.providerOrderId,
    Success: parsed.data.outcome === 'CONFIRMED',
    Status: parsed.data.outcome,
    PaymentId: parsed.data.paymentId,
    ErrorCode: parsed.data.outcome === 'CONFIRMED' ? '0' : '100',
    Amount: order.amountKopecks,
  };
  webhookPayload.Token = computeTBankToken(webhookPayload, password);

  // Forward to our own /api/webhooks/tbank handler to exercise the exact production verification path
  const baseUrl = process.env.APP_URL ?? 'http://localhost:3000';
  const webhookRes = await fetch(`${baseUrl}/api/webhooks/tbank`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(webhookPayload),
  });

  if (!webhookRes.ok) {
    return technicalErrorResponse(new Error('Sandbox webhook request failed'), '/api/payments/sandbox/complete', 'Не удалось обработать тестовую оплату', 'POST');
  }

  return NextResponse.json({
    ok: true,
    redirectUrl:
      order.type === 'DONATION'
        ? `/charity?thanks=${parsed.data.outcome === 'CONFIRMED' ? '1' : '0'}`
        : order.gameId
          ? `/org/${order.gameId}?payment=${parsed.data.outcome === 'CONFIRMED' ? 'ok' : 'failed'}`
          : '/account',
  });
}
