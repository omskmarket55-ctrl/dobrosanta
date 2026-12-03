import { technicalErrorResponse } from '@/lib/technical-errors';
import { requireCorporateTerm } from '@/lib/corporate-access';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';

const joinSchema = z.object({
  inviteToken: z.string().min(8, 'Некорректная ссылка-приглашение'),
});

/**
 * Atomically joins a corporate game via invite token, enforcing tariff participant limit (T08).
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: gameId } = await context.params;
    const body = await req.json();
    const parsed = joinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Некорректный токен приглашения' }, { status: 422 });
    }

    const tokenHash = sha256(parsed.data.inviteToken);

    const result = await prisma.$transaction(async (tx) => {
      // Advisory lock scoped to this game to prevent race conditions on maxParticipants
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${gameId}))`;

      const game = await tx.game.findUnique({ where: { id: gameId } });
      if (!game || game.type !== 'CORPORATE') {
        throw new AuthError('Корпоративная игра не найдена', 404);
      }

      await requireCorporateTerm(game);

      if (user.corporateOnly && user.corporateOrganizationId !== game.organizationId) throw new AuthError('Используйте отдельный аккаунт для другой компании', 403);
      if (game.registrationEndsAt <= new Date()) throw new AuthError('Приём заявок закрыт', 409);
      if (game.inviteTokenHash !== tokenHash) {
        throw new AuthError('Приглашение недействительно или было отозвано', 403);
      }

      if (game.inviteExpiresAt && game.inviteExpiresAt < new Date()) {
        throw new AuthError('Срок действия приглашения истёк', 409);
      }

      if (game.status !== 'OPEN') {
        throw new AuthError('Присоединиться можно только к открытой оплаченной игре', 409);
      }

      if (game.allowedEmailDomain) {
        const domain = user.email?.split('@')[1]?.toLowerCase();
        if (domain !== game.allowedEmailDomain.toLowerCase()) {
          throw new AuthError(
            `Вступление ограничено корпоративным доменом @${game.allowedEmailDomain}`,
            403,
          );
        }
      }

      const existing = await tx.gameMembership.findUnique({
        where: { gameId_userId: { gameId: game.id, userId: user.id } },
      });
      if (existing && existing.status === 'ACTIVE') {
        return { membership: existing, alreadyJoined: true };
      }

      // Atomic participant count check (T08)
      if (game.maxParticipants !== null) {
        const currentCount = await tx.gameMembership.count({
          where: { gameId: game.id, status: 'ACTIVE' },
        });
        if (currentCount >= game.maxParticipants) {
          throw new AuthError(
            `Достигнут лимит участников по тарифу (${game.maxParticipants}). Попросите организатора повысить тариф.`,
            409,
          );
        }
      }

      const membership = existing
        ? await tx.gameMembership.update({
            where: { id: existing.id },
            data: { status: 'ACTIVE' },
          })
        : await tx.gameMembership.create({
            data: {
              gameId: game.id,
              userId: user.id,
              status: 'ACTIVE',
            },
          });

      await tx.notification.create({
        data: {
          userId: user.id,
          type: 'CORPORATE_JOINED',
          title: `Вы вступили в игру «${game.title}»`,
          body: 'Теперь заполните карточку желания до закрытия регистрации.',
          link: `/account?gameId=${game.id}`,
        },
      });

      return { membership, alreadyJoined: false };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/games/[id]/join', 'Не удалось вступить в игру', 'POST');
  }
}
