import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, ShieldCheck, Award } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import TestimonialCarousel from '../components/TestimonialCarousel';
import VaultShowcase from '../components/VaultShowcase';
import deckStain from '../assets/deckStainBeforeAndAfter.webp';

function FAQAccordion({ question, answer }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-white/10 rounded-lg bg-[#111111]/70 overflow-hidden mb-4 transition-all">
      <button
        onClick={() => setOpen(!open)}
        className="w-full px-6 py-4 flex justify-between items-center text-left hover:bg-[#111111] focus:outline-none focus:ring-2 focus:ring-brand-gold cursor-pointer"
      >
        <span className="text-white font-bold font-heading uppercase tracking-wide">{question}</span>
        <span className="text-brand-gold text-2xl font-number">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="px-6 pb-4 pt-2 text-[#CBD5E1] leading-relaxed border-t border-white/10 bg-[#0A0A0A]/40">
          {answer}
        </div>
      )}
    </div>
  );
}

const LABOR_BLOCKS = [
  {
    id: 'labor_5',
    name: '5-Hour Punch-List Block',
    price: '$350',
    standardPrice: '$400',
    rateComparison: '$70/hr vs. $80/hr standard · Save $50',
    desc: 'Best for seasonal tune-ups, fixture swaps, and knocking out a weekend honey-do list in one scheduled visit.',
    perks: ['Valid for 12 months', 'Priority scheduling', 'Verified service log entry'],
  },
  {
    id: 'labor_10',
    name: '10-Hour Property Block',
    price: '$700',
    standardPrice: '$800',
    rateComparison: '$70/hr vs. $80/hr standard · Save $100',
    desc: 'Ideal for active homeowners and small landlords handling multiple rooms, doors, drywall, or exterior upkeep.',
    perks: ['Valid for 12 months', 'Split across multiple visits', 'Full photo audit & dossier'],
  },
  {
    id: 'labor_20',
    name: '20-Hour Portfolio Block',
    price: '$1,400',
    standardPrice: '$1,600',
    rateComparison: '$70/hr vs. $80/hr standard · Save $200',
    desc: 'Built for multi-property investors and rental owners needing reliable flat-rate turnover and repair labor.',
    perks: ['Valid for 12 months', 'Usable across all your properties', '24/7 priority dispatch access'],
  },
];

