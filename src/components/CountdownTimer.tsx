'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

interface CountdownTimerProps {
  targetIso: string;
  serverNowIso: string;
  label: string;
}

function computeParts(diffMs: number) {
  if (diffMs <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const totalSec = Math.floor(diffMs / 1000);
  return {
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
  };
}

export function CountdownTimer({ targetIso, serverNowIso, label }: CountdownTimerProps) {
  const targetMs = new Date(targetIso).getTime();
  const initialServerOffset = new Date(serverNowIso).getTime() - Date.now();
  const [parts, setParts] = useState(() =>
    computeParts(targetMs - new Date(serverNowIso).getTime()),
  );

  useEffect(() => {
    const interval = window.setInterval(() => {
      const syncedNow = Date.now() + initialServerOffset;
      setParts(computeParts(targetMs - syncedNow));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [targetMs, initialServerOffset]);

  return (
    <div className="countdown-bar" role="timer" aria-live="off">
      <div style={{ display: 'flex', alignItems: 'center', gap: 15 }}>
        <div
          style={{
            width: 46,
            height: 46,
            display: 'grid',
            placeItems: 'center',
            background: 'var(--color-frost)',
            borderRadius: 13,
            fontSize: 22,
          }}
          aria-hidden="true"
        >
          ❄
        </div>
        <div>
          <strong style={{ display: 'block', fontSize: 16 }}>{label}</strong>
          <small style={{ color: 'var(--color-ink-subtle)', fontSize: 13 }}>
            19 декабря · 00:00 МСК
          </small>
        </div>
      </div>

      <div className="countdown-digits" aria-label="Обратный отсчёт">
        <div className="countdown-digit">
          <b>{String(parts.days).padStart(2, '0')}</b>
          <small>дней</small>
        </div>
        <span style={{ color: '#B4BDAF', fontSize: 24 }}>:</span>
        <div className="countdown-digit">
          <b>{String(parts.hours).padStart(2, '0')}</b>
          <small>часов</small>
        </div>
        <span style={{ color: '#B4BDAF', fontSize: 24 }}>:</span>
        <div className="countdown-digit">
          <b>{String(parts.minutes).padStart(2, '0')}</b>
          <small>минут</small>
        </div>
        <span style={{ color: '#B4BDAF', fontSize: 24 }}>:</span>
        <div className="countdown-digit">
          <b>{String(parts.seconds).padStart(2, '0')}</b>
          <small>секунд</small>
        </div>
      </div>

      <Link
        href="/rules"
        style={{
          color: 'var(--color-pine)',
          fontWeight: 700,
          fontSize: 14,
          textDecoration: 'underline',
          textUnderlineOffset: 4,
        }}
      >
        Правила обмена ↗
      </Link>
    </div>
  );
}
