export function formatRubles(kopecks: number): string {
  const rubles = kopecks / 100;
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: rubles % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rubles);
}

export function formatMskDate(dateInput: Date | string): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return (
    new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date) + ' МСК'
  );
}

export function formatShortMskDate(dateInput: Date | string): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return (
    new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date) + ' МСК'
  );
}

export const WISH_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Черновик',
  PENDING_REVIEW: 'На проверке',
  ACTIVE: 'Участвует в жеребьёвке',
  LOCKED: 'Зафиксировано',
  MATCHED: 'Пара найдена',
  WAITLISTED: 'Лист ожидания',
  COMPLETED: 'Завершено',
  CANCELLED: 'Отменено',
};

export const ASSIGNMENT_STATUS_LABELS: Record<string, string> = {
  ASSIGNED: 'Назначено — ждёт подтверждения',
  ACCEPTED: 'Принято к исполнению',
  ORDERED: 'Подарок заказан',
  SHIPPED: 'В пути в ПВЗ',
  ARRIVED: 'Прибыл в ПВЗ (на проверке)',
  READY_VERIFIED: 'Проверен — ждём вторую сторону',
  RELEASED: 'Готов к выдаче',
  RECEIVED: 'Подарок получен',
  COMPLETED: 'Обмен завершён',
  DECLINED: 'Отказ',
  EXPIRED: 'Срок истёк',
  CANCELLED: 'Отменено',
};

export const PROVIDER_LABELS: Record<string, string> = {
  OZON: 'Ozon',
  YANDEX_MARKET: 'Яндекс Маркет',
  WILDBERRIES: 'Wildberries (на проверке)',
  CORPORATE_OFFLINE: 'Корпоративный обмен в офисе',
};
