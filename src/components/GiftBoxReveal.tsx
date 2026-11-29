'use client';

import React, { useState } from 'react';
import { Gift, Sparkles } from 'lucide-react';

interface GiftBoxRevealProps {
  tierTitle: string;
  onOpened: () => void;
}

export function GiftBoxReveal({ tierTitle, onOpened }: GiftBoxRevealProps) {
  const [opening, setOpening] = useState(false);

  const handleOpen = () => {
    if (opening) return;
    setOpening(true);
    window.setTimeout(() => {
      onOpened();
    }, 420);
  };

  return (
    <div
      className={`gift-box-stage ${opening ? 'gift-box-opening' : ''}`}
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpen();
        }
      }}
      aria-label="Открыть подарочную коробку и увидеть назначенное желание"
    >
      <div className="gift-box-icon-wrap">
        <div
          style={{
            width: 96,
            height: 96,
            borderRadius: 24,
            background: 'linear-gradient(135deg, #174D3D 0%, #103A2D 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 18px 36px rgba(23, 77, 61, 0.28)',
            border: '2px solid #C49B54',
          }}
        >
          <Gift size={46} color="#FAF8F3" strokeWidth={1.7} />
        </div>
      </div>

      <span className="badge badge-gold" style={{ marginTop: 14 }}>
        <Sparkles size={14} />
        {tierTitle}
      </span>

      <h3 className="h3-card" style={{ marginTop: 12 }}>
        Вам назначено новогоднее желание!
      </h3>
      <p style={{ fontSize: 14, color: 'var(--color-ink-muted)', marginTop: 6, maxWidth: 380 }}>
        Нажмите на коробку, чтобы открыть карточку желания и узнать, какое чудо вы подарите в этом
        сезоне.
      </p>

      <button type="button" className="btn btn-cranberry" style={{ marginTop: 18 }}>
        Открыть подарочную коробку
      </button>
    </div>
  );
}

export function ConfettiBurst({ active }: { active: boolean }) {
  if (!active) return null;
  const colors = ['#174D3D', '#A52D43', '#C49B54', '#E6EFE8'];
  const particles = Array.from({ length: 24 }, (_, i) => ({
    id: i,
    left: 15 + ((i * 37) % 70),
    top: 22 + ((i * 19) % 25),
    color: colors[i % colors.length],
    delay: (i % 6) * 60,
  }));

  return (
    <div aria-hidden="true">
      {particles.map((p) => (
        <span
          key={p.id}
          className="confetti-particle"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            backgroundColor: p.color,
            animationDelay: `${p.delay}ms`,
          }}
        />
      ))}
    </div>
  );
}
