import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';

const ticketSchema = z.object({
  category: z.enum(['DELAY', 'DECLINE', 'INVALID_CODE', 'DAMAGE', 'FRAUD', 'CORPORATE', 'OTHER']),
  subject: z.string().trim().min(4, 'Укажите тему обращения').max(140),
  message: z.string().trim().min(10, 'Опишите ситуацию подробнее').max(2000),
  pairId: z.string().uuid().optional().nullable(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const tickets = await prisma.ticket.findMany({
      where: { authorId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ tickets });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/tickets', 'Ошибка загрузки обращений', 'GET');
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = await req.json();
    const parsed = ticketSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Ошибка валидации' },
        { status: 422 },
      );
    }

    const data = parsed.data;
    const ticket = await prisma.$transaction(async (tx) => {
      if (data.pairId) {
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${data.pairId} FOR UPDATE`;
        const pair = await tx.pair.findUnique({ where: { id: data.pairId }, select: { status: true } });
        if (!pair || pair.status === 'CANCELLED') throw new AuthError('Это назначение больше не активно. Обновите страницу игры.', 409);
      }
      const created = await tx.ticket.create({
        data: {
          authorId: user.id,
          pairId: data.pairId ?? null,
          category: data.category,
          subject: data.subject,
          message: data.message,
        },
      });

      // If dispute on a pair, automatically put pair on HOLD to protect both parties
      if (data.pairId && ['INVALID_CODE', 'DAMAGE', 'FRAUD', 'DECLINE'].includes(data.category)) {
        await tx.pair.updateMany({
          where: { id: data.pairId, status: { in: ['ACTIVE', 'RELEASED'] } },
          data: { status: 'HOLD', holdReason: `Открыто обращение (${data.category})` },
        });
      }

      return created;
    });

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/tickets', 'Не удалось отправить обращение', 'POST');
  }
}
