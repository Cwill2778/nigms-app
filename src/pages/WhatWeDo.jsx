import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import usePageMeta from '../hooks/usePageMeta';

function WhatWeDo() {
  usePageMeta(
    'What We Do | Nailed It Property Solutions',
    'Learn about our preventative maintenance subscriptions, discounted labor blocks, verified service logs, and specialized home repair services in Rome, GA.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] text-white min-h-[60vh] py-16 px-4">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-4xl md:text-5xl text-brand-gold font-heading font-bold uppercase tracking-wide mb-6 text-center">What We Do</h1>
        <p className="text-center text-[#CBD5E1] font-body mb-16 max-w-3xl mx-auto text-lg">
          Nailed It Property Solutions provides a practical mix of preventative maintenance, repair, and emergency response services designed to help property owners protect the condition and value of their homes and investments.
        </p>

        <div className="space-y-10">

          <div className="bg-[#111111] border border-white/10 hover:border-brand-gold/40 transition-colors rounded-lg p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-brand-gold/5 rounded-full blur-3xl pointer-events-none"></div>
            <h2 className="text-2xl text-brand-gold font-heading font-bold mb-4 uppercase tracking-widest">Preventative Maintenance Subscriptions</h2>
            <p className="text-[#CBD5E1] font-body leading-relaxed mb-6">
              Recurring maintenance plans for homeowners and property investors that include scheduled inspections, small repairs, seasonal tasks, and priority service. These plans are designed to reduce breakdowns, catch issues early, and keep properties in better long-term condition.
            </p>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-[#e2e8f0] mb-6">
              <li>&bull; Predictable recurring care starting at $49/mo</li>
              <li>&bull; Prevents costly emergencies</li>
              <li>&bull; Priority scheduling</li>
              <li>&bull; Builds verified property history</li>
            </ul>
            <Link
              to="/maintenance-plans"
              className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-widest transition-colors"
            >
              <span>View Maintenance Plans</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="bg-[#111111] border border-white/10 hover:border-brand-gold/40 transition-colors rounded-lg p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute bottom-0 left-0 w-64 h-64 bg-brand-gold/5 rounded-full blur-3xl pointer-events-none"></div>
            <h2 className="text-2xl text-brand-gold font-heading font-bold mb-4 uppercase tracking-widest">Discounted Labor Blocks</h2>
            <p className="text-[#CBD5E1] font-body leading-relaxed mb-6">
              Pre-purchased labor hours that customers can use for small repairs, punch lists, and ongoing maintenance at a discounted rate, helping owners budget more predictably.
            </p>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-[#e2e8f0] mb-6">
              <li>&bull; Pre-purchased 5-hr, 10-hr &amp; 20-hr bundles</li>
              <li>&bull; Ideal for punch lists &amp; seasonal upkeep</li>
              <li>&bull; Locked-in discounted hourly rates</li>
              <li>&bull; Priority scheduling for block holders</li>
            </ul>
            <Link
              to="/maintenance-plans#labor-blocks"
              className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-widest transition-colors"
            >
              <span>Explore Labor Block Pricing</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="bg-[#111111] border border-white/10 hover:border-brand-gold/40 transition-colors rounded-lg p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 w-64 h-64 bg-brand-gold/5 rounded-full blur-3xl pointer-events-none"></div>
            <h2 className="text-2xl text-brand-gold font-heading font-bold mb-4 uppercase tracking-widest">Verified Upkeep Records &amp; Reporting</h2>
            <p className="text-[#CBD5E1] font-body leading-relaxed mb-6">
              Detailed service logs, maintenance histories, and condition documentation created from every completed job. These records help property owners demonstrate upkeep to buyers, tenants, lenders, insurers, and real estate professionals.
            </p>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-[#e2e8f0] mb-6">
              <li>&bull; Condition reporting for sales &amp; refinancing</li>
              <li>&bull; Support for insurance claims</li>
              <li>&bull; Investor due diligence packages</li>
              <li>&bull; Complete photo &amp; barcode audit documentation</li>
            </ul>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-widest transition-colors"
            >
              <span>Access Customer Portal</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="bg-[#111111] border border-white/10 hover:border-brand-gold/40 transition-colors rounded-lg p-8 shadow-2xl relative overflow-hidden">
            <h2 className="text-2xl text-brand-gold font-heading font-bold mb-4 uppercase tracking-widest">Additional &amp; Specialized Services</h2>
            <p className="text-[#CBD5E1] font-body leading-relaxed mb-6">
              We offer a wide range of secondary services that support homeowners and landlords by making it easier to maintain and protect properties over time.
            </p>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-[#e2e8f0] mb-6">
              <li>&bull; Seasonal Maintenance Tune-Ups</li>
              <li>&bull; Move-In / Move-Out Inspections</li>
              <li>&bull; Tenant-Friendly Repair Dispatch Support</li>
              <li>&bull; Leak Detection &amp; Water Damage Prevention</li>
              <li>&bull; Fixture Replacements &amp; Upgrades</li>
              <li>&bull; Smart Home Device Installation</li>
            </ul>
            <Link
              to="/services"
              className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-widest transition-colors"
            >
              <span>Browse All Repair Services</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

        </div>
      </div>
    </div>
  );
}

export default WhatWeDo;
