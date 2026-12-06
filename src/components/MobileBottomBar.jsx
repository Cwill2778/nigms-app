import { Link, useLocation } from 'react-router-dom';
import { Phone, ShieldCheck, Calculator } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';

function MobileBottomBar({ hidden = false }) {
  const { pathname } = useLocation();
  if (
    hidden ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/claim')
  ) {
    return null;
  }

  const isPlansPage = pathname === '/maintenance-plans';

  return (
    <div
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#111111]/95 backdrop-blur-md border-t border-brand-gold/40 px-3 pt-2 shadow-[0_-8px_25px_rgba(0,0,0,0.8)] print:hidden"
      style={{ paddingBottom: 'calc(8px + env(safe-area-inset-bottom))' }}
    >
      <div className="grid grid-cols-2 gap-2.5 max-w-md mx-auto">
        <a
          href={SITE_CONFIG.phoneHref}
          className="min-h-[44px] gold-gradient text-[#0A0A0A] font-body font-bold text-xs uppercase tracking-wider py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 shadow-md font-number no-underline"
        >
          <Phone className="w-4 h-4 shrink-0" />
          <span>Call Now</span>
        </a>
        {isPlansPage ? (
          <Link
            to="/name-your-price"
            className="min-h-[44px] bg-[#1a1a1a] border border-brand-gold/60 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-wider py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 no-underline"
          >
            <Calculator className="w-4 h-4 shrink-0" />
            <span>Budget Estimator</span>
          </Link>
        ) : (
          <Link
            to="/maintenance-plans"
            className="min-h-[44px] bg-[#1a1a1a] border border-brand-gold/60 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-wider py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 no-underline"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>View Plans</span>
          </Link>
        )}
      </div>
    </div>
  );
}

export default MobileBottomBar;
