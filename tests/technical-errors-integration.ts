/** Local integration probes: deliberately malformed JSON, never a failed business mutation. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
async function main() {
  const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname)); assert.ok(['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL!).hostname));
  assert.ok(process.env.PICKUP_E2E_ACCESS_FILE);
  const fixture = JSON.parse(await readFile(process.env.PICKUP_E2E_ACCESS_FILE, 'utf8'));
  const cookie = (values: Array<[string, string]>) => values.map(([key, value]) => `${key}=${value}`).join('; ');
  const adminHeaders = { Cookie: cookie(fixture.adminCookies) };
  const ownerHeaders = { Cookie: cookie(fixture.ownerCookies) };
  const path = base + '/api/admin/technical-errors';
  assert.equal((await fetch(path)).status, 401); assert.equal((await fetch(path, { headers: ownerHeaders })).status, 403);
  assert.equal((await fetch(path, { headers: { Cookie: cookie(fixture.allPeople[0].cookies) } })).status, 403);
  const sentinels = ['PRIVATE-PASSWORD-PROBE', 'PRIVATE-EMAIL-PROBE', 'PRIVATE-QR-PROBE'];
  const bad = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"PRIVATE-EMAIL-PROBE","password":"PRIVATE-PASSWORD-PROBE PRIVATE-QR-PROBE' });
  assert.equal(bad.status, 500); const error = await bad.json(); assert.match(error.errorId, /^[a-f0-9-]{36}$/); assert.equal(bad.headers.get('x-error-id'), error.errorId);
  const stored = await db.technicalError.findUniqueOrThrow({ where: { id: error.errorId } }); assert.equal(stored.operation, '/api/auth/login'); assert.equal(stored.method, 'POST'); assert.equal(stored.code, 'INVALID_RESPONSE');
  for (const value of sentinels) assert.ok(!JSON.stringify(stored).includes(value), 'No form data in diagnostics');
  const one = await fetch(path + '?days=30&id=' + error.errorId, { headers: adminHeaders }); assert.equal(one.status, 200); assert.match(one.headers.get('cache-control') ?? '', /no-store/); assert.equal((await one.json()).rows[0].id, error.errorId);
  const before = await db.technicalError.count({ where: { operation: '/api/auth/login' } });
  assert.equal((await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'missing-user@example.invalid', password: 'invalid-login-only' }) })).status, 401);
  assert.equal(await db.technicalError.count({ where: { operation: '/api/auth/login' } }), before, 'Expected validation/login failures are not technical errors');
  const submit = (body: unknown, extra: Record<string, string> = {}) => fetch(base + '/api/diagnostics', { method: 'POST', headers: { 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body) });
  assert.equal((await submit({ operation: '/login', code: 'CLIENT_RENDER', password: 'PRIVATE-PASSWORD-PROBE', pickupQr: 'PRIVATE-QR-PROBE' })).status, 422);
  assert.equal((await submit({ operation: '/join/PRIVATE-QR-PROBE', code: 'CLIENT_RENDER' })).status, 422);
  assert.equal((await submit({ operation: '/login', code: 'CLIENT_RENDER', extra: 'X'.repeat(2048) })).status, 413);
  assert.equal((await submit({ operation: '/login', code: 'CLIENT_RENDER' }, { Origin: 'https://unrelated.example.invalid' })).status, 403);
  const accepted = await submit({ operation: '/login', code: 'CLIENT_RENDER' }); assert.equal(accepted.status, 200); const clientReference = (await accepted.json()).errorId;
  assert.equal((await db.technicalError.findUniqueOrThrow({ where: { id: clientReference } })).source, 'client');
  await submit({ operation: '/login', code: 'CLIENT_RENDER' }); assert.equal((await submit({ operation: '/login', code: 'CLIENT_RENDER' })).status, 204, 'Client diagnostics are rate limited');
  assert.equal((await fetch(path + '?days=30&id=not-a-uuid', { headers: adminHeaders })).status, 422);
  const ids = Array.from({ length: 51 }, () => randomUUID());
  try {
    await db.technicalError.createMany({ data: ids.map((id, i) => ({ id, source: 'client', operation: '/account', method: 'RENDER', code: 'CLIENT_RENDER', status: 0, createdAt: new Date(Date.now() - 10000 - i) })) });
    const query = '?days=1&source=client&operation=%2Faccount&code=CLIENT_RENDER';
    const first = await (await fetch(path + query, { headers: adminHeaders })).json(); assert.equal(first.rows.length, 50); assert.ok(first.nextCursor);
    const second = await (await fetch(path + query + '&cursor=' + first.nextCursor, { headers: adminHeaders })).json(); assert.ok(second.rows.length >= 1);
    assert.equal(new Set([...first.rows, ...second.rows].map((r: { id: string }) => r.id)).size, first.rows.length + second.rows.length, 'Pagination does not repeat entries');
  } finally { await db.technicalError.deleteMany({ where: { id: { in: ids } } }); }
  console.log('PASS technical journal: real 500 correlation, no secrets, superadmin access, expected 4xx exclusion, client validation/origin/size/rate controls and pagination');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
