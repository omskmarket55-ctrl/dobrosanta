import { cookies } from 'next/headers';
import { UserRole, User } from '@prisma/client';
import { prisma } from './prisma';
import { generateSecureToken, sha256 } from './crypto';

export const SESSION_COOKIE_NAME = 'ds_session';
const SESSION_TTL_DAYS = 14;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeRussianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))) {
    return `+7${digits.slice(1)}`;
  }
  if (digits.length === 10 && digits.startsWith('9')) {
    return `+7${digits}`;
  }
  return null;
}

export async function createSession(userId: string, userAgent?: string): Promise<string> {
  const rawToken = generateSecureToken(32);
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: userAgent?.slice(0, 255),
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && (process.env.APP_URL?.startsWith('https://') ?? false),
    path: '/',
    expires: expiresAt,
  });

  return rawToken;
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    await prisma.session.deleteMany({
      where: { tokenHash: sha256(rawToken) },
    });
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export type SafeUser = Omit<User, 'passwordHash'>;

export async function getCurrentUser(): Promise<SafeUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(rawToken) },
    include: { user: true },
  });

  if (!session || session.expiresAt < new Date()) {
    if (session) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    }
    return null;
  }

  if (session.user.status === 'BANNED') {
    return null;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash, ...safeUser } = session.user;
  return safeUser;
}

export async function requireUser(): Promise<SafeUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError('Требуется авторизация', 401);
  }
  return user;
}

export async function requireRole(allowedRoles: UserRole[]): Promise<SafeUser> {
  const user = await requireUser();
  if (!allowedRoles.includes(user.role)) {
    throw new AuthError('Недостаточно прав для выполнения действия', 403);
  }
  return user;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function isAdminRole(role: UserRole): boolean {
  return role === 'MODERATOR' || role === 'FINANCE' || role === 'SUPERADMIN';
}
