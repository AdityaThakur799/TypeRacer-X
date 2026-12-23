import React from 'react';
import { APP_NAME } from '../../config/brand';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

/**
 * Original TypeRacer X racing mark: twin slanted speed chevrons forming an energetic "X"
 * paired with an italic forward-leaning display wordmark.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 'md', showTagline = false }) => {
  const iconDim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-12 h-12' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-4xl lg:text-5xl' : 'text-lg';
  const parts = APP_NAME.split(' ');
  const mainPart = parts.length > 1 ? parts.slice(0, -1).join(' ') : APP_NAME;
  const accentPart = parts.length > 1 ? parts[parts.length - 1] : '';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconDim} rounded-xl bg-[#070b14] border border-sky-400/40 shadow-[0_0_20px_rgba(56,189,248,0.22)] flex items-center justify-center shrink-0`}
      >
        <svg viewBox="0 0 36 36" className="w-[78%] h-[78%]" aria-hidden="true">
          <defs>
            <linearGradient id="trx-cyan" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
            <linearGradient id="trx-amber" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
          </defs>
          {/* Left forward speed stroke */}
          <polygon points="4,7 12,7 22,29 14,29" fill="url(#trx-cyan)" />
          {/* Right crossing speed stroke */}
          <polygon points="24,7 32,7 16,29 8,29" fill="url(#trx-amber)" />
          {/* Tiny center slipstream highlight */}
          <polygon points="15,15 21,15 19,21 13,21" fill="#ffffff" opacity="0.88" />
        </svg>
      </div>

      <div className="leading-none">
        <div className={`font-display font-bold italic tracking-tight text-white ${textSize}`}>
          {mainPart}
          {accentPart && (
            <span className="ml-1 bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-400 bg-clip-text text-transparent">
              {accentPart}
            </span>
          )}
        </div>
        {showTagline && (
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-slate-400 mt-0.5">
            3D Racing
          </div>
        )}
      </div>
    </div>
  );
};
