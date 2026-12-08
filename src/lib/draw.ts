import { requireCorporateTerm } from './corporate-access';
import crypto from 'node:crypto';
import { prisma } from './prisma';
import { sha256 } from './crypto';
import { AuthError } from './auth';
import { loadCorporateRedrawState } from './corporate-redraw';

export const DRAW_ALGORITHM_VERSION = 'mutual-pairs-fy-v1';

export interface EligibleEntry {
  wishId: string;
  userId: string;
  budgetTierId: string;
}

export interface MutualPairResult {
  budgetTierId: string;
  pairs: Array<[EligibleEntry, EligibleEntry]>;
  waitlisted: EligibleEntry[];
}

/**
 * Pure, testable mutual-pairs draw function using cryptographically strong
 * Fisher-Yates shuffle (crypto.randomInt).
 * Guarantees:
 * - No self-assignments
 * - No cross-tier mixing
 * - Every participant appears at most once
 * - Odd group count -> last shuffled participant goes to waitlist
 */
export function buildMutualPairs(entries: EligibleEntry[]): {
  groups: MutualPairResult[];
  snapshotHash: string;
} {
  // Stable sort by (budgetTierId, wishId) before computing snapshot hash
  const sorted = [...entries].sort((a, b) => {
    const tierCmp = a.budgetTierId.localeCompare(b.budgetTierId);
    if (tierCmp !== 0) return tierCmp;
    return a.wishId.localeCompare(b.wishId);
  });

  // Deduplicate by userId defensively
  const seenUsers = new Set<string>();
  const unique: EligibleEntry[] = [];
  for (const item of sorted) {
    if (!seenUsers.has(item.userId)) {
      seenUsers.add(item.userId);
      unique.push(item);
    }
  }

  const snapshotHash = sha256(
    JSON.stringify(unique.map((u) => `${u.budgetTierId}:${u.wishId}:${u.userId}`)),
  );

  // Group by budgetTierId
  const byTier = new Map<string, EligibleEntry[]>();
  for (const item of unique) {
    const arr = byTier.get(item.budgetTierId) ?? [];
    arr.push(item);
    byTier.set(item.budgetTierId, arr);
  }

  const groups: MutualPairResult[] = [];

  for (const [budgetTierId, tierItems] of byTier.entries()) {
    const shuffled = [...tierItems];
    // Cryptographically secure Fisher-Yates shuffle
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const pairs: Array<[EligibleEntry, EligibleEntry]> = [];
    const waitlisted: EligibleEntry[] = [];

    for (let i = 0; i + 1 < shuffled.length; i += 2) {
      const a = shuffled[i];
      const b = shuffled[i + 1];
      if (a.userId === b.userId) {
        throw new Error('Invariant violation: self-pairing attempted');
      }
      pairs.push([a, b]);
    }

    if (shuffled.length % 2 === 1) {
      waitlisted.push(shuffled[shuffled.length - 1]);
    }

    groups.push({ budgetTierId, pairs, waitlisted });
  }

  return { groups, snapshotHash };
}

/**
 * Preview draw counts per tier without revealing pairings.
 */
export async function previewGameDraw(gameId: string) {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: { season: { include: { budgetTiers: { orderBy: { sortOrder: 'asc' } } } } },
  });
  if (!game) throw new Error('Игра не найдена');

  const eligibleWishes = await findEligibleWishes(gameId, game.type === 'PUBLIC', game.type === 'PUBLIC' || game.deliveryMode === 'PICKUP_POINT');
  const countsByTier = new Map<string, number>();
  for (const w of eligibleWishes) {
    countsByTier.set(w.budgetTierId, (countsByTier.get(w.budgetTierId) ?? 0) + 1);
  }

  const tiers = game.season.budgetTiers.map((tier) => {
    const count = countsByTier.get(tier.id) ?? 0;
    return {
      tierId: tier.id,
      slug: tier.slug,
      title: tier.title,
      eligibleCount: count,
      expectedPairs: Math.floor(count / 2),
      expectedWaitlist: count % 2,
    };
  });

  return {
    gameId: game.id,
    gameTitle: game.title,
    gameStatus: game.status,
    totalEligible: eligibleWishes.length,
    totalExpectedPairs: tiers.reduce((s, t) => s + t.expectedPairs, 0),
    totalExpectedWaitlist: tiers.reduce((s, t) => s + t.expectedWaitlist, 0),
    tiers,
  };
}

