import { Link } from 'react-router-dom';
import { Phone, Mail, MapPin, Star } from 'lucide-react';
import logo from '../assets/logo.png';

function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-[#0A0A0A] border-t border-brand-gold pt-12 pb-24 md:pb-10">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">

        <div className="flex flex-col lg:flex-row justify-between items-center lg:items-start gap-12 lg:gap-8 mb-12">

          {/* Column 1: Logo Seal */}
          <div className="flex justify-center lg:justify-start w-full lg:w-1/4">
            <Link to="/" className="inline-block">
              <div className="w-24 h-24 rounded-full border-2 border-brand-gold p-1 flex items-center justify-center">
                <img src={logo} alt="Nailed It Seal" className="w-full h-full object-contain" />
              </div>
            </Link>
          </div>

          {/* Column 2: Contact Info */}
          <div className="w-full lg:w-1/4 text-center lg:text-left">
            <h4 className="text-white font-heading font-bold text-lg mb-1">Charles Willis</h4>
            <p className="text-brand-gold font-body text-[11px] tracking-widest uppercase mb-4 font-semibold">Owner &amp; Field Operations</p>
            <ul className="space-y-2.5 text-[#CBD5E1] font-body text-xs">
              <li className="flex items-center justify-center lg:justify-start gap-2">
                <Phone className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                <a href="tel:+17062378184" className="hover:text-brand-gold transition-colors font-number">
                  (706) 237-8184
                </a>
              </li>
              <li className="flex items-center justify-center lg:justify-start gap-2">
                <Mail className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                <a href="mailto:info@naileditpropertysolutions.com" className="hover:text-brand-gold transition-colors break-all">
                  info@naileditpropertysolutions.com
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
              <li><Link to="/name-your-price" className="text-brand-gold hover:text-white font-body text-xs uppercase tracking-wider font-bold transition-colors">Name Your Price</Link></li>
              <li><Link to="/services" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Services</Link></li>
              <li><Link to="/maintenance-plans" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Maintenance Plans</Link></li>
              <li><Link to="/about" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">About Us</Link></li>
              <li><Link to="/what-we-do" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">What We Do</Link></li>
              <li><Link to="/faq" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">FAQ</Link></li>
              <li><Link to="/reviews" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Reviews</Link></li>
              <li><Link to="/careers" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Careers</Link></li>
              <li><Link to="/contact" className="text-[#CBD5E1] hover:text-brand-gold font-body text-xs uppercase tracking-wider transition-colors">Contact</Link></li>
            </ul>
          </div>

          {/* Column 4: Verified Profiles */}
          <div className="w-full lg:w-1/4 text-center lg:text-left flex flex-col items-center lg:items-start">
            <h4 className="text-white font-heading font-bold text-lg mb-4">Connect</h4>
            <div className="flex gap-3">
              <a
                href="https://maps.app.goo.gl/J6uxtzZ1p4EFmLnJ8"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Google Business Profile"
                title="Google Business Profile"
                className="w-9 h-9 rounded-full border border-brand-gold flex items-center justify-center text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] transition-colors"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z" />
                </svg>
              </a>
              <a
                href="https://nextdoor.com/page/nailed-it-property-solutions-rome-ga/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Nextdoor Profile"
                title="Nextdoor Profile"
                className="w-9 h-9 rounded-full border border-brand-gold flex items-center justify-center text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] transition-colors"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M12 2L2 9.5l1.6 2.1L5 10.5V21h14V10.5l1.4 1.1L22 9.5 12 2zm0 2.9l5 3.8V19h-3.5v-5.5h-3V19H7V8.7l5-3.8z" />
                </svg>
              </a>
              <a
                href="https://www.yelp.com/biz/nailed-it-property-solutions-rome"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Yelp Profile"
                title="Yelp Profile"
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
            &copy; {currentYear} Nailed It Property Solutions LLC. All rights reserved.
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
