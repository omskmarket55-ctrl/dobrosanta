import { describe, it, expect } from 'vitest';
import { buildMutualPairs, EligibleEntry } from '@/lib/draw';
import { canReleasePair } from '@/lib/release';
import { computeTBankToken, verifyTBankWebhookToken } from '@/lib/tbank';
import {
  encryptPickupSecret,
  decryptPickupSecret,
  hashPassword,
  verifyPassword,
} from '@/lib/crypto';
import { normalizeRussianPhone } from '@/lib/auth';
import { formatDocumentNumber } from '@/lib/documents';

describe('T01: Auth normalization & password hashing', () => {
  it('normalizes Russian phone formats to +7XXXXXXXXXX', () => {
    expect(normalizeRussianPhone('8 (900) 123-45-67')).toBe('+79001234567');
    expect(normalizeRussianPhone('+7 900 123 45 67')).toBe('+79001234567');
    expect(normalizeRussianPhone('9001234567')).toBe('+79001234567');
    expect(normalizeRussianPhone('12345')).toBeNull();
  });

  it('hashes and verifies passwords with scrypt', () => {
    const hash = hashPassword('DobroSanta2026!');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('DobroSanta2026!', hash)).toBe(true);
    expect(verifyPassword('WrongPassword', hash)).toBe(false);
  });
});

describe('T04: Mutual-pair Fisher-Yates draw algorithm', () => {
  const makeEntries = (count: number, tierId: string): EligibleEntry[] =>
    Array.from({ length: count }, (_, i) => ({
      wishId: `wish-${tierId}-${String(i).padStart(4, '0')}`,
      userId: `user-${tierId}-${String(i).padStart(4, '0')}`,
      budgetTierId: tierId,
    }));

  it.each([0, 1, 2, 3, 1001])('handles %i participants cleanly without self-match or duplicates', (n) => {
    const entries = makeEntries(n, 'tier-1');
    const { groups, snapshotHash } = buildMutualPairs(entries);

    expect(snapshotHash).toHaveLength(64);
    if (n === 0) {
      expect(groups).toHaveLength(0);
      return;
    }

    const group = groups[0];
    expect(group.pairs).toHaveLength(Math.floor(n / 2));
    expect(group.waitlisted).toHaveLength(n % 2);

    const seenUsers = new Set<string>();
    for (const [a, b] of group.pairs) {
      expect(a.userId).not.toBe(b.userId);
      expect(a.budgetTierId).toBe('tier-1');
      expect(b.budgetTierId).toBe('tier-1');
      expect(seenUsers.has(a.userId)).toBe(false);
      expect(seenUsers.has(b.userId)).toBe(false);
      seenUsers.add(a.userId);
      seenUsers.add(b.userId);
    }
    for (const w of group.waitlisted) {
      expect(seenUsers.has(w.userId)).toBe(false);
      seenUsers.add(w.userId);
    }
    expect(seenUsers.size).toBe(n);
  });

  it('never mixes participants across different budget tiers', () => {
    const entries = [
      ...makeEntries(5, 'tier-500'),
      ...makeEntries(4, 'tier-1000'),
      ...makeEntries(3, 'tier-2000'),
    ];
    const { groups } = buildMutualPairs(entries);
    expect(groups).toHaveLength(3);

    for (const g of groups) {
      for (const [a, b] of g.pairs) {
        expect(a.budgetTierId).toBe(g.budgetTierId);
        expect(b.budgetTierId).toBe(g.budgetTierId);
      }
    }
  });
});

