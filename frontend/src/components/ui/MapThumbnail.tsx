import React from 'react';

interface MapThumbnailProps {
  mapId: string;
  className?: string;
}

/**
 * Crisp illustrated SVG "map face" card for each of the 7 3D circuits.
 * Lets players recognize and pick tracks visually at 60 FPS without spawning 7 WebGL canvases.
 */
export const MapThumbnail: React.FC<MapThumbnailProps> = ({ mapId, className = 'w-full h-24' }) => {
  switch (mapId) {
    case 'neon-cyber-city':
      return (
        <svg viewBox="0 0 240 120" className={className} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sky-cyber" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#040714" />
              <stop offset="65%" stopColor="#0e1e47" />
              <stop offset="100%" stopColor="#261447" />
            </linearGradient>
          </defs>
          <rect width="240" height="120" fill="url(#sky-cyber)" />
          <rect x="14" y="24" width="26" height="54" fill="#0b132b" stroke="#00e5ff" strokeWidth="1" />
          <rect x="46" y="14" width="22" height="64" fill="#0d1734" stroke="#ff2e93" strokeWidth="1" />
          <rect x="172" y="18" width="28" height="60" fill="#0d1734" stroke="#00e5ff" strokeWidth="1" />
          <rect x="204" y="30" width="24" height="48" fill="#0b132b" stroke="#ff2e93" strokeWidth="1" />
          <polygon points="0,120 88,70 152,70 240,120" fill="#0f172a" />
          <line x1="0" y1="120" x2="88" y2="70" stroke="#00e5ff" strokeWidth="2.5" />
          <line x1="240" y1="120" x2="152" y2="70" stroke="#ff2e93" strokeWidth="2.5" />
          <line x1="120" y1="70" x2="120" y2="120" stroke="#00e5ff" strokeWidth="1.5" strokeDasharray="6 6" />
          <path d="M72 72 Q120 40 168 72" fill="none" stroke="#00e5ff" strokeWidth="2" opacity="0.8" />
        </svg>
      );

    case 'mountain-highway':
      return (
        <svg viewBox="0 0 240 120" className={className} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sky-mtn" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e6091" />
              <stop offset="70%" stopColor="#76b4e8" />
              <stop offset="100%" stopColor="#dbeafe" />
            </linearGradient>
          </defs>
          <rect width="240" height="120" fill="url(#sky-mtn)" />
          <polygon points="0,84 52,22 108,84" fill="#475569" />
          <polygon points="52,22 36,42 68,42" fill="#f8fafc" />
          <polygon points="122,84 176,18 240,84" fill="#334155" />
          <polygon points="176,18 158,41 196,41" fill="#f8fafc" />
          <rect x="0" y="76" width="240" height="44" fill="#2d4f38" />
          <polygon points="18,120 96,76 144,76 222,120" fill="#334155" />
          <line x1="120" y1="76" x2="120" y2="120" stroke="#f8fafc" strokeWidth="2" strokeDasharray="6 6" />
        </svg>
      );

    case 'desert-racing':
      return (
        <svg viewBox="0 0 240 120" className={className} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sky-des" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#58355e" />
              <stop offset="60%" stopColor="#d97745" />
              <stop offset="100%" stopColor="#fde68a" />
            </linearGradient>
          </defs>
          <rect width="240" height="120" fill="url(#sky-des)" />
          <circle cx="120" cy="64" r="24" fill="#fef08a" opacity="0.92" />
          <path d="M0 80 Q60 58 120 76 T240 72 L240 120 L0 120 Z" fill="#c26a30" />
          <path d="M0 92 Q70 72 140 88 T240 84 L240 120 L0 120 Z" fill="#9a4b1f" />
          <polygon points="24,120 100,76 140,76 216,120" fill="#292524" />
          <line x1="120" y1="76" x2="120" y2="120" stroke="#fbbf24" strokeWidth="2" strokeDasharray="6 6" />
        </svg>
      );

    case 'forest-road':
      return (
        <svg viewBox="0 0 240 120" className={className} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sky-for" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e4635" />
              <stop offset="65%" stopColor="#4c8266" />
              <stop offset="100%" stopColor="#bbf7d0" />
            </linearGradient>
          </defs>
          <rect width="240" height="120" fill="url(#sky-for)" />
          <polygon points="10,92 34,26 58,92" fill="#14532d" />
          <polygon points="44,90 66,34 88,90" fill="#166534" />
          <polygon points="154,90 176,32 198,90" fill="#166534" />
          <polygon points="184,92 208,24 232,92" fill="#14532d" />
          <rect x="0" y="78" width="240" height="42" fill="#1a3b27" />
          <polygon points="22,120 98,78 142,78 218,120" fill="#272c2a" />
          <line x1="120" y1="78" x2="120" y2="120" stroke="#bbf7d0" strokeWidth="2" strokeDasharray="6 6" />
        </svg>
      );

    case 'tokyo-night':
      return (
        <svg viewBox="0 0 240 120" className={className} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sky-tok" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#060718" />
              <stop offset="70%" stopColor="#1b143b" />
              <stop offset="100%" stopColor="#3b123d" />
            </linearGradient>
          </defs>
          <rect width="240" height="120" fill="url(#sky-tok)" />
          <rect x="10" y="16" width="32" height="62" fill="#0d1024" />
          <rect x="34" y="24" width="6" height="40" fill="#f43f5e" />
          <rect x="52" y="30" width="26" height="48" fill="#111632" />
          <rect x="58" y="38" width="6" height="24" fill="#facc15" />
          <rect x="166" y="22" width="28" height="56" fill="#111632" />
          <rect x="170" y="30" width="6" height="32" fill="#38bdf8" />
          <rect x="200" y="14" width="30" height="64" fill="#0d1024" />
          <rect x="206" y="22" width="6" height="36" fill="#f43f5e" />
          <polygon points="8,120 92,72 148,72 232,120" fill="#111827" />
          <line x1="8" y1="120" x2="92" y2="72" stroke="#38bdf8" strokeWidth="2.5" />
          <line x1="232" y1="120" x2="148" y2="72" stroke="#f43f5e" strokeWidth="2.5" />
        </svg>
      );

    case 'space-station':
      return (
        <svg viewBox="0 0 240 120" className={className} preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="120" fill="#030712" />
          <circle cx="30" cy="24" r="1.5" fill="#e0f2fe" />
          <circle cx="72" cy="18" r="1.2" fill="#ffffff" />
          <circle cx="110" cy="34" r="1.4" fill="#bae6fd" />
          <circle cx="204" cy="22" r="1.5" fill="#e0f2fe" />
          <circle cx="164" cy="48" r="24" fill="#4f46e5" />
          <ellipse cx="164" cy="48" rx="38" ry="8" fill="none" stroke="#67e8f9" strokeWidth="2.5" opacity="0.7" transform="rotate(-18 164 48)" />
          <polygon points="0,120 88,76 152,76 240,120" fill="#0f172a" />
          <line x1="0" y1="120" x2="88" y2="76" stroke="#22d3ee" strokeWidth="2.5" />
          <line x1="240" y1="120" x2="152" y2="76" stroke="#818cf8" strokeWidth="2.5" />
          <line x1="120" y1="76" x2="120" y2="120" stroke="#22d3ee" strokeWidth="1.5" strokeDasharray="5 5" />
        </svg>
      );

    case 'racing-circuit':
    default:
      return (
        <svg viewBox="0 0 240 120" className={className} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sky-gp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="70%" stopColor="#1e3a5f" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>
          <rect width="240" height="120" fill="url(#sky-gp)" />
          <rect x="0" y="54" width="70" height="26" fill="#1e293b" />
          <rect x="170" y="54" width="70" height="26" fill="#1e293b" />
          <rect x="0" y="76" width="240" height="44" fill="#1d3b27" />
          <polygon points="10,120 90,74 150,74 230,120" fill="#1e2430" />
          <line x1="10" y1="120" x2="90" y2="74" stroke="#ef4444" strokeWidth="3.5" strokeDasharray="8 8" />
          <line x1="230" y1="120" x2="150" y2="74" stroke="#f8fafc" strokeWidth="3.5" strokeDasharray="8 8" />
          <rect x="86" y="48" width="68" height="8" fill="#f8fafc" />
          <rect x="86" y="48" width="17" height="8" fill="#0f172a" />
          <rect x="120" y="48" width="17" height="8" fill="#0f172a" />
        </svg>
      );
  }
};
