import { technicalErrorResponse } from '@/lib/technical-errors';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, createSession, normalizeEmail, normalizeRussianPhone } from '@/lib/auth';
import { hashPassword, sha256 } from '@/lib/crypto';
import { assertCorporateInvite } from '@/lib/corporate-invite';

const schema = z.object({
  inviteToken: z.string().min(20).max(200), firstName: z.string().trim().min(2).max(80), lastName: z.string().trim().min(2).max(80),
  middleName: z.string().trim().max(80).optional(), email: z.union([z.string().email(), z.literal('')]).optional(), phone: z.string().max(40).optional(),
  password: z.string().min(8).max(128), consentPdn: z.literal(true), consentRules: z.literal(true), consentAge18: z.literal(true),
});
export async function POST(req: NextRequest) {
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Проверьте данные' }, { status: 422 });
    const d = parsed.data;
    const email = d.email ? normalizeEmail(d.email) : null;
    const phone = d.phone && d.phone !== '+7' ? normalizeRussianPhone(d.phone) : null;
    if (d.phone && d.phone !== '+7' && !phone) throw new AuthError('Проверьте номер телефона или оставьте поле пустым', 422);
    const inviteHash = sha256(d.inviteToken);
    const candidate = await prisma.game.findUnique({ where: { inviteTokenHash: inviteHash } });
    await assertCorporateInvite(candidate, email);
    const passwordHash = hashPassword(d.password);
    const result = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${candidate!.id}))`;
      await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${candidate!.id} FOR UPDATE`;
      const game = await tx.game.findUnique({ where: { inviteTokenHash: inviteHash } });
      await assertCorporateInvite(game, email);
      if (game!.maxParticipants !== null && await tx.gameMembership.count({ where: { gameId: game!.id, status: 'ACTIVE' } }) >= game!.maxParticipants) throw new AuthError('Лимит участников компании исчерпан', 409);
      const user = await tx.user.create({ data: {
        email, phone, login: `santa_${randomUUID().replaceAll('-', '').slice(0, 16)}`, corporateOnly: true, corporateOrganizationId: game!.organizationId,
        passwordHash, firstName: d.firstName, lastName: d.lastName, middleName: d.middleName || null, isAdultConfirmed: true,
      } });
      await tx.gameMembership.create({ data: { gameId: game!.id, userId: user.id, status: 'ACTIVE' } });
      await tx.consent.createMany({ data: ['PDN_PROCESSING', 'GAME_RULES', 'AGE_18_PLUS'].map(type => ({ userId: user.id, type, accepted: true, version: 'corporate-v1-2026-12' })) });
      return { user, gameId: game!.id };
    });
    await createSession(result.user.id, req.headers.get('user-agent') ?? undefined);
    return NextResponse.json({ login: result.user.login, gameId: result.gameId, contactsRequired: false }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return NextResponse.json({ error: 'Email или телефон уже используется. Войдите в существующий аккаунт.' }, { status: 409 });

    return technicalErrorResponse(error, '/api/auth/register-corporate', 'Не удалось зарегистрироваться в игре компании', 'POST');
  }
}
