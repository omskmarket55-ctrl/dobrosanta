export const MAX_PICKUP_QR_BYTES = 2 * 1024 * 1024;
export const PICKUP_QR_WARNING = 'QR-код обычно действует до 00:00 МСК ближайшей ночи. Оповестите получателя подарка об этом. При необходимости загрузите новый QR-код.';

/** Moscow has a fixed UTC+3 offset; never use the browser/server's local zone. */
export function pickupQrTiming(now: Date) {
  const msk = new Date(now.getTime() + 3 * 3600_000);
  return {
    isLate: msk.getUTCHours() >= 16,
    expiresAt: new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate() + 1) - 3 * 3600_000),
  };
}
