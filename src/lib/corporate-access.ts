import { prisma } from './prisma';
import { AuthError } from './auth';

export function paidTariffExpiry(paidAt: Date, current: Date | null = null): Date {
  const end = new Date(paidAt.getTime() + 30 * 24 * 60 * 60 * 1000);
  return current && current > end ? current : end;
}

export async function corporateExpiry(game: { id: string; tariffExpiresAt: Date | null }) {
  if (game.tariffExpiresAt) return game.tariffExpiresAt;
  const paid = await prisma.order.findFirst({
    where: { gameId: game.id, type: 'CORPORATE_PLAN', status: 'PAID', paidAt: { not: null } },
    orderBy: { paidAt: 'desc' }, select: { paidAt: true },
  });
  return paid?.paidAt ? paidTariffExpiry(paid.paidAt) : null;
}

export async function requireCorporateTerm(game: { id: string; type: string; tariffExpiresAt: Date | null }) {
  if (game.type !== 'CORPORATE') return;
  const until = await corporateExpiry(game);
  if (until && until <= new Date()) throw new AuthError('Срок тарифа истёк. Обратитесь к администратору для продления.', 402);
}
