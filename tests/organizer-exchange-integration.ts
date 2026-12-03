/** Run only against the local fixture created by corporate-options.mjs. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Prisma, PrismaClient } from '@prisma/client';
import { encryptPickupSecret } from '../src/lib/crypto';
async function main() {
const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname), 'Local test server required');
assert.ok(['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL!).hostname), 'Local test DB required');
const file = process.env.PICKUP_E2E_ACCESS_FILE;
assert.ok(file, 'Set PICKUP_E2E_ACCESS_FILE to the local integration fixture');
const fixture = JSON.parse(await readFile(file, 'utf8'));
const db = new PrismaClient();
const game = await db.game.findUniqueOrThrow({ where: { id: fixture.gameId }, include: { organization: true } });
assert.ok(game.organization?.name.startsWith('Корпоративный тест '), 'Use a disposable test company');
const before = await db.pickupSecret.findUniqueOrThrow({ where: { assignmentId: fixture.allPeople[0].assignment } });
const headers = { Cookie: fixture.ownerCookies.map(([key, value]: [string, string]) => `${key}=${value}`).join('; '), 'Content-Type': 'application/json' };
const url = `${base}/api/org/games/${game.id}/exchange`;
try {
  const legacy = encryptPickupSecret('LEGACY-METADATA-CODE');
  await db.pickupSecret.update({ where: { id: before.id }, data: { ...legacy, detailsMetadata: Prisma.DbNull, updatedAt: before.updatedAt } });
  const response = await fetch(url, { headers });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  const body = await response.text();
  assert.ok(!body.includes('LEGACY-METADATA-CODE'), 'Legacy plaintext never enters organizer DTO');
  const gift = JSON.parse(body).pairs.flatMap((p: { assignments: Array<{ id: string }> }) => p.assignments).find((g: { id: string }) => g.id === before.assignmentId);
  assert.equal(gift.pickup.hasCode, true); assert.equal(gift.pickup.hasQr, false);
  const after = await db.pickupSecret.findUniqueOrThrow({ where: { id: before.id } });
  assert.equal(after.version, before.version); assert.equal(after.updatedAt.toISOString(), before.updatedAt.toISOString());
  assert.ok(after.detailsMetadata);
  await db.game.update({ where: { id: game.id }, data: { tariffExpiresAt: new Date(Date.now() - 60_000) } });
  const expiredView = await fetch(url, { headers }); assert.equal(expiredView.status, 200); assert.equal((await expiredView.json()).access.canEdit, false);
  const expiredAction = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ assignmentId: before.assignmentId }) }); assert.equal(expiredAction.status, 402);
  console.log('PASS organizer legacy metadata: private plaintext migration, version/timestamp preservation, no-store and expired-tariff read-only access');
} finally {
  await db.pickupSecret.update({ where: { id: before.id }, data: { ciphertext: before.ciphertext, iv: before.iv, authTag: before.authTag, detailsMetadata: before.detailsMetadata === null ? Prisma.DbNull : before.detailsMetadata as Prisma.InputJsonValue, updatedAt: before.updatedAt } });
  await db.game.update({ where: { id: game.id }, data: { tariffExpiresAt: game.tariffExpiresAt } });
  await db.$disconnect();
}

}
main().catch(error => { console.error(error); process.exitCode = 1; });
