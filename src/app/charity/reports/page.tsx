import { pageMetadata } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { formatMskDate, formatRubles } from '@/lib/format';

export const metadata: Metadata = pageMetadata('/charity/reports', 'Отчёты о помощи приютам для животных', 'Открытая отчётность ДоброСанты: подтверждённые взносы, перечисления приютам и остаток. Помощь животным учитывается отдельно от обмена подарками.');

export const dynamic = 'force-dynamic';

export default async function CharityReportsPage() {
  const [confirmed, refunded, allocations] = await Promise.all([
    prisma.donation.aggregate({
      where: { status: 'CONFIRMED' },
      _sum: { amountKopecks: true },
      _count: { id: true },
    }),
    prisma.donation.aggregate({
      where: { status: 'REFUNDED' },
      _sum: { amountKopecks: true },
    }),
    prisma.allocation.findMany({
      include: { shelter: true },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const collected = confirmed._sum.amountKopecks ?? 0;
  const refundedAmt = refunded._sum.amountKopecks ?? 0;
  const transferred = allocations
    .filter((a) => a.status === 'CONFIRMED')
    .reduce((s, a) => s + a.amountKopecks, 0);
  const balance = collected - refundedAmt - transferred;

  return (
    <div className="section">
      <div className="container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 32 }}>
          <div>
            <span className="eyebrow">Прозрачная отчётность</span>
            <h1 className="h2-section">Отчёты по помощи животным</h1>
          </div>
          <Link href="/charity" className="btn btn-cranberry btn-sm">Сделать взнос</Link>
        </div>

        <div className="grid-4" style={{ marginBottom: 32 }}>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-ink-subtle)' }}>СОБРАНО ПОДТВЕРЖДЕНО</div>
            <div className="font-serif" style={{ fontSize: '1.65rem', fontWeight: 700, color: 'var(--color-pine)', marginTop: 6 }}>
              {formatRubles(collected)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', marginTop: 4 }}>{confirmed._count.id} взносов</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-ink-subtle)' }}>ПЕРЕЧИСЛЕНО ПРИЮТАМ</div>
            <div className="font-serif" style={{ fontSize: '1.65rem', fontWeight: 700, color: 'var(--color-cranberry)', marginTop: 6 }}>
              {formatRubles(transferred)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', marginTop: 4 }}>Только подтверждённые выплаты</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-ink-subtle)' }}>ВОЗВРАТЫ</div>
            <div className="font-serif" style={{ fontSize: '1.65rem', fontWeight: 700, marginTop: 6 }}>
              {formatRubles(refundedAmt)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', marginTop: 4 }}>Комиссии за счёт оператора</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-ink-subtle)' }}>ОСТАТОК ФОНДА</div>
            <div className="font-serif" style={{ fontSize: '1.65rem', fontWeight: 700, color: 'var(--color-gold)', marginTop: 6 }}>
              {formatRubles(balance)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', marginTop: 4 }}>Поступления − возвраты − выплаты</div>
          </div>
        </div>

        <div className="card">
          <h2 className="h3-card" style={{ marginBottom: 16 }}>Реестр перечислений приютам</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Приют и город</th>
                  <th>Назначение</th>
                  <th>Сумма</th>
                  <th>Статус</th>
                  <th>Подтверждение</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.shelter.name}</strong>
                      <div style={{ fontSize: 12, color: 'var(--color-ink-subtle)' }}>{a.shelter.city}</div>
                    </td>
                    <td>
                      {a.purpose}
                      {a.reportSummary && (
                        <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', marginTop: 4 }}>
                          {a.reportSummary}
                        </div>
                      )}
                    </td>
                    <td><strong>{formatRubles(a.amountKopecks)}</strong></td>
                    <td>
                      <span className={a.status === 'CONFIRMED' ? 'badge badge-pine' : 'badge badge-gold'}>
                        {a.status === 'CONFIRMED' ? 'Перечислено' : 'Готовится'}
                      </span>
                    </td>
                    <td style={{ fontSize: 13 }}>
                      {a.bankRef ? `${a.bankRef} • ${a.transferredAt ? formatMskDate(a.transferredAt) : ''}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
