import { pageMetadata } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck, Clock, PackageCheck, ArrowRight, AlertCircle } from 'lucide-react';

export const metadata: Metadata = pageMetadata('/how-it-works', 'Как играть в Тайного Санту онлайн', 'Как устроен Тайный Санта в ДоброСанте: регистрация, бюджет, случайные взаимные пары, покупка и получение подарка. Сроки и правила общего обмена.');

export default function HowItWorksPage() {
  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 960 }}>
        <span className="eyebrow">Подробный гид участника</span>
        <h1 className="h1-hero" style={{ marginBottom: 16 }}>
          Как работает ДоброСанта
        </h1>
        <p className="lead" style={{ maxWidth: 700, marginBottom: 40 }}>
          Мы построили обмен так, чтобы каждый участник знал точные сроки, понимал правила и был
          защищён механикой взаимного подтверждения.
        </p>

        <div className="grid-2" style={{ marginBottom: 36 }}>
          <div className="card">
            <Clock size={24} color="#174D3D" style={{ marginBottom: 12 }} />
            <h2 className="h3-card" style={{ marginBottom: 8 }}>Календарь сезона 2026/2027</h2>
            <ul style={{ paddingLeft: 18, margin: 0, display: 'grid', gap: 8, fontSize: 15, color: 'var(--color-ink-muted)' }}>
              <li><strong>До 18 декабря, 23:59 МСК</strong> — приём и редактирование желаний.</li>
              <li><strong>19 декабря, 00:00 МСК</strong> — автоматическая жеребьёвка взаимных пар.</li>
              <li><strong>24 часа после назначения</strong> — подтверждение «Желание будет исполнено».</li>
              <li><strong>72 часа после назначения</strong> — покупка и отправка подарка на ПВЗ.</li>
              <li><strong>До 31 января 2027</strong> — закрытие сезона и завершение спорных случаев.</li>
            </ul>
          </div>

          <div className="card">
            <ShieldCheck size={24} color="#A52D43" style={{ marginBottom: 12 }} />
            <h2 className="h3-card" style={{ marginBottom: 8 }}>Взаимные пары A ↔ B</h2>
            <p style={{ fontSize: 15, color: 'var(--color-ink-muted)', lineHeight: 1.65 }}>
              Вместо длинной круговой цепочки мы объединяем участников в случайные взаимные пары
              внутри одного ценового диапазона. Личность дарителя не раскрывается сервисом, но мы
              честно предупреждаем: во взаимной паре участники могут догадаться друг о друге.
            </p>
          </div>
        </div>

        <div className="card" style={{ marginBottom: 32 }}>
          <PackageCheck size={24} color="#174D3D" style={{ marginBottom: 12 }} />
          <h2 className="h3-card" style={{ marginBottom: 10 }}>Этапы безопасной выдачи подарка</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Этап</th>
                  <th>Что происходит</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>1. ASSIGNED</strong></td>
                  <td>Вы открываете подарочную коробку и видите желание, бюджет и адрес ПВЗ.</td>
                </tr>
                <tr>
                  <td><strong>2. ACCEPTED</strong></td>
                  <td>Обе стороны нажимают «Желание будет исполнено» в течение 24 часов.</td>
                </tr>
                <tr>
                  <td><strong>3. SHIPPED</strong></td>
                  <td>Даритель оформляет полностью предоплаченный заказ и добавляет подтверждение отправки.</td>
                </tr>
                <tr>
                  <td><strong>4. ARRIVED → READY_VERIFIED</strong></td>
                  <td>Даритель подтверждает прибытие в ПВЗ, срок хранения и загружает допустимые данные выдачи. Модератор проверяет комплект.</td>
                </tr>
                <tr>
                  <td><strong>5. RELEASED</strong></td>
                  <td>Только когда ОБЕ стороны прошли проверку и нет споров — данные выдачи атомарно открываются обоим.</td>
                </tr>
                <tr>
                  <td><strong>6. COMPLETED</strong></td>
                  <td>Оба участника забирают подарки и отмечают «Подарок получен».</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="alert alert-warning" style={{ marginBottom: 32 }}>
          <AlertCircle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Важное ограничение безопасности:</strong> ДоброСанта не управляет физической
            выдачей маркетплейсов. Мы никогда не запрашиваем пароли от аккаунтов или SMS-коды
            входа. Для Wildberries делегирование выдачи временно отключено до завершения сквозного
            теста.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/register" className="btn btn-primary">
            Участвовать в обмене
            <ArrowRight size={16} />
          </Link>
          <Link href="/rules" className="btn btn-secondary">
            Полные правила
          </Link>
        </div>
      </div>
    </div>
  );
}
