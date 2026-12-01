import { describe, it, expect } from 'vitest';
import { paidTariffExpiry, requireCorporateTerm } from '@/lib/corporate-access';

describe('corporate tariff duration', () => {
  it('grants exactly 30 days after payment across month boundaries', () => {
    expect(paidTariffExpiry(new Date('2026-12-15T12:00:00Z')).toISOString()).toBe('2027-01-14T12:00:00.000Z');
  });
  it('preserves a longer manual grant when a pending invoice is paid', () => {
    const extended = new Date('2027-03-01T12:00:00Z');
    expect(paidTariffExpiry(new Date('2026-12-15T12:00:00Z'), extended)).toEqual(extended);
  });
  it('replaces an expired term with a full paid term', () => {
    expect(paidTariffExpiry(new Date('2026-12-15T12:00:00Z'), new Date('2026-12-01T12:00:00Z')).toISOString()).toBe('2027-01-14T12:00:00.000Z');
  });
  it('rejects new corporate actions after expiration', async () => {
    await expect(requireCorporateTerm({ id: 'expired', type: 'CORPORATE', tariffExpiresAt: new Date('2020-01-01') })).rejects.toMatchObject({ status: 402 });
  });
  it('permits an active corporate term', async () => {
    await expect(requireCorporateTerm({ id: 'active', type: 'CORPORATE', tariffExpiresAt: new Date(Date.now() + 86400000) })).resolves.toBeUndefined();
  });
  it('does not apply corporate limits to public exchange', async () => {
    await expect(requireCorporateTerm({ id: 'public', type: 'PUBLIC', tariffExpiresAt: new Date('2020-01-01') })).resolves.toBeUndefined();
  });
});
