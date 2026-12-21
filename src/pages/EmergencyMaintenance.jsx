import { Link } from 'react-router-dom';
import { Siren, AlertTriangle, Phone, ShieldCheck, Clock, MessageSquare, Radio } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import exteriorAfterImg from '../assets/exteriorAfter.jpg';
import kitchenWallAfterImg from '../assets/HarveyKitchenWallAfter.jpg';

function EmergencyMaintenance() {
  useScrollToTop();
  usePageMeta(
    '24/7 Emergency Property Maintenance | Rome, GA',
    'Urgent property issue? Nailed It Property Solutions provides rapid emergency repairs for leaks, security risks, and critical failures in Rome, GA.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      <section className="max-w-4xl mx-auto px-4 py-16 text-center">
        <h1 className="text-4xl md:text-5xl lg:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">
          Rapid Response When Things Go Wrong
        </h1>
        <div className="h-1 w-24 bg-brand-gold mx-auto mb-10"></div>
        <div className="bg-[#111111] border-2 border-brand-gold p-8 md:p-12 rounded-xl shadow-[0_10px_30px_rgba(197,160,89,0.15)] text-left relative mb-16">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-brand-gold text-[#0A0A0A] font-bold uppercase tracking-wider px-6 py-1.5 rounded-full text-sm shadow-md">Available 24/7</div>
          <p className="text-xl text-[#CBD5E1] leading-relaxed mb-6 mt-4">
            Property disasters don&rsquo;t respect business hours. When a pipe bursts in the middle of the night or a storm compromises your property&apos;s exterior, you need a local team that answers the call.
          </p>
          <p className="text-xl text-[#e2e8f0] leading-relaxed mb-10 border-l-4 border-brand-gold pl-6 font-bold">
            We prioritize emergency dispatch to mitigate damage and secure your home as quickly as possible.
          </p>

          <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider mb-6 border-b border-white/10 pb-4 flex items-center gap-3">
            <Siren className="w-7 h-7 text-brand-gold shrink-0" />
            <span>Call Us Immediately For:</span>
          </h2>

          <ul className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
            <li className="flex items-start bg-[#0A0A0A] p-4 rounded border border-white/10">
              <AlertTriangle className="w-6 h-6 text-brand-gold mr-3 mt-0.5 shrink-0" />
              <div className="text-white text-base">Active plumbing leaks or burst pipes.</div>
            </li>
            <li className="flex items-start bg-[#0A0A0A] p-4 rounded border border-white/10">
              <AlertTriangle className="w-6 h-6 text-brand-gold mr-3 mt-0.5 shrink-0" />
              <div className="text-white text-base">Critical appliance failures (e.g., a broken refrigerator full of groceries).</div>
            </li>
            <li className="flex items-start bg-[#0A0A0A] p-4 rounded border border-white/10">
              <AlertTriangle className="w-6 h-6 text-brand-gold mr-3 mt-0.5 shrink-0" />
              <div className="text-white text-base">Compromised exterior doors, windows, or locks.</div>
            </li>
            <li className="flex items-start bg-[#0A0A0A] p-4 rounded border border-white/10">
              <AlertTriangle className="w-6 h-6 text-brand-gold mr-3 mt-0.5 shrink-0" />
              <div className="text-white text-base">Immediate exterior safety or storm weatherproofing hazards.</div>
            </li>
          </ul>

          {/* Transparent Pricing Block */}
          <div className="bg-[#0A0A0A] border border-brand-gold/40 rounded-xl p-6 mb-10">
            <h3 className="text-xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-2">Transparent Emergency Pricing</h3>
            <p className="text-sm text-[#CBD5E1] mb-4 font-number">
              Upfront flat-rate stabilization quotes before work begins. Standard <strong className="text-white">$100 onsite diagnostic</strong> is credited 100% toward completed repairs if approved within 30 days. After-hours emergency dispatches carry a flat <strong className="text-brand-gold">$150 after-hours dispatch fee</strong> (50% off at $75 for Advanced members; 100% waived for Premier members).
            </p>
            <p className="text-xs text-[#9CA3AF] mb-4 leading-relaxed">
              Our emergency dispatch covers immediate non-structural stabilization (shutoffs, leak containment, door/lock securing, and storm weatherproofing). Any work requiring a state-licensed trade or structural contractor is coordinated with or referred to a licensed Georgia contractor.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-number">
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Leak Shutoff &amp; Stabilization</span>
                <span className="text-brand-gold font-bold text-base">From $150</span>
              </div>
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Door / Lock Securing</span>
                <span className="text-brand-gold font-bold text-base">From $135</span>
              </div>
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Board-Up &amp; Storm Tarping</span>
                <span className="text-brand-gold font-bold text-base">From $195</span>
              </div>
            </div>
          </div>

          <div className="text-center">
            <a href="tel:+17062378184" className="gold-gradient text-[#0A0A0A] hover:opacity-90 font-number font-bold uppercase tracking-wider px-10 py-5 rounded-md transition-all text-2xl shadow-lg hover:-translate-y-0.5 inline-flex items-center gap-3">
              <Phone className="w-6 h-6 shrink-0" />
              <span>(706) 237-8184</span>
            </a>
            <p className="mt-4 text-[#CBD5E1] uppercase tracking-widest text-sm font-bold">Tap to call our emergency line instantly</p>
          </div>
        </div>

        {/* Trust Badges */}
        <h2 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-10 text-center">
          Why Rome Trusts Us In An Emergency
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 mb-20">
          <div className="bg-[#111111] border border-white/10 p-6 rounded-lg text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-3">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <strong className="text-white uppercase font-heading tracking-wide mb-1">Fully Insured</strong>
            <p className="text-sm text-[#CBD5E1]">Protecting you and your property.</p>
          </div>
          <div className="bg-[#111111] border border-white/10 p-6 rounded-lg text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-3">
              <Clock className="w-6 h-6" />
            </div>
            <strong className="text-white uppercase font-heading tracking-wide mb-1 font-number">2-Hour Arrival</strong>
            <p className="text-sm text-[#CBD5E1]">Guaranteed on emergency dispatch.</p>
          </div>
          <div className="bg-[#111111] border border-white/10 p-6 rounded-lg text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-3">
              <MessageSquare className="w-6 h-6" />
            </div>
            <strong className="text-white uppercase font-heading tracking-wide mb-1 font-number">30-Min Text</strong>
            <p className="text-sm text-[#CBD5E1]">We text you before we pull up.</p>
          </div>
          <div className="bg-[#111111] border border-white/10 p-6 rounded-lg text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-3">
              <Radio className="w-6 h-6" />
            </div>
            <strong className="text-white uppercase font-heading tracking-wide mb-1 font-number">Open 24/7</strong>
            <p className="text-sm text-[#CBD5E1]">We answer the phone when it matters.</p>
          </div>
        </div>

        {/* Emergency Restoration Photos */}
        <h2 className="text-2xl md:text-3xl text-white font-heading font-bold uppercase tracking-wider mb-6 text-center">
          Rapid Stabilization &amp; Restoration Work
        </h2>
        <div className="h-1 w-16 bg-brand-gold mx-auto mb-10"></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
          <Link
            to="/contact?project=exterior-restoration#estimate-form"
            data-project-id="NIPS-2026-COOSA-SIDE-06"
            className="relative rounded-xl overflow-hidden shadow-xl group h-72 border border-white/10 hover:border-brand-gold/60 transition-colors block"
          >
            <img
              src={exteriorAfterImg}
              alt="Before and after house wrap installation and new exterior siding and trim on a home in Coosa, GA 30165 by Nailed It Property Solutions"
              title="Coosa GA House Wrap & Exterior Siding Installation - Nailed It Property Solutions"
              data-project-id="NIPS-2026-COOSA-SIDE-06"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent"></div>
            <div className="absolute bottom-0 left-0 p-6 z-10">
              <span className="inline-block bg-brand-gold text-[#0A0A0A] px-2.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider mb-2">Coosa (30165) &bull; Sealed Against Moisture &amp; Drafts</span>
              <h3 className="text-xl text-white font-heading font-bold uppercase">Coosa House Wrap &amp; Exterior Siding</h3>
            </div>
            <span className="absolute top-3 right-3 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
              www.naileditpropertysolutions.com
            </span>
          </Link>
          <div
            data-project-id="WO-2026-0418"
            className="relative rounded-xl overflow-hidden shadow-xl group h-72 border border-white/10"
          >
            <img
              src={kitchenWallAfterImg}
              alt="After: North Rome Area (30161) complete apartment kitchen overhaul by Nailed It Property Solutions"
              title="North Rome GA Apartment Kitchen Overhaul - Nailed It Property Solutions"
              data-project-id="WO-2026-0418"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent"></div>
            <div className="absolute bottom-0 left-0 p-6 z-10">
              <span className="inline-block bg-brand-gold text-[#0A0A0A] px-2.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider mb-2">North Rome (30161) &bull; Verified Vault Overhaul</span>
              <h3 className="text-xl text-white font-heading font-bold uppercase">Complete Apartment Kitchen Overhaul</h3>
            </div>
            <span className="absolute top-3 right-3 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
              www.naileditpropertysolutions.com
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default EmergencyMaintenance;
