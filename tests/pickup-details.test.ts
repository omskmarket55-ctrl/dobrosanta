import { describe, expect, it } from 'vitest';
import { encryptPickupSecret } from '@/lib/crypto';
import { decodePickupDetails, encodePickupDetails, mergePickupDetails, visiblePickupDetails, validatePickupQr, readPickupUpdate, MAX_PICKUP_REQUEST_BYTES } from '@/lib/pickup-details';
import { pickupQrTiming } from '@/lib/pickup-time';
import { canReleasePair } from '@/lib/release';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=';

describe('daily private pickup details', () => {
  it('switches warnings at exactly 16:00 Moscow regardless of host timezone', () => {
    expect(pickupQrTiming(new Date('2026-12-02T12:59:59.999Z')).isLate).toBe(false);
    expect(pickupQrTiming(new Date('2026-12-02T13:00:00Z')).isLate).toBe(true);
    expect(pickupQrTiming(new Date('2026-12-02T13:00:00Z')).expiresAt.toISOString()).toBe('2026-12-02T21:00:00.000Z');
  });
  it('rolls QR expiry at Moscow midnight, including month and year boundaries', () => {
    expect(pickupQrTiming(new Date('2026-12-02T20:59:59Z')).expiresAt.toISOString()).toBe('2026-12-02T21:00:00.000Z');
    expect(pickupQrTiming(new Date('2026-12-02T21:00:00Z')).expiresAt.toISOString()).toBe('2026-12-03T21:00:00.000Z');
    expect(pickupQrTiming(new Date('2026-12-31T21:00:00Z')).expiresAt.toISOString()).toBe('2027-01-01T21:00:00.000Z');
  });
  it('reads legacy encrypted codes and preserves empty optional fields', () => {
    expect(decodePickupDetails(encryptPickupSecret('OLD-CODE'))).toEqual({ pickupCode: 'OLD-CODE', qr: null });
    expect(decodePickupDetails(encryptPickupSecret(encodePickupDetails({ pickupCode: '', qr: null })))).toEqual({ pickupCode: '', qr: null });
  });
  it('expires the QR at midnight without hiding the independent text code', () => {
    const details = mergePickupDetails({ pickupCode: '123', qr: null }, { pickupQr: png }, new Date('2026-12-02T13:00:00Z'));
    expect(visiblePickupDetails(details, new Date('2026-12-02T20:59:59.999Z')).pickupQr).toBe(png);
    expect(visiblePickupDetails(details, new Date('2026-12-02T21:00:00Z'))).toMatchObject({ pickupQr: null, pickupCode: '123', qrExpired: true });
  });
  it('updates either field independently, renews QR on replacement, and permits removal', () => {
    const initial = mergePickupDetails({ pickupCode: '', qr: null }, { pickupQr: png }, new Date('2026-12-02T13:00:00Z'));
    const codeOnly = mergePickupDetails(initial, { pickupCode: '456' }, new Date('2026-12-03T10:00:00Z'));
    expect(codeOnly.qr?.expiresAt).toBe(initial.qr?.expiresAt);
    const refreshed = mergePickupDetails(codeOnly, { pickupQr: png }, new Date('2026-12-03T10:00:00Z'));
    expect(refreshed.pickupCode).toBe('456');
    expect(refreshed.qr?.expiresAt).toBe('2026-12-03T21:00:00.000Z');
    expect(mergePickupDetails(refreshed, { pickupQr: null, pickupCode: '' }, new Date())).toEqual({ pickupCode: '', qr: null });
  });
  it('rejects SVG, spoofed image signatures and malformed image data', () => {
    expect(() => validatePickupQr(png)).not.toThrow();
    for (const data of ['', 'data:image/svg+xml;base64,PHN2Zy8+', 'data:image/png;base64,PHNjcmlwdD4=', 'data:image/png;base64,%%%']) expect(() => validatePickupQr(data)).toThrow();
  });
  it('bounds streamed uploads even when Content-Length is missing', async () => {
    const request = new Request('http://localhost', { method: 'POST', body: ' '.repeat(MAX_PICKUP_REQUEST_BYTES + 1) });
    await expect(readPickupUpdate(request)).rejects.toMatchObject({ status: 413 });
    await expect(readPickupUpdate(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ pickupCode: '', pickupQr: null }) }))).resolves.toEqual({ pickupCode: '', pickupQr: null });
  });
  it('never treats an early upload without an arrival deadline as verified delivery', () => {
    const assignment = { status: 'READY_VERIFIED', acceptedAt: new Date(), pickupSecret: { revokedAt: null, storageUntil: null } };
    expect(canReleasePair({ pairStatus: 'ACTIVE', openTicketsCount: 0, assignments: [assignment, assignment], now: new Date() }).released).toBe(false);
  });
});
