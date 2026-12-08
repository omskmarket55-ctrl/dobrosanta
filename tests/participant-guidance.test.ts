import { describe, expect, it } from 'vitest';
import { participantNextStep, participantProgress, type ParticipantAssignment, type ParticipantDashboard } from '@/lib/participant-guidance';
const now = new Date('2026-12-03T13:00:00Z');
const game = { type: 'CORPORATE', status: 'OPEN', registrationEndsAt: '2026-12-10T21:00:00Z', drawScheduledAt: '2026-12-11T08:00:00Z' };
const assignment: ParticipantAssignment = { status: 'ACCEPTED', acceptDeadlineAt: '2026-12-04T08:00:00Z', shipDeadlineAt: '2026-12-06T08:00:00Z', pair: { status: 'ACTIVE', openTicketsCount: 0 } };
const dashboard: ParticipantDashboard = { game, myWish: null, giving: null, receiving: null };
describe('participant next action', () => {
  it('keeps closed corporate registration contact-free while public verification remains required', () => {
    expect(participantNextStep(dashboard, false, now).action).toBe('wish');
    expect(participantNextStep({ ...dashboard, game: { ...game, type: 'PUBLIC' } }, false, now).action).toBe('verify');
    expect(participantProgress({ ...dashboard, game: { ...game, type: 'PUBLIC' } }, false).step).toBe(1);
    expect(participantProgress({ ...dashboard, giving: { ...assignment, status: 'DECLINED' } }).step).toBe(3);
  });
  it('never proposes a new wish after the actual deadline, even if the scheduler has not closed the game', () => {
    const step = participantNextStep({ ...dashboard, game: { ...game, registrationEndsAt: now.toISOString() } }, true, now);
    expect(step.action).not.toBe('wish'); expect(step.title).toContain('завершён');
  });
  it('guides drafts, waitlisted and moderated wishes differently', () => {
    expect(participantNextStep({ ...dashboard, myWish: { status: 'DRAFT' } }, true, now).button).toBe('Продолжить заполнение');
    expect(participantNextStep({ ...dashboard, myWish: { status: 'WAITLISTED' } }, true, now).title).toContain('листе ожидания');
    expect(participantNextStep({ ...dashboard, myWish: { status: 'PENDING_REVIEW' } }, true, now).title).toContain('проверку');
  });
  it.each([['ASSIGNED', 'Посмотреть назначение'], ['ACCEPTED', 'Перейти к отправке'], ['SHIPPED', 'Проверить доставку'], ['ARRIVED', 'Посмотреть состояние подарка'], ['READY_VERIFIED', 'Посмотреть состояние подарка']])('selects a concrete safe action for %s', (status, button) => {
    expect(participantNextStep({ ...dashboard, giving: { ...assignment, status } }, true, now).button).toBe(button);
  });
  it('does not send a participant to pickup while a pair is held or has any open dispute', () => {
    const receiving = { ...assignment, status: 'RELEASED', canViewPickupSecret: true };
    for (const pair of [{ status: 'HOLD' }, { status: 'RELEASED', openTicketsCount: 1 }]) {
      const step = participantNextStep({ ...dashboard, receiving: { ...receiving, pair } }, true, now);
      expect(step.action).toBe('support');
    }
  });
  it('refreshes the giver QR after Moscow midnight without confusing QR and order storage expiry', () => {
    const giving = { ...assignment, status: 'RELEASED', pickupSummary: { version: 1 as const, hasCode: true, hasQr: true, qrExpiresAt: '2026-12-03T21:00:00Z', qrUploadedAt: '2026-12-03T13:00:00Z', storageUntil: '2026-12-10T21:00:00Z', revoked: false } };
    expect(participantNextStep({ ...dashboard, giving }, true, new Date('2026-12-03T20:59:59Z')).action).not.toBe('pickup');
    expect(participantNextStep({ ...dashboard, giving }, true, new Date('2026-12-03T21:00:00Z')).action).toBe('pickup');
    expect(participantNextStep({ ...dashboard, giving: { ...giving, status: 'RECEIVED' } }, true, new Date('2026-12-04T00:00:00Z')).action).not.toBe('pickup');
  });
  it('keeps text-code access available for the recipient after QR expiry and sends expired storage to support', () => {
    const receiving = { ...assignment, status: 'RELEASED', canViewPickupSecret: true, pickupSummary: { version: 1 as const, hasCode: true, hasQr: true, qrExpiresAt: '2026-12-02T21:00:00Z', qrUploadedAt: '2026-12-02T13:00:00Z', storageUntil: '2026-12-10T21:00:00Z', revoked: false } };
    expect(participantNextStep({ ...dashboard, receiving }, true, now).button).toBe('Проверить данные получения');
    expect(participantNextStep({ ...dashboard, receiving: { ...receiving, pickupSummary: { ...receiving.pickupSummary, storageUntil: now.toISOString() } } }, true, now).action).toBe('support');
  });
  it('only completes the progress indicator when both participants received gifts', () => {
    const partial = { ...dashboard, giving: { ...assignment, status: 'RELEASED' }, receiving: { ...assignment, status: 'RECEIVED', canViewPickupSecret: false } };
    expect(participantProgress(partial)).toEqual({ step: 5, complete: false });
    const done = { ...partial, giving: { ...assignment, status: 'COMPLETED' } };
    expect(participantProgress(done)).toEqual({ step: 5, complete: true }); expect(participantNextStep(done, true, now).action).toBeNull();
  });
  it('does not equate an early corporate pickup upload with gift arrival', () => {
    const d = { ...dashboard, giving: { ...assignment, status: 'RELEASED' }, receiving: { ...assignment, status: 'ACCEPTED', canViewPickupSecret: true } };
    expect(participantProgress(d).step).toBe(4);
    expect(participantNextStep(d, true, now).title).toBe('Данные получения уже доступны');
  });
  it('removes mutual-verification instructions only from corporate delivery guidance', () => {
    const d = { ...dashboard, giving: { ...assignment, status: 'ARRIVED' } };
    expect(participantNextStep(d, true, now).text).toContain('уже может посмотреть');
    expect(participantNextStep({ ...d, game: { ...game, type: 'PUBLIC' } }, true, now).text).toContain('после проверки обеих доставок');
  });
});
