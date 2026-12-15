import { Link } from 'react-router-dom';
import { Utensils, Shirt, Droplets } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import kitchenAfterImg from '../assets/kitchenAfter_new.jpg';
import clocktowerKitchenImg from '../assets/clocktowerKitchenAptAfter.jpg';

const SYMPTOMS = [
  'Fridge not cooling',
  'Dryer not heating',
  'Washer leaking',
  "Oven won't ignite",
  'Dishwasher not draining',
  'Noisy spin cycle',
  'Ice maker broken',
  'Strange burning smells',
];

function ApplianceRepair() {
  useScrollToTop();
  usePageMeta(
    'Local Appliance Repair Services | Rome, GA',
    'Fast and dependable appliance repair in Rome, GA. We fix refrigerators, ovens, washers, dryers, and more to keep your household running.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      <section className="max-w-4xl mx-auto px-4 py-14 text-center">
        <h1 className="text-4xl md:text-5xl lg:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">
          Fast, Reliable Appliance Diagnostics and Repair
        </h1>
        <div className="h-1 w-24 bg-brand-gold mx-auto mb-10"></div>
        <div className="bg-[#111111] border border-white/10 p-8 md:p-12 rounded-xl shadow-2xl text-left mb-16">
          <p className="text-xl text-[#CBD5E1] leading-relaxed mb-6">
            A broken appliance throws off your entire week. You don&apos;t have time to wait around for a technician who might not show up. We provide prompt, professional appliance repair to get your daily routine back on track.
          </p>
          <p className="text-xl text-[#e2e8f0] leading-relaxed mb-10 border-l-4 border-brand-gold pl-6 italic">
            Our trusted professionals diagnose the issue quickly and provide clear, upfront solutions so you can decide the best course of action for your home.
          </p>

          <h2 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-8 border-b border-white/10 pb-4">Appliances We Service</h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            <div className="bg-[#0A0A0A] border-t-4 border-brand-gold border-x border-b border-white/10 p-6 rounded shadow-lg text-center flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-4">
                <Utensils className="w-6 h-6" />
              </div>
              <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-2">Kitchen</h3>
              <p className="text-[#CBD5E1] text-sm">Refrigerators, freezers, ovens, ranges, and dishwashers.</p>
            </div>
            <div className="bg-[#0A0A0A] border-t-4 border-brand-gold border-x border-b border-white/10 p-6 rounded shadow-lg text-center flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-4">
                <Shirt className="w-6 h-6" />
              </div>
              <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-2">Laundry</h3>
              <p className="text-[#CBD5E1] text-sm">Washing machines and dryers (including vent cleanings).</p>
            </div>
            <div className="bg-[#0A0A0A] border-t-4 border-brand-gold border-x border-b border-white/10 p-6 rounded shadow-lg text-center flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-4">
                <Droplets className="w-6 h-6" />
              </div>
              <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-2">Utility</h3>
              <p className="text-[#CBD5E1] text-sm">Water heaters and garbage disposals.</p>
            </div>
          </div>

          {/* Transparent Pricing Block */}
          <div className="bg-[#0A0A0A] border border-brand-gold/40 rounded-xl p-6 mb-10">
            <h3 className="text-xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-2">Transparent Pricing</h3>
            <p className="text-sm text-[#CBD5E1] mb-4 font-number">
              Free online/photo estimates &bull; <strong className="text-white">$100 onsite diagnostic</strong> (100% credited toward your completed repair).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-number">
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Dryer Vent &amp; Thermal Fix</span>
                <span className="text-brand-gold font-bold text-base">From $115</span>
              </div>
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Washer / Dishwasher Drain</span>
                <span className="text-brand-gold font-bold text-base">From $135</span>
              </div>
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Oven / Fridge Diagnostics</span>
                <span className="text-brand-gold font-bold text-base">From $145</span>
              </div>
            </div>
          </div>

          <div className="text-center">
            <Link to="/contact" className="gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-10 py-4 rounded-md transition-all text-lg shadow-lg hover:-translate-y-0.5 inline-block">
              Schedule an Appliance Diagnostic
            </Link>
          </div>
        </div>

        {/* Common Symptoms Grid - Vertically Centered */}
        <h2 className="text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider mb-6 text-center">
          Sound Familiar?
        </h2>
        <div className="h-1 w-16 bg-brand-gold mx-auto mb-8"></div>
        <p className="text-lg text-[#CBD5E1] text-center mb-10 max-w-2xl mx-auto">If you are experiencing any of these common issues, don&apos;t wait for a total failure. Call us to diagnose the problem before it requires a full replacement.</p>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-5xl mx-auto mb-20">
          {SYMPTOMS.map((symptom) => (
            <div key={symptom} className="bg-[#111111] border border-white/10 p-4 rounded text-center hover:border-brand-gold/50 transition-colors flex items-center justify-center min-h-[76px]">
              <p className="text-white font-bold text-sm sm:text-base leading-snug">{symptom}</p>
            </div>
          ))}
        </div>

        {/* Expanded Project Photos */}
        <h2 className="text-2xl md:text-3xl text-white font-heading font-bold uppercase tracking-wider mb-6 text-center">
          Kitchen &amp; Appliance Installations
        </h2>
        <div className="h-1 w-16 bg-brand-gold mx-auto mb-10"></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
          <Link
            to="/contact?project=kitchen-appliance#estimate-form"
            data-project-id="NIPS-2026-NROME-KITCH-01"
            className="relative rounded-xl overflow-hidden shadow-xl group h-72 border border-white/10 hover:border-brand-gold/60 transition-colors block"
          >
            <img
              src={kitchenAfterImg}
              alt="Before and after full kitchen renovation with white cabinets, recessed lighting, and open shelving in North Rome, GA 30161 by Nailed It Property Solutions"
              title="North Rome GA Kitchen Remodel & Renovation - Nailed It Property Solutions"
              data-project-id="NIPS-2026-NROME-KITCH-01"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent"></div>
            <div className="absolute bottom-0 left-0 p-6 z-10">
              <span className="inline-block bg-brand-gold text-[#0A0A0A] px-2.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider mb-2">North Rome (30161) &bull; Dated to Modern Showpiece</span>
              <h3 className="text-xl text-white font-heading font-bold uppercase">North Rome Full Kitchen Renovation</h3>
            </div>
            <span className="absolute top-3 right-3 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
              www.naileditpropertysolutions.com
            </span>
          </Link>
          <Link
            to="/contact?project=rental-turnover#estimate-form"
            data-project-id="NIPS-2026-ROME-TURN-02"
            className="relative rounded-xl overflow-hidden shadow-xl group h-72 border border-white/10 hover:border-brand-gold/60 transition-colors block"
          >
            <img
              src={clocktowerKitchenImg}
              alt="Commercial and residential property maintenance and rental unit turnover services in Rome, GA by Nailed It Property Solutions"
              title="Rome GA Property Maintenance & Rental Turnovers - Nailed It Property Solutions"
              data-project-id="NIPS-2026-ROME-TURN-02"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent"></div>
            <div className="absolute bottom-0 left-0 p-6 z-10">
              <span className="inline-block bg-brand-gold text-[#0A0A0A] px-2.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider mb-2">Rome &amp; Floyd County &bull; Rent-Ready Turnarounds</span>
              <h3 className="text-xl text-white font-heading font-bold uppercase">Rome Property Turnovers &amp; Maintenance</h3>
            </div>
            <span className="absolute top-3 right-3 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
              www.naileditpropertysolutions.com
            </span>
          </Link>
        </div>
      </section>
    </div>
  );
}

export default ApplianceRepair;
