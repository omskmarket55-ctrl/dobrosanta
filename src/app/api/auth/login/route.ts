import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { verifyPassword } from '@/lib/crypto';
import { createSession, normalizeEmail } from '@/lib/auth';

const loginSchema = z.object({
  email: z.string().trim().min(3, 'Введите email или логин').max(254),
  password: z.string().min(1, 'Введите пароль'),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректные данные' },
        { status: 422 },
      );
    }

    const email = normalizeEmail(parsed.data.email);
    const user = await prisma.user.findUnique({ where: email.includes('@') ? { email } : { login: email } });

    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json({ error: 'Неверный email, логин или пароль' }, { status: 401 });
    }

    if (user.status === 'BANNED') {
      return NextResponse.json(
        { error: 'Доступ к аккаунту ограничен. Обратитесь в поддержку.' },
        { status: 403 },
      );
    }

    await createSession(user.id, req.headers.get('user-agent') ?? undefined);

    return NextResponse.json({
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
    });
  } catch (error) {

    return technicalErrorResponse(error, '/api/auth/login', 'Ошибка входа', 'POST');
  }
}
