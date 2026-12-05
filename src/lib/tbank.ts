import crypto from 'node:crypto';
import { getAcquiringConfig, validateAcquiringConfig, BANK_ENDPOINTS, appBaseUrl, type AcquiringConfig } from './acquiring-settings';
import { AuthError } from './auth';

/**
 * T-Bank Acquiring Token calculation per official documentation:
 * https://developer.tbank.ru/eacq/intro/developer/notification
 *
 * 1. Take root-level primitive fields (excluding Token, Receipt, Data, Shops).
 * 2. Add Password = terminal password.
 * 3. Sort keys alphabetically (ascending ASCII).
 * 4. Concatenate values as strings.
 * 5. Compute SHA-256 hex digest.
 */
export function computeTBankToken(
  payload: Record<string, unknown>,
  terminalPassword: string,
): string {
  const entries: Array<[string, string]> = [];

  for (const [key, value] of Object.entries(payload)) {
    if (
      key === 'Token' ||
      key === 'Receipt' ||
      key === 'Data' ||
      key === 'Shops' ||
      value === null ||
      value === undefined ||
      typeof value === 'object'
    ) {
      continue;
    }
    entries.push([key, String(value)]);
  }

  entries.push(['Password', terminalPassword]);
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const concatenated = entries.map(([, v]) => v).join('');
  return crypto.createHash('sha256').update(concatenated, 'utf8').digest('hex');
}

export function verifyTBankWebhookToken(
  payload: Record<string, unknown>,
  terminalPassword?: string,
): boolean {
  const provided = typeof payload.Token === 'string' ? payload.Token : '';
  if (!provided) return false;
  const password = terminalPassword ?? process.env.TBANK_PASSWORD ?? '';
  if (!password) return false;

  const expected = computeTBankToken(payload, password);
  const a = Buffer.from(provided.toLowerCase(), 'utf8');
  const b = Buffer.from(expected.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface InitPaymentInput {
  orderId: string;
  amountKopecks: number;
  description: string;
  successUrl: string;
  failUrl: string;
  notificationUrl: string;
  receiptEmail?: string;
  kind?: 'corporate' | 'charity';
}

export interface InitPaymentResult {
  mode: 'sandbox' | 'test' | 'live';
  credentialId: string | null;
  paymentId: string;
  paymentUrl: string;
  status: string;
}

/**
 * Initializes a T-Bank payment session.
 * In sandbox mode (default until bank credentials & legal scheme are verified),
 * returns an explicit local sandbox checkout simulator URL.
 */
export async function initTBankPayment(input: InitPaymentInput, settings?: AcquiringConfig): Promise<InitPaymentResult> {
  const config = settings ?? await getAcquiringConfig();
  const { mode, terminalKey, password } = config;
  if (!config.enabled) throw new AuthError('Оплата картой временно недоступна', 503);
  validateAcquiringConfig(config);
  if (!Number.isSafeInteger(input.amountKopecks) || input.amountKopecks < 1) throw new Error('Invalid payment amount');

  if (mode === 'sandbox') {
    const paymentId = `sbx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const baseUrl = appBaseUrl();
    return {
      mode: 'sandbox',
      credentialId: null,
      paymentId,
      paymentUrl: `${baseUrl}/payments/sandbox?orderId=${encodeURIComponent(input.orderId)}&paymentId=${encodeURIComponent(paymentId)}`,
      status: 'NEW',
    };
  }

  // Live T-Bank Init call
  const body: Record<string, unknown> = {
    TerminalKey: terminalKey,
    Amount: input.amountKopecks,
    OrderId: input.orderId,
    Description: input.description,
    SuccessURL: input.successUrl,
    FailURL: input.failUrl,
    NotificationURL: input.notificationUrl,
    PayType: 'O',
    Language: 'ru',
  };
  const receiptRequired = input.kind === 'charity' ? config.donationReceipts : config.receiptsEnabled;
  if (receiptRequired) {
    if (!input.receiptEmail) throw new AuthError('Укажите email для получения чека', 422);
    body.Receipt = { FfdVersion: '1.2', Email: input.receiptEmail, Taxation: config.taxation, Items: [{
      Name: input.description.slice(0, 128), Price: input.amountKopecks, Quantity: 1, Amount: input.amountKopecks,
      Tax: config.tax, PaymentMethod: 'full_payment', PaymentObject: input.kind === 'charity' ? 'payment' : 'service', MeasurementUnit: 'шт',
    }] };
  }
  body.Token = computeTBankToken(body, password);

  const apiUrl = BANK_ENDPOINTS[mode];
  const res = await fetch(`${apiUrl}/Init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
    cache: 'no-store',
    redirect: 'error',
  });
  const data = (await res.json()) as {
    Success?: boolean;
    PaymentId?: string | number;
    PaymentURL?: string;
    Status?: string;
    Message?: string;
    ErrorCode?: string | number;
  };

  if (!res.ok || data.Success !== true || !data.PaymentURL || !data.PaymentId) {
    const bankCode = String(data.ErrorCode ?? '');
    throw Object.assign(new Error('TBank Init failed'), { name: 'TBankPaymentError', code: /^\d{1,6}$/.test(bankCode) ? `TBANK_${bankCode}` : 'TBANK_UNKNOWN' });
  }
  const checkout = new URL(data.PaymentURL);
  if (checkout.protocol !== 'https:' || !['securepay.tinkoff.ru', 'securepay.tbank.ru', 'rest-api-test.tinkoff.ru'].includes(checkout.hostname)) throw new Error('Invalid bank checkout URL');

  return {
    mode,
    credentialId: config.credentialId,
    paymentId: String(data.PaymentId),
    paymentUrl: data.PaymentURL,
    status: data.Status ?? 'NEW',
  };
}
