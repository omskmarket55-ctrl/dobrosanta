import { UserRole } from '@prisma/client';
import { AuthError, isAdminRole } from './auth';

export function assertOrgGameAccess(game: { type: string; organization: { ownerId: string } | null } | null, userId: string, role: string) {
  if (!game || game.type !== 'CORPORATE') throw new AuthError('Корпоративная игра не найдена', 404);
  if (game.organization?.ownerId !== userId && !isAdminRole(role as UserRole)) throw new AuthError('Нет доступа к кабинету этой корпоративной игры', 403);
}
