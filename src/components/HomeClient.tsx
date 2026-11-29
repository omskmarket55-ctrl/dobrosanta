'use client';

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

const FAQ_ITEMS = [
  {
    q: 'Как работает взаимный обмен подарками?',
    a: 'После закрытия приёма желаний система автоматически формирует случайные взаимные пары внутри каждого ценового диапазона. Вы исполняете желание своего партнёра по паре, а он — ваше. Никаких смешений бюджетов или скрытых переходов.',
  },
  {
    q: 'Нужно ли переводить деньги сайту за подарок?',
    a: 'Нет. ДоброСанта не является маркетплейсом и не хранит деньги на подарки. Вы самостоятельно покупаете и полностью предоплачиваете подарок на выбранном маркетплейсе (Ozon или Яндекс Маркет) с доставкой в ПВЗ получателя.',
  },
  {
    q: 'Как защищена выдача подарка в ПВЗ?',
    a: 'Оба участника пары прикладывают подтверждение прибытия подарка в ПВЗ и срок хранения. Допустимые данные выдачи хранятся в зашифрованном виде и открываются обеим сторонам одновременно только после проверки обеих доставок. Сервис снижает риск недобросовестного обмена, но не управляет физической выдачей маркетплейса.',
  },
  {
    q: 'Что будет, если в моём диапазоне нечётное количество участников?',
    a: 'Один случайно выбранный участник попадёт в лист ожидания. Покупать подарок в этом статусе не нужно — если появится подтверждённый резервный участник того же бюджета, поддержка предложит сформировать пару.',
  },
  {
    q: 'Влияет ли помощь животным на жеребьёвку или подарок?',
    a: 'Нет. «Подари тепло хвостикам» — полностью отдельный добровольный взнос (100–500 ₽), доступный даже без участия в обмене. Он не влияет на вероятность получения подарка и учитывается отдельно от корпоративной выручки.',
  },
  {
    q: 'Как организовать Тайного Санту для компании?',
    a: 'Выберите один из трёх разовых тарифов (799, 999 или 1 999 ₽ за игру — без подписок), оплатите картой или запросите счёт (ТС-...). Сотрудники участвуют бесплатно по закрытой ссылке-приглашению или QR-коду.',
  },
];

export function FaqAccordion() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div
            key={item.q}
            className="card"
            style={{
              padding: 0,
              overflow: 'hidden',
              borderColor: isOpen ? 'var(--color-border-gold)' : 'var(--color-border)',
            }}
          >
            <button
              type="button"
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              aria-expanded={isOpen}
              style={{
                width: '100%',
                minHeight: 58,
                padding: '18px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                background: 'transparent',
                border: 'none',
                textAlign: 'left',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: 16,
                color: 'var(--color-ink)',
              }}
            >
              <span>{item.q}</span>
              <ChevronDown
                size={20}
                color="#174D3D"
                style={{
                  flexShrink: 0,
                  transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 220ms ease',
                }}
              />
            </button>
            {isOpen && (
              <div
                style={{
                  padding: '0 24px 20px',
                  fontSize: 15,
                  lineHeight: 1.65,
                  color: 'var(--color-ink-muted)',
                }}
              >
                {item.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
