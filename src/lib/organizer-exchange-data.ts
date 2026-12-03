import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { decodePickupDetails, parsePickupMetadata, pickupDetailsMetadata } from './pickup-details';
import type { ExchangeGift, ExchangePair, PickupMetadata } from './organizer-exchange';

const personSelect = { id: true, firstName: true, lastName: true, email: true, login: true, phone: true } satisfies Prisma.UserSelect;
const giftSelect = {
  id: true, status: true, giver: { select: personSelect }, recipient: { select: personSelect },
  acceptDeadlineAt: true, shipDeadlineAt: true, acceptedAt: true, shippedAt: true, arrivedAt: true, verifiedAt: true, releasedAt: true, receivedAt: true,
  wish: { select: { title: true, description: true, interests: true, dislikes: true, productLinks: true, pickupPoint: { select: { provider: true, city: true, region: true, address: true, externalId: true, altAddress: true } } } },
  giftOrder: { select: { provider: true, maskedOrderRef: true, estimatedArrival: true, storageUntil: true } },
  pickupSecret: { select: { id: true, detailsMetadata: true, storageUntil: true, updatedAt: true, revokedAt: true } },
  evidences: { orderBy: { createdAt: 'asc' }, select: { id: true, stage: true, verification: true, description: true, moderatorNote: true, createdAt: true, verifiedAt: true } },
} satisfies Prisma.AssignmentSelect;
type GiftRow = Prisma.AssignmentGetPayload<{ select: typeof giftSelect }>;
const date = (d: Date | null) => d?.toISOString() ?? null;

async function pickupSummaries(rows: Array<NonNullable<GiftRow['pickupSecret']>>, db: Prisma.TransactionClient) {
  const metadata = new Map<string, PickupMetadata>();
  const legacy: string[] = [];
  for (const row of rows) {
    const parsed = parsePickupMetadata(row.detailsMetadata);
    if (parsed) metadata.set(row.id, parsed); else legacy.push(row.id);
  }
  // Fetch potentially large encrypted images only for old records, in bounded batches.
  for (let offset = 0; offset < legacy.length; offset += 10) {
    const old = await db.pickupSecret.findMany({ where: { id: { in: legacy.slice(offset, offset + 10) } }, select: { id: true, ciphertext: true, iv: true, authTag: true, version: true, updatedAt: true } });
    for (const secret of old) {
      const summary = pickupDetailsMetadata(decodePickupDetails(secret));
      metadata.set(secret.id, summary);
      // Do not overwrite a concurrent upload or change its actual update timestamp.
      await db.pickupSecret.updateMany({ where: { id: secret.id, version: secret.version }, data: { detailsMetadata: { ...summary }, updatedAt: secret.updatedAt } });
    }
  }
  return metadata;
}
function giftDto(row: GiftRow, metadata: Map<string, PickupMetadata>): ExchangeGift {
  const person = (p: GiftRow['giver']) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`.trim(), email: p.email, login: p.login, phone: p.phone });
  const pickup = row.pickupSecret;
  return {
    id: row.id, status: row.status, giver: person(row.giver), recipient: person(row.recipient),
    acceptDeadlineAt: row.acceptDeadlineAt.toISOString(), shipDeadlineAt: row.shipDeadlineAt.toISOString(),
    acceptedAt: date(row.acceptedAt), shippedAt: date(row.shippedAt), arrivedAt: date(row.arrivedAt), verifiedAt: date(row.verifiedAt), releasedAt: date(row.releasedAt), receivedAt: date(row.receivedAt),
    wish: { title: row.wish.title, description: row.wish.description, interests: row.wish.interests, dislikes: row.wish.dislikes, productLinks: row.wish.productLinks },
    pickupPoint: row.wish.pickupPoint,
    order: row.giftOrder ? { ...row.giftOrder, estimatedArrival: date(row.giftOrder.estimatedArrival), storageUntil: date(row.giftOrder.storageUntil) } : null,
    pickup: pickup ? { ...metadata.get(pickup.id)!, storageUntil: date(pickup.storageUntil), updatedAt: pickup.updatedAt.toISOString(), revoked: Boolean(pickup.revokedAt) } : null,
    evidences: row.evidences.map(e => ({ ...e, createdAt: e.createdAt.toISOString(), verifiedAt: date(e.verifiedAt) })),
  };
}
export async function loadExchangePairs(gameId: string, db: Prisma.TransactionClient = prisma, assignmentId?: string): Promise<ExchangePair[]> {
  const rows = await db.pair.findMany({
    where: { gameId, ...(assignmentId ? { assignments: { some: { id: assignmentId } } } : {}) }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, status: true, holdReason: true, createdAt: true, releasedAt: true, completedAt: true,
      budgetTier: { select: { id: true, title: true, slug: true } },
      _count: { select: { tickets: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } } } },
      assignments: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: giftSelect },
    },
  });
  const summaries = await pickupSummaries(rows.flatMap(r => r.assignments.flatMap(a => a.pickupSecret ? [a.pickupSecret] : [])), db);
  return rows.map((row, i) => ({ id: row.id, number: i + 1, status: row.status, holdReason: row.holdReason?.replace(/\b(INVALID_CODE|DAMAGE|FRAUD|DECLINE|DELAY|CORPORATE|OTHER)\b/g, code => ({ INVALID_CODE: 'неверный код получения', DAMAGE: 'повреждение подарка', FRAUD: 'проверка добросовестности', DECLINE: 'отказ от исполнения', DELAY: 'задержка доставки', CORPORATE: 'вопрос компании', OTHER: 'другой вопрос' }[code] ?? code)) ?? null, openTicketsCount: row._count.tickets, budget: row.budgetTier,
    createdAt: row.createdAt.toISOString(), releasedAt: date(row.releasedAt), completedAt: date(row.completedAt), assignments: row.assignments.map(a => giftDto(a, summaries)),
  }));
}
