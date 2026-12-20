// Ilustrações vetoriais originais: capela com torre e o Pico do Jaraguá com suas antenas.

export function HeroIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 140" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label="Ilustração do Pico do Jaraguá e de uma capela">
      <defs>
        <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#e6f6f5" />
          <stop offset="1" stopColor="#ffffff" />
        </linearGradient>
        <linearGradient id="mount" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#45aaa9" />
          <stop offset="1" stopColor="#0f6b6b" />
        </linearGradient>
      </defs>
      <rect width="360" height="140" fill="url(#sky)" />
      <circle cx="300" cy="30" r="14" fill="#fde68a" opacity="0.8" />
      {/* Pico do Jaraguá */}
      <path d="M0 120 L60 92 L95 70 L118 46 L128 38 L140 48 L160 62 L200 84 L250 100 L300 108 L360 112 L360 140 L0 140 Z" fill="url(#mount)" opacity="0.95" />
      <path d="M118 46 L128 38 L140 48 L132 50 Z" fill="#0c4747" opacity="0.6" />
      {/* antenas */}
      <g stroke="#1e2a5a" strokeWidth="1.6" strokeLinecap="round">
        <line x1="124" y1="40" x2="124" y2="14" />
        <line x1="120" y1="22" x2="128" y2="22" />
        <line x1="121" y1="30" x2="127" y2="30" />
        <line x1="134" y1="42" x2="134" y2="24" />
        <line x1="131" y1="30" x2="137" y2="30" />
      </g>
      <circle cx="124" cy="13" r="2" fill="#ef4444" />
      {/* colinas */}
      <path d="M0 126 Q90 104 180 122 T360 118 L360 140 L0 140 Z" fill="#aee0de" />
      {/* capela */}
      <g transform="translate(232 70)">
        <rect x="0" y="28" width="62" height="38" rx="2" fill="#ffffff" stroke="#1e2a5a" strokeWidth="1.5" />
        <path d="M-4 30 L31 10 L66 30 Z" fill="#1e2a5a" />
        <rect x="22" y="-14" width="18" height="34" fill="#ffffff" stroke="#1e2a5a" strokeWidth="1.5" />
        <path d="M22 -14 L31 -40 L40 -14 Z" fill="#0f6b6b" stroke="#1e2a5a" strokeWidth="1.5" strokeLinejoin="round" />
        <rect x="27" y="-6" width="8" height="10" rx="4" fill="#d5f0ef" stroke="#1e2a5a" strokeWidth="1" />
        <rect x="25" y="44" width="12" height="22" rx="6" fill="#0f6b6b" />
        <rect x="7" y="38" width="9" height="12" rx="2" fill="#d5f0ef" stroke="#1e2a5a" strokeWidth="1" />
        <rect x="46" y="38" width="9" height="12" rx="2" fill="#d5f0ef" stroke="#1e2a5a" strokeWidth="1" />
      </g>
      {/* árvores */}
      <g fill="#0d5a5a">
        <circle cx="216" cy="124" r="9" />
        <circle cx="306" cy="126" r="8" />
        <circle cx="320" cy="122" r="10" />
      </g>
      <rect x="0" y="134" width="360" height="6" fill="#0f6b6b" opacity="0.15" />
    </svg>
  );
}

export function ChapelIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2 L9 8 H15 Z" />
      <path d="M9 8 V12 H15 V8" />
      <path d="M3 13 L12 9.5 L21 13" />
      <path d="M5 12.5 V21 H19 V12.5" />
      <path d="M10.5 21 V17.5 a1.5 1.5 0 0 1 3 0 V21" />
    </svg>
  );
}

export function EmptyIllustration({ className = "w-40" }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 90" className={className} aria-hidden="true">
      <path d="M0 80 L40 60 L60 40 L70 34 L80 42 L110 62 L160 74 L160 90 L0 90 Z" fill="#d5f0ef" />
      <g transform="translate(96 46)">
        <rect x="0" y="14" width="34" height="22" fill="#fff" stroke="#7ccac8" strokeWidth="1.5" />
        <path d="M-2 16 L17 5 L36 16 Z" fill="#7ccac8" />
        <path d="M13 5 L17 -10 L21 5 Z" fill="#45aaa9" />
      </g>
    </svg>
  );
}
