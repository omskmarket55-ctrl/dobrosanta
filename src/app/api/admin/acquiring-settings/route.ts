import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';
import { encryptPickupSecret } from '@/lib/crypto';
import { getAcquiringConfig, publicAcquiringSettings, validateAcquiringConfig, appBaseUrl } from '@/lib/acquiring-settings';
import { ACQUIRING_MODES, TAXATIONS, RECEIPT_TAXES } from '@/lib/acquiring-contract';
import { technicalErrorResponse } from '@/lib/technical-errors';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store, max-age=0' };
const schema = z.object({
  mode: z.enum(ACQUIRING_MODES), enabled: z.boolean(), corporateEnabled: z.boolean(), charityEnabled: z.boolean(),
  terminalKey: z.string().trim().max(20).regex(/^[A-Za-z0-9_-]*$/, 'Некорректный ключ терминала'), password: z.string().max(256).optional(),
  receiptsEnabled: z.boolean(), donationReceipts: z.boolean(), taxation: z.string().refine(v => v === '' || Object.hasOwn(TAXATIONS, v)),
  tax: z.string().refine(v => Object.hasOwn(RECEIPT_TAXES, v)),
}).strict();
export async function GET() {
  try {
    await requireRole(['SUPERADMIN']);
    return NextResponse.json({ settings: publicAcquiringSettings(await getAcquiringConfig()) }, { headers });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
    return technicalErrorResponse(error, '/api/admin/acquiring-settings', 'Не удалось загрузить настройки эквайринга', 'GET');
  }
}
export async function POST(req: NextRequest) {
  try {
    const admin = await requireRole(['SUPERADMIN']);
    const origin = req.headers.get('origin');
    if (origin && origin !== req.nextUrl.origin && origin !== appBaseUrl()) throw new AuthError('Недопустимый источник запроса', 403);
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) throw new AuthError('Проверьте режим, ключ терминала и настройки чеков', 422);
    const d = parsed.data;
    const current = await getAcquiringConfig();
    const sameTerminal = d.mode === current.mode && d.terminalKey === current.terminalKey;
    const password = d.password || (sameTerminal ? current.password : '');
    const config = { ...current, ...d, password };
    // Saving a disabled draft is possible; enabling bank payments requires complete credentials.
    if (d.enabled) validateAcquiringConfig(config);
    const credentialsChanged = d.mode !== 'sandbox' && Boolean(d.terminalKey && password) && (!sameTerminal || password !== current.password || !current.credentialId);
    const saved = await prisma.$transaction(async tx => {
      let credentialId = sameTerminal ? current.credentialId : null;
      if (credentialsChanged) {
        const encrypted = encryptPickupSecret(password);
        const credential = await tx.acquiringCredential.create({ data: { mode: d.mode, terminalKey: d.terminalKey, passwordCipher: encrypted.ciphertext, passwordIv: encrypted.iv, passwordAuthTag: encrypted.authTag } });
        credentialId = credential.id;
      }
      const data = { mode: d.mode, enabled: d.enabled, corporateEnabled: d.corporateEnabled, charityEnabled: d.charityEnabled, credentialId,
        receiptsEnabled: d.receiptsEnabled, donationReceipts: d.donationReceipts, taxation: d.taxation, tax: d.tax };
      const settings = await tx.acquiringSettings.upsert({ where: { id: 'tbank' }, create: { id: 'tbank', ...data }, update: data });
      await tx.auditLog.create({ data: { actorId: admin.id, action: 'ACQUIRING_SETTINGS_UPDATED', entity: 'AcquiringSettings', entityId: 'tbank',
        metadata: { mode: d.mode, enabled: d.enabled, corporateEnabled: d.corporateEnabled, charityEnabled: d.charityEnabled, credentialsChanged, receiptsEnabled: d.receiptsEnabled, donationReceipts: d.donationReceipts } } });
      return settings;
    });
    return NextResponse.json({ ok: true, settings: publicAcquiringSettings({ ...config, ...saved, mode: d.mode, source: 'admin', terminalKey: d.mode === 'sandbox' ? '' : d.terminalKey, password: d.mode === 'sandbox' ? '' : password }) }, { headers });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
    return technicalErrorResponse(error, '/api/admin/acquiring-settings', 'Не удалось сохранить настройки эквайринга', 'POST');
  }
}
