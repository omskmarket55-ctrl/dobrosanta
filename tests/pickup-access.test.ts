import { describe, expect, it } from 'vitest';
import { pickupAccess, corporateReceiptAvailable, type PickupAccessInput } from '@/lib/pickup-access';

const now = new Date('2026-12-08T10:00:00Z');
const corporate: PickupAccessInput = { gameType: 'CORPORATE', gameStatus: 'DRAWN', assignmentStatus: 'ACCEPTED', pairStatus: 'ACTIVE', openTicketsCount: 0, secret: { revokedAt: null, storageUntil: null }, now };
describe('corporate pickup access', () => {
  it.each(['ASSIGNED', 'ACCEPTED', 'SHIPPED', 'ARRIVED', 'READY_VERIFIED', 'RELEASED', 'RECEIVED', 'COMPLETED'])('shows saved details at %s without a storage date or mutual release', assignmentStatus => {
    expect(pickupAccess({ ...corporate, assignmentStatus }).allowed).toBe(true);
  });
  it('keeps details visible with an expired storage date, but distinguishes missing and revoked data', () => {
    expect(pickupAccess({ ...corporate, secret: { revokedAt: null, storageUntil: now } }).allowed).toBe(true);
    expect(pickupAccess({ ...corporate, secret: null }).reason).toBe('missing');
    expect(pickupAccess({ ...corporate, secret: { revokedAt: now, storageUntil: null } }).reason).toBe('revoked');
  });
  it.each([{ pairStatus: 'HOLD' }, { openTicketsCount: 1 }, { pairStatus: 'CANCELLED' }, { gameStatus: 'CANCELLED' }, { assignmentStatus: 'DECLINED' }, { assignmentStatus: 'EXPIRED' }])('preserves holds, disputes and cancellation: %j', patch => {
    expect(pickupAccess({ ...corporate, ...patch }).allowed).toBe(false);
  });
  it('leaves all public release and storage gates in force', () => {
    const publicGame = { ...corporate, gameType: 'PUBLIC' };
    expect(pickupAccess(publicGame).allowed).toBe(false);
    expect(pickupAccess({ ...publicGame, assignmentStatus: 'RELEASED' }).allowed).toBe(false);
    expect(pickupAccess({ ...publicGame, assignmentStatus: 'RELEASED', pairStatus: 'RELEASED' }).allowed).toBe(false);
    const released = { ...publicGame, assignmentStatus: 'RELEASED', pairStatus: 'RELEASED', secret: { revokedAt: null, storageUntil: new Date(now.getTime() + 1) } };
    expect(pickupAccess(released).allowed).toBe(true);
    expect(pickupAccess({ ...released, openTicketsCount: 1 }).allowed).toBe(false);
    expect(pickupAccess({ ...released, secret: { revokedAt: null, storageUntil: now } }).allowed).toBe(false);
  });
  it('allows independent receipt from shipment onwards, including office exchange without a secret', () => {
    for (const assignmentStatus of ['SHIPPED', 'ARRIVED', 'READY_VERIFIED', 'RELEASED']) expect(corporateReceiptAvailable({ ...corporate, assignmentStatus })).toBe(true);
    for (const assignmentStatus of ['ASSIGNED', 'ACCEPTED', 'RECEIVED', 'COMPLETED']) expect(corporateReceiptAvailable({ ...corporate, assignmentStatus })).toBe(false);
    expect(corporateReceiptAvailable({ ...corporate, assignmentStatus: 'SHIPPED', pairStatus: 'HOLD' })).toBe(false);
    expect(corporateReceiptAvailable({ ...corporate, assignmentStatus: 'SHIPPED', openTicketsCount: 1 })).toBe(false);
  });
});
