import React from 'react';

export function HeroGiftsArt() {
  return (
    <svg viewBox="0 0 560 520" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ds-g1" x2="1" y2="1">
          <stop stopColor="#e8b26a" />
          <stop offset="1" stopColor="#9c5e2e" />
        </linearGradient>
        <linearGradient id="ds-g2" x2="1" y2="1">
          <stop stopColor="#d56b73" />
          <stop offset="1" stopColor="#8d263e" />
        </linearGradient>
        <linearGradient id="ds-g3" x2="1" y2="1">
          <stop stopColor="#f9ebce" />
          <stop offset="1" stopColor="#cbb38a" />
        </linearGradient>
        <linearGradient id="ds-g4" x2="1" y2="1">
          <stop stopColor="#75a38a" />
          <stop offset="1" stopColor="#2e6856" />
        </linearGradient>
        <radialGradient id="ds-glow">
          <stop stopColor="#eac98c" stopOpacity="0.38" />
          <stop offset="1" stopColor="#eac98c" stopOpacity="0" />
        </radialGradient>
        <pattern id="ds-pat" width="26" height="26" patternUnits="userSpaceOnUse">
          <path
            d="M13 5v16M5 13h16M8 8l10 10M8 18 18 8"
            stroke="#fff2cd"
            strokeOpacity="0.27"
            strokeWidth="1.1"
          />
        </pattern>
        <filter id="ds-sh">
          <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#071f18" floodOpacity="0.36" />
        </filter>
      </defs>

      <circle cx="287" cy="250" r="245" fill="url(#ds-glow)" />
      <circle
        cx="287"
        cy="251"
        r="200"
        fill="none"
        stroke="#e6d1a4"
        strokeOpacity="0.23"
        strokeDasharray="2 10"
      />
      <circle cx="287" cy="251" r="180" fill="none" stroke="#e6d1a4" strokeOpacity="0.14" />
      <path d="M90 424Q270 389 505 428" stroke="#e9d8b5" strokeOpacity="0.36" fill="none" />
      <ellipse cx="285" cy="443" rx="202" ry="29" fill="#0a3027" opacity="0.55" />

      {/* Fir branches */}
      <g strokeLinecap="round" fill="none">
        <path
          d="M420 389Q446 275 485 204M448 353 522 307M460 315 426 260M472 274 529 242M137 392Q116 297 75 250M116 337 56 309M102 304 126 256"
          stroke="#80a38b"
          strokeWidth="5"
        />
        <g stroke="#6e9a80" strokeWidth="2.5">
          <path d="m462 310 51-6m-47-11 48-18m-38-2 42-19m-34-1 29-34m-67 130 45-9m-45 0 34-21m-32 6-13-43m-24 13-12-34m-300 85-46-17m41 4-40-35m45 13 9-44m-27 21-40-18m26 0-25-35" />
        </g>
      </g>

      {/* Stacked floating gift boxes */}
      <g filter="url(#ds-sh)" className="ds-float">
        <g transform="translate(118 290) rotate(-8 80 75)">
          <rect x="0" y="14" width="160" height="132" rx="8" fill="url(#ds-g2)" />
          <rect x="0" y="14" width="160" height="132" rx="8" fill="url(#ds-pat)" />
          <rect x="-7" y="0" width="174" height="31" rx="5" fill="#bc4255" />
          <path d="M69 0h23v146H69z" fill="url(#ds-g3)" />
          <path
            d="M80 0C48 4 24-20 38-35 51-48 79-19 80 0Zm0 0c35 4 54-19 40-35C106-47 83-18 80 0Z"
            fill="none"
            stroke="#efd4a1"
            strokeWidth="10"
            strokeLinejoin="round"
          />
          <circle cx="80" cy="1" r="9" fill="#e6bd77" />
        </g>
        <g transform="translate(288 260) rotate(9 78 90)">
          <rect x="0" y="15" width="153" height="157" rx="7" fill="url(#ds-g3)" />
          <path
            d="M0 56h153M0 95h153M0 134h153"
            stroke="#b08b61"
            strokeOpacity="0.23"
            strokeWidth="2"
          />
          <rect x="-7" y="0" width="167" height="29" rx="5" fill="#f2e0b6" />
          <path d="M64 0h25v172H64z" fill="#a52d43" />
          <path
            d="M76 0C48 6 21-12 30-29 41-47 72-18 76 0Zm0 0C111 6 136-14 123-29 111-45 79-15 76 0Z"
            stroke="#a52d43"
            strokeWidth="10"
            fill="none"
            strokeLinejoin="round"
          />
          <circle cx="76" cy="0" r="8" fill="#b63e50" />
        </g>
        <g transform="translate(216 151) rotate(-4 60 60)">
          <rect x="0" y="10" width="128" height="111" rx="6" fill="url(#ds-g4)" />
          <rect x="0" y="10" width="128" height="111" rx="6" fill="url(#ds-pat)" />
          <rect x="-6" y="0" width="140" height="25" rx="5" fill="#79a28b" />
          <path d="M53 0h21v121H53z" fill="url(#ds-g1)" />
          <path
            d="M64 0C43 2 17-11 24-25 34-42 61-16 64 0Zm0 0C89 4 114-12 103-25 92-41 67-16 64 0Z"
            stroke="#e4bc75"
            strokeWidth="8"
            fill="none"
          />
          <circle cx="64" cy="0" r="7" fill="#e5c582" />
        </g>
      </g>

      {/* Twinkling stars */}
      <g fill="#f7dc9f" className="ds-twinkle">
        <path d="m286 57 7 22 22 7-22 7-7 22-7-22-22-7 22-7z" />
        <path d="m107 130 4 12 12 4-12 4-4 12-4-12-12-4 12-4z" />
        <path d="m444 125 4 13 13 4-13 4-4 13-4-13-13-4 13-4z" />
        <path d="m481 369 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
      </g>
      <g fill="#f7dc9f" opacity="0.7">
        <circle cx="165" cy="94" r="3" />
        <circle cx="387" cy="79" r="3" />
        <circle cx="467" cy="181" r="3" />
        <circle cx="72" cy="211" r="3" />
        <circle cx="196" cy="223" r="3" />
        <circle cx="405" cy="204" r="3" />
        <circle cx="94" cy="380" r="3" />
      </g>
      <g stroke="#e5c785" strokeWidth="1" opacity="0.65">
        <path d="M161 44v54M156 91h10M154 96l7 10 7-10M415 28v53M407 81h16M410 81l5 8 5-8" />
      </g>
      <g transform="translate(386 382) rotate(-10)">
        <rect width="114" height="45" rx="8" fill="#f4e8cc" />
        <path d="M9 10h96v25H9z" fill="none" stroke="#c49b54" strokeDasharray="2 3" />
        <text
          x="57"
          y="27"
          fontSize="12"
          fontWeight="700"
          textAnchor="middle"
          fill="#174d3d"
        >
          С любовью!
        </text>
      </g>
    </svg>
  );
}

