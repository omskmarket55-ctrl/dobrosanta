import { describe, expect, it } from 'vitest';
import { redrawBlockedReason } from '@/lib/corporate-redraw';

const assignment = { status: 'ASSIGNED', hasOrder: false, hasEvidence: false };
const pair = { status: 'ACTIVE', openTickets: 0, assignments: [assignment, { ...assignment, status: 'ACCEPTED' }] };
const input = { gameType: 'CORPORATE', gameStatus: 'DRAWN', hasPreviousDraw: true, pairs: [pair] };
describe('corporate redraw guard', () => {
  it('allows assigned and accepted obligations before any purchase', () => {
    expect(redrawBlockedReason(input)).toBeNull();
  });
  it.each(['ORDERED', 'SHIPPED', 'ARRIVED', 'READY_VERIFIED', 'RELEASED', 'RECEIVED', 'COMPLETED', 'DECLINED', 'EXPIRED'])('does not discard a %s obligation', status => {
    expect(redrawBlockedReason({ ...input, pairs: [{ ...pair, assignments: [{ ...assignment, status }] }] })).not.toBeNull();
  });
  it('checks evidence and orders even if the assignment status is stale', () => {
    for (const patch of [{ hasOrder: true }, { hasEvidence: true }]) expect(redrawBlockedReason({ ...input, pairs: [{ ...pair, assignments: [{ ...assignment, ...patch }] }] })).not.toBeNull();
  });
  it('protects holds and disputes, including an open ticket on an ACTIVE pair', () => {
    for (const patch of [{ status: 'HOLD' }, { openTickets: 1 }]) expect(redrawBlockedReason({ ...input, pairs: [{ ...pair, ...patch }] })).not.toBeNull();
  });
  it('requires an existing draw in a live corporate game', () => {
    for (const patch of [{ gameType: 'PUBLIC' }, { gameStatus: 'OPEN' }, { gameStatus: 'CANCELLED' }, { gameStatus: 'COMPLETED' }, { hasPreviousDraw: false }]) expect(redrawBlockedReason({ ...input, ...patch })).not.toBeNull();
  });
});
