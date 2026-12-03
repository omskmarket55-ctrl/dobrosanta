import { technicalErrorResponse } from '@/lib/technical-errors';
import { allowedProviders } from '@/lib/corporate-options';
import { requireCorporateTerm } from '@/lib/corporate-access';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { MarketplaceProvider } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';

const wishSchema = z.object({
  budgetTierId: z.string().uuid('Выберите диапазон стоимости'),
  title: z.string().trim().min(3, 'Заголовок желания слишком короткий').max(120),
  description: z.string().trim().min(10, 'Опишите желание чуть подробнее (от 10 символов)').max(1500),
  interests: z.string().trim().max(400).optional().default(''),
  dislikes: z.string().trim().max(400).optional().default(''),
  productLinks: z.array(z.string().url('Укажите корректную ссылку')).max(3).optional().default([]),
  saveAsDraft: z.boolean().optional().default(false),
  pickupPoint: z
    .object({
      city: z.string().trim().max(100),
      region: z.string().trim().max(100),
      provider: z.enum(['OZON', 'YANDEX_MARKET', 'WILDBERRIES', 'CORPORATE_OFFLINE']),
      address: z.string().trim().max(300),
      externalId: z.string().trim().max(120).optional().default(''),
      altAddress: z.string().trim().max(300).optional().default(''),
    }).superRefine((point, ctx) => {
      if (point.provider !== 'CORPORATE_OFFLINE') {
        if (point.city.length < 2) ctx.addIssue({ code: 'custom', path: ['city'], message: 'Укажите город' });
        if (point.region.length < 2) ctx.addIssue({ code: 'custom', path: ['region'], message: 'Укажите регион' });
        if (point.address.length < 5) ctx.addIssue({ code: 'custom', path: ['address'], message: 'Укажите точный адрес ПВЗ' });
      }
    })
    .optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: gameId } = await context.params;
    const body = await req.json();
    const parsed = wishSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Ошибка валидации', issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const game = await prisma.game.findUnique({ where: { id: gameId } });
    if (!game) {
      return NextResponse.json({ error: 'Игра не найдена' }, { status: 404 });
    }

    if (game.type === 'PUBLIC' && user.corporateOnly) throw new AuthError('Этот аккаунт предназначен только для закрытой игры компании', 403);
    await requireCorporateTerm(game);
    if (game.status !== 'OPEN' || new Date() > game.registrationEndsAt) {
      return NextResponse.json(
        { error: 'Приём и редактирование желаний закрыты. Для изменений обратитесь в поддержку.' },
        { status: 409 },
      );
    }

    const data = parsed.data;

    const providers = allowedProviders(game, process.env.WILDBERRIES_DELEGATION_ENABLED === 'true');
    if (!data.pickupPoint && providers.length === 1 && providers[0] === 'CORPORATE_OFFLINE') {
      data.pickupPoint = { city: 'Офис', region: 'Компания', provider: 'CORPORATE_OFFLINE', address: game.officeAddress || 'Офис компании', externalId: '', altAddress: '' };
    }
    if (data.pickupPoint?.provider === 'CORPORATE_OFFLINE') {
      data.pickupPoint.city ||= 'Офис'; data.pickupPoint.region ||= 'Компания'; data.pickupPoint.address ||= game.officeAddress || 'Офис компании';
    }
    if (data.pickupPoint && !providers.includes(data.pickupPoint.provider)) throw new AuthError('Этот способ выдачи отключён для игры', 422);

    // Verify tier belongs to season & game
    const tier = await prisma.budgetTier.findFirst({
      where: { id: data.budgetTierId, seasonId: game.seasonId, isActive: true },
    });
    if (!tier) {
      return NextResponse.json({ error: 'Выбранный диапазон бюджета недоступен' }, { status: 422 });
    }
    if (game.allowedTierSlugs.length > 0 && !game.allowedTierSlugs.includes(tier.slug)) {
      return NextResponse.json(
        { error: 'Этот ценовой диапазон не включён в данной игре' },
        { status: 422 },
      );
    }

    // Check membership: for PUBLIC auto-join, for CORPORATE must already be a member
    let membership = await prisma.gameMembership.findUnique({
      where: { gameId_userId: { gameId: game.id, userId: user.id } },
    });

    if (!membership) {
      if (game.type === 'PUBLIC') {
        membership = await prisma.gameMembership.create({
          data: { gameId: game.id, userId: user.id, status: 'ACTIVE' },
        });
      } else {
        return NextResponse.json(
          { error: 'Вы не являетесь участником этой корпоративной игры' },
          { status: 403 },
        );
      }
    }

    if (membership.status === 'REMOVED') {
      return NextResponse.json({ error: 'Ваш доступ к этой игре ограничен' }, { status: 403 });
    }

    const hasPickup = Boolean(data.pickupPoint && (data.pickupPoint.provider === 'CORPORATE_OFFLINE' || data.pickupPoint.address.length >= 5));
    const isVerified = Boolean(user.emailVerifiedAt && user.phoneVerifiedAt);

    // Per Section 03 & T01: Draft without pickup point or without verified contacts stays DRAFT
    const targetStatus =
      data.saveAsDraft || !hasPickup || (game.type === 'PUBLIC' && !isVerified)
        ? 'DRAFT'
        : 'ACTIVE';

    const wish = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${gameId}))`;
      await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;
      const current = await tx.game.findUniqueOrThrow({ where: { id: gameId } });
      if (current.status !== 'OPEN' || current.registrationEndsAt <= new Date()) throw new AuthError('Приём заявок закрыт', 409);
      if (current.allowedTierSlugs.length && !current.allowedTierSlugs.includes(tier.slug)) throw new AuthError('Бюджет отключён для игры', 422);
      if (data.pickupPoint && !allowedProviders(current, process.env.WILDBERRIES_DELEGATION_ENABLED === 'true').includes(data.pickupPoint.provider)) throw new AuthError('Способ выдачи отключён для игры', 422);
      const existing = await tx.wish.findUnique({
        where: { gameId_userId: { gameId: game.id, userId: user.id } },
      });

      if (existing && !['DRAFT', 'ACTIVE', 'PENDING_REVIEW', 'CANCELLED'].includes(existing.status)) {
        throw new AuthError('Желание уже зафиксировано и не может быть изменено', 409);
      }

      const saved = existing
        ? await tx.wish.update({
            where: { id: existing.id },
            data: {
              budgetTierId: tier.id,
              title: data.title,
              description: data.description,
              interests: data.interests || null,
              dislikes: data.dislikes || null,
              productLinks: data.productLinks,
              status: targetStatus,
            },
          })
        : await tx.wish.create({
            data: {
              gameId: game.id,
              membershipId: membership.id,
              userId: user.id,
              budgetTierId: tier.id,
              title: data.title,
              description: data.description,
              interests: data.interests || null,
              dislikes: data.dislikes || null,
              productLinks: data.productLinks,
              status: targetStatus,
            },
          });

      if (data.pickupPoint) {
        await tx.pickupPoint.upsert({
          where: { wishId: saved.id },
          create: {
            wishId: saved.id,
            city: data.pickupPoint.city,
            region: data.pickupPoint.region,
            provider: data.pickupPoint.provider as MarketplaceProvider,
            address: data.pickupPoint.address,
            externalId: data.pickupPoint.externalId || null,
            altAddress: data.pickupPoint.altAddress || null,
            confirmed: true,
          },
          update: {
            city: data.pickupPoint.city,
            region: data.pickupPoint.region,
            provider: data.pickupPoint.provider as MarketplaceProvider,
            address: data.pickupPoint.address,
            externalId: data.pickupPoint.externalId || null,
            altAddress: data.pickupPoint.altAddress || null,
            confirmed: true,
          },
        });
      }

      return tx.wish.findUnique({
        where: { id: saved.id },
        include: { budgetTier: true, pickupPoint: true },
      });
    });

    return NextResponse.json({
      wish,
      notice:
        targetStatus === 'DRAFT'
          ? (game.type === 'CORPORATE' ? 'Черновик сохранён. Укажите способ получения подарка.' : 'Сохранено как черновик. Для допуска к жеребьёвке подтвердите контакты и укажите пункт выдачи.')
          : 'Желание сохранено и участвует в жеребьёвке!',
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/games/[id]/wish', 'Не удалось сохранить желание', 'POST');
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: gameId } = await context.params;

    const game = await prisma.game.findUnique({ where: { id: gameId } });
    if (!game || game.status !== 'OPEN') {
      return NextResponse.json(
        { error: 'Удаление желания доступно только до закрытия регистрации' },
        { status: 409 },
      );
    }

    const wish = await prisma.wish.findUnique({
      where: { gameId_userId: { gameId, userId: user.id } },
    });
    if (!wish) {
      return NextResponse.json({ error: 'Желание не найдено' }, { status: 404 });
    }

    await prisma.wish.update({
      where: { id: wish.id },
      data: { status: 'CANCELLED' },
    });

    return NextResponse.json({ cancelled: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/games/[id]/wish', 'Не удалось отменить желание', 'DELETE');
  }
}
