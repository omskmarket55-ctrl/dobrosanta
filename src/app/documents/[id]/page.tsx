'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Printer, AlertCircle } from 'lucide-react';
import { formatMskDate, formatRubles } from '@/lib/format';

interface DocPayload {
  kind: 'INVOICE' | 'ACT';
  document: {
    id: string;
    number: string;
    amountKopecks: number;
    serviceTitle: string;
    issuedAt: string;
    dueDate?: string;
    signingStatus?: string;
    status?: string;
    sellerSnapshot: Record<string, string>;
    buyerSnapshot: Record<string, string>;
  };
}

function DocumentViewContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const type = searchParams.get('type') ?? 'invoice';

  const [doc, setDoc] = useState<DocPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/documents/${params.id}?type=${type}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) {
          setError(j.error ?? 'Нет доступа к документу');
          return;
        }
        setDoc(j);
      })
      .catch(() => setError('Ошибка загрузки документа'));
  }, [params.id, type]);

  if (error) {
    return (
      <div className="section container">
        <div className="alert alert-error">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="section container">
        <div className="card">Загрузка документа...</div>
      </div>
    );
  }

  const d = doc.document;
  const isAct = doc.kind === 'ACT';

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 820 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
            <Printer size={16} /> Печать / Сохранить PDF
          </button>
        </div>

        <div className="card" style={{ padding: 40, background: '#fff' }}>
          <div style={{ borderBottom: '2px solid var(--color-ink)', paddingBottom: 16, marginBottom: 24 }}>
            <h1 className="h2-section" style={{ fontSize: '1.65rem' }}>
              {isAct ? `Акт оказанных услуг № ${d.number}` : `Счёт на оплату № ${d.number}`}
            </h1>
            <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 4 }}>
              Дата формирования: {formatMskDate(d.issuedAt)}
              {d.dueDate ? ` • Оплатить до: ${formatMskDate(d.dueDate)}` : ''}
            </p>
          </div>

          <div className="grid-2" style={{ gap: 20, marginBottom: 24, fontSize: 14 }}>
            <div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Исполнитель (Продавец):</div>
              <div>{d.sellerSnapshot?.name}</div>
              <div>
                ИНН {d.sellerSnapshot?.inn}
                {d.sellerSnapshot?.kpp ? ` / КПП ${d.sellerSnapshot.kpp}` : ''}
                {d.sellerSnapshot?.ogrn ? ` / ОГРНИП ${d.sellerSnapshot.ogrn}` : ''}
              </div>
              {d.sellerSnapshot?.address && <div>{d.sellerSnapshot.address}</div>}
              {d.sellerSnapshot?.bankName && (
                <div>
                  Банк: {d.sellerSnapshot.bankName}, БИК {d.sellerSnapshot.bic}, р/с{' '}
                  {d.sellerSnapshot.account}
                  {d.sellerSnapshot.corrAccount ? `, к/с ${d.sellerSnapshot.corrAccount}` : ''}
                </div>
              )}
              <div>Налоговый режим / НДС: {d.sellerSnapshot?.vatMode ?? 'Без НДС (УСН)'}</div>
            </div>
            <div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Заказчик (Покупатель):</div>
              <div>{d.buyerSnapshot?.name}</div>
              <div>ИНН {d.buyerSnapshot?.inn} {d.buyerSnapshot?.kpp ? `/ КПП ${d.buyerSnapshot.kpp}` : ''}</div>
              <div>{d.buyerSnapshot?.address}</div>
              <div>Email для документов: {d.buyerSnapshot?.email}</div>
            </div>
          </div>

          <div className="table-wrap" style={{ marginBottom: 24 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>№</th>
                  <th>Наименование услуги</th>
                  <th>Кол-во</th>
                  <th>Цена</th>
                  <th>Сумма</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>1</td>
                  <td>{d.serviceTitle}</td>
                  <td>1</td>
                  <td>{formatRubles(d.amountKopecks)}</td>
                  <td><strong>{formatRubles(d.amountKopecks)}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div style={{ textAlign: 'right', fontSize: 16, fontWeight: 700, marginBottom: 28 }}>
            Итого к оплате: {formatRubles(d.amountKopecks)}
          </div>

          {isAct && (
            <div className="alert alert-warning" style={{ marginBottom: 24 }}>
              <span>
                <strong>Статус подписания:</strong> {d.signingStatus ?? 'DRAFT_UNSIGNED'} — документ
                сформирован автоматически после активации доступа и не является подписанным обеими
                сторонами до обмена через ЭДО или на бумажном носителе.
              </span>
            </div>
          )}

          <div className="grid-2" style={{ gap: 28, paddingTop: 20, borderTop: '1px solid var(--color-border)', fontSize: 13 }}>
            <div>
              <strong>Исполнитель:</strong>
              <div style={{ marginTop: 28, borderBottom: '1px solid var(--color-ink-subtle)' }} />
              <div style={{ color: 'var(--color-ink-subtle)', marginTop: 4 }}>Подпись / расшифровка</div>
            </div>
            <div>
              <strong>Заказчик:</strong>
              <div style={{ marginTop: 28, borderBottom: '1px solid var(--color-ink-subtle)' }} />
              <div style={{ color: 'var(--color-ink-subtle)', marginTop: 4 }}>Подпись / расшифровка</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DocumentPage() {
  return (
    <Suspense fallback={<div className="section container">Загрузка...</div>}>
      <DocumentViewContent />
    </Suspense>
  );
}
