'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Heart, ShieldCheck, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';
import { formatRubles } from '@/lib/format';

const AMOUNTS = [100, 200, 300, 400, 500];

interface CharityData {
  paymentsEnabled: boolean;
  sandboxMode: boolean;
  receiptEmailRequired: boolean;
  summary: {
    collectedKopecks: number;
    refundedKopecks: number;
    feesFromFundKopecks: number;
    transferredKopecks: number;
    balanceKopecks: number;
    donationsCount: number;
  };
  shelters: Array<{
    id: string;
    name: string;
    city: string;
    description: string;
  }>;
  publicDonors: Array<{
    id: string;
    displayName: string;
    amountKopecks: number;
  }>;
}

function CharityContent() {
  const searchParams = useSearchParams();
  const initialAmt = Number(searchParams.get('amount') ?? 300);
  const thanks = searchParams.get('thanks') === '1';

  const [data, setData] = useState<CharityData | null>(null);
  const [amountRub, setAmountRub] = useState<number>(AMOUNTS.includes(initialAmt) ? initialAmt : 300);
  const [displayName, setDisplayName] = useState('');
  const [receiptEmail, setReceiptEmail] = useState('');
  const [showPublicly, setShowPublicly] = useState(false);
  const [acceptOffer, setAcceptOffer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch('/api/charity')
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);

  const handleDonate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/charity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountKopecks: amountRub * 100,
          displayName,
          showPublicly,
          acceptOffer,
          receiptEmail,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Не удалось создать взнос');
        return;
      }
      if (json.paymentUrl) {
        window.location.href = json.paymentUrl;
      }
    } catch {
      setError('Сетевая ошибка');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="section">
      <div className="container">
        {thanks && (
          <div className="alert alert-success" style={{ marginBottom: 24 }}>
            <CheckCircle2 size={20} />
            <span>
              <strong>Спасибо за тепло для хвостиков!</strong> После подтверждения банком ваш взнос
              появится в открытой отчётности.
            </span>
          </div>
        )}

        <div className="grid-2" style={{ gap: 40, alignItems: 'start', marginBottom: 48 }}>
          <div>

            <div
              style={{
                borderRadius: 'var(--radius-xl)',
                overflow: 'hidden',
                boxShadow: 'var(--shadow-lg)',
                border: '1px solid var(--color-border-gold)',
                marginBottom: 24,
              }}
            >
              <img
                src="/images/charity-paws.jpg"
                width={1200} height={896} loading="lazy" decoding="async"
                alt="Щенок и рыжий котёнок в тепле"
                style={{ width: '100%', height: 'auto', display: 'block' }}
              />
            </div>

            {data && (
              <div className="card-frost" style={{ display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <ShieldCheck size={18} color="#174D3D" />
                  Прозрачная формула учёта (отдельно от выручки)
                </div>
                <div className="grid-2" style={{ gap: 10, fontSize: 14 }}>
                  <div>Собрано подтверждено: <strong>{formatRubles(data.summary.collectedKopecks)}</strong></div>
                  <div>Перечислено приютам: <strong>{formatRubles(data.summary.transferredKopecks)}</strong></div>
                  <div>Возвраты / комиссии: <strong>{formatRubles(data.summary.refundedKopecks + data.summary.feesFromFundKopecks)}</strong></div>
                  <div>Остаток к распределению: <strong>{formatRubles(data.summary.balanceKopecks)}</strong></div>
                </div>
                <Link href="/charity/reports" className="btn btn-secondary btn-sm" style={{ justifySelf: 'start', marginTop: 4, whiteSpace: 'normal', textAlign: 'left' }}>
                  Полные отчёты и платёжные поручения
                  <ArrowRight size={15} />
                </Link>
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="h3-card" style={{ marginBottom: 8 }}>Сделать добровольный взнос</h2>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginBottom: 20 }}>
              Выберите одну из пяти фиксированных сумм. Средства учитываются отдельно от корпоративных
              тарифов.
            </p>

            {data && !data.paymentsEnabled && (
              <div className="alert alert-warning" style={{ marginBottom: 18 }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Приём взносов временно недоступен. Пожалуйста, попробуйте позже.
                </span>
              </div>
            )}

            {data?.paymentsEnabled && data.sandboxMode && <div className="alert alert-info" style={{ marginBottom: 18 }}>Сейчас включён тестовый режим. Реальные деньги не списываются.</div>}

            {error && (
              <div className="alert alert-error" style={{ marginBottom: 16 }}>
                <AlertCircle size={18} />
                <span>{error}</span>
              </div>
            )}

            <form className="charity-donation" onSubmit={handleDonate} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }}>
              <div className="charity-amounts">
                {AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setAmountRub(amt)}
                    className={`btn btn-sm ${amountRub === amt ? 'btn-cranberry' : 'btn-secondary'}`}
                    style={{ padding: '10px 4px' }}
                  >
                    {amt} ₽
                  </button>
                ))}
              </div>

              <div className="field">
                <label htmlFor="donor-name">Имя для благодарности (необязательно)</label>
                <input
                  id="donor-name"
                  className="input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Например: Анна С."
                />
              </div>

              {data?.receiptEmailRequired && <div className="field"><label htmlFor="donor-receipt-email">Email для чека *</label><input id="donor-receipt-email" className="input" type="email" required maxLength={64} autoComplete="email" value={receiptEmail} onChange={e => setReceiptEmail(e.target.value)} placeholder="you@example.ru" /><small>Используется для отправки электронного чека.</small></div>}

              <label style={{ display: 'flex', gap: 10, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={showPublicly}
                  onChange={(e) => setShowPublicly(e.target.checked)}
                />
                <span>Разрешаю показать моё имя в публичной ленте помощи (отдельное согласие)</span>
              </label>

              <label style={{ display: 'flex', gap: 10, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  required
                  checked={acceptOffer}
                  onChange={(e) => setAcceptOffer(e.target.checked)}
                />
                <span>
                  Ознакомлен с{' '}
                  <Link href="/legal/charity-offer" style={{ textDecoration: 'underline', color: 'var(--color-pine)' }}>
                    условиями добровольной помощи
                  </Link>
                  : это не покупка товара и не влияет на жеребьёвку *
                </span>
              </label>

              <button type="submit" className="btn btn-cranberry" disabled={submitting || !data?.paymentsEnabled}>
                <Heart size={18} />
                {submitting ? 'Переход к оплате...' : `Помочь животным на ${amountRub} ₽`}
              </button>
            </form>
          </div>
        </div>

        {/* Verified Shelters */}
        {data && (
          <div>
            <h2 className="h2-section" style={{ marginBottom: 20 }}>Проверенные приюты-получатели</h2>
            <div className="grid-3">
              {data.shelters.map((s) => (
                <div key={s.id} className="card">
                  <span className="badge badge-pine" style={{ marginBottom: 10 }}>{s.city}</span>
                  <h3 className="h3-card" style={{ fontSize: '1.15rem', marginBottom: 8 }}>{s.name}</h3>
                  <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', lineHeight: 1.6 }}>
                    {s.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function CharityPage() {
  return (
    <Suspense fallback={<div className="section container">Загрузка...</div>}>
      <CharityContent />
    </Suspense>
  );
}
