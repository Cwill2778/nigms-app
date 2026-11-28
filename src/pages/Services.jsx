import { Link } from 'react-router-dom';
import { Home as HomeIcon, Snowflake, Siren, ArrowRight } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';

function Services() {
  useScrollToTop();
  usePageMeta(
    'Property Maintenance & Repair Services | Nailed It Property Solutions',
    'Comprehensive property solutions in Rome, GA. We offer residential repairs, appliance diagnostics, and 24/7 emergency maintenance.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      <section className="max-w-6xl mx-auto px-4 py-16 text-center">
        <h1 className="text-4xl md:text-5xl lg:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">
          Our Services
        </h1>
        <div className="h-1 w-24 bg-brand-gold mx-auto mb-10"></div>
        <p className="text-xl text-[#CBD5E1] leading-relaxed max-w-3xl mx-auto mb-16">
          Whether you need a quick fix, a major repair, or proactive maintenance, we&apos;ve got you covered. Select a service category below to learn more about how we can help protect your investment.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Residential Repairs */}
          <Link to="/services/residential-repairs" className="bg-[#111111] border border-white/10 p-8 rounded-xl shadow-xl hover:border-brand-gold/60 transition-all hover:-translate-y-1 group text-left flex flex-col">
            <div className="w-14 h-14 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6 group-hover:scale-110 transition-transform">
              <HomeIcon className="w-7 h-7" />
            </div>
            <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider mb-4 group-hover:text-brand-gold transition-colors">Residential Repairs</h2>
            <p className="text-[#CBD5E1] leading-relaxed text-base mb-6 flex-grow">From drywall and fixtures to decks and doors. If it&apos;s part of your home, we can fix it, upgrade it, or replace it.</p>
            <span className="text-brand-gold font-bold uppercase tracking-wider text-sm inline-flex items-center gap-1.5 mt-auto">
              <span>View Details</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </Link>

          {/* Appliance Repairs */}
          <Link to="/services/appliance-repair" className="bg-[#111111] border border-white/10 p-8 rounded-xl shadow-xl hover:border-brand-gold/60 transition-all hover:-translate-y-1 group text-left flex flex-col">
            <div className="w-14 h-14 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6 group-hover:scale-110 transition-transform">
              <Snowflake className="w-7 h-7" />
            </div>
            <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider mb-4 group-hover:text-brand-gold transition-colors">Appliance Repairs</h2>
            <p className="text-[#CBD5E1] leading-relaxed text-base mb-6 flex-grow">Ovens, refrigerators, washers, and dryers. We diagnose and repair the essential appliances that keep your household running.</p>
            <span className="text-brand-gold font-bold uppercase tracking-wider text-sm inline-flex items-center gap-1.5 mt-auto">
              <span>View Details</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </Link>

          {/* Emergency Services */}
          <Link to="/services/emergency-maintenance" className="bg-[#111111] border border-white/10 border-b-4 border-b-brand-gold p-8 rounded-xl shadow-xl hover:border-brand-gold/60 transition-all hover:-translate-y-1 group text-left flex flex-col">
            <div className="w-14 h-14 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6 group-hover:scale-110 transition-transform">
              <Siren className="w-7 h-7" />
            </div>
            <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider mb-4 group-hover:text-brand-gold transition-colors">Emergency Services</h2>
            <p className="text-[#CBD5E1] leading-relaxed text-base mb-6 flex-grow">Property issues don&apos;t stick to business hours. When things go wrong unexpectedly, we provide fast, dependable emergency fixes.</p>
            <span className="text-brand-gold font-bold uppercase tracking-wider text-sm inline-flex items-center gap-1.5 mt-auto">
              <span>View Details</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </Link>
        </div>

        <div className="mt-20 bg-[#111111] border-2 border-brand-gold p-10 rounded-xl shadow-[0_0_30px_rgba(197,160,89,0.15)] flex flex-col md:flex-row items-center justify-between text-left gap-8">
          <div>
            <h2 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-3">Looking for Ongoing Maintenance?</h2>
            <p className="text-lg text-[#CBD5E1]">Stop chasing repairs. Explore our flat-rate monthly subscriptions and discounted labor blocks starting at <span className="font-number font-bold text-brand-gold">$49/mo</span>.</p>
          </div>
          <Link
            to="/maintenance-plans#plans"
            className="gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-8 py-4 rounded-md transition-all text-lg shadow-lg flex-shrink-0 text-center w-full md:w-auto"
          >
            Explore Plans
          </Link>
        </div>
      </section>
    </div>
  );
}

export default Services;
