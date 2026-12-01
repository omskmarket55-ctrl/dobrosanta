export function invitationUnavailable(game: {
  status: string;
  registrationEndsAt: Date;
  inviteExpiresAt: Date | null;
  tariffExpiresAt: Date | null;
  maxParticipants: number | null;
  currentParticipants: number;
}, now = new Date()): string | null {
  if (game.status !== 'OPEN') return 'Приём участников в эту игру закрыт.';
  if (game.registrationEndsAt <= now) return 'Приём желаний завершён.';
  if (game.inviteExpiresAt && game.inviteExpiresAt <= now) return 'Срок действия приглашения истёк.';
  if (game.tariffExpiresAt && game.tariffExpiresAt <= now) return 'Доступ компании к игре истёк. Обратитесь к организатору.';
  if (game.maxParticipants !== null && game.currentParticipants >= game.maxParticipants) return 'Все места в игре уже заняты.';
  return null;
}
