import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';

export interface CorporateRedrawPreview {
  previousDrawRunId: string | null;
  available: boolean;
  reason: string | null;
  totalEligible: number;
  expectedPairs: number;
  expectedWaitlist: number;
}

/** No purchase or delivery may be discarded by an organizer's redraw. */
export function redrawBlockedReason(input: {
  gameType: string; gameStatus: string; hasPreviousDraw: boolean;
  pairs: Array<{ status: string; openTickets: number; assignments: Array<{ status: string; hasOrder: boolean; hasEvidence: boolean }> }>;
}): string | null {
  if (input.gameType !== 'CORPORATE') return 'Повторная жеребьёвка доступна только для закрытых игр компаний.';
  if (input.gameStatus !== 'DRAWN' || !input.hasPreviousDraw) return 'Сначала проведите первую жеребьёвку в действующей игре.';
  if (input.pairs.some(p => p.status !== 'ACTIVE' || p.openTickets > 0)) return 'Повторная жеребьёвка недоступна при удержании пары или открытом обращении.';
  if (input.pairs.some(p => p.assignments.some(a => !['ASSIGNED', 'ACCEPTED'].includes(a.status) || a.hasOrder || a.hasEvidence))) return 'Повторная жеребьёвка доступна только до оформления и отправки подарков.';
  return null;
}

export async function loadCorporateRedrawState(gameId: string, db: Prisma.TransactionClient = prisma) {
  const game = await db.game.findUniqueOrThrow({ where: { id: gameId } });
  const previous = await db.drawRun.findFirst({ where: { gameId, status: 'COMPLETED' }, orderBy: [{ completedAt: 'desc' }, { id: 'desc' }] });
  // Every current pair is checked, including any irregular legacy assignments.
  const pairs = await db.pair.findMany({ where: { gameId, status: { not: 'CANCELLED' } }, select: {
    status: true, _count: { select: { tickets: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } } } },
    assignments: { select: { status: true, giftOrder: { select: { id: true } }, _count: { select: { evidences: true } } } },
  } });
  const wishes = await db.wish.findMany({ where: {
    gameId, status: { in: ['ACTIVE', 'LOCKED', 'MATCHED', 'WAITLISTED'] },
    user: { status: 'ACTIVE' }, membership: { status: 'ACTIVE' },
    ...(game.deliveryMode === 'PICKUP_POINT' ? { pickupPoint: { is: { confirmed: true } } } : {}),
  }, select: { id: true, userId: true, budgetTierId: true }, orderBy: { id: 'asc' } });
  const entries = wishes.map(w => ({ wishId: w.id, userId: w.userId, budgetTierId: w.budgetTierId }));
  const counts = new Map<string, number>();
  for (const w of entries) counts.set(w.budgetTierId, (counts.get(w.budgetTierId) ?? 0) + 1);
  const expectedPairs = [...counts.values()].reduce((s, n) => s + Math.floor(n / 2), 0);
  const reason = redrawBlockedReason({ gameType: game.type, gameStatus: game.status, hasPreviousDraw: Boolean(previous), pairs: pairs.map(p => ({ status: p.status, openTickets: p._count.tickets, assignments: p.assignments.map(a => ({ status: a.status, hasOrder: Boolean(a.giftOrder), hasEvidence: a._count.evidences > 0 })) })) })
    ?? (expectedPairs === 0 ? 'Нужны хотя бы две действующие заявки в одном диапазоне стоимости.' : null);
  const preview: CorporateRedrawPreview = { previousDrawRunId: previous?.id ?? null, available: !reason, reason, totalEligible: entries.length, expectedPairs, expectedWaitlist: entries.length - expectedPairs * 2 };
  return { entries, preview };
}