describe('T06: Atomic pickup release & AES-256-GCM secret encryption', () => {
  const now = new Date('2026-12-25T12:00:00Z');
  const future = new Date('2026-12-30T12:00:00Z');
  const past = new Date('2026-12-20T12:00:00Z');

  it('blocks release when only one side is READY_VERIFIED or both are ARRIVED', () => {
    expect(
      canReleasePair({
        pairStatus: 'ACTIVE',
        openTicketsCount: 0,
        assignments: [
          { status: 'READY_VERIFIED', acceptedAt: now, pickupSecret: { revokedAt: null, storageUntil: future } },
          { status: 'ARRIVED', acceptedAt: now, pickupSecret: { revokedAt: null, storageUntil: future } },
        ],
        now,
      }).released,
    ).toBe(false);
  });

  it('blocks release when pair is on HOLD, has open ticket, or storage expired', () => {
    const validAssignments = [
      { status: 'READY_VERIFIED', acceptedAt: now, pickupSecret: { revokedAt: null, storageUntil: future } },
      { status: 'READY_VERIFIED', acceptedAt: now, pickupSecret: { revokedAt: null, storageUntil: future } },
    ];

    expect(canReleasePair({ pairStatus: 'HOLD', openTicketsCount: 0, assignments: validAssignments, now }).released).toBe(false);
    expect(canReleasePair({ pairStatus: 'ACTIVE', openTicketsCount: 1, assignments: validAssignments, now }).released).toBe(false);
    expect(
      canReleasePair({
        pairStatus: 'ACTIVE',
        openTicketsCount: 0,
        assignments: [
          validAssignments[0],
          { status: 'READY_VERIFIED', acceptedAt: now, pickupSecret: { revokedAt: null, storageUntil: past } },
        ],
        now,
      }).released,
    ).toBe(false);
  });

  it('releases atomically when both sides are READY_VERIFIED and valid', () => {
    const res = canReleasePair({
      pairStatus: 'ACTIVE',
      openTicketsCount: 0,
      assignments: [
        { status: 'READY_VERIFIED', acceptedAt: now, pickupSecret: { revokedAt: null, storageUntil: future } },
        { status: 'READY_VERIFIED', acceptedAt: now, pickupSecret: { revokedAt: null, storageUntil: future } },
      ],
      now,
    });
    expect(res.released).toBe(true);
  });

  it('encrypts and decrypts pickup secrets via AES-256-GCM and rejects tampering', () => {
    const enc = encryptPickupSecret('OZON-CODE-4829-10');
    expect(enc.ciphertext).not.toContain('OZON-CODE');
    expect(decryptPickupSecret(enc)).toBe('OZON-CODE-4829-10');

    expect(() =>
      decryptPickupSecret({ ...enc, authTag: Buffer.alloc(16).toString('base64') }),
    ).toThrow();
  });
});

describe('T09 & T10: T-Bank SHA-256 Token & Cyrillic Document Numbering', () => {
  it('computes and verifies T-Bank webhook Token and rejects tampered payloads', () => {
    const password = 'TestTerminalSecretPassword';
    const payload: Record<string, unknown> = {
      TerminalKey: 'DemoTerminalKey',
      OrderId: 'ORD-CORP-123',
      Success: true,
      Status: 'CONFIRMED',
      PaymentId: '999888',
      ErrorCode: '0',
      Amount: 79900,
    };
    payload.Token = computeTBankToken(payload, password);

    expect(verifyTBankWebhookToken(payload, password)).toBe(true);
    expect(verifyTBankWebhookToken({ ...payload, Amount: 100 }, password)).toBe(false);
    expect(verifyTBankWebhookToken({ ...payload, Token: 'deadbeef' }, password)).toBe(false);
  });

  it('formats Cyrillic Invoice (8 digits) and Act (7 digits) numbers per Section 10', () => {
    expect(formatDocumentNumber('ТС-', 8, 1)).toBe('ТС-00000001');
    expect(formatDocumentNumber('ТС-', 8, 42)).toBe('ТС-00000042');
    expect(formatDocumentNumber('ТСА-', 7, 1)).toBe('ТСА-0000001');
    expect(formatDocumentNumber('ТСА-', 7, 128)).toBe('ТСА-0000128');
  });
});
