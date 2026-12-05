/** Fixed vocabulary only: no URLs with tokens, request bodies, messages or stacks. */
export const OPERATION_LABELS = {
  '/api/admin/participants': 'Список участников',
  '/api/admin/participants/[id]': 'Карточка участника',
  '/api/admin/acquiring-settings': 'Эквайринг Т-Банка',
  '/api/org/games/[id]/payment': 'Оплата корпоративной игры',
  '/api/admin/companies': 'Администрирование',
  '/api/admin/companies/[id]': 'Администрирование',
  '/api/admin/companies/[id]/access': 'Администрирование',
  '/api/admin/draw': 'Администрирование',
  '/api/admin/email-settings': 'Администрирование',
  '/api/admin/moderation': 'Администрирование',
  '/api/admin/overview': 'Администрирование',
  '/api/admin/platform-settings': 'Администрирование',
  '/api/admin/scheduler': 'Администрирование',
  '/api/assignments/[id]/action': 'Получение и отправка подарков',
  '/api/assignments/[id]/pickup': 'Получение и отправка подарков',
  '/api/assignments/[id]/pickup-details': 'Получение и отправка подарков',
  '/api/auth/change-password': 'Регистрация и вход',
  '/api/auth/login': 'Регистрация и вход',
  '/api/auth/logout': 'Регистрация и вход',
  '/api/auth/register': 'Регистрация и вход',
  '/api/auth/register-corporate': 'Регистрация и вход',
  '/api/auth/resend-otp': 'Регистрация и вход',
  '/api/auth/verify': 'Регистрация и вход',
  '/api/charity': 'Помощь животным',
  '/api/dadata/party': 'Поиск реквизитов',
  '/api/documents/[id]': 'Документы',
  '/api/games/[id]/dashboard': 'Обмен подарками',
  '/api/games/[id]/join': 'Обмен подарками',
  '/api/games/[id]/wish': 'Обмен подарками',
  '/api/join/[token]': 'Сервис',
  '/api/me': 'Профиль',
  '/api/org/games': 'Кабинет компании',
  '/api/org/games/[id]': 'Кабинет компании',
  '/api/org/games/[id]/exchange': 'Кабинет компании',
  '/api/org/games/[id]/invoice': 'Кабинет компании',
  '/api/org/games/[id]/upgrade': 'Кабинет компании',
  '/api/payments/sandbox/complete': 'Тестовая оплата',
  '/api/public/stats': 'Публичная статистика',
  '/api/tickets': 'Поддержка',
  '/api/webhooks/tbank': 'Уведомления оплаты',
  '/api/diagnostics': 'Приём диагностики',
  '/api/admin/technical-errors': 'Журнал ошибок',
  '/service/mail': 'Отправка почты',
} as const;
export const PAGE_LABELS = { '/account': 'Кабинет участника', '/register': 'Регистрация', '/login': 'Вход', '/join/[token]': 'Корпоративное приглашение', '/corporate/new': 'Регистрация компании', '/org/[id]': 'Кабинет организатора', '/admin': 'Администрирование', '/support': 'Поддержка', '/page': 'Страница сайта' } as const;
export type PageOperation = keyof typeof PAGE_LABELS;
export type TechnicalOperation = keyof typeof OPERATION_LABELS | PageOperation;
export const ERROR_LABELS = {
  PAYMENT_REJECTED: 'Банк отклонил создание платежа',
  DATABASE_UNAVAILABLE: 'База данных недоступна', DATABASE_CONSTRAINT: 'Ограничение данных', DATABASE_ERROR: 'Ошибка базы данных',
  UPSTREAM_TIMEOUT: 'Внешний сервис не ответил вовремя', UPSTREAM_CONNECTION: 'Не удалось подключиться к внешнему сервису', UPSTREAM_DNS: 'Не найден внешний сервис', SMTP_AUTH: 'Ошибка авторизации почты',
  RUNTIME_TYPE: 'Ошибка типа данных при выполнении', INVALID_RESPONSE: 'Некорректный ответ сервиса', UNEXPECTED: 'Непредвиденная ошибка', CLIENT_NETWORK: 'Сбой сетевого запроса в браузере', CLIENT_RUNTIME: 'Ошибка выполнения страницы', CLIENT_RENDER: 'Не удалось отобразить страницу',
} as const;
export type TechnicalCode = keyof typeof ERROR_LABELS;
export const METHODS = ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'RENDER', 'UNKNOWN'] as const;
export type TechnicalMethod = typeof METHODS[number];
export function pageOperation(path: string): PageOperation {
  const clean = path.split('?')[0];
  if (/^\/join\//.test(clean)) return '/join/[token]';
  if (/^\/org\//.test(clean)) return '/org/[id]';
  return Object.hasOwn(PAGE_LABELS, clean) ? clean as PageOperation : '/page';
}
export function serverOperation(path: string): TechnicalOperation {
  const clean = path.split('?')[0];
  for (const template of Object.keys(OPERATION_LABELS)) {
    const pattern = template.split('/').map(part => part.startsWith('[') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/');
    if (new RegExp('^'+pattern+'/?$').test(clean)) return template as keyof typeof OPERATION_LABELS;
  }
  return pageOperation(clean);
}
export function classifyTechnicalError(error: unknown): { code: TechnicalCode; providerCode: string | null } {
  try {
    const value = error as { name?: unknown; code?: unknown; cause?: { code?: unknown } } | null;
    const name = typeof value?.name === 'string' ? value.name : '';
    const code = typeof value?.code === 'string' ? value.code : typeof value?.cause?.code === 'string' ? value.cause.code : '';
    if (name === 'TBankPaymentError') return { code: 'PAYMENT_REJECTED', providerCode: /^TBANK_\d{1,6}$/.test(code) ? code : null };
    if (/^P[0-9]{4}$/.test(code)) return { code: /^P10/.test(code) ? 'DATABASE_UNAVAILABLE' : ['P2002', 'P2003', 'P2011'].includes(code) ? 'DATABASE_CONSTRAINT' : 'DATABASE_ERROR', providerCode: code };
    if (name.startsWith('PrismaClient')) return { code: name === 'PrismaClientInitializationError' ? 'DATABASE_UNAVAILABLE' : 'DATABASE_ERROR', providerCode: null };
    if (code === 'EAUTH') return { code: 'SMTP_AUTH', providerCode: null };
    if (code === 'ETIMEDOUT' || name === 'TimeoutError' || name === 'AbortError') return { code: 'UPSTREAM_TIMEOUT', providerCode: null };
    if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return { code: 'UPSTREAM_CONNECTION', providerCode: null };
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return { code: 'UPSTREAM_DNS', providerCode: null };
    if (name === 'TypeError') return { code: 'RUNTIME_TYPE', providerCode: null };
    if (name === 'SyntaxError') return { code: 'INVALID_RESPONSE', providerCode: null };
  } catch { /* Even a hostile error getter cannot break diagnostics. */ }
  return { code: 'UNEXPECTED', providerCode: null };
}
