import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  capture(res) {
    const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of setCookie) {
      const [pair] = raw.split(';');
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const name = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        if (val === '') this.cookies.delete(name);
        else this.cookies.set(name, val);
      }
    }
  }
  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
  async req(path, options = {}) {
    const headers = { ...(options.headers ?? {}) };
    const cookieStr = this.header();
    if (cookieStr) headers['Cookie'] = cookieStr;
    if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.json);
    }
    const res = await fetch(`${BASE}${path}`, { ...options, headers });
    this.capture(res);
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  }
}

function computeTBankToken(payload, password) {
  const entries = [];
  for (const [k, v] of Object.entries(payload)) {
    if (['Token', 'Receipt', 'Data', 'Shops'].includes(k) || v === null || v === undefined || typeof v === 'object') {
      continue;
    }
    entries.push([k, String(v)]);
  }
  entries.push(['Password', password]);
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return crypto.createHash('sha256').update(entries.map(([, v]) => v).join(''), 'utf8').digest('hex');
}

async function run() {
  console.log(`Running E2E integration checks against ${BASE}...`);

  // 1. Public stats baseline (T02)
  const stats1 = await new CookieJar().req('/api/public/stats');
  assert.equal(stats1.status, 200);
  assert.equal(stats1.data.tiers.length, 3);
  const initialTotal = stats1.data.totalActiveWishes;
  console.log('✓ Public stats baseline:', initialTotal, 'active wishes');

  // 2. Register user, test duplicate 409, verify OTP (T01)
  const suffix = Date.now();
  const userJar = new CookieJar();
  const regPayload = {
    firstName: 'Илья',
    lastName: 'Тестов',
    middleName: '',
    email: `e2e_${suffix}@dobrosanta.local`,
    phone: `+7916${String(suffix).slice(-7)}`,
    password: 'StrongPassword2026!',
    consentPdn: true,
    consentRules: true,
    consentAge18: true,
    consentMarketing: false,
  };
  const regRes = await userJar.req('/api/auth/register', { method: 'POST', json: regPayload });
  assert.equal(regRes.status, 201, `Expected 201 on register, got ${regRes.status}: ${JSON.stringify(regRes.data)}`);
  assert.ok(regRes.data.sandboxOtpCode, 'Expected sandboxOtpCode in dev/test');

  const dupRes = await new CookieJar().req('/api/auth/register', { method: 'POST', json: regPayload });
  assert.equal(dupRes.status, 409, 'Duplicate email/phone must return 409');

  // Verify wrong OTP increments attempts, then valid OTP succeeds
  const badOtp = await userJar.req('/api/auth/verify', { method: 'POST', json: { code: '000000' } });
  assert.equal(badOtp.status, 400);
  const goodOtp = await userJar.req('/api/auth/verify', { method: 'POST', json: { code: regRes.data.sandboxOtpCode } });
  assert.equal(goodOtp.status, 200);
  assert.equal(goodOtp.data.verified, true);
  console.log('✓ T01 Registration, duplicate 409, and OTP verification passed');

  // 3. Wish creation: Draft without pickup point does NOT increment public stats (T01/T02)
  const publicGameId = stats1.data.publicGame.id;
  const tier1Id = stats1.data.tiers[0].id;
  const draftWish = await userJar.req(`/api/games/${publicGameId}/wish`, {
    method: 'POST',
    json: {
      budgetTierId: tier1Id,
      title: 'Черновик без ПВЗ',
      description: 'Тестовое описание желания без адреса пункта выдачи.',
      saveAsDraft: true,
    },
  });
  assert.equal(draftWish.status, 200);
  assert.equal(draftWish.data.wish.status, 'DRAFT');

  const statsAfterDraft = await userJar.req('/api/public/stats');
  assert.equal(statsAfterDraft.data.totalActiveWishes, initialTotal, 'Draft wish must not increment public stats');

  // Wildberries disabled check
  const wbWish = await userJar.req(`/api/games/${publicGameId}/wish`, {
    method: 'POST',
    json: {
      budgetTierId: tier1Id,
      title: 'Тест WB',
      description: 'Проверка отключения Wildberries до сквозного теста.',
      pickupPoint: {
        city: 'Москва',
        region: 'Москва',
        provider: 'WILDBERRIES',
        address: 'ул. Тестовая, 1',
      },
    },
  });
  assert.equal(wbWish.status, 422, 'Wildberries must be rejected while disabled');
  console.log('✓ T01/T02 Draft exclusion & Wildberries guard passed');

  // 4. Corporate game creation, T-Bank signed webhook & idempotency (T08/T09/T10)
  const orgJar = new CookieJar();
  const orgLogin = await orgJar.req('/api/auth/login', {
    method: 'POST',
    json: { email: 'organizer@dobrosanta.local', password: 'DobroSanta2026!' },
  });
  assert.equal(orgLogin.status, 200);

  const corpRes = await orgJar.req('/api/org/games', {
    method: 'POST',
    json: {
      planCode: 'TEAM',
      paymentMethod: 'TBANK_CARD',
      organizationName: `ООО «Е2Е Тест ${suffix}»`,
      inn: '7701234567',
      kpp: '770101001',
      legalAddress: 'г. Москва, ул. Тестовая, д. 10',
      docsEmail: 'docs@test.local',
      contactName: 'Дмитрий Соколов',
      gameTitle: `Корпоратив E2E ${suffix}`,
      deliveryMode: 'HYBRID',
    },
  });
  assert.equal(corpRes.status, 201);
  const corpGameId = corpRes.data.game.id;
  const corpOrderNumber = corpRes.data.order.orderNumber;

  // Forged webhook signature must fail 403
  const forgedWebhook = await new CookieJar().req('/api/webhooks/tbank', {
    method: 'POST',
    json: {
      TerminalKey: 'DemoTerminalKey',
      OrderId: corpOrderNumber,
      Status: 'CONFIRMED',
      PaymentId: `pay_${suffix}`,
      Amount: 79900,
      Token: 'forged_token',
    },
  });
  assert.equal(forgedWebhook.status, 403, 'Forged T-Bank webhook must be rejected');

  // Valid signed webhook activates game & issues Act
  const validPayload = {
    TerminalKey: 'DemoTerminalKey',
    OrderId: corpOrderNumber,
    Success: true,
    Status: 'CONFIRMED',
    PaymentId: `pay_${suffix}`,
    ErrorCode: '0',
    Amount: 79900,
  };
  validPayload.Token = computeTBankToken(validPayload, 'DemoTerminalPassword');

  const okWebhook1 = await new CookieJar().req('/api/webhooks/tbank', { method: 'POST', json: validPayload });
  assert.equal(okWebhook1.status, 200);
  // Duplicate webhook must be idempotent
  const okWebhook2 = await new CookieJar().req('/api/webhooks/tbank', { method: 'POST', json: validPayload });
  assert.equal(okWebhook2.status, 200);

  const orgDash = await orgJar.req(`/api/org/games/${corpGameId}`);
  assert.equal(orgDash.status, 200);
  assert.equal(orgDash.data.game.status, 'OPEN');
  assert.equal(orgDash.data.orders[0].acts.length, 1, 'Duplicate webhook must not create duplicate Act');
  assert.ok(orgDash.data.orders[0].acts[0].number.startsWith('ТСА-'), 'Act must have Cyrillic ТСА- prefix');
  console.log('✓ T09/T10 Corporate T-Bank signed webhook, idempotency & Act issuance passed');

  // 5. IDOR isolation check (T07): userJar cannot access orgJar's corporate game or admin overview
  const idorOrg = await userJar.req(`/api/org/games/${corpGameId}`);
  assert.equal(idorOrg.status, 403, 'Stranger must get 403 on corporate game dashboard');
  const idorAdmin = await userJar.req('/api/admin/overview');
  assert.equal(idorAdmin.status, 403, 'Regular user must get 403 on /api/admin/overview');
  const idorDoc = await userJar.req(`/api/documents/${orgDash.data.orders[0].acts[0].id}?type=act`);
  assert.equal(idorDoc.status, 403, 'Stranger must get 403 on another org Act');
  console.log('✓ T07 Strict RBAC & IDOR isolation passed');

  // 6. Admin overview & separated metrics check (T11)
  const adminJar = new CookieJar();
  const adminLogin = await adminJar.req('/api/auth/login', {
    method: 'POST',
    json: { email: 'admin@dobrosanta.local', password: 'DobroSanta2026!' },
  });
  assert.equal(adminLogin.status, 200);
  const adminOv = await adminJar.req('/api/admin/overview');
  assert.equal(adminOv.status, 200);
  assert.ok(adminOv.data.metrics.corporateRevenueKopecks >= 79900);
  assert.ok(adminOv.data.metrics.charityCollectedKopecks >= 200000);
  console.log('✓ T11 Admin overview & separated accounting passed');

  // Registration is independent of payment; billing happens in the company dashboard.
  const deferred = await orgJar.req('/api/org/games', {
    method: 'POST',
    json: {
      planCode: 'TEAM', organizationName: `ООО «Без оплаты ${suffix}»`,
      inn: '7701234567', kpp: '770101001', legalAddress: 'г. Москва, ул. Тестовая, д. 10',
      docsEmail: 'docs@test.local', contactName: 'Дмитрий Соколов',
      gameTitle: `Регистрация без оплаты ${suffix}`, deliveryMode: 'HYBRID',
    },
  });
  assert.equal(deferred.status, 201);
  assert.equal(deferred.data.game.status, 'AWAITING_PAYMENT');
  assert.equal(deferred.data.order, undefined);
  const deferredId = deferred.data.game.id;
  const beforeBilling = await orgJar.req(`/api/org/games/${deferredId}`);
  assert.equal(beforeBilling.data.orders.length, 0);
  const companies = await orgJar.req('/api/me');
  assert.ok(companies.data.organizations.some(org => org.games.some(game => game.id === deferredId)));
  const invoicePath = `/api/org/games/${deferredId}/invoice`;
  assert.equal((await new CookieJar().req(invoicePath, { method: 'POST' })).status, 401);
  assert.equal((await userJar.req(invoicePath, { method: 'POST' })).status, 403);
  const invoices = await Promise.all([
    orgJar.req(invoicePath, { method: 'POST' }), orgJar.req(invoicePath, { method: 'POST' }),
  ]);
  for (const invoice of invoices) {
    assert.equal(invoice.status, 200);
    assert.ok(invoice.data.invoice.number.startsWith('ТС-'));
    assert.equal(invoice.data.order.amountKopecks, 79900);
  }
  assert.equal(invoices[0].data.order.id, invoices[1].data.order.id);
  assert.equal(invoices[0].data.invoice.id, invoices[1].data.invoice.id);
  const afterBilling = await orgJar.req(`/api/org/games/${deferredId}`);
  assert.equal(afterBilling.data.orders.length, 1);
  assert.equal(afterBilling.data.orders[0].invoices.length, 1);
  assert.equal(afterBilling.data.game.status, 'AWAITING_PAYMENT');
  const repeatedInvoice = await orgJar.req(invoicePath, { method: 'POST' });
  assert.equal(repeatedInvoice.data.invoice.id, invoices[0].data.invoice.id);
  assert.equal((await orgJar.req(`/api/documents/${invoices[0].data.invoice.id}?type=invoice`)).status, 200);
  assert.equal((await orgJar.req(`/api/org/games/${corpGameId}/invoice`, { method: 'POST' })).status, 409);
  console.log('✓ Deferred company registration, account visibility, invoice isolation and concurrent retry passed');

  console.log('\nALL LIVE E2E INTEGRATION CHECKS PASSED!');
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