export function MiniGiftArt({ color, ribbon }: { color: string; ribbon: string }) {
  return (
    <svg className="budget-miniart" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="51" cy="53" r="44" fill={color} opacity="0.09" />
      <g transform="translate(20 30) rotate(-9 30 30)">
        <rect width="62" height="55" y="8" rx="5" fill={color} />
        <rect x="-4" width="70" height="17" rx="4" fill={color} stroke="#ffffff" strokeOpacity="0.3" />
        <path d="M26 0h11v63H26z" fill={ribbon} />
        <path
          d="M31 0C7 3 5-22 18-17 26-14 29-5 31 0Zm0 0c24 3 26-22 13-17-8 3-11 12-13 17Z"
          stroke={ribbon}
          strokeWidth="5"
          fill="none"
        />
      </g>
      <path d="m83 11 3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#c49b54" />
    </svg>
  );
}

export function CharityPetsArt() {
  return (
    <svg viewBox="0 0 430 360" aria-hidden="true">
      <defs>
        <pattern id="ds-pet-dots" width="30" height="30" patternUnits="userSpaceOnUse">
          <circle cx="10" cy="10" r="1.5" fill="#f8e3cf" opacity="0.45" />
        </pattern>
      </defs>
      <circle cx="215" cy="182" r="153" fill="#f6d2b5" opacity="0.22" />
      <circle
        cx="215"
        cy="182"
        r="139"
        stroke="#f6e2c9"
        strokeOpacity="0.55"
        fill="none"
        strokeDasharray="2 8"
      />
      <rect x="32" y="23" width="366" height="310" fill="url(#ds-pet-dots)" />
      <ellipse cx="218" cy="297" rx="145" ry="20" fill="#763847" opacity="0.25" />
      <g className="ds-float">
        {/* Puppy in Pine scarf */}
        <path d="M105 267Q91 235 109 209L129 198 180 201Q204 230 190 269Z" fill="#e8bb90" />
        <path
          d="M111 153Q73 129 84 179Q91 210 116 204M177 150Q217 125 207 174Q202 207 181 204"
          fill="#9a5e47"
        />
        <rect x="105" y="135" width="88" height="92" rx="43" fill="#f3d4ad" />
        <ellipse cx="149" cy="195" rx="24" ry="20" fill="#fff1dc" />
        <circle cx="129" cy="171" r="4" fill="#483f35" />
        <circle cx="169" cy="171" r="4" fill="#483f35" />
        <path d="M141 186q8-5 16 0l-8 8z" fill="#483f35" />
        <path
          d="M149 194q-1 11-11 7m11-7q1 11 11 7"
          fill="none"
          stroke="#483f35"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path d="M111 222q35 13 77 0l-4 17q-36 11-70 0z" fill="#174d3d" />
        <path d="m173 234 12 31-23-9-13 13-6-30z" fill="#174d3d" />
        <rect x="105" y="263" width="40" height="17" rx="8" fill="#f3d4ad" />
        <rect x="155" y="263" width="40" height="17" rx="8" fill="#f3d4ad" />

        {/* Cat in Cranberry scarf */}
        <path d="M236 265Q220 231 239 204L286 203Q313 234 300 267Z" fill="#e9e1d5" />
        <path d="m231 160 1-48 35 25 36-25 8 51" fill="#ede6da" />
        <path d="m239 126 2 22 19-9m37-13-1 23-19-10" fill="#d5a39a" />
        <rect x="227" y="137" width="86" height="85" rx="38" fill="#f5ebdb" />
        <path
          d="M240 169q8-6 16 0m28 0q8-6 16 0"
          fill="none"
          stroke="#50443e"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path d="m264 184 12 0-6 6z" fill="#b37476" />
        <path d="M270 190q0 9-8 6m8-6q0 9 8 6" stroke="#50443e" strokeWidth="1.5" fill="none" />
        <path d="M250 185l-22-4m22 11-22 2m62-9 22-4m-22 11 22 2" stroke="#a89a87" strokeWidth="1.2" />
        <path
          d="M302 259q49 12 43-25-4-15-14-13"
          fill="none"
          stroke="#e9e1d5"
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path d="M235 219q37 11 70 0l-3 16q-34 10-64 0z" fill="#a52d43" />
        <path d="m250 230-13 28 20-8 13 10 4-28z" fill="#a52d43" />
        <rect x="232" y="263" width="37" height="16" rx="8" fill="#f5ebdb" />
        <rect x="275" y="263" width="37" height="16" rx="8" fill="#f5ebdb" />
      </g>
      <path
        d="M215 121c-43-24-25-54-7-43 4 2 6 5 7 8 11-22 40-9 29 11-5 10-18 19-29 24Z"
        fill="#fff1d2"
        className="ds-twinkle"
      />
      <g fill="#f7e4c6">
        <path d="m73 100 5 13 13 5-13 5-5 13-5-13-13-5 13-5z" />
        <path d="m349 89 4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
        <path d="m357 176 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
      </g>
    </svg>
  );
}
