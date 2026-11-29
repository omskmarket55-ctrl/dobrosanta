'use client';

import React, { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { CreditCard, ShieldCheck, AlertCircle } from 'lucide-react';

function SandboxPaymentContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const orderId = searchParams.get('orderId') ?? '';
  const paymentId = searchParams.get('paymentId') ?? '';

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const simulate = async (outcome: 'CONFIRMED' | 'REJECTED') => {
    setBusy(true);
    setError(null);
    const res = await fetch('/api/payments/sandbox/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, paymentId, outcome }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? 'Ошибка симуляции webhook');
      setBusy(false);
      return;
    }
    router.push(data.redirectUrl ?? '/account');
  };

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 520 }}>
        <div className="card">
          <span className="badge badge-gold" style={{ marginBottom: 12 }}>
            Т-Банк Эквайринг • Sandbox Simulator
          </span>
          <h1 className="h2-section" style={{ fontSize: '1.75rem', marginBottom: 8 }}>
            Тестовая платёжная форма
          </h1>
          <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginBottom: 20 }}>
            Реальные карточные данные не запрашиваются. Нажатие кнопки отправит подписанный SHA-256
            Token webhook на <code>/api/webhooks/tbank</code>.
          </p>

          <div className="card-frost" style={{ fontSize: 14, marginBottom: 20, display: 'grid', gap: 6 }}>
            <div><strong>OrderId:</strong> {orderId || '—'}</div>
            <div><strong>PaymentId:</strong> {paymentId || '—'}</div>
          </div>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 16 }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: 'grid', gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !orderId}
              onClick={() => simulate('CONFIRMED')}
            >
              <CreditCard size={17} />
              Подтвердить оплату (CONFIRMED webhook)
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || !orderId}
              onClick={() => simulate('REJECTED')}
            >
              Симулировать отказ банка (REJECTED)
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--color-ink-subtle)', marginTop: 18 }}>
            <ShieldCheck size={16} />
            <span>Отключается автоматически при TBANK_MODE=live</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SandboxPaymentPage() {
  return (
    <Suspense fallback={<div className="section container">Загрузка...</div>}>
      <SandboxPaymentContent />
    </Suspense>
  );
}
