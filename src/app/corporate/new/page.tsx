'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Building2, CreditCard, FileText, AlertCircle } from 'lucide-react';

const PLANS = [
  { code: 'TEAM', name: 'Команда (до 30 чел.)', price: '799 ₽' },
  { code: 'BUSINESS', name: 'Бизнес (до 50 чел.)', price: '999 ₽' },
  { code: 'UNLIMITED', name: 'Безлимит', price: '1 999 ₽' },
];

function CorporateNewForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPlan = searchParams.get('plan') ?? 'TEAM';

  const [form, setForm] = useState({
    planCode: ['TEAM', 'BUSINESS', 'UNLIMITED'].includes(initialPlan) ? initialPlan : 'TEAM',
    paymentMethod: 'TBANK_CARD' as 'TBANK_CARD' | 'BANK_TRANSFER',
    organizationName: '',
    inn: '',
    kpp: '',
    legalAddress: '',
    docsEmail: '',
    contactName: '',
    gameTitle: '',
    deliveryMode: 'HYBRID' as 'PICKUP_POINT' | 'CORPORATE_OFFLINE' | 'HYBRID',
  });

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/org/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.status === 401) {
        router.push('/login?next=/corporate/new');
        return;
      }
      if (!res.ok) {
        setError(data.error ?? 'Не удалось создать корпоративную игру');
        return;
      }

      if (data.paymentUrl) {
        window.location.href = data.paymentUrl;
        return;
      }

      router.push(`/org/${data.game.id}`);
    } catch {
      setError('Сетевая ошибка');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 740 }}>
        <div className="card">
          <div style={{ marginBottom: 24 }}>
            <span className="eyebrow">Оформление корпоративной игры</span>
            <h1 className="h2-section">Создание пространства компании</h1>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 6 }}>
              Укажите реквизиты организации для формирования счёта (ТС-…) и акта (ТСА-…).
            </p>
          </div>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 18 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 18 }}>
            <div className="field">
              <label>Выберите тариф *</label>
              <div className="grid-3" style={{ gap: 10 }}>
                {PLANS.map((p) => {
                  const selected = form.planCode === p.code;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => setForm({ ...form, planCode: p.code })}
                      className="card"
                      style={{
                        padding: 16,
                        cursor: 'pointer',
                        textAlign: 'left',
                        borderColor: selected ? 'var(--color-pine)' : 'var(--color-border)',
                        background: selected ? 'var(--color-frost-light)' : 'var(--color-surface)',
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{p.name}</div>
                      <div className="font-serif" style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--color-pine)', marginTop: 4 }}>
                        {p.price}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field">
              <label htmlFor="corp-gameTitle">Название корпоративной игры *</label>
              <input
                id="corp-gameTitle"
                className="input"
                required
                value={form.gameTitle}
                onChange={(e) => setForm({ ...form, gameTitle: e.target.value })}
                placeholder="Тайный Санта — Команда Продукта 2026"
              />
            </div>

            <div className="grid-2" style={{ gap: 12 }}>
              <div className="field">
                <label htmlFor="corp-orgName">Наименование организации / ИП *</label>
                <input
                  id="corp-orgName"
                  className="input"
                  required
                  value={form.organizationName}
                  onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                  placeholder="ООО «Студия Север»"
                />
              </div>
              <div className="field">
                <label htmlFor="corp-delivery">Формат выдачи подарков</label>
                <select
                  id="corp-delivery"
                  className="select"
                  value={form.deliveryMode}
                  onChange={(e) => setForm({ ...form, deliveryMode: e.target.value as never })}
                >
                  <option value="HYBRID">Гибридный (ПВЗ или офис)</option>
                  <option value="PICKUP_POINT">Через ПВЗ маркетплейсов</option>
                  <option value="CORPORATE_OFFLINE">Офлайн-обмен в офисе</option>
                </select>
              </div>
            </div>

            <div className="grid-2" style={{ gap: 12 }}>
              <div className="field">
                <label htmlFor="corp-inn">ИНН *</label>
                <input
                  id="corp-inn"
                  className="input"
                  required
                  value={form.inn}
                  onChange={(e) => setForm({ ...form, inn: e.target.value.replace(/\D/g, '') })}
                  placeholder="7701234567"
                  maxLength={12}
                />
              </div>
              <div className="field">
                <label htmlFor="corp-kpp">КПП (для юрлиц)</label>
                <input
                  id="corp-kpp"
                  className="input"
                  value={form.kpp}
                  onChange={(e) => setForm({ ...form, kpp: e.target.value.replace(/\D/g, '') })}
                  placeholder="770101001"
                  maxLength={9}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="corp-address">Юридический адрес *</label>
              <input
                id="corp-address"
                className="input"
                required
                value={form.legalAddress}
                onChange={(e) => setForm({ ...form, legalAddress: e.target.value })}
                placeholder="125009, г. Москва, ул. Тверская, д. 12"
              />
            </div>

            <div className="grid-2" style={{ gap: 12 }}>
              <div className="field">
                <label htmlFor="corp-email">Email для документов *</label>
                <input
                  id="corp-email"
                  className="input"
                  type="email"
                  required
                  value={form.docsEmail}
                  onChange={(e) => setForm({ ...form, docsEmail: e.target.value })}
                  placeholder="buh@company.ru"
                />
              </div>
              <div className="field">
                <label htmlFor="corp-contact">Контактное лицо *</label>
                <input
                  id="corp-contact"
                  className="input"
                  required
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  placeholder="Дмитрий Соколов"
                />
              </div>
            </div>

            <div className="field">
              <label>Способ оплаты *</label>
              <div className="grid-2" style={{ gap: 12 }}>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, paymentMethod: 'TBANK_CARD' })}
                  className="card"
                  style={{
                    padding: 16,
                    cursor: 'pointer',
                    textAlign: 'left',
                    borderColor: form.paymentMethod === 'TBANK_CARD' ? 'var(--color-pine)' : 'var(--color-border)',
                    background: form.paymentMethod === 'TBANK_CARD' ? 'var(--color-frost-light)' : 'var(--color-surface)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                    <CreditCard size={18} color="#174D3D" />
                    Онлайн картой (Т-Банк)
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', marginTop: 4 }}>
                    Мгновенная активация после подтверждения webhook + акт ТСА-…
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setForm({ ...form, paymentMethod: 'BANK_TRANSFER' })}
                  className="card"
                  style={{
                    padding: 16,
                    cursor: 'pointer',
                    textAlign: 'left',
                    borderColor: form.paymentMethod === 'BANK_TRANSFER' ? 'var(--color-pine)' : 'var(--color-border)',
                    background: form.paymentMethod === 'BANK_TRANSFER' ? 'var(--color-frost-light)' : 'var(--color-surface)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                    <FileText size={18} color="#174D3D" />
                    Выставить счёт (ТС-…)
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', marginTop: 4 }}>
                    Безналичная оплата для юрлиц и ИП, активация после поступления средств
                  </div>
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <Link href="/corporate" className="btn btn-ghost btn-sm">
                Назад к тарифам
              </Link>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                <Building2 size={17} />
                {loading
                  ? 'Оформляем заказ...'
                  : form.paymentMethod === 'TBANK_CARD'
                    ? 'Перейти к оплате'
                    : 'Сформировать счёт на оплату'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function CorporateNewPage() {
  return (
    <Suspense fallback={<div className="section container">Загрузка...</div>}>
      <CorporateNewForm />
    </Suspense>
  );
}
