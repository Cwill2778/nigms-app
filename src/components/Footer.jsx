import { Link } from 'react-router-dom';
import { Phone, Mail, MapPin, Star } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import logo from '../assets/logo.png';

function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-[#0A0A0A] border-t border-brand-gold pt-12 pb-28 md:pb-10">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">

        <div className="flex flex-col lg:flex-row justify-between items-center lg:items-start gap-12 lg:gap-8 mb-12">

          {/* Column 1: Logo Seal */}
          <div className="flex justify-center lg:justify-start w-full lg:w-1/4">
            <Link to="/" className="inline-block" aria-label="Nailed It Property Solutions Home">
              <div className="w-24 h-24 rounded-full border-2 border-brand-gold p-1 flex items-center justify-center">
                <img src={logo} alt="Nailed It Seal" className="w-full h-full object-contain" />
              </div>
            </Link>
          </div>

          {/* Column 2: Contact Info */}
          <div className="w-full lg:w-1/4 text-center lg:text-left">
            <h4 className="text-white font-heading font-bold text-lg mb-1">{SITE_CONFIG.ownerName}</h4>
            <p className="text-brand-gold font-body text-[11px] tracking-widest uppercase mb-4 font-semibold">{SITE_CONFIG.ownerTitle}</p>
            <ul className="space-y-2.5 text-[#CBD5E1] font-body text-xs">
              <li className="flex items-center justify-center lg:justify-start gap-2">
                <Phone className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                <a href={SITE_CONFIG.phoneHref} className="hover:text-brand-gold transition-colors font-number">
                  {SITE_CONFIG.phoneDisplay}
                </a>
              </li>
              <li className="flex items-center justify-center lg:justify-start gap-2">
                <Mail className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                <a href={`mailto:${SITE_CONFIG.email}`} className="hover:text-brand-gold transition-colors break-all">
                  {SITE_CONFIG.email}
                </a>
              </li>
              <li className="flex items-center justify-center lg:justify-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                <span>Serving Rome &amp; Floyd County, Georgia</span>
              </li>
            </ul>
          </div>

          {/* Column 3: Quick Links */}
          <div className="w-full lg:w-1/4 text-center lg:text-left flex flex-col items-center lg:items-start">
            <h4 className="text-white font-heading font-bold text-lg mb-4">Quick Links</h4>
            <ul className="space-y-2">
              <li><Link to="/" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Home</Link></li>
              <li><Link to="/services" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Services</Link></li>
              <li><Link to="/maintenance-plans" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Maintenance Plans</Link></li>
              <li><Link to="/landlords" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">For Landlords</Link></li>
              <li><Link to="/name-your-price" className="text-brand-gold hover:text-white font-body text-xs uppercase tracking-wider font-bold transition-colors">Budget Estimator</Link></li>
              <li><Link to="/about" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">About Us</Link></li>
              <li><Link to="/what-we-do" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">What We Do</Link></li>
              <li><Link to="/faq" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">FAQ</Link></li>
              <li><Link to="/reviews" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Reviews</Link></li>
              <li><Link to="/careers" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Careers</Link></li>
              <li><Link to="/contact" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Contact</Link></li>
            </ul>
          </div>

          {/* Column 4: Connect & Social */}
          <div className="w-full lg:w-1/4 text-center lg:text-left flex flex-col items-center lg:items-start">
            <h4 className="text-white font-heading font-bold text-lg mb-4">Connect</h4>
            <div className="flex flex-wrap justify-center lg:justify-start gap-3">
              <a
                href={SITE_CONFIG.socialLinks.facebook}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow Nailed It Property Solutions on Facebook"
                title="Facebook"
                className="w-9 h-9 rounded-full border border-brand-gold flex items-center justify-center text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] transition-colors"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1V11H7.7v3h2.7v8h3.1z" />
                </svg>
              </a>
              <a
                href={SITE_CONFIG.socialLinks.instagram}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow Nailed It Property Solutions on Instagram"
                title="Instagram"
                className="w-9 h-9 rounded-full border border-brand-gold flex items-center justify-center text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] transition-colors"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4h-9zm9.75 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />
                </svg>
              </a>
              <a
                href={SITE_CONFIG.socialLinks.googleMaps}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View Google Maps & Business Profile"
                title="Google Maps & Business Profile"
                className="w-9 h-9 rounded-full border border-brand-gold flex items-center justify-center text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] transition-colors"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z" />
                </svg>
              </a>
              <a
                href={SITE_CONFIG.socialLinks.nextdoor}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View Nextdoor Neighborhood Profile"
                title="Nextdoor"
                className="w-9 h-9 rounded-full border border-brand-gold flex items-center justify-center text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] transition-colors"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M12 2L2 9.5l1.6 2.1L5 10.5V21h14V10.5l1.4 1.1L22 9.5 12 2zm0 2.9l5 3.8V19h-3.5v-5.5h-3V19H7V8.7l5-3.8z" />
                </svg>
              </a>
              <a
                href={SITE_CONFIG.socialLinks.yelp}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View Yelp Reviews"
                title="Yelp"
                className="w-9 h-9 rounded-full border border-brand-gold flex items-center justify-center text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] transition-colors"
              >
                <Star className="w-4 h-4" />
              </a>
            </div>
            <p className="text-xs text-[#CBD5E1] mt-3 leading-relaxed">
              Verified local service provider in Rome &amp; Floyd County, GA.
            </p>
          </div>
        </div>

        <div className="border-t border-white/15 pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 pr-0 sm:pr-24">
          <p className="text-[11px] text-[#CBD5E1] font-body tracking-wider uppercase font-number text-center sm:text-left">
            &copy; {currentYear} {SITE_CONFIG.legalName}. All rights reserved.
          </p>
          <div className="flex items-center gap-4 text-[11px] text-[#CBD5E1] font-body tracking-wider uppercase">
            <Link to="/privacy" className="hover:text-brand-gold transition-colors">Privacy Policy</Link>
            <span aria-hidden="true">&bull;</span>
            <Link to="/terms" className="hover:text-brand-gold transition-colors">Terms of Use</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
