import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { DeliveryMode } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AuthError, requireUser } from '@/lib/auth';
import { generateSecureToken, sha256 } from '@/lib/crypto';
import { getSellerRequisites, issueInvoiceForOrder } from '@/lib/documents';
import { initTBankPayment } from '@/lib/tbank';
import { requireAcquiring } from '@/lib/acquiring-settings';

const createCorpSchema = z.object({
  planCode: z.enum(['TEAM', 'BUSINESS', 'UNLIMITED']),
  paymentMethod: z.enum(['TBANK_CARD', 'BANK_TRANSFER']).optional(),
  organizationName: z.string().trim().min(2, 'Укажите название компании').max(160),
  inn: z.string().trim().min(10, 'ИНН должен содержать 10 или 12 цифр').max(12),
  kpp: z.string().trim().max(9).optional().default(''),
  legalAddress: z.string().trim().min(5, 'Укажите юридический адрес').max(300),
  docsEmail: z.string().email('Укажите email для документов'),
  contactName: z.string().trim().min(2, 'Укажите контактное лицо').max(120),
  gameTitle: z.string().trim().min(3, 'Укажите название корпоративной игры').max(160),
  deliveryMode: z.enum(['PICKUP_POINT', 'CORPORATE_OFFLINE', 'HYBRID']).default('HYBRID'),
  registrationEndsAt: z.string().optional(),
  drawScheduledAt: z.string().optional(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const orgs = await prisma.organization.findMany({
      where: { ownerId: user.id },
      include: {
        games: {
          orderBy: { createdAt: 'desc' },
          include: {
            _count: { select: { memberships: true, wishes: true, pairs: true } },
          },
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          include: { invoices: true, acts: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ organizations: orgs });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return technicalErrorResponse(error, '/api/org/games', 'Ошибка загрузки корпоративных игр', 'GET');
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (user.corporateOnly) throw new AuthError('Корпоративный сотрудник не может регистрировать компании', 403);
    const body = await req.json();
    const parsed = createCorpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Ошибка валидации', issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const data = parsed.data;
    const acquiring = data.paymentMethod === 'TBANK_CARD' ? await requireAcquiring('corporate') : null;
    const [plan, season] = await Promise.all([
      prisma.plan.findUnique({ where: { code: data.planCode } }),
      prisma.season.findFirst({ orderBy: { createdAt: 'desc' } }),
    ]);

    if (!plan || !plan.isActive) {
      return NextResponse.json({ error: 'Тариф не найден' }, { status: 404 });
    }
    if (!season) {
      return NextResponse.json({ error: 'Активный сезон не найден' }, { status: 404 });
    }

    const regEnds = data.registrationEndsAt
      ? new Date(data.registrationEndsAt)
      : season.registrationEndsAt;
    const drawAt = data.drawScheduledAt ? new Date(data.drawScheduledAt) : season.drawScheduledAt;

    if (drawAt < regEnds) {
      return NextResponse.json(
        { error: 'Дата жеребьёвки должна быть не раньше закрытия приёма желаний' },
        { status: 422 },
      );
    }

    const inviteToken = generateSecureToken(20); // >= 128 bits
    const orderNumber = `ORD-CORP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const created = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          ownerId: user.id,
          name: data.organizationName,
          inn: data.inn,
          kpp: data.kpp || null,
          legalAddress: data.legalAddress,
          docsEmail: data.docsEmail,
          contactName: data.contactName,
        },
      });

      const game = await tx.game.create({
        data: {
          seasonId: season.id,
          organizationId: org.id,
          type: 'CORPORATE',
          status: 'AWAITING_PAYMENT',
          title: data.gameTitle,
          welcomeText: `Добро пожаловать в закрытую новогоднюю игру ${data.organizationName}!`,
          deliveryMode: data.deliveryMode as DeliveryMode,
          allowedTierSlugs: ['up-to-500', '500-to-1000', '1000-to-2000'],
          maxParticipants: plan.maxParticipants,
          planCodeSnapshot: plan.code,
          inviteTokenHash: sha256(inviteToken),
          inviteTokenPreview: inviteToken,
          inviteExpiresAt: regEnds,
          registrationEndsAt: regEnds,
          drawScheduledAt: drawAt,
        },
      });

      await tx.gameMembership.create({
        data: {
          gameId: game.id,
          userId: user.id,
          isOrganizer: true,
          status: 'ACTIVE',
        },
      });

      if (user.role === 'USER') {
        await tx.user.update({
          where: { id: user.id },
          data: { role: 'ORGANIZER' },
        });
      }

      // Registration is complete before the organizer chooses how to pay.
      if (!data.paymentMethod) return { org, game, order: null };

      const order = await tx.order.create({
        data: {
          orderNumber,
          type: 'CORPORATE_PLAN',
          status: data.paymentMethod === 'BANK_TRANSFER' ? 'AWAITING_TRANSFER' : 'PENDING',
          userId: user.id,
          organizationId: org.id,
          gameId: game.id,
          planCode: plan.code,
          amountKopecks: plan.priceKopecks,
          paymentMethod: data.paymentMethod,
          buyerSnapshot: {
            name: org.name,
            inn: org.inn,
            kpp: org.kpp,
            address: org.legalAddress,
            email: org.docsEmail,
            contactName: org.contactName,
          },
          sellerSnapshot: getSellerRequisites() as object,
        },
      });

      return { org, game, order };
    });

    if (!created.order) {
      return NextResponse.json({ organization: created.org, game: created.game }, { status: 201 });
    }

    if (data.paymentMethod === 'BANK_TRANSFER') {
      const invoice = await issueInvoiceForOrder(created.order.id);
      return NextResponse.json(
        {
          organization: created.org,
          game: created.game,
          order: created.order,
          invoice,
        },
        { status: 201 },
      );
    }

    // Online card payment via T-Bank adapter (sandbox or live)
    const baseUrl = process.env.APP_URL ?? 'http://localhost:3000';
    const paymentInit = await initTBankPayment({
      orderId: created.order.orderNumber,
      amountKopecks: created.order.amountKopecks,
      description: `Корпоративная игра «ДоброСанта» — тариф ${plan.name}`,
      successUrl: `${baseUrl}/org/${created.game.id}?payment=pending`,
      failUrl: `${baseUrl}/org/${created.game.id}?payment=failed`,
      notificationUrl: `${baseUrl}/api/webhooks/tbank`,
      kind: 'corporate', receiptEmail: data.docsEmail,
    }, acquiring ?? undefined);

    await prisma.payment.create({
      data: {
        orderId: created.order.id,
        provider: 'TBANK',
        providerOrderId: created.order.orderNumber,
        paymentId: paymentInit.paymentId,
        paymentUrl: paymentInit.paymentUrl,
        amountKopecks: created.order.amountKopecks,
        status: paymentInit.status,
        acquiringMode: paymentInit.mode, acquiringCredentialId: paymentInit.credentialId,
      },
    });

    return NextResponse.json(
      {
        organization: created.org,
        game: created.game,
        order: created.order,
        paymentUrl: paymentInit.paymentUrl,
        paymentMode: paymentInit.mode,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return technicalErrorResponse(error, '/api/org/games', 'Не удалось создать корпоративную игру', 'POST');
  }
}
