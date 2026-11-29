import React from 'react';

interface LogoProps {
  size?: number;
  light?: boolean;
  showTagline?: boolean;
}

export function Logo({ size = 38, light = false, showTagline = false }: LogoProps) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <rect
          width="64"
          height="64"
          rx="16"
          fill={light ? 'rgba(250, 248, 243, 0.14)' : '#174D3D'}
          stroke={light ? 'rgba(196, 155, 84, 0.55)' : 'none'}
          strokeWidth="1.5"
        />
        {/* Gift box body */}
        <rect x="15" y="28" width="34" height="22" rx="4" fill="#FAF8F3" />
        {/* Gift lid */}
        <rect x="13" y="22" width="38" height="8" rx="3" fill="#A52D43" />
        {/* Gold ribbon */}
        <rect x="29" y="22" width="6" height="28" fill="#C49B54" />
        {/* Ribbon bow */}
        <path
          d="M32 22C29 15 21 14 21 18.5C21 21.2 26.5 22 32 22Z"
          fill="#C49B54"
        />
        <path
          d="M32 22C35 15 43 14 43 18.5C43 21.2 37.5 22 32 22Z"
          fill="#C49B54"
        />
        {/* Delicate snowflake spark */}
        <path
          d="M49 11V17M46 14H52M46.9 11.9L51.1 16.1M51.1 11.9L46.9 16.1"
          stroke="#FAF8F3"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
        <span
          className="font-serif"
          style={{
            fontSize: size >= 40 ? 22 : 20,
            fontWeight: 700,
            color: light ? '#FAF8F3' : '#172F29',
            letterSpacing: '-0.02em',
          }}
        >
          Добро<span style={{ color: light ? '#C49B54' : '#A52D43' }}>Санта</span>
        </span>
        {showTagline && (
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: light ? 'rgba(250,248,243,0.72)' : '#6B827A',
              marginTop: 2,
            }}
          >
            Подари чудо — получи чудо
          </span>
        )}
      </span>
    </span>
  );
}
