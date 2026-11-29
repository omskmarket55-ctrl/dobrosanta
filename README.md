# ДоброСанта (`dobrosanta.ru`)

Новогодняя платформа взаимного обмена подарками, закрытых корпоративных игр и прозрачной помощи приютам для животных. Реализовано по `DobroSanta_TZ_v1.1.md`.

## Быстрый старт (Local / Staging)

```bash
# 1. Скопировать переменные окружения
cp .env.example .env

# 2. Запустить PostgreSQL 16
docker compose up -d db

# 3. Установить зависимости, применить схему и заполнить синтетическими данными
npm install
npx prisma generate
npx prisma db push
npm run db:seed

# 4. Запустить приложение
npm run dev
```

### Тестовые аккаунты (синтетические данные `prisma/seed.ts`)
Пароль для всех демо-аккаунтов: `DobroSanta2026!`
- **Участник:** `anna@dobrosanta.local` (`/account`)
- **Организатор компании:** `organizer@dobrosanta.local` (`/account` → Мои компании)
- **Суперадмин:** `admin@dobrosanta.local` (`/admin`)

## Проверки качества

```bash
npm run typecheck
npm run test
npm run build
```

## Production-развёртывание (Разделы 20–21 ТЗ)

1. На сервере (`213.109.107.210`, `dobrosanta.ru`) создать `.env.production` вне Git с реальными секретами (`SESSION_SECRET`, `PICKUP_SECRET_ENCRYPTION_KEY`, `DATABASE_URL`).
2. Запустить `docker compose -f compose.production.yml up -d --build`.
3. Выполнить миграции БД после резервного копирования: `pg_dump` → `npx prisma migrate deploy`.
4. Настроить reverse proxy (Nginx/Caddy) с TLS и редиректом HTTP → HTTPS на `127.0.0.1:3000`.

## Открытые зависимости до публичного запуска (Раздел 19)
- Утверждение реквизитов оператора, налогового режима, ККТ/ОФД и договора эквайринга Т-Банка (`TBANK_MODE=live`).
- Утверждение правовой и банковской схемы помощи животным (`CHARITY_PAYMENTS_ENABLED=true`).
- Сквозной тест делегирования выдачи для Wildberries (`WILDBERRIES_DELEGATION_ENABLED=true` только после проверки).
- Подтверждение размещения первичной БД на территории РФ (152-ФЗ).
