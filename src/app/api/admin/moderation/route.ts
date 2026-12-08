import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';
import { tryAtomicReleasePair } from '@/lib/release';
import { paidTariffExpiry } from '@/lib/corporate-access';
import { issueActForPaidOrder } from '@/lib/documents';

const moderationSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('verify_evidence'),
    evidenceId: z.string().uuid(),
    decision: z.enum(['APPROVED', 'REJECTED']),
    note: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal('confirm_bank_transfer'),
    orderId: z.string().uuid(),
    bankTxId: z.string().trim().min(3).max(100),
  }),
  z.object({
    action: z.literal('resolve_ticket'),
    ticketId: z.string().uuid(),
    resolution: z.string().trim().min(4).max(1000),
    releaseHold: z.boolean().optional().default(true),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const staff = await requireRole(['MODERATOR', 'FINANCE', 'SUPERADMIN']);
    const body = await req.json();
    const parsed = moderationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректные параметры' },
        { status: 422 },
      );
    }

    const payload = parsed.data;
    const now = new Date();

    if (payload.action === 'verify_evidence') {
      const evidence = await prisma.evidence.findUnique({
        where: { id: payload.evidenceId },
        include: { assignment: true },
      });
      if (!evidence) {
        return NextResponse.json({ error: 'Доказательство не найдено' }, { status: 404 });
      }

      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${evidence.assignment.pairId} FOR UPDATE`;
        await tx.evidence.update({
          where: { id: evidence.id },
          data: {
            verification: payload.decision,
            moderatorNote: payload.note ?? null,
            verifiedById: staff.id,
            verifiedAt: now,
          },
        });

        if (payload.decision === 'APPROVED' && evidence.stage === 'ARRIVAL_PROOF') {
          await tx.assignment.updateMany({
            where: { id: evidence.assignmentId, status: { notIn: ['RECEIVED', 'COMPLETED', 'CANCELLED'] } },
            data: { status: 'READY_VERIFIED', verifiedAt: now },
          });
        }

        await tx.auditLog.create({
          data: {
            actorId: staff.id,
            action: `EVIDENCE_${payload.decision}`,
            entity: 'Evidence',
            entityId: evidence.id,
            metadata: { stage: evidence.stage, note: payload.note },
          },
        });
      });

      // If arrival proof approved, attempt atomic mutual release!
      let releaseResult = null;
      if (payload.decision === 'APPROVED' && evidence.stage === 'ARRIVAL_PROOF') {
        releaseResult = await tryAtomicReleasePair(evidence.assignment.pairId, staff.id);
      }

      return NextResponse.json({ ok: true, releaseResult });
    }

    if (payload.action === 'confirm_bank_transfer') {
      if (staff.role !== 'FINANCE' && staff.role !== 'SUPERADMIN') {
        return NextResponse.json(
          { error: 'Подтверждать банковские поступления может только финансист или суперадмин' },
          { status: 403 },
        );
      }

      const order = await prisma.order.findUnique({
        where: { id: payload.orderId },
        include: { organization: true, invoices: true },
      });
      if (!order || order.status !== 'AWAITING_TRANSFER') {
        return NextResponse.json({ error: 'Заказ не ожидает банковского перевода' }, { status: 409 });
      }

      await prisma.$transaction(async (tx) => {
        await tx.bankEntry.create({
          data: {
            bankTxId: payload.bankTxId,
            payerName: order.organization?.name ?? 'Покупатель',
            payerInn: order.organization?.inn ?? null,
            amountKopecks: order.amountKopecks,
            purpose: `Оплата по счёту ${order.invoices[0]?.number ?? order.orderNumber}`,
            invoiceNumber: order.invoices[0]?.number ?? null,
            matchedOrderId: order.id,
            status: 'MATCHED',
            receivedAt: now,
          },
        });

        await tx.order.update({
          where: { id: order.id },
          data: { status: 'PAID', paidAt: now },
        });

        await tx.invoice.updateMany({
          where: { orderId: order.id },
          data: { status: 'PAID' },
        });

        if (order.gameId) {
          await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${order.gameId} FOR UPDATE`;
          const game = await tx.game.findUniqueOrThrow({ where: { id: order.gameId } });
          const upgradedPlan = order.type === 'CORPORATE_UPGRADE' && order.planCode
            ? await tx.plan.findUnique({ where: { code: order.planCode } }) : null;
          await tx.game.update({
            where: { id: order.gameId },
            data: { status: game.status === 'AWAITING_PAYMENT' ? 'OPEN' : game.status, tariffExpiresAt: order.type === 'CORPORATE_PLAN' ? paidTariffExpiry(now, game.tariffExpiresAt) : undefined, ...(upgradedPlan ? { planCodeSnapshot: upgradedPlan.code, maxParticipants: upgradedPlan.maxParticipants } : {}) },
          });
        }

        await tx.auditLog.create({
          data: {
            actorId: staff.id,
            action: 'BANK_TRANSFER_CONFIRMED',
            entity: 'Order',
            entityId: order.id,
            metadata: { bankTxId: payload.bankTxId, amountKopecks: order.amountKopecks },
          },
        });
      });

      const act = await issueActForPaidOrder(order.id);
      return NextResponse.json({ ok: true, act });
    }

    if (payload.action === 'resolve_ticket') {
      const ticket = await prisma.ticket.findUnique({ where: { id: payload.ticketId } });
      if (!ticket) {
        return NextResponse.json({ error: 'Обращение не найдено' }, { status: 404 });
      }

      await prisma.$transaction(async (tx) => {
        await tx.ticket.update({
          where: { id: ticket.id },
          data: {
            status: 'RESOLVED',
            resolution: payload.resolution,
            moderatorId: staff.id,
          },
        });

        if (ticket.pairId && payload.releaseHold) {
          await tx.pair.updateMany({
            where: { id: ticket.pairId, status: 'HOLD' },
            data: { status: 'ACTIVE', holdReason: null },
          });
        }

        await tx.notification.create({
          data: {
            userId: ticket.authorId,
            type: 'TICKET_RESOLVED',
            title: `Решение по обращению «${ticket.subject}»`,
            body: payload.resolution,
            link: '/account',
          },
        });
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Неизвестное действие' }, { status: 400 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/admin/moderation', 'Ошибка модерации', 'POST');
  }
}
