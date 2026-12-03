import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';

const MAX_OTP_ATTEMPTS = 5;

const verifySchema = z.object({
  code: z.string().trim().length(6, 'Код подтверждения состоит из 6 цифр'),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = await req.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректный код' },
        { status: 422 },
      );
    }

    const otp = await prisma.otpVerification.findFirst({
      where: {
        userId: user.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp) {
      return NextResponse.json(
        { error: 'Код истёк или не найден. Запросите новый код.' },
        { status: 400 },
      );
    }

    if (otp.attempts >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json(
        { error: 'Превышен лимит попыток ввода кода. Запросите новый код.' },
        { status: 429 },
      );
    }

    if (otp.codeHash !== sha256(parsed.data.code)) {
      await prisma.otpVerification.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json(
        { error: `Неверный код. Осталось попыток: ${MAX_OTP_ATTEMPTS - otp.attempts - 1}` },
        { status: 400 },
      );
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.otpVerification.update({
        where: { id: otp.id },
        data: { consumedAt: now },
      }),
      prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: now, phoneVerifiedAt: now },
      }),
    ]);

    return NextResponse.json({ verified: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/auth/verify', 'Ошибка подтверждения', 'POST');
  }
}
