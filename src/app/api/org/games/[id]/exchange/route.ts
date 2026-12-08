import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, isAdminRole, requireUser } from '@/lib/auth';
import { assertOrgGameAccess } from '@/lib/org-game-access';
import { corporateExpiry, requireCorporateTerm } from '@/lib/corporate-access';
import { loadExchangePairs } from '@/lib/organizer-exchange-data';
import { reminderForGift } from '@/lib/organizer-exchange';
import { loadCorporateRedrawState } from '@/lib/corporate-redraw';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store, max-age=0' };
type Context = { params: Promise<{ id: string }> };
async function access(req: NextRequest, context: Context) {
  const user = await requireUser();
  const { id } = await context.params;
  const game = await prisma.game.findUnique({ where: { id }, include: { organization: { select: { ownerId: true } } } });
  assertOrgGameAccess(game, user.id, user.role);
  if (!game) throw new AuthError('Игра не найдена', 404);
  const expiry = await corporateExpiry(game), isAdmin = isAdminRole(user.role);
  const canEdit = isAdmin ? user.role === 'SUPERADMIN' && req.nextUrl.searchParams.get('adminMode') === 'edit' : !expiry || expiry > new Date();
  return { user, game, isAdmin, canEdit };
}
export async function GET(req: NextRequest, context: Context) {
  try {
    const { user, game, isAdmin, canEdit } = await access(req, context);
    const [pairs, waiting, draw, redraw] = await Promise.all([
      loadExchangePairs(game.id),
      prisma.wish.findMany({ where: { gameId: game.id, status: 'WAITLISTED' }, select: { id: true, user: { select: { firstName: true, lastName: true } }, budgetTier: { select: { title: true } } }, orderBy: { createdAt: 'asc' } }),
      prisma.drawRun.findFirst({ where: { gameId: game.id, status: 'COMPLETED' }, orderBy: { completedAt: 'desc' }, select: { completedAt: true } }),
      loadCorporateRedrawState(game.id).then(s => s.preview),
    ]);
    await prisma.auditLog.create({ data: { actorId: user.id, action: 'ORGANIZER_EXCHANGE_VIEWED', entity: 'Game', entityId: game.id, metadata: { pairsCount: pairs.length, isAdmin } } });
    return NextResponse.json({ serverTime: new Date().toISOString(), access: { isAdmin, canEdit }, game: { id: game.id, title: game.title, status: game.status, drawAt: draw?.completedAt?.toISOString() ?? null }, redraw, pairs, waiting: waiting.map(w => ({ id: w.id, name: `${w.user.firstName} ${w.user.lastName}`.trim(), budget: w.budgetTier.title })) }, { headers });
  } catch (error) { return failed(error); }
}
const reminderSchema = z.object({ assignmentId: z.string().uuid() });
export async function POST(req: NextRequest, context: Context) {
  try {
    const { user, game, isAdmin, canEdit } = await access(req, context);
    if (isAdmin && !canEdit) throw new AuthError('Кабинет открыт только для просмотра', 403);
    if (!isAdmin) await requireCorporateTerm(game);
    const parsed = reminderSchema.safeParse(await req.json());
    if (!parsed.success) throw new AuthError('Выберите подарок для напоминания', 422);
    const assignment = await prisma.assignment.findFirst({ where: { id: parsed.data.assignmentId, gameId: game.id }, select: { pairId: true } });
    if (!assignment) throw new AuthError('Подарок не найден в этой игре', 404);
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Pair" WHERE id = ${assignment.pairId} FOR UPDATE`;
      const [pair] = await loadExchangePairs(game.id, tx, parsed.data.assignmentId);
      if (!pair || !['ACTIVE', 'RELEASED'].includes(pair.status) || pair.openTicketsCount) throw new AuthError('Напоминание недоступно при отмене или открытом обращении', 409);
      const gift = pair.assignments.find(a => a.id === parsed.data.assignmentId);
      const now = new Date(), reminder = gift && reminderForGift(gift, now);
      if (!reminder) throw new AuthError('Для этого подарка напоминание уже не требуется', 409);
      const prefix = `org-reminder:${gift!.id}:`;
      const recent = await tx.outboxEvent.findFirst({ where: { idempotencyKey: { startsWith: prefix }, createdAt: { gt: new Date(now.getTime() - 3600_000) } }, select: { id: true } });
      if (recent) throw new AuthError('Напоминание уже отправлено. Повторить можно через час.', 429);
      const link = `/account?gameId=${game.id}`;
      await tx.outboxEvent.create({ data: { idempotencyKey: prefix + now.toISOString(), eventType: 'ORGANIZER_REMINDER', payload: { gameId: game.id, assignmentId: gift!.id, userId: reminder.userId }, status: 'SENT', processedAt: now } });
      await tx.notification.create({ data: { userId: reminder.userId, type: 'ORGANIZER_REMINDER', title: reminder.title, body: reminder.body, link } });
      await tx.auditLog.create({ data: { actorId: user.id, action: 'ORGANIZER_REMINDER_SENT', entity: 'Assignment', entityId: gift!.id, metadata: { gameId: game.id, recipientId: reminder.userId, isAdmin } } });
      return { message: `Напоминание отправлено: ${reminder.name}. Уведомление появится в личном кабинете участника.` };
    });
    return NextResponse.json(result, { headers });
  } catch (error) { return failed(error); }
}
function failed(error: unknown) {
  if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
  if (error instanceof SyntaxError) return NextResponse.json({ error: 'Некорректный запрос' }, { status: 422, headers });

  return technicalErrorResponse(error, '/api/org/games/[id]/exchange', 'Не удалось загрузить детали обмена', 'UNKNOWN');
}
