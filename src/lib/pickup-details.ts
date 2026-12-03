import { z } from 'zod';
import type { PickupMetadata } from './organizer-exchange';
import { AuthError } from './auth';
import { decryptPickupSecret, type EncryptedPayload } from './crypto';
import { MAX_PICKUP_QR_BYTES, pickupQrTiming } from './pickup-time';

const PREFIX = 'dobrosanta-pickup:v1:';
const MAX_DATA_URL_LENGTH = Math.ceil(MAX_PICKUP_QR_BYTES / 3) * 4 + 40;
export const MAX_PICKUP_REQUEST_BYTES = MAX_DATA_URL_LENGTH + 4096;
export const PICKUP_EDIT_STATUSES = ['ACCEPTED', 'ORDERED', 'SHIPPED', 'ARRIVED', 'READY_VERIFIED', 'RELEASED'];

export interface PickupDetails {
  pickupCode: string;
  qr: { dataUrl: string; expiresAt: string; uploadedAt: string } | null;
}

export const pickupUpdateSchema = z.object({
  pickupCode: z.string().trim().max(200, 'Код получения: не более 200 символов').optional(),
  pickupQr: z.string().min(1, 'Выберите изображение QR-кода').max(MAX_DATA_URL_LENGTH, 'Размер QR-кода не должен превышать 2 МБ').nullable().optional(),
}).refine(value => value.pickupCode !== undefined || value.pickupQr !== undefined, 'Укажите данные для обновления');

export function decodePickupDetails(secret: EncryptedPayload | null): PickupDetails {
  if (!secret) return { pickupCode: '', qr: null };
  const text = decryptPickupSecret(secret);
  // Previously encrypted plain text codes remain readable without rewriting them.
  if (!text.startsWith(PREFIX)) return { pickupCode: text, qr: null };
  return JSON.parse(text.slice(PREFIX.length)) as PickupDetails;
}

export function encodePickupDetails(details: PickupDetails): string {
  return PREFIX + JSON.stringify(details);
}

export function validatePickupQr(dataUrl: string): void {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new AuthError('Загрузите изображение PNG, JPG или WebP', 422);
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > MAX_PICKUP_QR_BYTES) throw new AuthError('Размер QR-кода не должен превышать 2 МБ', 413);
  const valid = match[1] === 'png' ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    : match[1] === 'jpeg' ? bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
      : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  if (!valid || bytes.toString('base64') !== match[2]) throw new AuthError('Файл не является изображением PNG, JPG или WebP', 422);
}

export function mergePickupDetails(current: PickupDetails, update: z.infer<typeof pickupUpdateSchema>, now: Date): PickupDetails {
  if (typeof update.pickupQr === 'string') validatePickupQr(update.pickupQr);
  return {
    pickupCode: update.pickupCode ?? current.pickupCode,
    qr: update.pickupQr === undefined ? current.qr : update.pickupQr === null ? null : {
      dataUrl: update.pickupQr, uploadedAt: now.toISOString(), expiresAt: pickupQrTiming(now).expiresAt.toISOString(),
    },
  };
}

export function visiblePickupDetails(details: PickupDetails, now: Date) {
  const qrExpired = Boolean(details.qr && new Date(details.qr.expiresAt) <= now);
  return {
    pickupCode: details.pickupCode,
    pickupQr: qrExpired ? null : details.qr?.dataUrl ?? null,
    qrExpiresAt: details.qr?.expiresAt ?? null,
    qrExpired,
  };
}

/** Bound the stream itself: Content-Length alone does not cover chunked requests. */
export async function readPickupUpdate(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new AuthError('Пустой запрос', 422);
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_PICKUP_REQUEST_BYTES) {
        await reader.cancel();
        throw new AuthError('Размер QR-кода не должен превышать 2 МБ', 413);
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AuthError('Некорректный JSON', 422); }
  const parsed = pickupUpdateSchema.safeParse(body);
  if (!parsed.success) throw new AuthError(parsed.error.issues[0]?.message ?? 'Некорректные данные', 422);
  return parsed.data;
}

// Metadata contains presence and dates only, never the secret code or image.
export function pickupDetailsMetadata(details: PickupDetails): PickupMetadata {
  return { version: 1, hasCode: Boolean(details.pickupCode), hasQr: Boolean(details.qr), qrExpiresAt: details.qr?.expiresAt ?? null, qrUploadedAt: details.qr?.uploadedAt ?? null };
}
export function parsePickupMetadata(value: unknown): PickupMetadata | null {
  const parsed = z.object({ version: z.literal(1), hasCode: z.boolean(), hasQr: z.boolean(), qrExpiresAt: z.string().datetime().nullable(), qrUploadedAt: z.string().datetime().nullable() }).safeParse(value);
  return parsed.success ? parsed.data : null;
}
