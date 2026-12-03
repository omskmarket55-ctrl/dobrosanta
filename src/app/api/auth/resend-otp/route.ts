import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { sendMail } from '@/lib/mailer';

export async function POST() {
  try {
    const user = await requireUser();
    if (user.corporateOnly || !user.email) throw new AuthError('Для корпоративного аккаунта подтверждение контактов не требуется', 400);
    if (user.emailVerifiedAt && user.phoneVerifiedAt) {
      return NextResponse.json({ alreadyVerified: true });
    }

    // Rate limit: max 1 OTP per 60 seconds
    const recent = await prisma.otpVerification.findFirst({
      where: {
        userId: user.id,
        createdAt: { gt: new Date(Date.now() - 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (recent) {
      return NextResponse.json(
        { error: 'Повторная отправка кода возможна через 60 секунд' },
        { status: 429 },
      );
    }

    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    await prisma.otpVerification.create({
      data: {
        userId: user.id,
        channel: 'EMAIL_AND_PHONE',
        codeHash: sha256(otpCode),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    await sendMail({
      to: user.email,
      subject: 'ДоброСанта — новый код подтверждения',
      text: `Ваш новый код подтверждения в ДоброСанте: ${otpCode}\nКод действителен 15 минут.`,
    });

    return NextResponse.json({
      sent: true,
      ...(process.env.DEMO_AUTH_ENABLED === 'true' || process.env.NODE_ENV !== 'production'
        ? { sandboxOtpCode: otpCode }
        : {}),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/auth/resend-otp', 'Не удалось отправить код', 'POST');
  }
}
