import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Phone, MapPin, LogOut, Menu, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { SITE_CONFIG } from '../config/site';
import logo from '../assets/logo.png';

function Header({ onMenuOpenChange }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [session, setSession] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    closeMenu();
    navigate('/login');
  };

  const toggleMenu = () => {
    const next = !menuOpen;
    setMenuOpen(next);
    onMenuOpenChange?.(next);
  };
  const closeMenu = () => {
    setMenuOpen(false);
    onMenuOpenChange?.(false);
  };

  const navLinks = [
    { name: 'Services', path: '/services' },
    { name: 'Plans', path: '/maintenance-plans' },
    { name: 'For Landlords', path: '/landlords' },
    { name: 'About', path: '/about' },
    { name: 'Contact', path: '/contact' },
  ];

  return (
    <header className="sticky top-0 z-50 shadow-2xl flex flex-col">
      {/* Top Gold Bar */}
      <div className="gold-gradient w-full py-1.5 px-4 text-center text-[#0A0A0A] font-body text-xs font-bold tracking-widest uppercase shadow-md z-20">
        <a
          href={SITE_CONFIG.phoneHref}
          className="inline-flex items-center gap-1.5 hover:underline font-number"
        >
          <Phone className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
          <span>Phone: {SITE_CONFIG.phoneDisplay}</span>
        </a>
        <span className="hidden md:inline mx-4">|</span>
        <span className="hidden md:inline-flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
          <span>Serving {SITE_CONFIG.serviceArea}</span>
        </span>
      </div>

      {/* Main Header */}
      <div className="bg-[#111111]/95 backdrop-blur-md border-b border-white/5 relative z-10">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-14 md:h-20 gap-2">
            {/* Logo */}
            <div className="flex items-center min-w-0">
              <Link to="/" onClick={closeMenu} className="flex-shrink-0 flex items-center gap-2.5 sm:gap-3 group">
                <img src={logo} alt="Nailed It Property Solutions" className="h-10 md:h-14 w-auto group-hover:scale-105 transition-transform" />
                <div className="flex flex-col">
                  <span className="text-white font-heading text-sm sm:text-xl tracking-widest leading-none mb-0.5 sm:mb-1">NAILED IT</span>
                  <span className="text-[#CBD5E1] font-body text-[9px] sm:text-[10px] tracking-[0.18em] sm:tracking-[0.2em] uppercase leading-none">Property Solutions</span>
                </div>
              </Link>
            </div>

            {/* Desktop Nav (5 core links) */}
            <nav className="hidden lg:flex space-x-8 xl:space-x-10">
              {navLinks.map((link) => (
                <Link
                  key={link.name}
                  to={link.path}
                  className="text-white hover:text-brand-gold font-body font-bold tracking-widest transition-colors uppercase text-xs whitespace-nowrap"
                >
                  {link.name}
                </Link>
              ))}
            </nav>

            {/* Desktop Utility + Unified Primary CTA */}
            <div className="hidden lg:flex items-center gap-4 ml-6 xl:ml-8 pl-6 xl:pl-8 border-l border-white/15">
              {session ? (
                <>
                  <Link
                    to="/dashboard"
                    className="text-[#CBD5E1] hover:text-brand-gold font-body font-semibold tracking-wider uppercase text-xs transition-colors"
                  >
                    Client Portal
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="bg-[#1a1a1a] hover:bg-[#252525] border border-white/10 text-[#CBD5E1] hover:text-red-400 font-heading font-bold uppercase tracking-wider px-3 py-2 rounded-sm transition-colors text-xs cursor-pointer flex items-center gap-1.5"
                    title="Sign Out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  className="text-[#CBD5E1] hover:text-brand-gold font-body font-semibold tracking-wider uppercase text-xs transition-colors"
                >
                  Login
                </Link>
              )}

              <a
                href="tel:7062378184"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 hover:border-brand-gold/50 text-xs font-number font-semibold text-white transition-colors whitespace-nowrap"
                title="Call or Text 24/7"
              >
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <span className="text-emerald-400 font-bold uppercase tracking-wider text-[10px]">24/7</span>
                <span>(706) 237-8184</span>
              </a>

              <Link
                to="/contact#estimate-form"
                className="gold-gradient text-[#0A0A0A] px-5 py-2.5 font-body font-bold tracking-widest text-xs rounded-sm hover:opacity-90 transition-opacity shadow-lg whitespace-nowrap"
              >
                REQUEST ESTIMATE
              </Link>
            </div>

            {/* Mobile Portal/Sign In Pill + Menu Button */}
            <div className="flex items-center gap-2 lg:hidden shrink-0">
              <Link
                to={session ? '/dashboard' : '/login'}
                onClick={closeMenu}
                className="min-h-[38px] inline-flex items-center px-3 py-1.5 rounded-full bg-brand-gold/15 border border-brand-gold/40 text-brand-gold hover:bg-brand-gold/25 font-body font-bold uppercase tracking-wider text-[11px] whitespace-nowrap transition-colors"
              >
                {session ? 'Portal' : 'Sign In'}
              </Link>
              <button
                onClick={toggleMenu}
                type="button"
                aria-expanded={menuOpen}
                aria-label={menuOpen ? 'Close main menu' : 'Open main menu'}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-md text-brand-gold hover:text-white hover:bg-white/10 focus:outline-none"
              >
                {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Menu */}
        <div className={`${menuOpen ? 'block' : 'hidden'} lg:hidden bg-[#111111] border-b border-white/10 max-h-[calc(100dvh-5.5rem)] overflow-y-auto`}>
          <div className="px-4 pt-3 pb-6 space-y-1.5">
            <Link
              to="/maintenance-plans"
              onClick={closeMenu}
              className="min-h-[48px] flex items-center justify-between px-4 py-3 rounded-xl bg-[#0A0A0A]/60 border border-white/5 text-sm font-body font-bold tracking-widest text-white hover:text-brand-gold transition-colors uppercase"
            >
              <span>Maintenance Plans</span>
              <span className="text-[10px] text-brand-gold font-number">From $49/mo</span>
            </Link>
            <Link
              to="/name-your-price"
              onClick={closeMenu}
              className="min-h-[48px] flex items-center justify-between px-4 py-3 rounded-xl bg-[#0A0A0A]/60 border border-white/5 text-sm font-body font-bold tracking-widest text-white hover:text-brand-gold transition-colors uppercase"
            >
              <span>Name Your Price</span>
              <span className="text-[10px] text-[#CBD5E1]">Budget Estimator</span>
            </Link>
            <Link
              to="/services"
              onClick={closeMenu}
              className="min-h-[48px] flex items-center px-4 py-3 rounded-xl bg-[#0A0A0A]/60 border border-white/5 text-sm font-body font-bold tracking-widest text-white hover:text-brand-gold transition-colors uppercase"
            >
              Services
            </Link>
            <Link
              to="/landlords"
              onClick={closeMenu}
              className="min-h-[48px] flex items-center px-4 py-3 rounded-xl bg-[#0A0A0A]/60 border border-white/5 text-sm font-body font-bold tracking-widest text-white hover:text-brand-gold transition-colors uppercase"
            >
              For Landlords
            </Link>
            <Link
              to="/about"
              onClick={closeMenu}
              className="min-h-[48px] flex items-center px-4 py-3 rounded-xl bg-[#0A0A0A]/60 border border-white/5 text-sm font-body font-bold tracking-widest text-white hover:text-brand-gold transition-colors uppercase"
            >
              About
            </Link>
            <Link
              to="/contact"
              onClick={closeMenu}
              className="min-h-[48px] flex items-center px-4 py-3 rounded-xl bg-[#0A0A0A]/60 border border-white/5 text-sm font-body font-bold tracking-widest text-white hover:text-brand-gold transition-colors uppercase"
            >
              Contact
            </Link>
            <Link
              to={session ? '/dashboard' : '/login'}
              onClick={closeMenu}
              className="min-h-[48px] flex items-center px-4 py-3 rounded-xl bg-brand-gold/10 border border-brand-gold/30 text-sm font-body font-bold tracking-widest text-brand-gold hover:text-white transition-colors uppercase"
            >
              {session ? 'Client Portal' : 'Sign In / Create Account'}
            </Link>

            <div className="pt-3 space-y-2.5 border-t border-white/10 mt-3">
              <a
                href={SITE_CONFIG.phoneHref}
                onClick={closeMenu}
                className="min-h-[48px] w-full bg-[#1a1a1a] border border-brand-gold/50 text-brand-gold font-body font-bold tracking-widest text-sm rounded-lg flex items-center justify-center gap-2 font-number"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>Call {SITE_CONFIG.phoneDisplay}</span>
              </a>
              <Link
                to="/contact#estimate-form"
                onClick={closeMenu}
                className="min-h-[48px] flex items-center justify-center gold-gradient text-[#0A0A0A] w-full px-6 py-3 font-body font-bold tracking-widest text-sm rounded-lg shadow-lg"
              >
                REQUEST ESTIMATE
              </Link>
              {session && (
                <button
                  onClick={handleLogout}
                  className="min-h-[48px] w-full bg-[#1a1a1a] hover:bg-[#252525] border border-white/10 text-[#CBD5E1] hover:text-red-400 font-heading font-bold uppercase tracking-wider px-6 py-2.5 rounded-lg transition-colors text-xs cursor-pointer flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

export default Header;
