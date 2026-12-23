import React, { useEffect, useRef, useState } from 'react';
import { getCookieConsent } from './CookieConsent';

interface AdSlotProps {
  slotId?: string;
  placement: 'home' | 'results';
}

declare global {
  interface Window {
    adsbygoogle?: any[];
  }
}

let scriptInjected = false;

function ensureAdSenseScript(clientId: string): void {
  if (scriptInjected || typeof document === 'undefined') return;
  if (document.querySelector('script[data-adsense="true"]')) {
    scriptInjected = true;
    return;
  }
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.dataset.adsense = 'true';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
  document.head.appendChild(script);
  scriptInjected = true;
}

/**
 * Policy-safe reusable Google AdSense unit:
 * - Reads publisher client ID and slot ID from VITE_ environment variables
 * - Renders nothing if client ID or slot ID is empty
 * - Loads AdSense script only after explicit cookie consent
 * - Reserves fixed responsive space to avoid layout shift (CLS)
 * - Never auto-refreshes, never clicks ads, never prompts users to click
 */
export const AdSlot: React.FC<AdSlotProps> = ({ slotId, placement }) => {
  const clientId = (import.meta.env.VITE_ADSENSE_CLIENT_ID || '').trim();
  const resolvedSlot = (slotId || '').trim();
  const pushedRef = useRef(false);
  const [consent, setConsent] = useState(() => getCookieConsent());

  useEffect(() => {
    const onChange = () => setConsent(getCookieConsent());
    window.addEventListener('typeverse-consent-change', onChange);
    return () => window.removeEventListener('typeverse-consent-change', onChange);
  }, []);

  useEffect(() => {
    if (!clientId || !resolvedSlot || consent !== 'accepted' || pushedRef.current) return;
    ensureAdSenseScript(clientId);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
      pushedRef.current = true;
    } catch {
      // Ad blockers or offline dev environments fail silently
    }
  }, [clientId, resolvedSlot, consent]);

  // If publisher ID or slot ID is empty, render nothing at all
  if (!clientId || !resolvedSlot || consent !== 'accepted') {
    return null;
  }

  return (
    <aside
      aria-label="Advertisement"
      className={`w-full rounded-2xl bg-slate-950/60 border border-slate-800/80 p-3 flex flex-col items-center justify-center overflow-hidden ${
        placement === 'results' ? 'mt-5' : 'mt-6'
      }`}
    >
      <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500 mb-1.5 select-none">
        Advertisement
      </div>
      <div className="w-full min-h-[90px] sm:min-h-[100px] flex items-center justify-center">
        <ins
          className="adsbygoogle"
          style={{ display: 'block', width: '100%', minHeight: '90px' }}
          data-ad-client={clientId}
          data-ad-slot={resolvedSlot}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
};
