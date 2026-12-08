/** Local-only PostgreSQL/API redraw regression test. All synthetic records are removed. */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { PrismaClient, type UserRole } from '@prisma/client';
import { hashPassword, sha256 } from '../src/lib/crypto';
const db = new PrismaClient(), base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
async function main() {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(process.env.DATABASE_URL!).hostname));
  const users: string[] = [], games: string[] = []; let organizationId: string | undefined;
  async function person(role: UserRole = 'USER') {
    const user = await db.user.create({ data: { email: `redraw-${randomUUID()}@example.invalid`, passwordHash: hashPassword('Synthetic-Redraw-Test'), firstName: 'Участник', lastName: String(users.length + 1), role, isTestAccount: true, isAdultConfirmed: true } }); users.push(user.id);
    const token = randomBytes(32).toString('base64url'); await db.session.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600000) } });
    return { ...user, cookie: `ds_session=${token}` };
  }
  async function req(path: string, cookie?: string, data?: object) {
    const r = await fetch(base + path, { method: data ? 'PATCH' : 'GET', headers: { ...(cookie ? { Cookie: cookie } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
    return { status: r.status, data: await r.json() };
  }
  async function action(id: string, cookie: string, data: object, suffix = 'action') {
    const r = await fetch(`${base}/api/assignments/${id}/${suffix}`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    return { status: r.status, data: await r.json() };
  }
  try {
    const owner = await person('ORGANIZER'), outsider = await person('ORGANIZER'), staff = await person('SUPERADMIN'), finance = await person('FINANCE');
    const members = []; for (let i = 0; i < 7; i++) members.push(await person());
    const org = await db.organization.create({ data: { ownerId: owner.id, name: 'Проверка повторной жеребьёвки' } }); organizationId = org.id;
    const season = await db.season.findFirstOrThrow({ orderBy: { createdAt: 'desc' }, include: { budgetTiers: { orderBy: { sortOrder: 'asc' } } } });
    const game = await db.game.create({ data: { seasonId: season.id, organizationId: org.id, type: 'CORPORATE', status: 'OPEN', title: 'Проверка новой жеребьёвки', tariffExpiresAt: new Date(Date.now() + 86400000), deliveryMode: 'CORPORATE_OFFLINE', allowedProviders: ['CORPORATE_OFFLINE'], registrationEndsAt: new Date(Date.now() + 86400000), drawScheduledAt: new Date(Date.now() + 172800000) } }); games.push(game.id);
    for (const [i, p] of members.entries()) { const m = await db.gameMembership.create({ data: { gameId: game.id, userId: p.id } }); await db.wish.create({ data: { gameId: game.id, userId: p.id, membershipId: m.id, budgetTierId: season.budgetTiers[i < 5 ? 0 : 1].id, title: 'Подарок ' + i, description: 'Пожелание для проверки повторной жеребьёвки', status: 'ACTIVE', productLinks: [], pickupPoint: { create: { city: 'Офис', region: 'Компания', provider: 'CORPORATE_OFFLINE', address: 'Переговорная' } } } }); }
    const api = `/api/org/games/${game.id}`, exchange = `${api}/exchange`;
    assert.equal((await req(api, owner.cookie, { action: 'run_draw' })).status, 200);
    const initial = (await req(exchange, owner.cookie)).data, originalId = initial.redraw.previousDrawRunId;
    assert.equal(initial.redraw.available, true); assert.equal(initial.redraw.totalEligible, 7); assert.equal(initial.redraw.expectedPairs, 3); assert.equal(initial.redraw.expectedWaitlist, 1);
    const originalAssignments = await db.assignment.findMany({ where: { gameId: game.id } }), wishIds = (await db.wish.findMany({ where: { gameId: game.id } })).map(w => w.id).sort();
    const old = originalAssignments[0], oldGiver = members.find(p => p.id === old.giverId)!, oldRecipient = members.find(p => p.id === old.recipientId)!;
    assert.equal((await action(old.id, oldGiver.cookie, { action: 'accept' })).status, 200);
    assert.equal((await action(old.id, oldGiver.cookie, { pickupCode: 'OLD-REDRAW-CODE' }, 'pickup-details')).status, 200);
    assert.equal((await req(`/api/assignments/${old.id}/pickup`, oldRecipient.cookie)).status, 200);
    const payload = (previousDrawRunId: string) => ({ action: 'repeat_draw', previousDrawRunId, confirmed: true });
    for (const [cookie, status] of [[undefined, 401], [members[0].cookie, 403], [outsider.cookie, 403], [staff.cookie, 403], [finance.cookie, 403]] as const) assert.equal((await req(api, cookie, payload(originalId))).status, status);
    assert.equal((await req(api, owner.cookie, { action: 'repeat_draw', previousDrawRunId: originalId })).status, 422);
    assert.equal((await req(api, owner.cookie, payload(randomUUID()))).status, 409);
    const concurrent = await Promise.all([req(api, owner.cookie, payload(originalId)), req(api, owner.cookie, payload(originalId))]);
    assert.ok(concurrent.every(r => r.status === 200), JSON.stringify(concurrent)); assert.equal(concurrent[0].data.drawRun.id, concurrent[1].data.drawRun.id); assert.equal(concurrent.filter(r => r.data.alreadyExecuted).length, 1);
    assert.equal(await db.drawRun.count({ where: { gameId: game.id } }), 2);
    const second = (await req(exchange, owner.cookie)).data;
    assert.equal(second.pairs.length, 3); assert.equal(second.waiting.length, 1); assert.equal(second.redraw.totalEligible, 7);
    const currentAssignments = await db.assignment.findMany({ where: { gameId: game.id, status: { not: 'CANCELLED' } }, include: { wish: true, pair: true } });
    assert.equal(currentAssignments.length, 6); assert.equal(new Set(currentAssignments.map(a => a.giverId)).size, 6);
    for (const a of currentAssignments) { assert.notEqual(a.giverId, a.recipientId); assert.equal(a.wish.budgetTierId, a.pair.budgetTierId); assert.equal(a.status, 'ASSIGNED'); assert.equal(a.acceptedAt, null); assert.equal(a.shipDeadlineAt.getTime() - a.acceptDeadlineAt.getTime(), 48 * 3600000); }
    assert.ok((await db.assignment.findMany({ where: { id: { in: originalAssignments.map(a => a.id) } } })).every(a => a.status === 'CANCELLED'));
    assert.ok((await db.pickupSecret.findUniqueOrThrow({ where: { assignmentId: old.id } })).revokedAt);
    assert.equal((await req(`/api/assignments/${old.id}/pickup`, oldRecipient.cookie)).status, 403);
    assert.equal((await action(old.id, oldGiver.cookie, { action: 'accept' })).status, 409);
    assert.equal((await action(old.id, oldGiver.cookie, { action: 'shipped', provider: 'CORPORATE_OFFLINE', maskedOrderRef: 'OLD-ORDER' })).status, 409);
    assert.equal((await action(old.id, oldGiver.cookie, { pickupCode: 'STALE' }, 'pickup-details')).status, 409);
    const oldTicket = await fetch(base + '/api/tickets', { method: 'POST', headers: { Cookie: oldGiver.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ pairId: old.pairId, category: 'OTHER', subject: 'Старое назначение', message: 'Проверка архивной пары после повторной жеребьевки' }) }); assert.equal(oldTicket.status, 409);
    for (const p of members) { const dashboard = (await req(`/api/games/${game.id}/dashboard`, p.cookie)).data; assert.ok(!originalAssignments.some(a => a.id === dashboard.giving?.id)); assert.ok(!JSON.stringify(dashboard).includes('OLD-REDRAW-CODE')); }
    const progress = (await req(api, owner.cookie)).data; assert.ok(progress.participants.every((p: { exchangeStatus: string | null }) => p.exchangeStatus === null || p.exchangeStatus === 'ASSIGNED'));
    assert.deepEqual((await db.wish.findMany({ where: { gameId: game.id } })).map(w => w.id).sort(), wishIds);
    const notes = await db.notification.findMany({ where: { userId: { in: members.map(p => p.id) }, type: { in: ['DRAW_REPEATED', 'DRAW_WAITLISTED'] } } });
    assert.equal(notes.filter(n => n.type === 'DRAW_REPEATED').length, 6); assert.ok(notes.some(n => n.title.includes('Повторная жеребьёвка'))); assert.ok(!JSON.stringify(notes).includes('OLD-REDRAW-CODE'));
    // Repeat again; the old idempotency key cannot create a third result on a retry.
    const secondId = second.redraw.previousDrawRunId;
    assert.equal((await req(api + '?adminMode=edit', staff.cookie, payload(secondId))).status, 200);
    assert.equal((await req(api, owner.cookie, payload(originalId))).data.alreadyExecuted, true);
    assert.equal(await db.drawRun.count({ where: { gameId: game.id } }), 3);
    const latest = (await req(exchange, owner.cookie)).data, latestId = latest.redraw.previousDrawRunId;
    let gift = await db.assignment.findFirstOrThrow({ where: { gameId: game.id, status: 'ASSIGNED' } });
    async function blocked(status = 409) { const count = await db.drawRun.count({ where: { gameId: game.id } }); assert.equal((await req(api, owner.cookie, payload(latestId))).status, status); assert.equal(await db.drawRun.count({ where: { gameId: game.id } }), count); assert.equal((await db.assignment.findUniqueOrThrow({ where: { id: gift.id } })).status, gift.status); }
    await db.pair.update({ where: { id: gift.pairId }, data: { status: 'HOLD' } }); await blocked(); await db.pair.update({ where: { id: gift.pairId }, data: { status: 'ACTIVE' } });
    const ticket = await db.ticket.create({ data: { pairId: gift.pairId, authorId: owner.id, category: 'OTHER', subject: 'Тест', message: 'Тест' } }); await blocked(); await db.ticket.delete({ where: { id: ticket.id } });
    await db.giftOrder.create({ data: { assignmentId: gift.id, provider: 'CORPORATE_OFFLINE', maskedOrderRef: 'TEST' } }); await blocked(); await db.giftOrder.delete({ where: { assignmentId: gift.id } });
    const proof = await db.evidence.create({ data: { assignmentId: gift.id, stage: 'ORDER_PROOF', fileRef: 'private://test', mimeType: 'text/plain' } }); await blocked(); await db.evidence.delete({ where: { id: proof.id } });
    await db.game.update({ where: { id: game.id }, data: { tariffExpiresAt: new Date(Date.now() - 60000) } }); await blocked(402); await db.game.update({ where: { id: game.id }, data: { tariffExpiresAt: game.tariffExpiresAt } });
    for (const status of ['COMPLETED', 'CANCELLED'] as const) { await db.game.update({ where: { id: game.id }, data: { status } }); await blocked(); } await db.game.update({ where: { id: game.id }, data: { status: 'DRAWN' } });
    const wishStates = await db.wish.findMany({ where: { gameId: game.id }, select: { id: true, status: true } });
    await db.wish.updateMany({ where: { gameId: game.id }, data: { status: 'DRAFT' } });
    assert.equal((await req(exchange, owner.cookie)).data.redraw.available, false); await blocked();
    for (const w of wishStates) await db.wish.update({ where: { id: w.id }, data: { status: w.status } });
    await db.gameMembership.update({ where: { gameId_userId: { gameId: game.id, userId: members[6].id } }, data: { status: 'REMOVED' } });
    assert.equal((await req(exchange, owner.cookie)).data.redraw.totalEligible, 6);
    await db.gameMembership.update({ where: { gameId_userId: { gameId: game.id, userId: members[6].id } }, data: { status: 'ACTIVE' } });
    // Race a real shipment against redraw. Exactly one wins; a purchase is never cancelled.
    const giver = members.find(p => p.id === gift.giverId)!;
    assert.equal((await action(gift.id, giver.cookie, { action: 'accept' })).status, 200);
    const race = await Promise.all([req(api, owner.cookie, payload(latestId)), action(gift.id, giver.cookie, { action: 'shipped', provider: 'CORPORATE_OFFLINE', maskedOrderRef: 'RACE-ORDER' })]);
    assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
    gift = await db.assignment.findUniqueOrThrow({ where: { id: gift.id } });
    if (race[0].status === 200) { assert.equal(gift.status, 'CANCELLED'); assert.equal(await db.giftOrder.count({ where: { assignmentId: gift.id } }), 0); }
    else { assert.equal(gift.status, 'SHIPPED'); assert.equal((await req(exchange, owner.cookie)).data.redraw.available, false); await db.giftOrder.deleteMany({ where: { assignmentId: gift.id } }); await db.evidence.deleteMany({ where: { assignmentId: gift.id } }); await db.assignment.update({ where: { id: gift.id }, data: { status: 'ASSIGNED', acceptedAt: null, shippedAt: null } }); }
    const publicGame = await db.game.create({ data: { seasonId: season.id, type: 'PUBLIC', status: 'DRAWN', title: 'Общий обмен', registrationEndsAt: new Date(), drawScheduledAt: new Date() } }); games.push(publicGame.id);
    assert.equal((await req(`/api/org/games/${publicGame.id}?adminMode=edit`, staff.cookie, payload(latestId))).status, 404);
    if (process.env.REDRAW_E2E_ACCESS_FILE && process.env.REDRAW_E2E_BROWSER_SCRIPT) {
      await writeFile(process.env.REDRAW_E2E_ACCESS_FILE, JSON.stringify({ base, gameId: game.id, ownerCookie: owner.cookie, staffCookie: staff.cookie, memberCookie: members[0].cookie }), { mode: 0o600 });
      try { execFileSync(process.execPath, [process.env.REDRAW_E2E_BROWSER_SCRIPT], { env: process.env, stdio: 'inherit' }); } finally { await unlink(process.env.REDRAW_E2E_ACCESS_FILE); }
    }
    console.log('PASS corporate redraw: RBAC/explicit confirmation, fresh random draw with tier/odd-count invariants, archived assignments and revoked codes, waitlist inclusion, new deadlines/notifications, idempotent concurrent requests, repeated reruns, purchase/hold/ticket/tariff guards, public exclusion and shipment race safety');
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
