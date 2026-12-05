import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { settingsFind, credentialFind } = vi.hoisted(() => ({ settingsFind: vi.fn(), credentialFind: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { acquiringSettings: { findUnique: settingsFind }, acquiringCredential: { findUnique: credentialFind } } }));
import { getAcquiringConfig, publicAcquiringSettings, requireAcquiring, paymentCredentials, type AcquiringConfig } from '@/lib/acquiring-settings';
import { encryptPickupSecret } from '@/lib/crypto';
import { computeTBankToken, initTBankPayment } from '@/lib/tbank';
import { classifyTechnicalError } from '@/lib/technical-error-contract';

const input = { orderId: 'site-order', amountKopecks: 79900, description: 'Доступ к игре', successUrl: 'https://dobrosanta.ru/org/test?payment=pending', failUrl: 'https://dobrosanta.ru/org/test?payment=failed', notificationUrl: 'https://dobrosanta.ru/api/webhooks/tbank', receiptEmail: 'docs@example.invalid', kind: 'corporate' as const };
const config = (patch: Partial<AcquiringConfig> = {}): AcquiringConfig => ({ mode: 'live', enabled: true, corporateEnabled: true, charityEnabled: true, terminalKey: 'merchant-terminal', password: 'PRIVATE-BANK-PASSWORD', credentialId: 'version-1', receiptsEnabled: false, donationReceipts: false, taxation: '', tax: 'none', source: 'admin', updatedAt: new Date(), ...patch });
beforeEach(() => { vi.resetAllMocks(); settingsFind.mockResolvedValue(null); vi.stubEnv('PICKUP_SECRET_ENCRYPTION_KEY', '12'.repeat(32)); vi.stubEnv('APP_URL', 'https://dobrosanta.ru'); vi.stubEnv('TBANK_MODE', 'sandbox'); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function bankSuccess(url = 'https://securepay.tinkoff.ru/checkout/test') { const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ Success: true, PaymentId: 12345, PaymentURL: url, Status: 'NEW' }))); vi.stubGlobal('fetch', fetch); return fetch; }

describe('T-Bank configuration and signed payment requests', () => {
  it('retains the legacy simulator without contacting a bank', async () => {
    const fetch = bankSuccess(); const result = await initTBankPayment(input);
    expect(result.mode).toBe('sandbox'); expect(result.paymentId).toMatch(/^sbx_/); expect(fetch).not.toHaveBeenCalled();
  });
  it('selects the production endpoint regardless of a legacy test URL variable', async () => {
    vi.stubEnv('TBANK_API_URL', 'https://rest-api-test.tinkoff.ru/v2'); const fetch = bankSuccess();
    const result = await initTBankPayment(input, config()); expect(result).toMatchObject({ mode: 'live', credentialId: 'version-1', paymentId: '12345' });
    expect(fetch.mock.calls[0][0]).toBe('https://securepay.tinkoff.ru/v2/Init');
    const request = JSON.parse(fetch.mock.calls[0][1].body); expect(request).toMatchObject({ Amount: 79900, TerminalKey: 'merchant-terminal', NotificationURL: input.notificationUrl, PayType: 'O' });
    expect(request.Password).toBeUndefined(); expect(request.Token).toBe(computeTBankToken(request, config().password));
  });
  it('selects the bank test endpoint independently of production', async () => {
    const fetch = bankSuccess(); await initTBankPayment(input, config({ mode: 'test' })); expect(fetch.mock.calls[0][0]).toBe('https://rest-api-test.tinkoff.ru/v2/Init');
  });
  it('sends an exact-amount receipt and excludes nested receipt data from the token', async () => {
    const fetch = bankSuccess(); await initTBankPayment(input, config({ receiptsEnabled: true, taxation: 'usn_income' }));
    const request = JSON.parse(fetch.mock.calls[0][1].body); expect(request.Receipt).toMatchObject({ FfdVersion: '1.2', Email: input.receiptEmail, Taxation: 'usn_income', Items: [{ Price: 79900, Amount: 79900, Quantity: 1, Tax: 'none', PaymentObject: 'service' }] });
    expect(request.Token).toBe(computeTBankToken(request, config().password));
  });
  it('blocks disabled payments, dummy live credentials and non-HTTPS live sites', async () => {
    const fetch = bankSuccess(); await expect(initTBankPayment(input, config({ enabled: false }))).rejects.toThrow();
    await expect(initTBankPayment(input, config({ terminalKey: 'DemoTerminalKey' }))).rejects.toThrow();
    vi.stubEnv('APP_URL', 'http://dobrosanta.ru'); await expect(initTBankPayment(input, config())).rejects.toThrow(); expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects a missing receipt email, malformed amounts and a hostile checkout URL', async () => {
    const fetch = bankSuccess('https://hostile.example.invalid/pay');
    await expect(initTBankPayment({ ...input, receiptEmail: undefined }, config({ receiptsEnabled: true, taxation: 'osn' }))).rejects.toThrow();
    await expect(initTBankPayment({ ...input, amountKopecks: 1.5 }, config())).rejects.toThrow(); expect(fetch).not.toHaveBeenCalled();
    await expect(initTBankPayment(input, config())).rejects.toThrow('Invalid bank checkout URL');
  });
  it('does not expose raw bank messages containing credentials in application errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ Success: false, ErrorCode: '7', Message: 'PRIVATE-BANK-PASSWORD' }))));
    const failure = await initTBankPayment(input, config()).catch(e => e);
    expect(failure.message).toBe('TBank Init failed');
    expect(classifyTechnicalError(failure)).toEqual({ code: 'PAYMENT_REJECTED', providerCode: 'TBANK_7' });
    expect(classifyTechnicalError({ name: 'TBankPaymentError', code: 'TBANK_PRIVATE-PASSWORD' })).toEqual({ code: 'PAYMENT_REJECTED', providerCode: null });
  });
  it('decrypts archived credentials for an existing payment and never returns secrets in the admin DTO', async () => {
    const encrypted = encryptPickupSecret('ARCHIVED-PRIVATE-PASSWORD');
    const row = { id: 'old-version', mode: 'live', terminalKey: 'old-terminal', passwordCipher: encrypted.ciphertext, passwordIv: encrypted.iv, passwordAuthTag: encrypted.authTag };
    credentialFind.mockResolvedValue(row);
    expect(await paymentCredentials({ acquiringMode: 'live', acquiringCredentialId: 'old-version' })).toEqual({ terminalKey: 'old-terminal', password: 'ARCHIVED-PRIVATE-PASSWORD' });
    expect(JSON.stringify(publicAcquiringSettings(config()))).not.toContain('PRIVATE');
    expect(publicAcquiringSettings(config()).hasPassword).toBe(true);
  });
  it('admin settings override environment switches and disabled charity remains disabled', async () => {
    vi.stubEnv('CHARITY_PAYMENTS_ENABLED', 'true');
    settingsFind.mockResolvedValue({ ...config({ mode: 'sandbox', charityEnabled: false }), credentialId: null, id: 'tbank' });
    expect((await getAcquiringConfig()).source).toBe('admin'); await expect(requireAcquiring('charity')).rejects.toThrow('Приём взносов');
  });
});