function MaintenancePlans() {
  useScrollToTop();
  usePageMeta(
    'Maintenance Plans & Labor Blocks | Rome, GA | Nailed It Property Solutions',
    'Explore flat-rate home maintenance subscriptions starting at $49/mo and discounted pre-purchased labor blocks in Rome & Floyd County, GA.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-32">
      <section
        className="relative w-full px-4 py-14 md:py-28 text-center bg-cover bg-center bg-no-repeat mb-10 md:mb-16 border-b-2 border-brand-gold shadow-[0_4px_20px_rgba(197,160,89,0.2)]"
        style={{ backgroundImage: `url(${deckStain})` }}
      >
        <div className="absolute inset-0 bg-[#0A0A0A]/75"></div>
        <div className="relative z-10 max-w-4xl mx-auto">
          <h1 className="text-3xl sm:text-4xl md:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-4 md:mb-6 drop-shadow-lg">
            Stop Chasing Repairs. Start Protecting Your Property.
          </h1>
          <div className="h-1 w-24 bg-brand-gold mx-auto mb-5 md:mb-8"></div>
          <p className="text-base sm:text-xl text-[#e2e8f0] leading-relaxed max-w-4xl mx-auto drop-shadow-md">
            Routine maintenance is the secret to avoiding massive repair bills, but it&rsquo;s the first thing that falls off a busy homeowner&apos;s to-do list. Our localized subscription tiers put your property care on autopilot.
          </p>
        </div>
      </section>

      <section id="plans" className="max-w-7xl mx-auto px-4 scroll-mt-24">

        <h2 className="text-2xl sm:text-3xl text-white font-heading font-bold uppercase tracking-wider mb-3 text-center">Choose Your Level of Care</h2>
        <p className="text-center text-[#CBD5E1] text-sm mb-8 md:mb-12">All subscriptions are month-to-month with transparent pricing and verified service logs.</p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 mb-16 md:mb-24 items-stretch">
          {/* Core */}
          <div className="bg-[#111111] border border-white/15 p-6 sm:p-8 rounded-xl shadow-lg flex flex-col h-full hover:border-brand-gold/60 transition-colors">
            <div className="flex-1">
              <div className="flex justify-between items-start gap-2 mb-3">
                <h3 className="text-xl sm:text-2xl text-white font-heading font-bold uppercase tracking-wider">Core Tier</h3>
                <span className="text-2xl sm:text-3xl font-bold text-brand-gold font-number shrink-0">$49<span className="text-sm text-[#CBD5E1] font-normal">/mo</span></span>
              </div>
              <p className="text-xs sm:text-sm text-white font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">Bi-Annual Safety &amp; Baseline Audit (2 Visits/Yr)</p>
              <p className="text-[#CBD5E1] mb-5 leading-relaxed text-sm">Two scheduled visits per year focusing on baseline risk mitigation and catching minor issues before they become expensive repairs.</p>
              <ul className="space-y-2.5 text-sm text-[#e2e8f0] mb-6">
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Plumbing &amp; under-sink leak check</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Smoke &amp; CO detector testing</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>HVAC filter &amp; exterior envelope check</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Verified digital property log</span></li>
              </ul>
            </div>
            <div className="mt-auto pt-4 text-center">
              <Link to="/checkout?tier=core" data-track="Plan: Select Core Tier ($49)" className="min-h-[44px] w-full border border-brand-gold text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-6 py-3 rounded-lg transition-colors inline-flex items-center justify-center text-sm">
                Select Core Tier
              </Link>
            </div>
          </div>

          {/* Advanced */}
          <div className="bg-[#111111] border-2 border-brand-gold p-6 sm:p-8 rounded-xl shadow-[0_10px_30px_rgba(197,160,89,0.18)] flex flex-col h-full relative mt-3 md:mt-0">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-brand-gold text-[#0A0A0A] font-bold uppercase tracking-wider px-5 py-1.5 rounded-full text-xs shadow-md whitespace-nowrap">Most Popular</div>
            <div className="flex-1 mt-2">
              <div className="flex justify-between items-start gap-2 mb-2">
                <h3 className="text-xl sm:text-2xl text-white font-heading font-bold uppercase tracking-wider">Advanced Tier</h3>
                <span className="text-2xl sm:text-3xl font-bold text-brand-gold font-number shrink-0">$129<span className="text-sm text-[#CBD5E1] font-normal">/mo</span></span>
              </div>
              <div className="mb-3">
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-emerald-300 bg-emerald-950/50 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-number">
                  5 Annual Banked Labor Hrs
                </span>
              </div>
              <p className="text-xs sm:text-sm text-white font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">Quarterly Seasonal Care (4 Visits/Yr)</p>
              <p className="text-[#CBD5E1] mb-5 leading-relaxed text-sm">Four seasonal visits per year with <span className="font-number font-bold text-white">5</span> included annual labor hours for proactive upkeep and minor repairs.</p>
              <ul className="space-y-2.5 text-sm text-[#e2e8f0] mb-6">
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Everything in Core Tier</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Seasonal gutter clearing &amp; weatherization</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Spring water heater flush &amp; wood-rot check</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Priority emergency dispatch access</span></li>
              </ul>
            </div>
            <div className="mt-auto pt-4 text-center">
              <Link to="/checkout?tier=advanced" data-track="Plan: Select Advanced Tier ($129)" className="min-h-[44px] w-full gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-6 py-3 rounded-lg transition-opacity inline-flex items-center justify-center text-sm shadow-lg">
                Select Advanced Tier
              </Link>
            </div>
          </div>

          {/* Premier */}
          <div className="bg-[#111111] border border-white/15 p-6 sm:p-8 rounded-xl shadow-lg flex flex-col h-full hover:border-brand-gold/60 transition-colors">
            <div className="flex-1">
              <div className="flex justify-between items-start gap-2 mb-2">
                <h3 className="text-xl sm:text-2xl text-white font-heading font-bold uppercase tracking-wider">Premier Tier</h3>
                <span className="text-2xl sm:text-3xl font-bold text-brand-gold font-number shrink-0">$199<span className="text-sm text-[#CBD5E1] font-normal">/mo</span></span>
              </div>
              <div className="mb-3">
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-emerald-300 bg-emerald-950/50 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-number">
                  8 Annual Banked Labor Hrs
                </span>
              </div>
              <p className="text-xs sm:text-sm text-white font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-4">Monthly White-Glove Care (12 Visits/Yr)</p>
              <p className="text-[#CBD5E1] mb-5 leading-relaxed text-sm">The ultimate hands-off experience. A dedicated pro on-site every month with <span className="font-number font-bold text-white">8</span> included annual labor hours plus <span className="font-number font-bold text-brand-gold">25% off</span> extra repairs.</p>
              <ul className="space-y-2.5 text-sm text-[#e2e8f0] mb-6">
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Everything in Advanced Tier</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Monthly hardware, caulk &amp; grout tune-ups</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>Appliance efficiency &amp; dryer vent clearing</span></li>
                <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" /><span>25% discount on additional quoted repairs</span></li>
              </ul>
            </div>
            <div className="mt-auto pt-4 text-center">
              <Link to="/checkout?tier=premier" data-track="Plan: Select Premier Tier ($199)" className="min-h-[44px] w-full border border-brand-gold text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-6 py-3 rounded-lg transition-colors inline-flex items-center justify-center text-sm">
                Select Premier Tier
              </Link>
            </div>
          </div>
        </div>

        {/* Discounted Labor Blocks Section */}
        <div id="labor-blocks" className="mb-16 md:mb-24 scroll-mt-24">
          <div className="text-center mb-8 md:mb-12">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand-gold bg-brand-gold/10 px-4 py-1.5 rounded-full border border-brand-gold/30 mb-4">
              <Clock className="w-3.5 h-3.5" />
              <span>Pre-Purchased Repair Bundles</span>
            </span>
            <h2 className="text-2xl sm:text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider mb-3">
              Discounted Labor Blocks
            </h2>
            <p className="text-[#CBD5E1] max-w-2xl mx-auto text-sm font-number">
              Standard non-subscriber hourly labor rate is <strong className="text-white">$80/hr</strong>. Prefer pay-as-you-go flexibility over a monthly plan? Lock in <strong className="text-brand-gold">$70/hr</strong> ($10/hr off) by pre-purchasing a labor block for punch lists, turnovers, and seasonal repairs.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {LABOR_BLOCKS.map((block) => (
              <div key={block.name} className="bg-[#111111] border border-white/15 hover:border-brand-gold/60 transition-colors rounded-xl p-6 sm:p-8 flex flex-col">
                <div className="flex justify-between items-baseline mb-2">
                  <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider">{block.name}</h3>
                </div>
                <div className="mb-4 pb-4 border-b border-white/10">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-3xl font-bold text-brand-gold font-number">{block.price}</span>
                    <span className="text-sm text-[#94A3B8] line-through font-number">{block.standardPrice}</span>
                  </div>
                  <p className="text-xs text-emerald-300 font-semibold font-number mt-1">{block.rateComparison}</p>
                </div>
                <p className="text-sm text-[#CBD5E1] mb-5 leading-relaxed">{block.desc}</p>
                <ul className="space-y-2 text-sm text-[#e2e8f0] mb-6 flex-1">
                  {block.perks.map((perk) => (
                    <li key={perk} className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={`/checkout?tier=${block.id}`}
                  data-track={`Labor Pack: ${block.name}`}
                  className="min-h-[44px] w-full text-center border border-brand-gold text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-5 py-3 rounded-lg transition-colors text-xs inline-flex items-center justify-center"
                >
                  Purchase {block.name.split(' ')[0]} Block
                </Link>
              </div>
            ))}
          </div>
        </div>

        {/* See Inside The Vault */}
        <div className="mb-24">
          <VaultShowcase />
        </div>

        {/* Social Proof */}
        <div className="bg-[#111111] border-y border-white/10 py-16 -mx-4 px-4 mb-24">
          <div className="max-w-4xl mx-auto">
            <h2 className="text-2xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider mb-6 text-center">
              Don&apos;t Just Take Our Word For It
            </h2>
            <div className="h-1 w-16 bg-brand-gold mx-auto mb-10"></div>
            <TestimonialCarousel />
          </div>
        </div>

        {/* FAQs */}
        <div className="max-w-3xl mx-auto mb-16">
          <h2 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-8 text-center">
            Frequently Asked Questions
          </h2>
          <FAQAccordion
            question="What happens if I need an emergency repair?"
            answer="If you are an Advanced or Premier subscriber, you receive priority emergency dispatch. The repair labor will be deducted from your included labor hours. If the repair exceeds your included hours, you'll be billed at our flat-rate with a 25% discount (Premier tier only)."
          />
          <FAQAccordion
            question="Do unused labor hours roll over?"
            answer="Included annual subscription labor hours (5 hrs/yr on Advanced, 8 hrs/yr on Premier) reset on your annual plan cycle, whereas pre-purchased Discounted Labor Blocks remain valid for a full 12 months from purchase."
          />
          <FAQAccordion
            question="Are materials included in the monthly fee?"
            answer="No, the subscription fee covers our time, expertise, and all preventative labor. Any required parts, materials, or replacement fixtures will be quoted at-cost before installation."
          />
          <FAQAccordion
            question="Can I cancel my subscription at any time?"
            answer="Yes, our subscriptions are month-to-month. We don't believe in locking our neighbors into long-term contracts. If you aren't seeing the value, you can cancel anytime with a 30-day notice."
          />
        </div>

        <div className="text-center">
          <Link to="/checkout?tier=advanced" className="gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-12 py-5 rounded-md transition-all text-xl shadow-lg hover:-translate-y-0.5 inline-block">
            Sign Up for a Maintenance Plan
          </Link>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-[#CBD5E1]">
            <span className="inline-flex items-center gap-1.5">
              <Award className="w-4 h-4 text-brand-gold" />
              {SITE_CONFIG.workmanshipGuarantee}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-brand-gold" />
              Insured · COI Ready
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-brand-gold" />
              Cancel Anytime · 30-Day Notice
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default MaintenancePlans;
