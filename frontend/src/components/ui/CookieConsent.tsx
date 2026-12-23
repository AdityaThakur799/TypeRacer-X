import React from 'react';
import { Cookie } from 'lucide-react';

export const CONSENT_STORAGE_KEY = 'typeverse_cookie_consent_v1';

export type ConsentChoice = 'accepted' | 'essential_only' | null;

export function getCookieConsent(): ConsentChoice {
  if (typeof window === 'undefined') return null;
  try {
    const val = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === 'accepted' || val === 'essential_only') return val;
    return null;
  } catch {
    return null;
  }
}

export function setCookieConsent(choice: 'accepted' | 'essential_only'): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, choice);
  } catch {}
  window.dispatchEvent(new CustomEvent('typeverse-consent-change', { detail: choice }));
}

interface CookieConsentBannerProps {
  visible: boolean;
  onChoose: (choice: 'accepted' | 'essential_only') => void;
  onOpenPrivacy: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  visible,
  onChoose,
  onOpenPrivacy,
}) => {
  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie preferences"
      className="fixed inset-x-0 bottom-0 z-50 p-3 md:p-4 pointer-events-none"
    >
      <div className="pointer-events-auto max-w-4xl mx-auto bg-[#070b14] border border-slate-700 rounded-2xl p-4 md:p-5 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Cookie className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 leading-relaxed">
            <strong className="text-white">Cookies & Local Storage:</strong> We use essential storage for login sessions, audio settings, and guest weak-key stats. With your permission, Google AdSense may use cookies to serve relevant ads. See our{' '}
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="text-sky-400 hover:text-sky-300 underline"
            >
              Privacy Policy
            </button>
            .
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChoose('essential_only')}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition"
          >
            Essential only
          </button>
          <button
            type="button"
            onClick={() => onChoose('accepted')}
            className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition"
          >
            Accept ads & cookies
          </button>
        </div>
      </div>
    </div>
  );
};
