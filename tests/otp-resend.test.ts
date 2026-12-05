import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { requireUser, findFirst, create, sendMail } = vi.hoisted(() => ({
  requireUser: vi.fn(), findFirst: vi.fn(), create: vi.fn(), sendMail: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ requireUser, AuthError: class extends Error { constructor(message: string, public status: number) { super(message); } } }));
vi.mock('@/lib/prisma', () => ({ prisma: { otpVerification: { findFirst, create } } }));
vi.mock('@/lib/mailer', () => ({ sendMail }));
vi.mock('@/lib/technical-errors', () => ({ technicalErrorResponse: vi.fn() }));
import { POST } from '@/app/api/auth/resend-otp/route';

beforeEach(() => {
  vi.resetAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-05T10:00:00Z'));
  vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('DEMO_AUTH_ENABLED', 'false');
  requireUser.mockResolvedValue({ id: 'public-user', email: 'participant@example.invalid', corporateOnly: false });
  findFirst.mockResolvedValue(null); create.mockResolvedValue({}); sendMail.mockResolvedValue({ sent: true });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('OTP resend delivery and cooldown', () => {
  it('reports the remaining cooldown and does not issue or send another code', async () => {
    findFirst.mockResolvedValue({ createdAt: new Date(Date.now() - 23_500) });
    const response = await POST();
    expect(response.status).toBe(429); expect(response.headers.get('retry-after')).toBe('37');
    expect((await response.json()).retryAfterSeconds).toBe(37);
    expect(create).not.toHaveBeenCalled(); expect(sendMail).not.toHaveBeenCalled();
  });
  it('sends an expiring code to the account email without exposing it in production', async () => {
    const response = await POST(); expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sent: true, retryAfterSeconds: 60 });
    expect(create.mock.calls[0][0].data.expiresAt).toEqual(new Date(Date.now() + 15 * 60_000));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'participant@example.invalid' }));
  });
  it('reports an SMTP failure rather than claiming the code was sent', async () => {
    sendMail.mockResolvedValue({ sent: false, error: 'Не удалось отправить письмо. Номер ошибки: reference' });
    const response = await POST(); expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('60');
    expect(await response.json()).toEqual({ error: 'Не удалось отправить письмо. Номер ошибки: reference', retryAfterSeconds: 60 });
  });
  it('also reports disabled email delivery without exposing an OTP', async () => {
    sendMail.mockResolvedValue({ sent: false, skipped: true });
    const response = await POST(); expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ retryAfterSeconds: 60, error: expect.any(String) });
  });
  it('keeps already verified accounts unchanged', async () => {
    requireUser.mockResolvedValue({ email: 'participant@example.invalid', emailVerifiedAt: new Date(), phoneVerifiedAt: new Date() });
    expect(await (await POST()).json()).toEqual({ alreadyVerified: true });
    expect(findFirst).not.toHaveBeenCalled(); expect(sendMail).not.toHaveBeenCalled();
  });
  it('does not require or send codes for closed corporate accounts', async () => {
    requireUser.mockResolvedValue({ corporateOnly: true });
    expect((await POST()).status).toBe(400); expect(create).not.toHaveBeenCalled(); expect(sendMail).not.toHaveBeenCalled();
  });
});
