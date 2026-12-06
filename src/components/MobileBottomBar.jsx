import { useLocation } from 'react-router-dom';
import { Phone, Camera } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';

function MobileBottomBar() {
  const { pathname } = useLocation();
  if (pathname === '/dashboard') return null;

  return (
    <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#111111]/95 backdrop-blur-md border-t border-brand-gold/40 px-3 py-2.5 shadow-[0_-8px_25px_rgba(0,0,0,0.8)]">
      <div className="grid grid-cols-2 gap-2.5 max-w-md mx-auto">
        <a
          href={SITE_CONFIG.phoneHref}
          className="gold-gradient text-[#0A0A0A] font-body font-bold text-xs uppercase tracking-wider py-3 px-3 rounded-md flex items-center justify-center gap-1.5 shadow-md font-number"
        >
          <Phone className="w-4 h-4 shrink-0" />
          <span>Call {SITE_CONFIG.phoneDisplay}</span>
        </a>
        <a
          href={SITE_CONFIG.smsHref}
          className="bg-[#1a1a1a] border border-brand-gold/60 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-wider py-3 px-3 rounded-md flex items-center justify-center gap-1.5"
        >
          <Camera className="w-4 h-4 shrink-0" />
          <span>Text Us a Photo</span>
        </a>
      </div>
    </div>
  );
}

export default MobileBottomBar;
