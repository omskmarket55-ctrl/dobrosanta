import { Game } from '@prisma/client';
import { AuthError } from './auth';
import { corporateExpiry } from './corporate-access';

export async function assertCorporateInvite(game: Game | null, email: string | null) {
  if (!game || game.type !== 'CORPORATE') throw new AuthError('Приглашение не найдено или отозвано', 404);
  const now = new Date();
  if (game.status !== 'OPEN' || game.registrationEndsAt <= now || (game.inviteExpiresAt && game.inviteExpiresAt <= now)) throw new AuthError('Приём заявок в эту игру закрыт', 409);
  const expiry = await corporateExpiry(game);
  if (expiry && expiry <= now) throw new AuthError('Срок тарифа компании истёк', 402);
  if (game.allowedEmailDomain && (!email || email.split('@')[1]?.toLowerCase() !== game.allowedEmailDomain.toLowerCase())) throw new AuthError(`Для этой игры требуется адрес @${game.allowedEmailDomain}`, 422);
}
