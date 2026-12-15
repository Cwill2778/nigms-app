import { Link } from 'react-router-dom';
import { CheckCircle2, ShieldCheck, Clock, FileCheck2, Building2, Wrench, ArrowRight } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import { SITE_CONFIG } from '../config/site';
import aptKitchen from '../assets/clocktowerKitchenAptAfter.jpg';

const TURNOVER_ITEMS = [
  'Drywall patching, texture match & touch-up painting',
  'Door alignment, deadbolt & lock re-keying / replacement',
  'Light fixtures, ceiling fans, GFCI & outlet cover swaps',
  'Faucet, supply line, toilet & under-sink leak repairs',
  'Appliance testing, hookups & dryer vent cleanouts',
  'Trash-outs, debris haul-away & curb-appeal punch lists',
];

const LABOR_PACKAGES = [
  { id: 'labor_5', name: '5-Hour Turnover Block', price: '$350', note: 'Great for single-unit punch lists' },
  { id: 'labor_10', name: '10-Hour Portfolio Block', price: '$700', note: 'Ideal for 2–5 rental doors' },
  { id: 'labor_20', name: '20-Hour Investor Block', price: '$1,400', note: 'Multi-unit turnovers & priority dispatch' },
];

function LandlordSolutions() {
  useScrollToTop();
  usePageMeta(
    'Landlord & Property Manager Maintenance Rome, GA | Nailed It Property Solutions',
    'Flat-rate rental turnovers, tenant repair dispatch, COI documentation, and multi-property maintenance plans for Rome & Floyd County landlords.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      <section
        className="relative w-full px-4 py-24 md:py-32 text-center bg-cover bg-center bg-no-repeat mb-16 border-b-2 border-brand-gold shadow-[0_4px_20px_rgba(197,160,89,0.2)]"
        style={{ backgroundImage: `url(${aptKitchen})` }}
      >
        <div className="absolute inset-0 bg-[#0A0A0A]/75"></div>
        <div className="relative z-10 max-w-4xl mx-auto">
          <span className="inline-block text-xs font-bold uppercase tracking-widest text-brand-gold bg-brand-gold/15 border border-brand-gold/40 px-4 py-1.5 rounded-full mb-5">
            For Landlords, Investors &amp; Property Managers
          </span>
          <h1 className="text-4xl md:text-5xl lg:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6 drop-shadow-lg">
            Portfolio Management Without the Headache
          </h1>
          <div className="h-1 w-24 bg-brand-gold mx-auto mb-6"></div>
          <p className="text-lg md:text-xl text-[#e2e8f0] max-w-2xl mx-auto">
            Repairs You Don&apos;t Have to Babysit&mdash;and Proof You Can Keep. Flat-rate rental make-ready turnovers, direct tenant repair dispatch, and audit-grade condition logs across Rome &amp; Floyd County.
          </p>
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-4 space-y-16">

        {/* Core Pitch & Make-Ready Turnovers */}
        <div className="bg-[#111111] border border-white/10 p-8 md:p-12 rounded-xl shadow-2xl text-left">
          <p className="text-xl text-[#CBD5E1] leading-relaxed mb-6">
            Being a landlord is demanding enough without playing general contractor every time a tenant calls or moves out. Our dedicated landlord program takes day-to-day maintenance and turnovers completely off your plate.
          </p>
          <p className="text-lg text-[#e2e8f0] leading-relaxed mb-10 border-l-4 border-brand-gold pl-6 italic">
            Instead of fielding midnight calls and chasing unreliable subcontractors, you get one local point of contact, predictable pricing, and photo-verified records for every unit.
          </p>

          <h2 className="text-2xl md:text-3xl text-white font-heading font-bold uppercase tracking-wider mb-6 border-b border-white/10 pb-4 flex items-center gap-3">
            <Wrench className="w-6 h-6 text-brand-gold" />
            <span>Flat-Rate Rental Make-Ready Turnovers</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-10">
            {TURNOVER_ITEMS.map((item) => (
              <div key={item} className="flex items-start gap-3 bg-[#0A0A0A] border border-white/10 rounded-lg p-4">
                <CheckCircle2 className="w-5 h-5 text-brand-gold shrink-0 mt-0.5" />
                <span className="text-sm text-[#e2e8f0]">{item}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
            <div className="bg-[#0A0A0A] border border-white/10 rounded-lg p-5">
              <Clock className="w-5 h-5 text-brand-gold mb-2" />
              <h3 className="text-white font-heading font-bold uppercase text-sm tracking-wide mb-1">Fast Turnaround</h3>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">We schedule directly with outgoing/incoming tenants and prioritize rent-ready timelines to cut vacancy loss.</p>
            </div>
            <div className="bg-[#0A0A0A] border border-white/10 rounded-lg p-5">
              <ShieldCheck className="w-5 h-5 text-brand-gold mb-2" />
              <h3 className="text-white font-heading font-bold uppercase text-sm tracking-wide mb-1">$1M General Liability + E&amp;O Insured</h3>
              <p className="text-xs text-[#CBD5E1] leading-relaxed mb-2.5">$1,000,000 Commercial General Liability + Contractors E&amp;O (Next Insurance) — Instant Custom COIs for Landlords &amp; Property Managers.</p>
              <a
                href="mailto:info@naileditpropertysolutions.com?subject=Certificate%20of%20Insurance%20(COI)%20Request"
                className="text-xs font-bold text-brand-gold hover:underline inline-flex items-center gap-1"
              >
                <span>Request Instant COI</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="bg-[#0A0A0A] border border-white/10 rounded-lg p-5">
              <FileCheck2 className="w-5 h-5 text-brand-gold mb-2" />
              <h3 className="text-white font-heading font-bold uppercase text-sm tracking-wide mb-1">The Vault Reports</h3>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">Timestamped move-in/move-out photos, repair receipts, and appliance logs stored in your property dossier.</p>
            </div>
          </div>

          <div className="text-center">
            <Link
              to="/contact?interest=landlord"
              className="gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-10 py-4 rounded-md transition-all text-base shadow-lg inline-flex items-center gap-2"
            >
              <span>Request Landlord / Portfolio Management</span>
              <ArrowRight className="w-5 h-5" />
            </Link>
            <p className="text-xs text-[#CBD5E1] mt-3 font-number">{SITE_CONFIG.diagnosticPolicy}</p>
          </div>
        </div>

        {/* Multi-Property Subscriptions & Labor Blocks */}
        <div className="bg-[#111111] border border-brand-gold/35 rounded-xl p-8 md:p-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8 border-b border-white/10 pb-6">
            <div>
              <div className="flex items-center gap-2 text-brand-gold text-xs font-bold uppercase tracking-widest mb-2">
                <Building2 className="w-4 h-4" />
                <span>Multi-Property Pricing</span>
              </div>
              <h2 className="text-2xl md:text-3xl text-white font-heading font-bold uppercase tracking-wider">
                Subscriptions &amp; Discounted Labor Blocks
              </h2>
            </div>
            <Link
              to="/maintenance-plans"
              className="text-xs font-bold uppercase tracking-widest text-brand-gold hover:text-white inline-flex items-center gap-1.5"
            >
              <span>Compare Monthly Plans</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {LABOR_PACKAGES.map((pkg) => (
              <div key={pkg.name} className="bg-[#0A0A0A] border border-white/10 rounded-lg p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-white font-heading font-bold uppercase tracking-wide text-lg mb-2">{pkg.name}</h3>
                  <div className="flex items-baseline gap-2 mb-3">
                    <span className="text-2xl font-bold text-brand-gold font-number">{pkg.price}</span>
                  </div>
                  <p className="text-xs text-[#CBD5E1] mb-5">{pkg.note}</p>
                </div>
                <Link
                  to={`/checkout?tier=${pkg.id}`}
                  className="text-center border border-brand-gold text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs py-2.5 rounded transition-colors"
                >
                  Purchase Block
                </Link>
              </div>
            ))}
          </div>
        </div>

        {/* ROI / Cost of Vacancy Section */}
        <div>
          <h2 className="text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider mb-6 text-center">
            The True Cost of Deferred Maintenance
          </h2>
          <div className="h-1 w-16 bg-brand-gold mx-auto mb-10"></div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
            <div className="bg-[#111111] border border-white/10 p-8 rounded-lg shadow-xl">
              <h3 className="text-2xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-2">Vacancy Loss</h3>
              <p className="text-[#CBD5E1] leading-relaxed text-sm sm:text-base">
                Every week a unit sits empty waiting for a slow contractor to finish a turnover costs hundreds of dollars in lost rent. Our priority turnover service pays for itself by getting qualified tenants in faster.
              </p>
            </div>
            <div className="bg-[#111111] border border-white/10 p-8 rounded-lg shadow-xl">
              <h3 className="text-2xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4 border-b border-white/10 pb-2">CapEx Shocks</h3>
              <p className="text-[#CBD5E1] leading-relaxed text-sm sm:text-base">
                A <span className="font-number font-semibold text-white">$15</span> slow drip under a sink turns into a <span className="font-number font-semibold text-white">$3,000</span> subfloor replacement if ignored. Our recurring inspections catch issues early before they wipe out your cash flow.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default LandlordSolutions;
