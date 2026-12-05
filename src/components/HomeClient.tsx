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
      <div className="home-charity-amounts">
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

      <dl className="home-charity-stats">
        <div>
          <dt>
            Подтверждено
          </dt>
          <dd style={{ color: 'var(--color-pine)' }}>
            {collectedLabel}
          </dd>
        </div>
        <div>
          <dt>
            Перечислено приютам
          </dt>
          <dd style={{ color: 'var(--color-cranberry)' }}>
            {transferredLabel}
          </dd>
        </div>
        <div>
          <dt>
            Взносов
          </dt>
          <dd>
            {donationsCount}
          </dd>
        </div>
      </dl>

      <div className="home-charity-actions">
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
