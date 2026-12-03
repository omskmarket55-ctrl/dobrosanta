import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { decodePickupDetails, parsePickupMetadata, pickupDetailsMetadata } from './pickup-details';
import type { PickupMetadata } from './organizer-exchange';
export async function loadPickupSummaries(rows: Array<{ id: string; detailsMetadata: unknown }>, db: Prisma.TransactionClient = prisma) {
  const metadata = new Map<string, PickupMetadata>();
  const legacy: string[] = [];
  for (const row of rows) { const parsed = parsePickupMetadata(row.detailsMetadata); if (parsed) metadata.set(row.id, parsed); else legacy.push(row.id); }
  for (let offset = 0; offset < legacy.length; offset += 10) {
    const old = await db.pickupSecret.findMany({ where: { id: { in: legacy.slice(offset, offset + 10) } }, select: { id: true, ciphertext: true, iv: true, authTag: true, version: true, updatedAt: true } });
    for (const secret of old) {
      const summary = pickupDetailsMetadata(decodePickupDetails(secret)); metadata.set(secret.id, summary);
      await db.pickupSecret.updateMany({ where: { id: secret.id, version: secret.version }, data: { detailsMetadata: { ...summary }, updatedAt: secret.updatedAt } });
    }
  }
  return metadata;
}
