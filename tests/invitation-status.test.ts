import { describe, it, expect } from 'vitest';
import { invitationUnavailable } from '@/lib/invitation-status';

const now = new Date('2026-12-01T10:00:00Z');
const open = { status: 'OPEN', registrationEndsAt: new Date('2026-12-18T20:59:59Z'), inviteExpiresAt: null, tariffExpiresAt: null, maxParticipants: 30, currentParticipants: 2 };

describe('corporate invitation availability', () => {
  it('allows an open invitation with available seats', () => {
    expect(invitationUnavailable(open, now)).toBeNull();
  });
  it('closes exactly at the registration deadline', () => {
    expect(invitationUnavailable({ ...open, registrationEndsAt: now }, now)).toBe('Приём желаний завершён.');
  });
  it('rejects a completed draw even if registration dates remain in the future', () => {
    expect(invitationUnavailable({ ...open, status: 'DRAWN' }, now)).toBe('Приём участников в эту игру закрыт.');
  });
  it('explains an expired invitation token', () => {
    expect(invitationUnavailable({ ...open, inviteExpiresAt: now }, now)).toBe('Срок действия приглашения истёк.');
  });
  it('explains an expired company tariff', () => {
    expect(invitationUnavailable({ ...open, tariffExpiresAt: now }, now)).toMatch(/Доступ компании/);
  });
  it('shows full capacity without treating an unlimited plan as full', () => {
    expect(invitationUnavailable({ ...open, currentParticipants: 30 }, now)).toBe('Все места в игре уже заняты.');
    expect(invitationUnavailable({ ...open, maxParticipants: null, currentParticipants: 300 }, now)).toBeNull();
  });
});
