import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { decodePickupDetails, visiblePickupDetails } from '@/lib/pickup-details';

export const dynamic = 'force-dynamic';

/**
 * Strictly guarded pickup secret endpoint (Section 06, 07, T06, T07).
 * - Only accessible to the assignment's recipientId.
 * - Returns 403 unless BOTH assignment.status === 'RELEASED' and pair.status === 'RELEASED',
 *   no open disputes, secret is non-revoked, and storageUntil > now.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: assignmentId } = await context.params;

    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        pair: {
          include: {
            tickets: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } },
          },
        },
        pickupSecret: true,
        giftOrder: { select: { provider: true, maskedOrderRef: true, storageUntil: true } },
      },
    });

    if (!assignment) {
      return NextResponse.json({ error: 'Назначение не найдено' }, { status: 404 });
    }

    // Strict IDOR protection (T07): ONLY the recipient can view the pickup secret
    if (assignment.recipientId !== user.id) {
      return NextResponse.json({ error: 'Доступ к данным выдачи запрещён' }, { status: 403 });
    }

    // Strict release gate (T06)
    if (
      assignment.status !== 'RELEASED' &&
      assignment.status !== 'RECEIVED' &&
      assignment.status !== 'COMPLETED'
    ) {
      return NextResponse.json(
        { error: 'Данные выдачи закрыты до взаимного подтверждения обеих сторон' },
        { status: 403 },
      );
    }

    if (!['RELEASED', 'COMPLETED'].includes(assignment.pair.status) || assignment.pair.tickets.length > 0) {
      return NextResponse.json(
        { error: 'Доступ к данным выдачи приостановлен до завершения проверки обращения' },
        { status: 403 },
      );
    }

    if (!assignment.pickupSecret || assignment.pickupSecret.revokedAt) {
      return NextResponse.json({ error: 'Действительные данные выдачи отсутствуют' }, { status: 404 });
    }

    if (!assignment.pickupSecret.storageUntil || assignment.pickupSecret.storageUntil <= new Date()) {
      return NextResponse.json(
        { error: 'Срок хранения заказа в ПВЗ истёк. Обратитесь в поддержку для согласования.' },
        { status: 403 },
      );
    }

    const details = visiblePickupDetails(decodePickupDetails(assignment.pickupSecret), new Date());

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'PICKUP_SECRET_VIEWED',
        entity: 'Assignment',
        entityId: assignment.id,
        metadata: { version: assignment.pickupSecret.version },
      },
    });

    return NextResponse.json(
      {
        ...details,
        serverTime: new Date().toISOString(),
        instructions: assignment.pickupSecret.instructions,
        storageUntil: assignment.pickupSecret.storageUntil.toISOString(),
        provider: assignment.giftOrder?.provider ?? null,
        maskedOrderRef: assignment.giftOrder?.maskedOrderRef ?? null,
      },
      {
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/assignments/[id]/pickup', 'Ошибка получения данных выдачи', 'GET');
  }
}
