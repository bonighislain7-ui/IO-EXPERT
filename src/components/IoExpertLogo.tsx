interface IoExpertLogoProps {
  className?: string;
}

/** Emblème officiel IO EXPERT : boussole cardinale et toque de réussite scolaire */
export function IoExpertLogo({className = 'h-6 w-6'}: IoExpertLogoProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="22" fill="none" stroke="#FFFFFF" strokeWidth="2.8" />
      <circle cx="32" cy="32" r="17.5" fill="#0B1F3A" stroke="#F59E0B" strokeOpacity="0.75" strokeWidth="1" />
      <polygon points="32,6 35.5,13 28.5,13" fill="#F59E0B" />
      <polygon points="32,58 35.5,51 28.5,51" fill="#93C5FD" />
      <polygon points="6,32 13,28.5 13,35.5" fill="#93C5FD" />
      <polygon points="58,32 51,28.5 51,35.5" fill="#93C5FD" />
      <polygon points="32,20 46,27 32,34 18,27" fill="#FFFFFF" />
      <path d="M23.5 30 L23.5 37 C23.5 40 27.3 42 32 42 C36.7 42 40.5 40 40.5 37 L40.5 30 L32 34.4 Z" fill="#2563EB" />
      <line x1="44" y1="28" x2="44" y2="38" stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="44" cy="39" r="1.8" fill="#F59E0B" />
    </svg>
  );
}
