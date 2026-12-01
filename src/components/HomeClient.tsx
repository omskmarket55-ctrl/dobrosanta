'use client';

import { FAQ_ITEMS } from '@/lib/home-faq';
import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Heart, ArrowRight } from 'lucide-react';

const DONATION_AMOUNTS = [100, 200, 300, 400, 500];

export function CharityQuickSelector({
  collectedLabel,
  transferredLabel,
  donationsCount,
}: {
  collectedLabel: string;
  transferredLabel: string;
  donationsCount: number;
}) {
  const [selected, setSelected] = useState<number>(300);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {DONATION_AMOUNTS.map((amt) => {
          const active = selected === amt;
          return (
            <button
              key={amt}
              type="button"
              onClick={() => setSelected(amt)}
              className={`btn btn-sm ${active ? 'btn-cranberry' : 'btn-secondary'}`}
              aria-pressed={active}
            >
              {amt} ₽
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 12,
          padding: 16,
          borderRadius: 16,
          background: 'var(--color-snow)',
          border: '1px solid var(--color-border)',
        }}
      >
        <div>
          <div style={{ fontSize: 12, color: 'var(--color-ink-subtle)', fontWeight: 600 }}>
            Подтверждено
          </div>
          <div className="font-serif" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--color-pine)' }}>
            {collectedLabel}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--color-ink-subtle)', fontWeight: 600 }}>
            Перечислено приютам
          </div>
          <div className="font-serif" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--color-cranberry)' }}>
            {transferredLabel}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--color-ink-subtle)', fontWeight: 600 }}>
            Взносов
          </div>
          <div className="font-serif" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--color-ink)' }}>
            {donationsCount}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Link href={`/charity?amount=${selected}`} className="btn btn-cranberry">
          <Heart size={17} />
          Помочь на {selected} ₽
        </Link>
        <Link href="/charity/reports" className="btn btn-secondary">
          Смотреть отчёты
          <ArrowRight size={16} />
        </Link>
      </div>
    </div>
  );
}

export function FaqAccordion() {
  return <div style={{ display: 'grid', gap: 12 }}>{FAQ_ITEMS.map((item, index) => <details className="card home-faq" key={item.q} open={index === 0}>
    <summary><span>{item.q}</span><ChevronDown size={20} aria-hidden="true" /></summary>
    <p>{item.a}</p>
  </details>)}</div>;
}
