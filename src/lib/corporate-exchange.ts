export interface CorporatePartnerName { firstName: string; lastName: string }
export const corporatePartnerSelect = { firstName: true, lastName: true } as const;

/** Names belong only to an authorized corporate-game dashboard, never to public exchange DTOs. */
export function corporatePartnerName(gameType: string, person?: CorporatePartnerName | null): CorporatePartnerName | undefined {
  return gameType === 'CORPORATE' && person ? { firstName: person.firstName, lastName: person.lastName } : undefined;
}
export function corporatePartnerLabel(person: CorporatePartnerName): string {
  return [person.firstName.trim(), person.lastName.trim()].filter(Boolean).join(' ') || 'Участник компании';
}
export function corporatePartnerInitials(person: CorporatePartnerName): string {
  return [person.firstName, person.lastName].map(name => Array.from(name.trim())[0] ?? '').join('').toLocaleUpperCase('ru-RU') || '?';
}
