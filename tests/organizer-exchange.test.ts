import { describe, expect, it } from 'vitest';
import { assertOrgGameAccess } from '@/lib/org-game-access';
import { csvCell, exchangeStats, pairIssues, pairMatchesFilter, reminderForGift, type ExchangeGift, type ExchangePair } from '@/lib/organizer-exchange';
import { pickupDetailsMetadata, parsePickupMetadata } from '@/lib/pickup-details';
const now = new Date('2026-12-03T17:00:00Z');
const person = (id: string) => ({ id, name: id, email: null, login: id, phone: null });
const gift: ExchangeGift = { id: 'gift', status: 'RELEASED', giver: person('giver'), recipient: person('recipient'),
  acceptDeadlineAt: '2026-12-02T10:00:00Z', shipDeadlineAt: '2026-12-03T10:00:00Z', acceptedAt: '2026-12-01T10:00:00Z', shippedAt: '2026-12-02T10:00:00Z', arrivedAt: '2026-12-03T10:00:00Z', verifiedAt: '2026-12-03T11:00:00Z', releasedAt: '2026-12-03T12:00:00Z', receivedAt: null,
  wish: { title: 'Подарок', description: 'Пожелание получателя', interests: null, dislikes: null, productLinks: [] }, pickupPoint: null, order: null, evidences: [],
  pickup: { version: 1, hasCode: true, hasQr: true, qrUploadedAt: '2026-12-03T14:00:00Z', qrExpiresAt: '2026-12-03T21:00:00Z', storageUntil: '2026-12-08T21:00:00Z', revoked: false, updatedAt: '2026-12-03T14:00:00Z' },
};
const pair: ExchangePair = { id: 'pair', number: 1, status: 'RELEASED', holdReason: null, openTicketsCount: 0, budget: { id: 'tier', title: 'До 500 ₽', slug: 'up-to-500' }, createdAt: '2026-12-01T09:00:00Z', releasedAt: '2026-12-03T12:00:00Z', completedAt: null, assignments: [gift, { ...gift, id: 'reverse', giver: gift.recipient, recipient: gift.giver }] };

describe('organizer exchange policy and summaries', () => {
  it('grants corporate owners/staff access and denies employees, outsiders and public games', () => {
    const game = { type: 'CORPORATE', organization: { ownerId: 'owner' } };
    expect(() => assertOrgGameAccess(game, 'owner', 'ORGANIZER')).not.toThrow();
    for (const role of ['SUPERADMIN', 'FINANCE', 'MODERATOR']) expect(() => assertOrgGameAccess(game, 'staff', role)).not.toThrow();
    for (const role of ['USER', 'ORGANIZER']) expect(() => assertOrgGameAccess(game, 'outsider', role)).toThrow('Нет доступа');
    expect(() => assertOrgGameAccess({ ...game, type: 'PUBLIC' }, 'owner', 'SUPERADMIN')).toThrow('Корпоративная игра не найдена');
  });
  it('summarizes metadata without exposing the QR image or text code', () => {
    const metadata = pickupDetailsMetadata({ pickupCode: 'SECRET-CODE', qr: { dataUrl: 'SECRET-IMAGE', expiresAt: '2026-12-03T21:00:00.000Z', uploadedAt: '2026-12-03T14:00:00.000Z' } });
    expect(metadata).toMatchObject({ hasCode: true, hasQr: true });
    expect(JSON.stringify(metadata)).not.toContain('SECRET');
    expect(parsePickupMetadata({ ...metadata, pickupCode: 'DO-NOT-RETURN' })).toEqual(metadata);
    expect(parsePickupMetadata({ hasCode: true })).toBeNull();
  });
  it('counts gifts and mutual pairs without double-counting employees', () => {
    expect(exchangeStats([pair], now)).toEqual({ participants: 2, total: 2, shipped: 2, received: 0, attention: 0 });
    const done = { ...pair, assignments: pair.assignments.map(g => ({ ...g, status: 'COMPLETED', receivedAt: now.toISOString() })) };
    expect(pairMatchesFilter(done, 'completed', now)).toBe(true);
    expect(exchangeStats([done], now).received).toBe(2);
    expect(exchangeStats([{ ...pair, status: 'CANCELLED' }], now).total).toBe(0);
  });
  it('flags expiry at Moscow midnight separately from the order storage date', () => {
    expect(pairIssues(pair, new Date('2026-12-03T20:59:59Z'))).toEqual([]);
    expect(pairIssues(pair, new Date('2026-12-03T21:00:00Z'))).toHaveLength(2);
    const received = { ...pair, assignments: pair.assignments.map(g => ({ ...g, receivedAt: now.toISOString() })) };
    expect(pairIssues(received, new Date('2026-12-04T10:00:00Z'))).toEqual([]);
  });
  it('shows acceptance/shipping delays and respects latest evidence decisions', () => {
    const late = { ...gift, status: 'ACCEPTED', shippedAt: null, pickup: null };
    expect(pairIssues({ ...pair, assignments: [late, pair.assignments[1]] }, now).join()).toContain('отправка просрочена');
    expect(pairMatchesFilter({ ...pair, assignments: [late, pair.assignments[1]] }, 'notshipped', now)).toBe(true);
    expect(pairIssues({ ...pair, assignments: [{ ...late, status: 'ASSIGNED', acceptedAt: null }, pair.assignments[1]] }, now).join()).toContain('срок подтверждения');
    const evidence = { id: 'old', stage: 'ARRIVAL_PROOF', verification: 'REJECTED', createdAt: '2026-12-02T10:00:00Z', verifiedAt: null, description: null, moderatorNote: null };
    const fixed = { ...gift, evidences: [evidence, { ...evidence, id: 'new', verification: 'APPROVED', createdAt: '2026-12-03T10:00:00Z' }] };
    expect(pairIssues({ ...pair, assignments: [fixed, pair.assignments[1]] }, now)).toEqual([]);
    expect(pairMatchesFilter({ ...pair, status: 'HOLD' }, 'attention', now)).toBe(true);
  });
  it('reminds the giver about expired QR, and the recipient about ready gifts', () => {
    expect(reminderForGift(gift, now)?.userId).toBe('recipient');
    expect(reminderForGift(gift, new Date('2026-12-03T21:00:00Z'))?.userId).toBe('giver');
    expect(reminderForGift({ ...gift, status: 'ASSIGNED', acceptedAt: null }, now)?.userId).toBe('giver');
    expect(reminderForGift({ ...gift, status: 'COMPLETED' }, now)).toBeNull();
  });
  it('escapes CSV quotes and prevents formulas in participant-supplied values', () => {
    expect(csvCell('Имя "Санта"')).toBe('"Имя ""Санта"""');
    for (const value of ['=1+1', '+cmd', '-2+3', '@SUM(A1)', '  =1', '\t=1']) expect(csvCell(value).startsWith('"\'')).toBe(true);
    expect(csvCell('Анна')).toBe('"Анна"');
  });
});
