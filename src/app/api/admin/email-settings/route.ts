import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireRole } from '@/lib/auth';
import { encryptPickupSecret } from '@/lib/crypto';
import { sendTestEmail } from '@/lib/mailer';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireRole(['SUPERADMIN']);

    const settings = await prisma.emailSettings.findUnique({ where: { id: 'smtp' } });

    return NextResponse.json({
      settings: {
        host: settings?.host ?? 'smtp.yandex.ru',
        port: settings?.port ?? 465,
        secure: settings?.secure ?? true,
        username: settings?.username ?? '',
        fromName: settings?.fromName ?? 'ДоброСанта',
        fromEmail: settings?.fromEmail ?? '',
        enabled: settings?.enabled ?? false,
        hasPassword: Boolean(settings?.passwordCipher),
        updatedAt: settings?.updatedAt ?? null,
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/admin/email-settings', 'Ошибка загрузки настроек почты', 'GET');
  }
}

const saveSchema = z.object({
  host: z.string().trim().min(3, 'Укажите SMTP-сервер (например, smtp.yandex.ru)').max(120),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  username: z.string().trim().min(2, 'Укажите логин почтового ящика').max(160),
  password: z.string().max(256).optional(),
  fromName: z.string().trim().min(1).max(120),
  fromEmail: z.string().email('Укажите корректный email отправителя'),
  enabled: z.boolean(),
});

export async function POST(req: NextRequest) {
  try {
    const admin = await requireRole(['SUPERADMIN']);
    const body = await req.json();
    const parsed = saveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректные настройки SMTP' },
        { status: 422 },
      );
    }

    const data = parsed.data;
    const encrypted =
      data.password && data.password.trim().length > 0
        ? encryptPickupSecret(data.password.trim())
        : null;

    const updated = await prisma.emailSettings.upsert({
      where: { id: 'smtp' },
      create: {
        id: 'smtp',
        host: data.host,
        port: data.port,
        secure: data.secure,
        username: data.username,
        passwordCipher: encrypted?.ciphertext ?? null,
        passwordIv: encrypted?.iv ?? null,
        passwordAuthTag: encrypted?.authTag ?? null,
        fromName: data.fromName,
        fromEmail: data.fromEmail,
        enabled: data.enabled,
      },
      update: {
        host: data.host,
        port: data.port,
        secure: data.secure,
        username: data.username,
        ...(encrypted
          ? {
              passwordCipher: encrypted.ciphertext,
              passwordIv: encrypted.iv,
              passwordAuthTag: encrypted.authTag,
            }
          : {}),
        fromName: data.fromName,
        fromEmail: data.fromEmail,
        enabled: data.enabled,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: 'EMAIL_SETTINGS_UPDATED',
        entity: 'EmailSettings',
        entityId: 'smtp',
        metadata: {
          host: updated.host,
          port: updated.port,
          username: updated.username,
          enabled: updated.enabled,
          passwordChanged: Boolean(encrypted),
        },
      },
    });

    return NextResponse.json({
      ok: true,
      settings: {
        host: updated.host,
        port: updated.port,
        secure: updated.secure,
        username: updated.username,
        fromName: updated.fromName,
        fromEmail: updated.fromEmail,
        enabled: updated.enabled,
        hasPassword: Boolean(updated.passwordCipher),
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/admin/email-settings', 'Ошибка сохранения настроек почты', 'POST');
  }
}

const testSchema = z.object({
  to: z.string().email('Укажите email для тестового письма'),
});

export async function PUT(req: NextRequest) {
  try {
    await requireRole(['SUPERADMIN']);
    const body = await req.json();
    const parsed = testSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректный email' },
        { status: 422 },
      );
    }

    const result = await sendTestEmail(parsed.data.to);
    if (!result.sent) {
      return NextResponse.json({ error: result.error ?? 'Не удалось отправить письмо' }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/admin/email-settings', 'Ошибка проверки SMTP', 'PUT');
  }
}
