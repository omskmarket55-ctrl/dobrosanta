import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const staff = await requireRole(['MODERATOR', 'FINANCE', 'SUPERADMIN']);
    const { id } = await context.params;
    const parsed = z.object({ gameId: z.string().uuid(), mode: z.enum(['view', 'edit']) }).safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Некорректный режим кабинета' }, { status: 422 });
    if (parsed.data.mode === 'edit' && staff.role !== 'SUPERADMIN') throw new AuthError('Редактирование доступно только суперадминистратору', 403);
    const game = await prisma.game.findFirst({ where: { id: parsed.data.gameId, organizationId: id, type: 'CORPORATE' } });
    if (!game) throw new AuthError('Игра компании не найдена', 404);
    await prisma.auditLog.create({ data: { actorId: staff.id, action: 'ADMIN_COMPANY_OPENED', entity: 'Game', entityId: game.id, metadata: { organizationId: id, mode: parsed.data.mode } } });
    return NextResponse.json({ url: `/org/${game.id}?adminMode=${parsed.data.mode}` });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return technicalErrorResponse(error, '/api/admin/companies/[id]/access', 'Не удалось открыть кабинет', 'POST');
  }
}
