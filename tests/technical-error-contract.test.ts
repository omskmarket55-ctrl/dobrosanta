import { describe, expect, it } from 'vitest';
import { classifyTechnicalError, pageOperation, serverOperation } from '@/lib/technical-error-contract';
describe('privacy-safe diagnostics contract', () => {
  it('normalizes secret-bearing routes without retaining tokens, UUIDs or query values', () => {
    expect(serverOperation('/api/assignments/secret-id/pickup?password=DO-NOT-LOG')).toBe('/api/assignments/[id]/pickup');
    expect(pageOperation('/join/PRIVATE-INVITE?code=SECRET')).toBe('/join/[token]');
    expect(serverOperation('/api/org/games/company-identifier/invoice')).toBe('/api/org/games/[id]/invoice');
    expect(serverOperation('/unknown/secret')).toBe('/page');
  });
  it('keeps only fixed classifications and a valid public Prisma error code', () => {
    const details = classifyTechnicalError({ name: 'PrismaClientKnownRequestError', code: 'P2002', message: 'password=SECRET', stack: 'qr=SECRET', meta: { email: 'private@example.invalid' } });
    expect(details).toEqual({ code: 'DATABASE_CONSTRAINT', providerCode: 'P2002' }); expect(JSON.stringify(details)).not.toContain('SECRET');
    expect(classifyTechnicalError({ code: 'P1001', message: 'postgres://private:password@host' }).code).toBe('DATABASE_UNAVAILABLE');
    expect(classifyTechnicalError({ code: 'ETIMEDOUT', message: 'SECRET' }).code).toBe('UPSTREAM_TIMEOUT');
    expect(classifyTechnicalError({ name: 'TypeError', cause: { code: 'ECONNREFUSED', message: 'SECRET' } }).code).toBe('UPSTREAM_CONNECTION');
    expect(classifyTechnicalError({ name: 'TypeError', message: 'SECRET' }).code).toBe('RUNTIME_TYPE');
    expect(classifyTechnicalError({ code: 'EAUTH', password: 'SECRET' }).code).toBe('SMTP_AUTH');
  });
  it('cannot be broken by arbitrary thrown values or hostile getters', () => {
    for (const error of [null, 'SECRET-QR-CODE', { message: 'SECRET' }, { get name() { throw new Error('SECRET'); } }]) {
      expect(classifyTechnicalError(error)).toEqual({ code: 'UNEXPECTED', providerCode: null });
    }
  });
});
