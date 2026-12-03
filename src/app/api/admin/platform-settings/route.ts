import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';
import { encryptPickupSecret } from '@/lib/crypto';
import { getPlatformSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireRole(['SUPERADMIN']);
    const settings = await getPlatformSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/admin/platform-settings', 'Ошибка загрузки реквизитов компании', 'GET');
  }
}

const settingsSchema = z.object({
  operatorName: z.string().trim().max(240).default(''),
  inn: z.string().trim().max(12).default(''),
  kpp: z.string().trim().max(9).default(''),
  ogrn: z.string().trim().max(15).default(''),
  legalAddress: z.string().trim().max(400).default(''),
  postalAddress: z.string().trim().max(400).default(''),
  contactEmail: z.string().trim().max(160).default('support@dobrosanta.ru'),
  contactPhone: z.string().trim().max(40).default(''),
  bankName: z.string().trim().max(200).default(''),
  bic: z.string().trim().max(9).default(''),
  checkingAccount: z.string().trim().max(20).default(''),
  corrAccount: z.string().trim().max(20).default(''),
  vatMode: z.string().trim().max(120).default('Без НДС (УСН)'),
  signerTitle: z.string().trim().max(120).default('Руководитель'),
  signerName: z.string().trim().max(160).default(''),
  dadataApiKey: z.string().trim().max(200).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const admin = await requireRole(['SUPERADMIN']);
    const body = await req.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректные реквизиты' },
        { status: 422 },
      );
    }

    const { dadataApiKey, ...rest } = parsed.data;
    const encryptedKey =
      dadataApiKey && dadataApiKey.length > 0 ? encryptPickupSecret(dadataApiKey) : null;

    await prisma.platformSettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        ...rest,
        dadataKeyCipher: encryptedKey?.ciphertext ?? null,
        dadataKeyIv: encryptedKey?.iv ?? null,
        dadataKeyAuthTag: encryptedKey?.authTag ?? null,
      },
      update: {
        ...rest,
        ...(encryptedKey
          ? {
              dadataKeyCipher: encryptedKey.ciphertext,
              dadataKeyIv: encryptedKey.iv,
              dadataKeyAuthTag: encryptedKey.authTag,
            }
          : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: 'PLATFORM_SETTINGS_UPDATED',
        entity: 'PlatformSettings',
        entityId: 'default',
        metadata: {
          operatorName: rest.operatorName,
          inn: rest.inn,
          dadataKeyUpdated: Boolean(encryptedKey),
        },
      },
    });

    const settings = await getPlatformSettings();
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/admin/platform-settings', 'Ошибка сохранения реквизитов', 'POST');
  }
}
