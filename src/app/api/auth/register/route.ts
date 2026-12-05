import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hashPassword, sha256 } from '@/lib/crypto';
import { createSession, normalizeEmail, normalizeRussianPhone } from '@/lib/auth';
import { sendMail } from '@/lib/mailer';

const registerSchema = z.object({
  firstName: z.string().trim().min(2, 'Введите имя (минимум 2 символа)').max(80),
  lastName: z.string().trim().min(2, 'Введите фамилию (минимум 2 символа)').max(80),
  middleName: z.string().trim().max(80).optional().or(z.literal('')),
  email: z.string().email('Некорректный email'),
  phone: z.string().min(10, 'Введите российский номер телефона +7'),
  password: z.string().min(8, 'Пароль должен содержать минимум 8 символов').max(128),
  consentPdn: z.literal(true, {
    errorMap: () => ({ message: 'Необходимо согласие на обработку персональных данных' }),
  }),
  consentRules: z.literal(true, {
    errorMap: () => ({ message: 'Необходимо принять правила участия' }),
  }),
  consentAge18: z.literal(true, {
    errorMap: () => ({ message: 'Участие в первом сезоне доступно с 18 лет' }),
  }),
  consentMarketing: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Ошибка валидации', issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const email = normalizeEmail(parsed.data.email);
    const phone = normalizeRussianPhone(parsed.data.phone);
    if (!phone) {
      return NextResponse.json(
        { error: 'Укажите корректный российский номер телефона в формате +7 (9XX) XXX-XX-XX' },
        { status: 422 },
      );
    }

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
      select: { email: true, phone: true },
    });

    if (existing) {
      const field = existing.email === email ? 'email' : 'телефоном';
      return NextResponse.json(
        { error: `Пользователь с таким ${field} уже зарегистрирован` },
        { status: 409 },
      );
    }

    const passwordHash = hashPassword(parsed.data.password);
    const consentVersion = 'v1.1-2026-11-29';

    // Generate sandbox 6-digit verification code
    const otpCode = String(Math.floor(100000 + Math.random() * 900000));

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          phone,
          passwordHash,
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          middleName: parsed.data.middleName || null,
          isAdultConfirmed: true,
        },
      });

      await tx.consent.createMany({
        data: [
          { userId: created.id, type: 'PDN_PROCESSING', version: consentVersion, accepted: true },
          { userId: created.id, type: 'GAME_RULES', version: consentVersion, accepted: true },
          { userId: created.id, type: 'AGE_18_PLUS', version: consentVersion, accepted: true },
          {
            userId: created.id,
            type: 'MARKETING',
            version: consentVersion,
            accepted: Boolean(parsed.data.consentMarketing),
          },
        ],
      });

      await tx.otpVerification.create({
        data: {
          userId: created.id,
          channel: 'EMAIL_AND_PHONE',
          codeHash: sha256(otpCode),
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });

      await tx.notification.create({
        data: {
          userId: created.id,
          type: 'WELCOME',
          title: 'Добро пожаловать в ДоброСанту!',
          body: 'Подтвердите контакты и загадайте новогоднее желание до 18 декабря, чтобы участвовать в жеребьёвке.',
          link: '/account',
        },
      });

      return created;
    });

    await createSession(user.id, req.headers.get('user-agent') ?? undefined);

    const delivery = await sendMail({
      to: email,
      subject: 'ДоброСанта — код подтверждения регистрации',
      text: `Здравствуйте, ${user.firstName}!\n\nВаш код подтверждения в ДоброСанте: ${otpCode}\nКод действителен 15 минут.`,
    });

    return NextResponse.json(
      {
        otpSent: delivery.sent,
        retryAfterSeconds: 60,
        ...(!delivery.sent ? { otpDeliveryError: 'Аккаунт создан, но письмо с кодом не удалось отправить. Запросите новый код через минуту.' } : {}),
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          emailVerifiedAt: user.emailVerifiedAt,
          phoneVerifiedAt: user.phoneVerifiedAt,
        },
        // Exposed only when DEMO_AUTH_ENABLED=true or non-production for testing OTP flow
        ...(process.env.DEMO_AUTH_ENABLED === 'true' || process.env.NODE_ENV !== 'production'
          ? { sandboxOtpCode: otpCode }
          : {}),
      },
      { status: 201 },
    );
  } catch (error) {

    return technicalErrorResponse(error, '/api/auth/register', 'Ошибка регистрации', 'POST');
  }
}
