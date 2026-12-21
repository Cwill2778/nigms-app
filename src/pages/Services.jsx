import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Home as HomeIcon, Snowflake, Siren, ArrowRight, Calculator, Camera } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';

const SERVICE_FAQS = [
  {
    question: 'How do annual banked labor hours work?',
    answer:
      'Advanced ($129/mo) includes 5 Annual Banked Labor Hours and Premier ($199/mo) includes 8 Annual Banked Labor Hours to use throughout your annual plan year. If you want additional flexible hours without a subscription, our pre-purchased Discounted Labor Blocks remain valid for a full 12 months from purchase.',
  },
  {
    question: 'Are materials and replacement parts included?',
    answer:
      'Plans and labor blocks cover our skilled labor and preventative diagnostics. Any required parts, fixtures, or specialty materials are quoted at-cost for your approval before we purchase or install them.',
  },
  {
    question: 'What are the cancellation terms?',
    answer:
      'All monthly maintenance plans are month-to-month with no long-term lock-in. You can cancel anytime with a simple 30-day notice.',
  },
  {
    question: 'How does the $100 Onsite Evaluation work?',
    answer:
      'When photos are not enough to diagnose a complex issue, Charles comes onsite in Rome or Floyd County to inspect and scope the work. If you approve the repair within 30 days, 100% of that $100 fee is credited toward your project.',
  },
  {
    question: 'Are emergency or after-hours calls extra?',
    answer:
      'Standard business hours are Monday–Friday 7:00 a.m.–7:00 p.m. and weekends 12:00 p.m.–5:00 p.m. After-hours emergency dispatches carry a flat $150 after-hours dispatch fee ($75 for Advanced subscribers; 100% waived for Premier subscribers).',
  },
];

function Services() {
  useScrollToTop();
  usePageMeta(
    'Property Maintenance & Repair Services | Nailed It Property Solutions',
    'Comprehensive property solutions in Rome, GA. We offer residential repairs, appliance diagnostics, and 24/7 emergency maintenance.'
  );
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      <section className="max-w-6xl mx-auto px-4 py-10 md:py-16 text-center">
        <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-4 md:mb-6">
          Our Services
        </h1>
        <div className="h-1 w-24 bg-brand-gold mx-auto mb-6 md:mb-10"></div>
        <p className="text-sm sm:text-base text-brand-gold font-heading font-bold uppercase tracking-wider mb-3">
          Too Small for a General Contractor. Too Important to Cut Corners.
        </p>
        <p className="text-base sm:text-xl text-[#CBD5E1] leading-relaxed max-w-3xl mx-auto mb-10 md:mb-16">
          Whether you need a quick fix, a major repair, or proactive maintenance, we&apos;ve got you covered. Select a service category below to learn more about how we can help protect your investment.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
          {/* Residential Repairs */}
          <Link to="/services/residential-repairs" className="bg-[#111111] border border-white/10 p-6 sm:p-8 rounded-xl shadow-xl hover:border-brand-gold/60 transition-colors group text-left flex flex-col">
            <div className="w-14 h-14 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6">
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
          <Link to="/services/appliance-repair" className="bg-[#111111] border border-white/10 p-8 rounded-xl shadow-xl hover:border-brand-gold/60 transition-colors group text-left flex flex-col">
            <div className="w-14 h-14 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6">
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
          <Link to="/services/emergency-maintenance" className="bg-[#111111] border border-white/10 border-b-4 border-b-brand-gold p-8 rounded-xl shadow-xl hover:border-brand-gold/60 transition-colors group text-left flex flex-col">
            <div className="w-14 h-14 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6">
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

        {/* Ongoing Maintenance + Optional Quote Paths */}
        <div className="mt-20 bg-[#111111] border-2 border-brand-gold p-8 md:p-10 rounded-xl shadow-[0_0_30px_rgba(197,160,89,0.15)] flex flex-col md:flex-row items-center justify-between text-left gap-8">
          <div>
            <h2 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-3">Looking for Ongoing Maintenance?</h2>
            <p className="text-lg text-[#CBD5E1]">Stop chasing repairs. Explore our flat-rate monthly subscriptions and discounted labor blocks starting at <span className="font-number font-bold text-brand-gold">$49/mo</span>.</p>
            <div className="mt-4 flex flex-wrap gap-4 text-sm">
              <Link to="/contact" className="text-brand-gold hover:underline inline-flex items-center gap-1.5 font-semibold">
                <Camera className="w-4 h-4" />
                Request Free Photo Estimate
              </Link>
              <Link to="/name-your-price" className="text-[#CBD5E1] hover:text-brand-gold hover:underline inline-flex items-center gap-1.5 font-semibold">
                <Calculator className="w-4 h-4 text-brand-gold" />
                Have a fixed budget? Try our Budget Estimator
              </Link>
            </div>
          </div>
          <Link
            to="/maintenance-plans#plans"
            className="min-h-[44px] gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-8 py-4 rounded-md transition-all text-base sm:text-lg shadow-lg flex-shrink-0 text-center w-full md:w-auto inline-flex items-center justify-center"
          >
            Explore Plans
          </Link>
        </div>

        {/* Objection-Busting FAQ */}
        <div className="mt-20 max-w-4xl mx-auto text-left">
          <h2 className="text-3xl text-white font-heading font-bold uppercase tracking-wider text-center mb-8">
            Service &amp; Billing FAQ
          </h2>
          <div className="space-y-4">
            {SERVICE_FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.question} className="border border-white/10 rounded-lg bg-[#111111]/70 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full px-6 py-4 flex justify-between items-center text-left hover:bg-[#111111] focus:outline-none focus:ring-2 focus:ring-brand-gold cursor-pointer"
                  >
                    <span className="text-white font-bold font-heading uppercase tracking-wide">{item.question}</span>
                    <span className="text-brand-gold text-2xl font-number">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-4 pt-2 text-[#CBD5E1] leading-relaxed border-t border-white/10 bg-[#0A0A0A]/40">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

export default Services;
