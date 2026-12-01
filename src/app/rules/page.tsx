import { pageMetadata } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = pageMetadata('/rules', 'Правила Тайного Санты и безопасность обмена', 'Правила обмена подарками в ДоброСанте: участие 18+, бюджеты, проверка доставки, конфиденциальность данных выдачи и обращение в поддержку.');

export default function RulesPage() {
  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 900 }}>
        <span className="eyebrow">Официальные правила сезона</span>
        <h1 className="h1-hero" style={{ marginBottom: 16 }}>
          Правила и безопасность
        </h1>
        <p className="lead" style={{ marginBottom: 36 }}>
          Прозрачные правила помогают сохранить доверие и праздничную атмосферу для всех участников.
        </p>

        <div style={{ display: 'grid', gap: 20 }}>
          <section className="card">
            <h2 className="h3-card" style={{ marginBottom: 10 }}>1. Допуск к участию</h2>
            <p style={{ fontSize: 15, color: 'var(--color-ink-muted)', lineHeight: 1.7 }}>
              В первом сезоне участие доступно совершеннолетним (18+). В общем обмене один
              подтверждённый человек может иметь ровно одно активное желание. Для допуска к
              жеребьёвке необходимо подтвердить email и телефон +7, а также указать корректный пункт
              выдачи заказов.
            </p>
          </section>

          <section className="card">
            <h2 className="h3-card" style={{ marginBottom: 10 }}>2. Диапазоны стоимости и требования к подаркам</h2>
            <ul style={{ paddingLeft: 20, margin: 0, display: 'grid', gap: 8, fontSize: 15, color: 'var(--color-ink-muted)' }}>
              <li><strong>До 500 ₽</strong> — стоимость товара больше 0 ₽ и не выше 500 ₽.</li>
              <li><strong>От 500 до 1 000 ₽</strong> — строго больше 500 ₽ и не выше 1 000 ₽.</li>
              <li><strong>От 1 000 до 2 000 ₽</strong> — строго больше 1 000 ₽ и не выше 2 000 ₽.</li>
              <li>Доставка оплачивается дарителем отдельно и не входит в стоимость подарка.</li>
              <li>Товар должен быть полностью предоплачен, безопасен и доступен к выдаче без доплат и без личного присутствия покупателя.</li>
              <li>Запрещены опасные, запрещённые законом, возрастные товары и переводы денег вместо подарка.</li>
            </ul>
          </section>

          <section className="card">
            <h2 className="h3-card" style={{ marginBottom: 10 }}>3. Задержки, отказ и разрешение споров</h2>
            <p style={{ fontSize: 15, color: 'var(--color-ink-muted)', lineHeight: 1.7 }}>
              Если одна из сторон не подтвердила участие за 24 часа или отказалась до покупки,
              поддержка отменяет оба назначения и при наличии резервного участника того же бюджета
              формирует новую пару. После оформления заказа автоматическая замена невозможна —
              любые проблемы (недействительный код, брак, отмена заказа, истекающий срок хранения)
              разбираются модератором через тикет с постановкой пары на удержание (HOLD).
            </p>
          </section>

          <section className="card">
            <h2 className="h3-card" style={{ marginBottom: 10 }}>4. Конфиденциальность и хранение данных</h2>
            <p style={{ fontSize: 15, color: 'var(--color-ink-muted)', lineHeight: 1.7 }}>
              Участнику пары передаётся только минимум данных, необходимый для доставки подарка
              (город, ПВЗ, текст желания) — без email и телефона. Секреты выдачи хранятся в
              зашифрованном виде и удаляются после получения подарка или истечения срока хранения.
            </p>
          </section>
        </div>

        <div style={{ marginTop: 28, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/register" className="btn btn-primary">Принять правила и участвовать</Link>
          <Link href="/support" className="btn btn-secondary">Задать вопрос поддержке</Link>
        </div>
      </div>
    </div>
  );
}
