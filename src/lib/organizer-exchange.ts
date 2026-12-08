/** Safe organizer DTOs: pickup codes, QR images and ciphertext never cross this boundary. */
export interface PickupMetadata {
  version: 1;
  hasCode: boolean;
  hasQr: boolean;
  qrExpiresAt: string | null;
  qrUploadedAt: string | null;
}
export interface ExchangePerson { id: string; name: string; email: string | null; login: string | null; phone: string | null }
export interface ExchangeGift {
  id: string; status: string; giver: ExchangePerson; recipient: ExchangePerson;
  acceptDeadlineAt: string; shipDeadlineAt: string; acceptedAt: string | null; shippedAt: string | null;
  arrivedAt: string | null; verifiedAt: string | null; releasedAt: string | null; receivedAt: string | null;
  wish: { title: string; description: string; interests: string | null; dislikes: string | null; productLinks: string[] };
  pickupPoint: { provider: string; city: string; region: string; address: string; externalId: string | null; altAddress: string | null } | null;
  order: { provider: string; maskedOrderRef: string; estimatedArrival: string | null; storageUntil: string | null } | null;
  pickup: (PickupMetadata & { storageUntil: string | null; updatedAt: string; revoked: boolean }) | null;
  evidences: Array<{ id: string; stage: string; verification: string; description: string | null; moderatorNote: string | null; createdAt: string; verifiedAt: string | null }>;
}
export interface ExchangePair {
  id: string; number: number; status: string; holdReason: string | null; openTicketsCount: number;
  budget: { id: string; title: string; slug: string }; createdAt: string; releasedAt: string | null; completedAt: string | null;
  assignments: ExchangeGift[];
}
export interface ExchangePayload {
  serverTime: string; access: { canEdit: boolean; isAdmin: boolean };
  game: { id: string; title: string; status: string; drawAt: string | null };
  pairs: ExchangePair[];
  redraw?: import('./corporate-redraw').CorporateRedrawPreview;
  waiting: Array<{ id: string; name: string; budget: string }>;
}
export const receivedGift = (g: ExchangeGift) => Boolean(g.receivedAt) || ['RECEIVED', 'COMPLETED'].includes(g.status);
export const shippedGift = (g: ExchangeGift) => Boolean(g.shippedAt) || ['SHIPPED', 'ARRIVED', 'READY_VERIFIED', 'RELEASED', 'RECEIVED', 'COMPLETED'].includes(g.status);
export const qrExpired = (g: ExchangeGift, now: Date) => Boolean(g.pickup?.hasQr && g.pickup.qrExpiresAt && new Date(g.pickup.qrExpiresAt) <= now);
export const finishedPair = (p: ExchangePair) => p.assignments.length === 2 && p.assignments.every(receivedGift);
export type ExchangeFilter = 'all' | 'attention' | 'notshipped' | 'ready' | 'completed';