export async function findEligibleWishes(gameId: string, requireVerifiedAndPickup: boolean, requirePickup = requireVerifiedAndPickup) {
  const wishes = await prisma.wish.findMany({
    where: {
      gameId,
      status: { in: ['ACTIVE', 'LOCKED'] },
      user: {
        status: 'ACTIVE',
        ...(requireVerifiedAndPickup
          ? {
              emailVerifiedAt: { not: null },
              phoneVerifiedAt: { not: null },
            }
          : {}),
      },
      membership: {
        status: 'ACTIVE',
      },
      ...(requirePickup
        ? {
            pickupPoint: {
              is: {
                confirmed: true,
              },
            },
          }
        : {}),
    },
    select: {
      id: true,
      userId: true,
      budgetTierId: true,
    },
    orderBy: { id: 'asc' },
  });

  return wishes.map((w) => ({
    wishId: w.id,
    userId: w.userId,
    budgetTierId: w.budgetTierId,
  }));
}

/**
 * Idempotent, transactional draw execution for a game.
 * Re-running with the same gameId/idempotencyKey returns the existing completed DrawRun
 * without re-shuffling.
 */
export async function executeGameDraw(gameId: string, actorId?: string, repeat?: { previousDrawRunId: string }) {
  const idempotencyKey = repeat ? `draw:${gameId}:repeat:${repeat.previousDrawRunId}` : `draw:${gameId}:main`;

  const existing = await prisma.drawRun.findUnique({
    where: { idempotencyKey },
  });
  if (existing && existing.status === 'COMPLETED') {
    return { drawRun: existing, alreadyExecuted: true };
  }

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${gameId}))`;
      await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;
      // Lock the game row inside transaction
      const game = await tx.game.findUnique({
        where: { id: gameId },
      });
      if (!game) throw new Error('Игра не найдена');
      await requireCorporateTerm(game);

      const existingInTx = await tx.drawRun.findUnique({
        where: { idempotencyKey },
      });
      if (existingInTx && existingInTx.status === 'COMPLETED') {
        return { drawRun: existingInTx, alreadyExecuted: true };
      }

      let redrawEntries: EligibleEntry[] | undefined;
      if (repeat) {
        // All assignment writes use the same pair locks; a shipment can never be lost to a redraw.
        await tx.$queryRaw`SELECT id FROM "Pair" WHERE "gameId" = ${gameId} AND status <> 'CANCELLED' ORDER BY id FOR UPDATE`;
        const { entries, preview } = await loadCorporateRedrawState(gameId, tx);
        if (preview.previousDrawRunId !== repeat.previousDrawRunId) throw new AuthError('Результаты уже изменились. Обновите страницу и проверьте новую жеребьёвку.', 409);
        if (!preview.available) throw new AuthError(preview.reason!, 409);
        redrawEntries = entries;

        await tx.pickupSecret.updateMany({ where: { assignment: { gameId, status: { not: 'CANCELLED' } } }, data: { revokedAt: new Date() } });
        await tx.assignment.updateMany({ where: { gameId, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED' } });
        await tx.pair.updateMany({ where: { gameId, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED', holdReason: 'Заменена повторной жеребьёвкой организатора' } });
        // Keep the wishes and old results for history; only their participation state changes.
        await tx.wish.updateMany({ where: { gameId, status: { in: ['MATCHED', 'WAITLISTED'] } }, data: { status: 'ACTIVE' } });
      }

      const requirePickup = game.type === 'PUBLIC' || game.deliveryMode === 'PICKUP_POINT';

      const eligibleWishes = await tx.wish.findMany({
        where: {
          gameId,
          status: { in: ['ACTIVE', 'LOCKED'] },
          user: {
            status: 'ACTIVE',
            ...(game.type === 'PUBLIC'
              ? {
                  emailVerifiedAt: { not: null },
                  phoneVerifiedAt: { not: null },
                }
              : {}),
          },
          membership: { status: 'ACTIVE' },
          ...(requirePickup
            ? {
                pickupPoint: { is: { confirmed: true } },
              }
            : {}),
        },
        select: { id: true, userId: true, budgetTierId: true },
        orderBy: { id: 'asc' },
      });

      const entries: EligibleEntry[] = redrawEntries ?? eligibleWishes.map((w) => ({
        wishId: w.id,
        userId: w.userId,
        budgetTierId: w.budgetTierId,
      }));

      // Lock all eligible wishes
      if (entries.length > 0) {
        await tx.wish.updateMany({
          where: { id: { in: entries.map((e) => e.wishId) } },
          data: { status: 'LOCKED' },
        });
      }

      const { groups, snapshotHash } = buildMutualPairs(entries);

      const drawRun = await tx.drawRun.create({
        data: {
          gameId,
          idempotencyKey,
          algorithmVersion: DRAW_ALGORITHM_VERSION,
          snapshotHash,
          status: 'RUNNING',
          totalEligible: entries.length,
        },
      });

      const now = new Date();
      const acceptDeadlineAt = new Date(now.getTime() + game.acceptHoursLimit * 60 * 60 * 1000);
      const shipDeadlineAt = new Date(now.getTime() + game.shipHoursLimit * 60 * 60 * 1000);

      let pairsCreated = 0;
      let waitlistedCount = 0;

      for (const group of groups) {
        for (const [a, b] of group.pairs) {
          const pair = await tx.pair.create({
            data: {
              gameId,
              drawRunId: drawRun.id,
              budgetTierId: group.budgetTierId,
              status: 'ACTIVE',
            },
          });

          // Mutual pair: A -> B and B -> A
          await tx.assignment.createMany({
            data: [
              {
                gameId,
                pairId: pair.id,
                giverId: a.userId,
                recipientId: b.userId,
                wishId: b.wishId,
                status: 'ASSIGNED',
                acceptDeadlineAt,
                shipDeadlineAt,
              },
              {
                gameId,
                pairId: pair.id,
                giverId: b.userId,
                recipientId: a.userId,
                wishId: a.wishId,
                status: 'ASSIGNED',
                acceptDeadlineAt,
                shipDeadlineAt,
              },
            ],
          });

          await tx.wish.updateMany({
            where: { id: { in: [a.wishId, b.wishId] } },
            data: { status: 'MATCHED' },
          });

          await tx.notification.createMany({
            data: [
              {
                userId: a.userId,
                type: repeat ? 'DRAW_REPEATED' : 'DRAW_MATCHED',
                title: repeat ? 'Жеребьёвка проведена заново — проверьте новое назначение' : 'Жеребьёвка состоялась! Вам назначено желание',
                body: repeat ? `Прежние назначения отменены. Посмотрите нового получателя и подтвердите участие в течение ${game.acceptHoursLimit} ч.` : 'Откройте подарочную коробку в личном кабинете и подтвердите участие в течение 24 часов.',
                link: `/account?gameId=${gameId}`,
              },
              {
                userId: b.userId,
                type: repeat ? 'DRAW_REPEATED' : 'DRAW_MATCHED',
                title: repeat ? 'Жеребьёвка проведена заново — проверьте новое назначение' : 'Жеребьёвка состоялась! Вам назначено желание',
                body: repeat ? `Прежние назначения отменены. Посмотрите нового получателя и подтвердите участие в течение ${game.acceptHoursLimit} ч.` : 'Откройте подарочную коробку в личном кабинете и подтвердите участие в течение 24 часов.',
                link: `/account?gameId=${gameId}`,
              },
            ],
          });

          pairsCreated++;
        }

        for (const w of group.waitlisted) {
          await tx.wish.update({
            where: { id: w.wishId },
            data: { status: 'WAITLISTED' },
          });
          await tx.notification.create({
            data: {
              userId: w.userId,
              type: 'DRAW_WAITLISTED',
              title: repeat ? 'Повторная жеребьёвка: вы в листе ожидания' : 'Вы в листе ожидания',
              body: `${repeat ? 'Прежние назначения отменены. ' : ''}В вашем ценовом диапазоне оказалось нечётное число участников. Покупать подарок сейчас не нужно — мы сообщим, если появится резервная пара.`,
              link: `/account?gameId=${gameId}`,
            },
          });
          waitlistedCount++;
        }
      }

      const completedRun = await tx.drawRun.update({
        where: { id: drawRun.id },
        data: {
          status: 'COMPLETED',
          pairsCreated,
          waitlistedCount,
          completedAt: new Date(),
        },
      });

      await tx.game.update({
        where: { id: gameId },
        data: { status: 'DRAWN' },
      });

      await tx.auditLog.create({
        data: {
          actorId: actorId ?? null,
          action: repeat ? 'CORPORATE_DRAW_REPEATED' : 'DRAW_EXECUTED',
          entity: 'Game',
          entityId: gameId,
          metadata: {
            drawRunId: completedRun.id,
            snapshotHash,
            totalEligible: entries.length,
            pairsCreated,
            waitlistedCount,
            ...(repeat ? { previousDrawRunId: repeat.previousDrawRunId } : {}),
          },
        },
      });

      return { drawRun: completedRun, alreadyExecuted: false };
    },
    { timeout: 30000 },
  );
}
