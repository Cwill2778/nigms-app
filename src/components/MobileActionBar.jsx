import { Link, useLocation } from 'react-router-dom';
import { Phone, Camera, Siren } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';

const TEXT_PHOTO_SMS_HREF =
  'sms:+17062378184?&body=Hi%20Charles%2C%20I%20need%20a%20repair%20quote%3A%20';

function MobileActionBar({ hidden = false }) {
  const { pathname } = useLocation();

  if (
    hidden ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/claim') ||
    pathname.startsWith('/set-password') ||
    pathname === '/login' ||
    pathname === '/signup'
  ) {
    return null;
  }

  return (
    <nav
      aria-label="Quick mobile contact actions"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0A0A0A]/95 backdrop-blur-md border-t border-[#D4AF37]/45 px-2.5 pt-2 shadow-[0_-8px_28px_rgba(0,0,0,0.85)] print:hidden"
      style={{ paddingBottom: 'calc(8px + env(safe-area-inset-bottom))' }}
    >
      <div className="grid grid-cols-3 gap-2 max-w-md mx-auto">
        <a
          href={SITE_CONFIG.phoneHref}
          data-track="Mobile Action Bar: Call"
          className="min-h-[46px] bg-[#D4AF37] hover:opacity-95 text-[#0A0A0A] font-heading font-bold text-[11px] uppercase tracking-wider px-2 py-2 rounded-lg flex flex-col items-center justify-center gap-0.5 shadow-md no-underline text-center leading-tight"
        >
          <Phone className="w-4 h-4 shrink-0" />
          <span>Call</span>
        </a>

        <a
          href={TEXT_PHOTO_SMS_HREF}
          data-track="Mobile Action Bar: Text Photo"
          className="min-h-[46px] bg-[#141414] hover:bg-[#1c1c1c] border border-[#D4AF37]/50 text-white font-heading font-bold text-[11px] uppercase tracking-wider px-2 py-2 rounded-lg flex flex-col items-center justify-center gap-0.5 no-underline text-center leading-tight"
        >
          <Camera className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span>Text Photo</span>
        </a>

        <Link
          to="/services/emergency-maintenance"
          data-track="Mobile Action Bar: 24/7 Emergency"
          className="min-h-[46px] bg-red-950/75 hover:bg-red-900/80 border border-red-500/60 text-red-100 font-heading font-bold text-[11px] uppercase tracking-wider px-2 py-2 rounded-lg flex flex-col items-center justify-center gap-0.5 no-underline text-center leading-tight"
        >
          <Siren className="w-4 h-4 text-red-300 shrink-0" />
          <span>24/7 Emergency</span>
        </Link>
      </div>
    </nav>
  );
}

export default MobileActionBar;