export function pairIssues(pair: ExchangePair, now: Date): string[] {
  if (pair.status === 'CANCELLED' || pair.status === 'COMPLETED' || finishedPair(pair)) return [];
  const issues: string[] = [];
  if (pair.status === 'HOLD' || pair.openTicketsCount) issues.push(pair.holdReason || 'Есть открытое обращение в поддержку');
  if (pair.assignments.length !== 2) issues.push('Пара сформирована не полностью');
  for (const gift of pair.assignments) {
    if (receivedGift(gift) || gift.status === 'CANCELLED') continue;
    if (gift.status === 'DECLINED') issues.push(`${gift.giver.name}: отказ от исполнения`);
    else if (gift.status === 'EXPIRED' || (gift.status === 'ASSIGNED' && !gift.acceptedAt && new Date(gift.acceptDeadlineAt) <= now)) issues.push(`${gift.giver.name}: истёк срок подтверждения участия`);
    else if (['ACCEPTED', 'ORDERED'].includes(gift.status) && !shippedGift(gift) && new Date(gift.shipDeadlineAt) <= now) issues.push(`${gift.giver.name}: отправка просрочена`);
    if (gift.pickup?.storageUntil && new Date(gift.pickup.storageUntil) <= now) issues.push(`${gift.recipient.name}: истёк срок получения`);
    else if (qrExpired(gift, now)) issues.push(`${gift.giver.name}: нужно обновить QR-код`);
    if (gift.pickup?.revoked) issues.push(`${gift.giver.name}: данные выдачи отозваны`);
    const latestArrival = gift.evidences.filter(e => e.stage === 'ARRIVAL_PROOF').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (latestArrival?.verification === 'REJECTED') issues.push(`${gift.giver.name}: подтверждение прибытия отклонено`);
  }
  return issues;
}
export function pairLabel(p: ExchangePair, now: Date): { text: string; tone: 'green' | 'amber' | 'red' | 'gray' } {
  if (p.status === 'CANCELLED') return { text: 'Пара отменена', tone: 'gray' };
  if (finishedPair(p) || p.status === 'COMPLETED') return { text: 'Обмен завершён', tone: 'green' };
  if (p.status === 'HOLD' || p.openTicketsCount) return { text: 'Обращение в поддержку', tone: 'red' };
  if (pairIssues(p, now).length) return { text: 'Требует внимания', tone: 'amber' };
  if (p.assignments.some(g => g.status === 'RELEASED' && !receivedGift(g))) return { text: 'Готов к выдаче', tone: 'green' };
  if (p.assignments.some(g => ['ARRIVED', 'READY_VERIFIED'].includes(g.status))) return { text: 'Доставка на проверке', tone: 'amber' };
  if (p.assignments.some(shippedGift)) return { text: 'Подарки в пути', tone: 'gray' };
  return { text: 'Готовят подарки', tone: 'gray' };
}
export function pairMatchesFilter(p: ExchangePair, filter: ExchangeFilter, now: Date) {
  if (filter === 'attention') return pairIssues(p, now).length > 0;
  if (filter === 'completed') return finishedPair(p) || p.status === 'COMPLETED';
  if (filter === 'ready') return p.status === 'RELEASED' && p.assignments.some(g => g.status === 'RELEASED' && !receivedGift(g));
  if (filter === 'notshipped') return !['CANCELLED', 'COMPLETED'].includes(p.status) && p.assignments.some(g => !shippedGift(g) && !['CANCELLED', 'DECLINED', 'EXPIRED'].includes(g.status));
  return true;
}
export function exchangeStats(pairs: ExchangePair[], now: Date) {
  const gifts = pairs.filter(p => p.status !== 'CANCELLED').flatMap(p => p.assignments);
  return { participants: new Set(gifts.flatMap(g => [g.giver.id, g.recipient.id])).size, total: gifts.length, shipped: gifts.filter(shippedGift).length, received: gifts.filter(receivedGift).length, attention: pairs.filter(p => pairIssues(p, now).length).length };
}
export function reminderForGift(g: ExchangeGift, now: Date) {
  if (receivedGift(g) || ['DECLINED', 'EXPIRED', 'CANCELLED'].includes(g.status)) return null;
  const link = '/account';
  if (qrExpired(g, now) || g.pickup?.revoked) return { userId: g.giver.id, name: g.giver.name, label: 'Попросить обновить QR-код', title: 'Организатор просит обновить данные получения', body: 'Проверьте актуальность QR-кода и кода получения вашего подарка. При необходимости загрузите новый QR-код в личном кабинете.', link };
  if (g.status === 'ASSIGNED') return { userId: g.giver.id, name: g.giver.name, label: 'Напомнить об участии', title: 'Организатор напоминает об участии в обмене', body: 'Откройте личный кабинет и подтвердите готовность исполнить желание своего получателя.', link };
  if (['ACCEPTED', 'ORDERED'].includes(g.status)) return { userId: g.giver.id, name: g.giver.name, label: 'Напомнить об отправке', title: 'Организатор напоминает об отправке подарка', body: 'Если подарок уже заказан, отметьте отправку в личном кабинете. При задержке обратитесь к организатору.', link };
  if (g.status === 'RELEASED') return { userId: g.recipient.id, name: g.recipient.name, label: 'Напомнить о получении', title: 'Организатор напоминает о получении подарка', body: 'Ваш подарок готов к выдаче. Проверьте актуальные данные и срок хранения в личном кабинете, а после получения подтвердите его.', link };
  return { userId: g.giver.id, name: g.giver.name, label: 'Уточнить статус доставки', title: 'Организатор просит проверить доставку подарка', body: 'Проверьте статус доставки своего заказа. Если подарок прибыл, отметьте прибытие в личном кабинете и проверьте данные для получения.', link };
}
export function csvCell(value: string) {
  const safe = /^[\s]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function countLabel(value: number, one: string, few: string, many: string) {
  const n = Math.abs(value) % 100, last = n % 10;
  return n >= 11 && n <= 14 ? many : last === 1 ? one : last >= 2 && last <= 4 ? few : many;
}
