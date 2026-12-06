import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Phone, MapPin, LogOut, Menu, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { SITE_CONFIG } from '../config/site';
import logo from '../assets/logo.png';

function Header() {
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

  const toggleMenu = () => setMenuOpen(!menuOpen);
  const closeMenu = () => setMenuOpen(false);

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
      <div className="bg-[#111111] border-b border-white/5 relative z-10">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-20">
            {/* Logo */}
            <div className="flex items-center">
              <Link to="/" onClick={closeMenu} className="flex-shrink-0 flex items-center gap-3 group">
                <img src={logo} alt="Nailed It Property Solutions" className="h-14 w-auto group-hover:scale-105 transition-transform" />
                <div className="hidden sm:flex flex-col">
                  <span className="text-white font-heading text-xl tracking-widest leading-none mb-1">NAILED IT</span>
                  <span className="text-[#CBD5E1] font-body text-[10px] tracking-[0.2em] uppercase leading-none">Property Solutions</span>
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
            <div className="hidden lg:flex items-center gap-4">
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

              <Link
                to="/contact#estimate-form"
                className="gold-gradient text-[#0A0A0A] px-5 py-2.5 font-body font-bold tracking-widest text-xs rounded-sm hover:opacity-90 transition-opacity shadow-lg whitespace-nowrap"
              >
                REQUEST ESTIMATE
              </Link>
            </div>

            {/* Mobile menu button */}
            <div className="flex items-center lg:hidden">
              <button
                onClick={toggleMenu}
                type="button"
                aria-expanded={menuOpen}
                aria-label={menuOpen ? 'Close main menu' : 'Open main menu'}
                className="inline-flex items-center justify-center p-2 rounded-md text-brand-gold hover:text-white hover:bg-white/10 focus:outline-none"
              >
                {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Menu */}
        <div className={`${menuOpen ? 'block' : 'hidden'} lg:hidden bg-[#111111] border-b border-white/10`}>
          <div className="px-4 pt-2 pb-6 space-y-2 text-center">
            {navLinks.map((link) => (
              <Link
                key={link.name}
                to={link.path}
                onClick={closeMenu}
                className="block px-3 py-3 rounded-md text-sm font-body font-bold tracking-widest text-white hover:text-brand-gold transition-colors uppercase"
              >
                {link.name}
              </Link>
            ))}
            <Link
              to={session ? '/dashboard' : '/login'}
              onClick={closeMenu}
              className="block px-3 py-2.5 rounded-md text-xs font-body font-semibold tracking-widest text-[#CBD5E1] hover:text-brand-gold transition-colors uppercase"
            >
              {session ? 'Customer Portal' : 'Client Login'}
            </Link>
            <div className="pt-3 px-4 space-y-2">
              <Link
                to="/contact#estimate-form"
                onClick={closeMenu}
                className="block gold-gradient text-[#0A0A0A] w-full px-6 py-3 font-body font-bold tracking-widest text-sm rounded-sm shadow-lg"
              >
                REQUEST ESTIMATE
              </Link>
              {session && (
                <button
                  onClick={handleLogout}
                  className="w-full bg-[#1a1a1a] hover:bg-[#252525] border border-white/10 text-[#CBD5E1] hover:text-red-400 font-heading font-bold uppercase tracking-wider px-6 py-2.5 rounded-sm transition-colors text-xs cursor-pointer flex items-center justify-center gap-2"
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
