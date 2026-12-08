/** Local PostgreSQL + running app only. Synthetic records are removed in finally. */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient, type GameType, type UserRole } from '@prisma/client';
import QRCode from 'qrcode';
import { hashPassword, sha256, encryptPickupSecret } from '../src/lib/crypto';
import { decodePickupDetails, encodePickupDetails } from '../src/lib/pickup-details';

const db = new PrismaClient(), base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
async function main() {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(process.env.DATABASE_URL!).hostname));
  const users: string[] = [], games: string[] = []; let organizationId: string | undefined;
  async function person(role: UserRole = 'USER') {
    const user = await db.user.create({ data: { email: `direct-pickup-${randomUUID()}@example.invalid`, passwordHash: hashPassword('Synthetic-Pickup-Test'), firstName: 'Проверка', lastName: role, role, isTestAccount: true, isAdultConfirmed: true } });
    users.push(user.id);
    const token = randomBytes(32).toString('base64url');
    await db.session.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600000) } });
    return { ...user, cookie: `ds_session=${token}` };
  }
  async function req(path: string, cookie?: string, data?: object) {
    const r = await fetch(base + path, { method: data ? 'POST' : 'GET', headers: { ...(cookie ? { Cookie: cookie } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
    return { status: r.status, data: await r.json(), cache: r.headers.get('cache-control') };
  }
  try {
    const a = await person(), b = await person(), outsider = await person(), admin = await person('SUPERADMIN');
    const org = await db.organization.create({ data: { ownerId: a.id, name: 'Проверка прямого получения' } }); organizationId = org.id;
    const season = await db.season.findFirstOrThrow({ orderBy: { createdAt: 'desc' }, include: { budgetTiers: true } });
    async function game(type: GameType) {
      const g = await db.game.create({ data: { seasonId: season.id, organizationId: type === 'CORPORATE' ? org.id : null, type, status: 'DRAWN', title: 'Проверка получения', registrationEndsAt: new Date(), drawScheduledAt: new Date() } }); games.push(g.id);
      const draw = await db.drawRun.create({ data: { gameId: g.id, idempotencyKey: randomUUID(), snapshotHash: 'direct-pickup-test', status: 'COMPLETED', totalEligible: 2, pairsCreated: 1 } });
      const pair = await db.pair.create({ data: { gameId: g.id, drawRunId: draw.id, budgetTierId: season.budgetTiers[0].id } });
      const wishes = [];
      for (const p of [a, b]) {
        const membership = await db.gameMembership.create({ data: { gameId: g.id, userId: p.id } });
        wishes.push(await db.wish.create({ data: { gameId: g.id, membershipId: membership.id, userId: p.id, budgetTierId: season.budgetTiers[0].id, title: 'Подарок', description: 'Проверка данных получения', status: 'MATCHED', productLinks: [], pickupPoint: { create: { city: 'Омск', region: 'Омская область', provider: 'OZON', address: 'Тестовый пункт 5', externalId: 'TEST-PVZ' } } } }));
      }
      const assignments = [];
      for (const [i, p] of [a, b].entries()) assignments.push(await db.assignment.create({ data: { gameId: g.id, pairId: pair.id, giverId: p.id, recipientId: [b, a][i].id, wishId: wishes[1 - i].id, status: 'ACCEPTED', acceptedAt: new Date(), acceptDeadlineAt: new Date(Date.now() + 86400000), shipDeadlineAt: new Date(Date.now() + 172800000) } }));
      return { ...g, pair, assignments };
    }
    const corp = await game('CORPORATE'), pub = await game('PUBLIC'), [gift, other] = corp.assignments;
    const pickup = `/api/assignments/${gift.id}/pickup`, edit = `/api/assignments/${gift.id}/pickup-details`, action = `/api/assignments/${gift.id}/action`;
    const dash = () => req(`/api/games/${corp.id}/dashboard`, b.cookie);
    assert.equal((await req(pickup, b.cookie)).status, 404);
    assert.equal((await req(action, b.cookie, { action: 'received' })).status, 409);
    const qr = await QRCode.toDataURL('SYNTHETIC-DIRECT-PICKUP');
    assert.equal((await req(edit, a.cookie, { pickupCode: 'DIRECT-CODE', pickupQr: qr })).status, 200);
    let r = await req(pickup, b.cookie);
    assert.equal(r.status, 200); assert.equal(r.data.pickupCode, 'DIRECT-CODE'); assert.equal(r.data.pickupQr, qr); assert.equal(r.data.storageUntil, null); assert.match(r.cache ?? '', /no-store/);
    let d = (await dash()).data;
    assert.equal(d.receiving.canViewPickupSecret, true); assert.equal(d.receiving.canConfirmReceived, false); assert.equal(d.receiving.pickupPoint.address, 'Тестовый пункт 5');
    assert.ok(!Object.hasOwn(d.receiving, 'giver')); assert.ok(!Object.hasOwn(d.receiving, 'giverId'));
    for (const privateValue of ['DIRECT-CODE', qr, 'ciphertext', 'authTag']) assert.ok(!JSON.stringify(d).includes(privateValue));
    for (const [cookie, status] of [[undefined, 401], [a.cookie, 403], [outsider.cookie, 403]] as const) assert.equal((await req(pickup, cookie)).status, status);
    await db.gameMembership.update({ where: { gameId_userId: { gameId: corp.id, userId: b.id } }, data: { status: 'REMOVED' } });
    assert.equal((await req(pickup, b.cookie)).status, 403);
    await db.gameMembership.update({ where: { gameId_userId: { gameId: corp.id, userId: b.id } }, data: { status: 'ACTIVE' } });
    await db.pickupSecret.update({ where: { assignmentId: gift.id }, data: { revokedAt: new Date() } });
    assert.equal((await req(pickup, b.cookie)).status, 404);
    assert.equal((await dash()).data.receiving.canViewPickupSecret, false);
    assert.equal((await req(edit, a.cookie, { pickupCode: 'UPDATED-DIRECT-CODE' })).status, 200);
    assert.equal((await req(pickup, b.cookie)).data.pickupCode, 'UPDATED-DIRECT-CODE');
    await db.pair.update({ where: { id: corp.pair.id }, data: { status: 'HOLD' } });
    assert.equal((await req(pickup, b.cookie)).status, 403);
    await db.pair.update({ where: { id: corp.pair.id }, data: { status: 'ACTIVE' } });
    const ticket = await db.ticket.create({ data: { authorId: b.id, pairId: corp.pair.id, category: 'INVALID_CODE', subject: 'Тест', message: 'Тест' } });
    assert.equal((await req(pickup, b.cookie)).status, 403);
    await db.ticket.delete({ where: { id: ticket.id } });
    const secret = await db.pickupSecret.findUniqueOrThrow({ where: { assignmentId: gift.id } }), expired = decodePickupDetails(secret);
    expired.qr!.expiresAt = new Date(Date.now() - 60000).toISOString();
    await db.pickupSecret.update({ where: { assignmentId: gift.id }, data: { ...encryptPickupSecret(encodePickupDetails(expired)), storageUntil: new Date(Date.now() - 60000) } });
    r = await req(pickup, b.cookie); assert.equal(r.status, 200); assert.equal(r.data.pickupQr, null); assert.equal(r.data.qrExpired, true); assert.equal(r.data.pickupCode, 'UPDATED-DIRECT-CODE'); assert.equal(r.data.storageExpired, true);
    await db.pickupSecret.update({ where: { assignmentId: gift.id }, data: { storageUntil: null } });
    assert.equal((await req(action, a.cookie, { action: 'shipped', provider: 'OZON', maskedOrderRef: 'ORDER-TEST-1' })).status, 200);
    d = (await dash()).data; assert.equal(d.receiving.canConfirmReceived, true); assert.equal(d.receiving.giftOrder.maskedOrderRef, 'ORDER-TEST-1');
    assert.equal((await req(action, b.cookie, { action: 'received' })).status, 200);
    assert.equal((await db.assignment.findUniqueOrThrow({ where: { id: gift.id } })).status, 'RECEIVED');
    assert.equal((await db.assignment.findUniqueOrThrow({ where: { id: other.id } })).status, 'ACCEPTED');
    const evidence = await db.evidence.create({ data: { assignmentId: gift.id, stage: 'ARRIVAL_PROOF', fileRef: 'private://test', mimeType: 'text/plain' } });
    assert.equal((await req('/api/admin/moderation', admin.cookie, { action: 'verify_evidence', evidenceId: evidence.id, decision: 'APPROVED' })).status, 200);
    assert.equal((await db.assignment.findUniqueOrThrow({ where: { id: gift.id } })).status, 'RECEIVED', 'Late moderation must not undo receipt');
    // Concurrent opposite receipts must finish the pair exactly once, including office exchange without codes.
    await db.assignment.updateMany({ where: { pairId: corp.pair.id }, data: { status: 'SHIPPED' } });
    const receipts = await Promise.all([req(action, b.cookie, { action: 'received' }), req(`/api/assignments/${other.id}/action`, a.cookie, { action: 'received' })]);
    assert.ok(receipts.every(x => x.status === 200));
    assert.equal((await db.pair.findUniqueOrThrow({ where: { id: corp.pair.id } })).status, 'COMPLETED');
    assert.ok((await db.assignment.findMany({ where: { pairId: corp.pair.id } })).every(x => x.status === 'COMPLETED'));
    const notificationCount = await db.notification.count({ where: { userId: { in: [a.id, b.id] }, type: 'GIFT_RECEIVED' } });
    assert.equal((await req(action, b.cookie, { action: 'received' })).status, 200);
    assert.equal(await db.notification.count({ where: { userId: { in: [a.id, b.id] }, type: 'GIFT_RECEIVED' } }), notificationCount);
    const publicGift = pub.assignments[0], publicPickup = `/api/assignments/${publicGift.id}/pickup`;
    await db.pickupSecret.create({ data: { assignmentId: publicGift.id, ...encryptPickupSecret('PUBLIC-CODE'), storageUntil: new Date(Date.now() + 86400000) } });
    assert.equal((await req(publicPickup, b.cookie)).status, 403);
    assert.equal((await req(`/api/assignments/${publicGift.id}/action`, b.cookie, { action: 'received' })).status, 409);
    await db.assignment.update({ where: { id: publicGift.id }, data: { status: 'RELEASED' } });
    assert.equal((await req(publicPickup, b.cookie)).status, 403);
    await db.pair.update({ where: { id: pub.pair.id }, data: { status: 'RELEASED' } });
    assert.equal((await req(publicPickup, b.cookie)).status, 200);
    await db.pickupSecret.update({ where: { assignmentId: publicGift.id }, data: { storageUntil: new Date(Date.now() - 60000) } });
    assert.equal((await req(publicPickup, b.cookie)).status, 403);
    const logs = JSON.stringify(await db.auditLog.findMany({ where: { actorId: { in: users } } }));
    const notifications = JSON.stringify(await db.notification.findMany({ where: { userId: { in: users } } }));
    for (const value of ['DIRECT-CODE', qr]) { assert.ok(!logs.includes(value)); assert.ok(!notifications.includes(value)); }
    assert.ok(!notifications.includes('после взаимной проверки'));
    console.log('PASS direct corporate pickup: immediate code/QR without dates or mutual verification, private DTO, membership/IDOR, revocation/hold/dispute, QR/storage expiry, independent receipt, concurrent completion, idempotency, late moderation and unchanged public gates');
  } finally {
    await db.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await db.ticket.deleteMany({ where: { pair: { gameId: { in: games } } } });
    await db.assignment.deleteMany({ where: { gameId: { in: games } } });
    await db.game.deleteMany({ where: { id: { in: games } } });
    if (organizationId) await db.organization.delete({ where: { id: organizationId } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
