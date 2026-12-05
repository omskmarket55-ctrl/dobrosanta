import { prisma } from './prisma';
import { AuthError } from './auth';
import { decryptPickupSecret } from './crypto';
import { ACQUIRING_MODES, type AcquiringMode, type AcquiringPublicSettings } from './acquiring-contract';
import type { Prisma } from '@prisma/client';

export interface AcquiringConfig {
  mode: AcquiringMode; enabled: boolean; corporateEnabled: boolean; charityEnabled: boolean;
  credentialId: string | null; terminalKey: string; password: string; receiptsEnabled: boolean;
  donationReceipts: boolean; taxation: string; tax: string; source: 'admin' | 'environment'; updatedAt: Date | null;
}
export const BANK_ENDPOINTS = { test: 'https://rest-api-test.tinkoff.ru/v2', live: 'https://securepay.tinkoff.ru/v2' } as const;
export function appBaseUrl() { return (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, ''); }
export async function getAcquiringConfig(): Promise<AcquiringConfig> {
  const saved = await prisma.acquiringSettings.findUnique({ where: { id: 'tbank' } });
  if (!saved) {
    const mode: AcquiringMode = process.env.TBANK_MODE === 'live' ? 'live' : process.env.TBANK_MODE === 'test' ? 'test' : 'sandbox';
    return { mode, enabled: true, corporateEnabled: true, charityEnabled: process.env.CHARITY_PAYMENTS_ENABLED === 'true', credentialId: null,
      terminalKey: process.env.TBANK_TERMINAL_KEY ?? (mode === 'sandbox' ? 'DemoTerminalKey' : ''),
      password: process.env.TBANK_PASSWORD ?? (mode === 'sandbox' ? 'DemoTerminalPassword' : ''),
      receiptsEnabled: false, donationReceipts: false, taxation: '', tax: 'none', source: 'environment', updatedAt: null };
  }
  const credential = saved.credentialId ? await prisma.acquiringCredential.findUnique({ where: { id: saved.credentialId } }) : null;
  // Invalid/corrupted configuration must never silently select the simulator.
  if (!(ACQUIRING_MODES as readonly string[]).includes(saved.mode)) throw new Error('Invalid acquiring mode');
  if (credential && credential.mode !== saved.mode && saved.mode !== 'sandbox') throw new Error('Invalid acquiring credential mode');
  return { ...saved, mode: saved.mode as AcquiringMode, source: 'admin', terminalKey: credential?.terminalKey ?? '',
    password: credential ? decryptPickupSecret({ ciphertext: credential.passwordCipher, iv: credential.passwordIv, authTag: credential.passwordAuthTag }) : '' };
}
export function publicAcquiringSettings(config: AcquiringConfig): AcquiringPublicSettings {
  return { mode: config.mode, enabled: config.enabled, corporateEnabled: config.corporateEnabled, charityEnabled: config.charityEnabled,
    terminalKey: config.terminalKey, hasPassword: Boolean(config.password), receiptsEnabled: config.receiptsEnabled, donationReceipts: config.donationReceipts,
    taxation: config.taxation, tax: config.tax, source: config.source, updatedAt: config.updatedAt?.toISOString() ?? null, notificationUrl: `${appBaseUrl()}/api/webhooks/tbank` };
}
export function charityPaymentsAvailable(c: AcquiringConfig) {
  return c.enabled && (c.charityEnabled || (c.source === 'environment' && c.mode === 'sandbox'));
}
// Test transactions remain visible in test mode but never inflate live financial reports.
export function liveLedgerOrders(c: AcquiringConfig): Prisma.OrderWhereInput {
  return c.mode !== 'live' ? {} : { OR: [
    { paymentMethod: 'BANK_TRANSFER' },
    { payments: { some: { acquiringMode: 'live' } } },
    { payments: { some: { acquiringMode: 'legacy', paymentId: { not: { startsWith: 'sbx_' } } } } },
  ] };
}
export function validateAcquiringConfig(c: AcquiringConfig) {
  if (c.mode === 'sandbox') return;
  if (!c.terminalKey || !c.password || c.terminalKey === 'DemoTerminalKey' || c.password === 'DemoTerminalPassword') throw new AuthError('Укажите ключ и пароль терминала Т‑Банка', 422);
  if (c.mode === 'live') {
    const url = new URL(appBaseUrl());
    if (url.protocol !== 'https:' || /^(localhost|127\.|0\.0\.0\.0$)/.test(url.hostname)) throw new AuthError('Для реальных платежей нужен публичный адрес сайта с HTTPS', 422);
  }
  if ((c.receiptsEnabled || c.donationReceipts) && !c.taxation) throw new AuthError('Выберите систему налогообложения для чеков', 422);
}
export async function requireAcquiring(kind: 'corporate' | 'charity') {
  const config = await getAcquiringConfig();
  if (!config.enabled || (kind === 'corporate' ? !config.corporateEnabled : !charityPaymentsAvailable(config))) throw new AuthError(kind === 'charity' ? 'Приём взносов временно недоступен. Попробуйте позже.' : 'Оплата картой временно недоступна. Вы можете запросить счёт.', 503);
  validateAcquiringConfig(config);
  return config;
}
export async function paymentCredentials(payment: { acquiringMode: string; acquiringCredentialId: string | null }) {
  if (payment.acquiringMode === 'sandbox') return { terminalKey: 'DemoTerminalKey', password: 'DemoTerminalPassword' };
  if (payment.acquiringCredentialId) {
    const c = await prisma.acquiringCredential.findUnique({ where: { id: payment.acquiringCredentialId } });
    if (!c || c.mode !== payment.acquiringMode) return null;
    return { terminalKey: c.terminalKey, password: decryptPickupSecret({ ciphertext: c.passwordCipher, iv: c.passwordIv, authTag: c.passwordAuthTag }) };
  }
  // Legacy and environment-backed payments retain their original environment credentials.
  return { terminalKey: process.env.TBANK_TERMINAL_KEY ?? 'DemoTerminalKey', password: process.env.TBANK_PASSWORD ?? '' };
}
