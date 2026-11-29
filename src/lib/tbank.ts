import crypto from 'node:crypto';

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
}

export interface InitPaymentResult {
  mode: 'sandbox' | 'live';
  paymentId: string;
  paymentUrl: string;
  status: string;
}

/**
 * Initializes a T-Bank payment session.
 * In sandbox mode (default until bank credentials & legal scheme are verified),
 * returns an explicit local sandbox checkout simulator URL.
 */
export async function initTBankPayment(input: InitPaymentInput): Promise<InitPaymentResult> {
  const mode = process.env.TBANK_MODE === 'live' ? 'live' : 'sandbox';
  const terminalKey = process.env.TBANK_TERMINAL_KEY ?? 'DemoTerminalKey';
  const password = process.env.TBANK_PASSWORD ?? 'DemoTerminalPassword';

  if (mode === 'sandbox') {
    const paymentId = `sbx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const baseUrl = process.env.APP_URL ?? 'http://localhost:3000';
    return {
      mode: 'sandbox',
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
  };
  body.Token = computeTBankToken(body, password);

  const apiUrl = process.env.TBANK_API_URL ?? 'https://securepay.tinkoff.ru/v2';
  const res = await fetch(`${apiUrl}/Init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    Success?: boolean;
    PaymentId?: string;
    PaymentURL?: string;
    Status?: string;
    Message?: string;
  };

  if (!data.Success || !data.PaymentURL || !data.PaymentId) {
    throw new Error(`Ошибка инициализации Т-Банк: ${data.Message ?? 'Неизвестная ошибка'}`);
  }

  return {
    mode: 'live',
    paymentId: String(data.PaymentId),
    paymentUrl: data.PaymentURL,
    status: data.Status ?? 'NEW',
  };
}
