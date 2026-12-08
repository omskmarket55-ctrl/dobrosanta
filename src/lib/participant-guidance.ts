import type { PickupMetadata } from './organizer-exchange';
export interface ParticipantPickup extends PickupMetadata { storageUntil: string | null; revoked: boolean }
export interface ParticipantAssignment {
  status: string; acceptDeadlineAt?: string; shipDeadlineAt?: string;
  pair: { status: string; holdReason?: string | null; openTicketsCount?: number };
  pickupSummary?: ParticipantPickup | null;
  evidences?: Array<{ stage: string; verification: string; createdAt: string }>;
}
export interface ParticipantDashboard {
  game: { type: string; status: string; registrationEndsAt: string; drawScheduledAt: string };
  myWish: { status: string } | null;
  giving: ParticipantAssignment | null;
  receiving: (ParticipantAssignment & { canViewPickupSecret: boolean; giftOrder?: { storageUntil: string | null } | null }) | null;
}
export type ParticipantAction = 'wish' | 'verify' | 'giving' | 'pickup' | 'receiving' | 'support' | null;
export interface ParticipantNextStep { title: string; text: string; action: ParticipantAction; button?: string; tone: 'info' | 'warning' | 'success'; deadline?: string }
const received = (a: ParticipantAssignment | null) => Boolean(a && ['RECEIVED', 'COMPLETED'].includes(a.status));
const expiredQr = (a: ParticipantAssignment | null, now: Date) => Boolean(a?.pickupSummary?.hasQr && a.pickupSummary.qrExpiresAt && new Date(a.pickupSummary.qrExpiresAt) <= now);
export function participantNextStep(d: ParticipantDashboard, contactsVerified: boolean, now: Date): ParticipantNextStep {
  const { giving: g, receiving: r, game, myWish } = d;
  if (game.status === 'CANCELLED') return { title: 'Игра отменена', text: 'Уточните дальнейшие действия у организатора или в поддержке.', action: 'support', button: 'Связаться с поддержкой', tone: 'warning' };
  if ([g, r].some(a => a && (a.pair.status === 'HOLD' || Boolean(a.pair.openTicketsCount)))) return { title: 'По вашему обмену идёт проверка', text: 'На время обращения данные получения приостановлены. Дождитесь решения поддержки; повторно отправлять подарок не нужно.', action: 'support', button: 'Открыть поддержку', tone: 'warning' };
  if (received(g) && received(r)) return { title: 'Обмен завершён — спасибо!', text: 'Вы и ваш получатель подтвердили получение подарков. Пусть новогоднее настроение останется надолго.', action: null, tone: 'success' };
  if (game.type !== 'CORPORATE' && !contactsVerified && !g) return { title: 'Подтвердите контакты', text: 'Для общего обмена нужны подтверждённые email и телефон. Пока можно сохранить желание как черновик.', action: 'verify', button: 'Подтвердить контакты', tone: 'warning' };
  if (g && ['DECLINED', 'EXPIRED'].includes(g.status)) return { title: 'Уточните участие в обмене', text: 'Исполнение желания не подтверждено. Обратитесь в поддержку, чтобы согласовать дальнейшие действия.', action: 'support', button: 'Связаться с поддержкой', tone: 'warning' };
  if (g?.status === 'ASSIGNED') return { title: 'Подтвердите готовность подготовить подарок', text: 'Посмотрите желание в блоке «Я дарю» и подтвердите, что сможете его исполнить.', action: 'giving', button: 'Посмотреть назначение', deadline: g.acceptDeadlineAt, tone: 'warning' };
  if (g && !received(g) && (expiredQr(g, now) || g.pickupSummary?.revoked)) return { title: 'Обновите данные получения для вашего получателя', text: 'QR-код истёк или данные выдачи отозваны. Добавьте актуальный QR в блоке «Я дарю», если он нужен для получения заказа.', action: 'pickup', button: 'Обновить QR-код', tone: 'warning' };
  const storage = r?.pickupSummary?.storageUntil ?? r?.giftOrder?.storageUntil;
  if (r && !received(r) && storage && new Date(storage) <= now) return { title: 'Срок получения подарка истёк', text: 'Не отправляйтесь в ПВЗ по старым данным. Уточните возможность получения у организатора или в поддержке.', action: 'support', button: 'Связаться с поддержкой', tone: 'warning' };
  if (r?.canViewPickupSecret && !received(r) && (game.type !== 'CORPORATE' || ['ARRIVED','READY_VERIFIED','RELEASED'].includes(r.status))) {
    if (expiredQr(r, now) || r.pickupSummary?.revoked) return { title: r.pickupSummary?.hasCode && !r.pickupSummary.revoked ? 'Проверьте код получения подарка' : 'Понадобится актуальный QR-код', text: r.pickupSummary?.hasCode && !r.pickupSummary.revoked ? 'QR-код истёк, но текстовый код добавлен. Посмотрите данные получения и уточните их актуальность, если ПВЗ не принимает код.' : 'QR-код истёк. Попросите организатора помочь с обновлением данных и проверьте их перед поездкой в ПВЗ.', action: 'receiving', button: 'Проверить данные получения', tone: 'warning' };
    return { title: 'Ваш подарок готов к получению', text: 'Откройте данные выдачи в блоке «Мне дарят». После получения нажмите «Подарок получен».', action: 'receiving', button: 'Показать данные получения', deadline: storage ?? undefined, tone: 'success' };
  }
  if (g && ['ACCEPTED', 'ORDERED'].includes(g.status)) return { title: 'Отметьте отправку подарка', text: 'Когда заказ оформлен или подарок подготовлен, укажите отправку в блоке «Я дарю».', action: 'giving', button: 'Перейти к отправке', deadline: g.shipDeadlineAt, tone: 'info' };
  if (g?.status === 'SHIPPED') return { title: 'Проверьте, прибыл ли подарок', text: 'После прибытия подтвердите готовность к получению и укажите срок хранения. QR-код и текстовый код можно добавить отдельно.', action: 'giving', button: 'Проверить доставку', tone: 'info' };
  const latestProof = g?.evidences?.filter(e => e.stage === 'ARRIVAL_PROOF').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (latestProof?.verification === 'REJECTED') return { title: 'Уточните подтверждение прибытия', text: 'При проверке доставки возникли замечания. Обратитесь в поддержку, чтобы согласовать исправление.', action: 'support', button: 'Открыть поддержку', tone: 'warning' };
  if (g && ['ARRIVED', 'READY_VERIFIED'].includes(g.status)) return game.type === 'CORPORATE'
    ? { title: 'Подарок прибыл — ждём получения', text: 'Получатель уже может посмотреть добавленные данные выдачи в своём кабинете. Повторно отмечать отправку не нужно.', action: 'giving', button: 'Посмотреть состояние подарка', tone: 'info' }
    : { title: g.status === 'ARRIVED' ? 'Доставка ожидает проверки' : 'Ваш подарок проверен — ждём вторую сторону', text: 'Данные получения откроются одновременно после проверки обеих доставок. Повторно отмечать отправку не нужно.', action: 'giving', button: 'Посмотреть состояние подарка', tone: 'info' };
  if (received(r)) return { title: 'Вы получили подарок', text: 'Спасибо за подтверждение! Теперь ждём, когда ваш получатель заберёт свой подарок.', action: 'giving', button: 'Посмотреть свой подарок получателю', tone: 'success' };
  if (game.type === 'CORPORATE' && r?.canViewPickupSecret && !received(r)) return { title: 'Данные получения уже доступны', text: 'Откройте блок «Мне дарят», чтобы посмотреть добавленные код, QR и инструкции. Если подарок ещё в пути, дождитесь его прибытия.', action: 'receiving', button: 'Посмотреть данные получения', tone: 'info' };
  if (g) return { title: 'Ждём получения подарков', text: 'Следите за состоянием обмена в блоках «Я дарю» и «Мне дарят».', action: 'giving', button: 'Посмотреть обмен', tone: 'info' };
  if (myWish?.status === 'WAITLISTED') return { title: 'Вы в листе ожидания', text: 'В вашем бюджете пока не сформирована взаимная пара. Следите за уведомлениями или уточните ситуацию у организатора.', action: 'support', button: 'Связаться с поддержкой', tone: 'info' };
  if (myWish?.status === 'PENDING_REVIEW') return { title: 'Желание отправлено на проверку', text: 'После проверки станет доступен допуск к жеребьёвке. Повторно подавать желание не нужно.', action: 'wish', button: 'Посмотреть желание', tone: 'info' };
  if (!myWish || ['DRAFT', 'CANCELLED'].includes(myWish.status)) {
    if (game.status !== 'OPEN' || new Date(game.registrationEndsAt) <= now) return { title: 'Приём желаний завершён', text: 'Новые заявки в этой игре больше не принимаются. Уточните возможности участия у организатора.', action: 'support', button: 'Связаться с поддержкой', tone: 'info' };
    return { title: myWish?.status === 'DRAFT' ? 'Завершите своё желание' : 'Загадайте подарок', text: 'Выберите бюджет, опишите желание и укажите удобный способ получения.', action: 'wish', button: myWish?.status === 'DRAFT' ? 'Продолжить заполнение' : 'Загадать подарок', deadline: game.registrationEndsAt, tone: 'info' };
  }
  return { title: 'Желание сохранено — ждём жеребьёвку', text: 'Система определит вашу пару после закрытия приёма. Результат появится в этом кабинете.', action: 'wish', button: 'Посмотреть желание', deadline: game.drawScheduledAt, tone: 'success' };
}
export const EXCHANGE_STAGES = ['Регистрация', 'Желание', 'Назначение', 'Отправка', 'Получение'] as const;
export function participantProgress(d: ParticipantDashboard, contactsVerified = true) {
  if (d.game.type !== 'CORPORATE' && !contactsVerified && !d.giving) return { step: 1, complete: false };
  if (received(d.giving) && received(d.receiving)) return { step: 5, complete: true };
  if (received(d.receiving) || (d.receiving?.canViewPickupSecret && (d.game.type !== 'CORPORATE' || ['ARRIVED','READY_VERIFIED','RELEASED'].includes(d.receiving.status)))) return { step: 5, complete: false };
  if (d.giving && ['ACCEPTED', 'ORDERED', 'SHIPPED', 'ARRIVED', 'READY_VERIFIED', 'RELEASED', 'RECEIVED', 'COMPLETED'].includes(d.giving.status)) return { step: 4, complete: false };
  if (d.giving || d.receiving) return { step: 3, complete: false };
  if (d.myWish && !['DRAFT', 'CANCELLED', 'PENDING_REVIEW'].includes(d.myWish.status)) return { step: 3, complete: false };
  return { step: 2, complete: false };
}
