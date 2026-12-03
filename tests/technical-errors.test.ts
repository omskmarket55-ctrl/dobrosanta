import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { create, prune } = vi.hoisted(() => ({ create: vi.fn(), prune: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { technicalError: { create, deleteMany: prune } } }));
import { recordTechnicalError, technicalErrorResponse } from '@/lib/technical-errors';
import type { TechnicalOperation, TechnicalCode, TechnicalMethod } from '@/lib/technical-error-contract';
let output: ReturnType<typeof vi.spyOn>;
beforeEach(() => { create.mockReset().mockResolvedValue({}); prune.mockReset().mockResolvedValue({ count: 0 }); output = vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { output.mockRestore(); vi.useRealTimers(); });
describe('technical journal cannot disrupt the application or leak errors', () => {
  it('stores a safe event and returns only a generic message and reference', async () => {
    const error = Object.assign(new Error('password=DO-NOT-LOG; code=SECRET; data:image/png;base64,PRIVATE'), { code: 'P2002', meta: { email: 'PRIVATE', token: 'PRIVATE' } });
    const response = await technicalErrorResponse(error, '/api/auth/register', 'Не удалось зарегистрироваться', 'POST');
    expect(response.status).toBe(500); const body = await response.json(); expect(body.error).toBe('Не удалось зарегистрироваться'); expect(body.errorId).toMatch(/^[a-f0-9-]{36}$/);
    expect(response.headers.get('x-error-id')).toBe(body.errorId); expect(response.headers.get('cache-control')).toContain('no-store');
    const event = create.mock.calls[0][0].data; expect(event).toMatchObject({ operation: '/api/auth/register', code: 'DATABASE_CONSTRAINT', providerCode: 'P2002' });
    const recorded = JSON.stringify([event, output.mock.calls, body]); for (const secret of ['DO-NOT-LOG', 'SECRET', 'PRIVATE', 'base64']) expect(recorded).not.toContain(secret);
  });
  it('rejects arbitrary context fields instead of persisting secret-bearing strings', async () => {
    await recordTechnicalError({ source: 'server', operation: '/join/DO-NOT-LOG' as TechnicalOperation, method: 'DO-NOT-LOG' as TechnicalMethod, code: 'DO-NOT-LOG' as TechnicalCode, providerCode: 'DO-NOT-LOG', status: 99999 });
    const event = create.mock.calls[0][0].data; expect(event).toMatchObject({ operation: '/page', method: 'UNKNOWN', code: 'UNEXPECTED', providerCode: null, status: 500 }); expect(JSON.stringify(event)).not.toContain('DO-NOT-LOG');
  });
  it('keeps the original response available when its own database write fails', async () => {
    create.mockRejectedValue(new Error('PRIVATE DATABASE CREDENTIALS'));
    const response = await technicalErrorResponse(new Error('PRIVATE'), '/api/games/[id]/wish', 'Ошибка сохранения', 'POST'); expect(response.status).toBe(500); expect((await response.json()).error).toBe('Ошибка сохранения');
    const calls = create.mock.calls.length; await recordTechnicalError({ source: 'server', operation: '/api/auth/login', method: 'POST', code: 'UNEXPECTED' }); expect(create.mock.calls.length).toBe(calls);
    expect(JSON.stringify(output.mock.calls)).not.toContain('PRIVATE');
  });
  it('bounds a stalled diagnostic write and pauses further persistence attempts', async () => {
    vi.resetModules(); const fresh = await import('@/lib/technical-errors'); create.mockImplementation(() => new Promise(() => {})); vi.useFakeTimers();
    const pending = fresh.recordTechnicalError({ source: 'server', operation: '/api/auth/login', method: 'POST', code: 'UNEXPECTED' }); await vi.advanceTimersByTimeAsync(750); expect(await pending).toMatch(/^[a-f0-9-]{36}$/);
    const calls = create.mock.calls.length; await fresh.recordTechnicalError({ source: 'server', operation: '/api/auth/register', method: 'POST', code: 'UNEXPECTED' }); expect(create.mock.calls.length).toBe(calls);
  });
});
