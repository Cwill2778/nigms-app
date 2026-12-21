import { useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';

const COOKIE_DISMISSED_KEY = 'nips_cookie_notice_dismissed';

function CookieNotice() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(COOKIE_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  function handleDismiss() {
    try {
      localStorage.setItem(COOKIE_DISMISSED_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    setDismissed(true);
  }

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="relative z-20 w-full bg-[#0A0A0A] px-4 py-3 2xl:fixed 2xl:bottom-4 2xl:left-4 2xl:w-[270px] 2xl:bg-transparent 2xl:p-0 print:hidden"
    >
      <div className="max-w-md 2xl:max-w-none bg-[#111111]/95 backdrop-blur-md border border-white/15 rounded-xl px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-3">
        <p className="text-[11px] sm:text-xs text-[#CBD5E1] m-0 leading-snug">
          We use essential cookies and storage for authentication, Stripe payments, and site functionality.{' '}
          <Link to="/privacy" className="text-brand-gold hover:underline font-semibold whitespace-nowrap">
            Privacy Policy
          </Link>
        </p>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss cookie notice"
          className="shrink-0 min-h-[34px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer inline-flex items-center gap-1"
        >
          <span>Got it</span>
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export default CookieNotice;
