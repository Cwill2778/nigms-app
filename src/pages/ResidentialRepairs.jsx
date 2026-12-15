import { Link } from 'react-router-dom';
import { Hammer, Paintbrush, DoorOpen, Wrench } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import miniBar from '../assets/miniBar.jpg';
import deckStain from '../assets/deckStainBeforeAndAfter.webp';
import deckRebuild from '../assets/deckBeforeAndAfter.webp';
import miniBarBA from '../assets/miniBarBeforeAndAfter.PNG';
import outdoorSitting from '../assets/outdoorSittingArea.jpg';
import fanInstall from '../assets/exteriorFanInstallation.jpg';

function ResidentialRepairs() {
  useScrollToTop();
  usePageMeta(
    'Expert Residential Home Repairs in Rome, GA | Nailed It Property Solutions',
    'From drywall patching to deck repairs, get reliable, flat-rate residential repair services in Rome, GA. We fix it right the first time.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      {/* Hero Section */}
      <section
        className="relative w-full px-4 py-20 md:py-28 text-center bg-cover bg-center bg-no-repeat mb-14"
        style={{ backgroundImage: `url(${miniBar})` }}
      >
        <div className="absolute inset-0 bg-[#0A0A0A]/55"></div>
        <div className="relative z-10 max-w-4xl mx-auto">
          <h1 className="text-4xl md:text-5xl lg:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6 drop-shadow-lg">
            Complete Residential Repairs for Rome Homeowners
          </h1>
          <div className="h-1 w-24 bg-brand-gold mx-auto"></div>
        </div>
      </section>

      <section className="max-w-4xl mx-auto px-4 text-center">
        <div className="bg-[#111111] border border-white/10 p-8 md:p-12 rounded-xl shadow-2xl text-left">
          <p className="text-xl text-[#CBD5E1] leading-relaxed mb-6">
            Your home is your biggest investment, and keeping it in top shape shouldn&apos;t be a source of stress. Whether you are dealing with a hole in the drywall, a sticking door, or a deck that has seen better days, our team delivers high-quality, dependable repairs.
          </p>
          <p className="text-xl text-[#e2e8f0] leading-relaxed mb-10 border-l-4 border-brand-gold pl-6 italic">
            We utilize a transparent, flat-rate pricing model, meaning you know exactly what a repair will cost without the anxiety of a ticking hourly clock.
          </p>

          <h2 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-6 border-b border-white/10 pb-4">What We Fix:</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
            <div className="flex items-start bg-[#0A0A0A] p-6 rounded-lg border border-white/10 hover:border-brand-gold/50 transition-colors">
              <div className="w-11 h-11 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mr-4 shrink-0">
                <Hammer className="w-5 h-5" />
              </div>
              <div>
                <strong className="text-white text-lg block mb-1 uppercase font-heading tracking-wide">Carpentry &amp; Woodwork</strong>
                <span className="text-[#CBD5E1] text-sm">Deck repairs, porch restoration, and custom trim.</span>
              </div>
            </div>
            <div className="flex items-start bg-[#0A0A0A] p-6 rounded-lg border border-white/10 hover:border-brand-gold/50 transition-colors">
              <div className="w-11 h-11 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mr-4 shrink-0">
                <Paintbrush className="w-5 h-5" />
              </div>
              <div>
                <strong className="text-white text-lg block mb-1 uppercase font-heading tracking-wide">Drywall &amp; Paint</strong>
                <span className="text-[#CBD5E1] text-sm">Patching holes, fixing water damage, and seamless touch-ups.</span>
              </div>
            </div>
            <div className="flex items-start bg-[#0A0A0A] p-6 rounded-lg border border-white/10 hover:border-brand-gold/50 transition-colors">
              <div className="w-11 h-11 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mr-4 shrink-0">
                <DoorOpen className="w-5 h-5" />
              </div>
              <div>
                <strong className="text-white text-lg block mb-1 uppercase font-heading tracking-wide">Doors &amp; Windows</strong>
                <span className="text-[#CBD5E1] text-sm">Realigning doors, fixing locks, and replacing worn weatherstripping.</span>
              </div>
            </div>
            <div className="flex items-start bg-[#0A0A0A] p-6 rounded-lg border border-white/10 hover:border-brand-gold/50 transition-colors">
              <div className="w-11 h-11 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mr-4 shrink-0">
                <Wrench className="w-5 h-5" />
              </div>
              <div>
                <strong className="text-white text-lg block mb-1 uppercase font-heading tracking-wide">General Handyman Services</strong>
                <span className="text-[#CBD5E1] text-sm">Fixture installation, TV mounting, and furniture assembly.</span>
              </div>
            </div>
          </div>

          {/* Transparent Pricing Block */}
          <div className="bg-[#0A0A0A] border border-brand-gold/40 rounded-xl p-6 mb-10">
            <h3 className="text-xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-2">Transparent Pricing</h3>
            <p className="text-sm text-[#CBD5E1] mb-4 font-number">
              Free online/photo estimates &bull; <strong className="text-white">$100 onsite diagnostic</strong> (100% credited toward your completed repair if approved within 30 days).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-number">
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Door, Lock &amp; Hardware</span>
                <span className="text-brand-gold font-bold text-base">From $95</span>
              </div>
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Drywall Patch &amp; Paint</span>
                <span className="text-brand-gold font-bold text-base">From $150</span>
              </div>
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <span className="block text-[#CBD5E1]">Deck &amp; Carpentry Repairs</span>
                <span className="text-brand-gold font-bold text-base">From $225</span>
              </div>
            </div>
          </div>

          <div className="text-center">
            <Link to="/contact" className="gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-10 py-4 rounded-md transition-all text-lg shadow-lg hover:-translate-y-0.5 inline-block">
              Get a Free Photo Estimate
            </Link>
          </div>
        </div>
      </section>

      {/* Gallery Section */}
      <section className="max-w-6xl mx-auto px-4 py-20">
        <h2 className="text-3xl md:text-5xl text-white font-heading font-bold uppercase tracking-wider mb-6 text-center">
          Our Recent Projects
        </h2>
        <div className="h-1 w-24 bg-brand-gold mx-auto mb-14"></div>

        {/* Before and After Grid - Equalized Heights */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-14 items-stretch">
          <Link
            to="/contact?project=deck-restoration#estimate-form"
            data-project-id="NIPS-2026-WROME-PORCH-03"
            className="bg-[#111111] border border-white/10 hover:border-brand-gold/60 rounded-xl overflow-hidden shadow-xl group flex flex-col h-full transition-colors"
          >
            <div className="relative h-64 overflow-hidden shrink-0">
              <img
                src={deckStain}
                alt="Before and after front porch and deck sealing, staining, and post painting in West Rome, GA 30165 by Nailed It Property Solutions"
                title="West Rome GA Porch & Deck Sealing and Painting - Nailed It Property Solutions"
                data-project-id="NIPS-2026-WROME-PORCH-03"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                www.naileditpropertysolutions.com
              </span>
            </div>
            <div className="p-6 flex-1 flex flex-col">
              <span className="text-[10px] font-bold uppercase tracking-widest text-brand-gold mb-1">West Rome (30165) &bull; Sealed Against Georgia Humidity</span>
              <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-2 group-hover:text-brand-gold transition-colors">West Rome Porch &amp; Deck Sealing</h3>
              <p className="text-[#CBD5E1] text-sm">Power-washed, sanded, and sealed weathered wood decking with rich weatherproof stain and crisp white structural posts.</p>
            </div>
          </Link>

          <Link
            to="/contact?project=deck-rebuild#estimate-form"
            data-project-id="NIPS-2026-GLAKES-DECK-04"
            className="bg-[#111111] border border-white/10 hover:border-brand-gold/60 rounded-xl overflow-hidden shadow-xl group flex flex-col h-full transition-colors"
          >
            <div className="relative h-64 overflow-hidden shrink-0">
              <img
                src={deckRebuild}
                alt="Before and after covered back deck tear-down and structural wood rebuild in Garden Lakes West Rome, GA 30165 by Nailed It Property Solutions"
                title="Garden Lakes West Rome GA Structural Deck Rebuild - Nailed It Property Solutions"
                data-project-id="NIPS-2026-GLAKES-DECK-04"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                www.naileditpropertysolutions.com
              </span>
            </div>
            <div className="p-6 flex-1 flex flex-col">
              <span className="text-[10px] font-bold uppercase tracking-widest text-brand-gold mb-1">Garden Lakes (30165) &bull; Built Stronger Than Original</span>
              <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-2 group-hover:text-brand-gold transition-colors">Garden Lakes Structural Deck Rebuild</h3>
              <p className="text-[#CBD5E1] text-sm">Replaced rotted framing with reinforced joists, pressure-treated lumber, wrap-around entry steps, and custom safety railing.</p>
            </div>
          </Link>

          <Link
            to="/contact?project=custom-minibar#estimate-form"
            data-project-id="NIPS-2026-CSPRING-BAR-05"
            className="bg-[#111111] border border-white/10 hover:border-brand-gold/60 rounded-xl overflow-hidden shadow-xl group flex flex-col h-full transition-colors"
          >
            <div className="relative h-64 overflow-hidden shrink-0">
              <img
                src={miniBarBA}
                alt="Before and after custom built-in interior mini-bar with tile surround and trim carpentry in Cave Spring, GA 30124 by Nailed It Property Solutions"
                title="Cave Spring GA Custom Built-In Mini-Bar Carpentry - Nailed It Property Solutions"
                data-project-id="NIPS-2026-CSPRING-BAR-05"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                www.naileditpropertysolutions.com
              </span>
            </div>
            <div className="p-6 flex-1 flex flex-col">
              <span className="text-[10px] font-bold uppercase tracking-widest text-brand-gold mb-1">Cave Spring (30124) &bull; Dead Space Turned Entertaining Hub</span>
              <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-2 group-hover:text-brand-gold transition-colors">Cave Spring Custom Built-In Mini-Bar</h3>
              <p className="text-[#CBD5E1] text-sm">Framed and finished an open pass-through mini-bar with stone-look tile surround, custom countertops, and trim carpentry.</p>
            </div>
          </Link>
        </div>

        {/* Feature Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <Link
            to="/contact?project=outdoor-sitting#estimate-form"
            data-project-id="NIPS-2026-SCREEK-OUTDR-08"
            className="relative rounded-xl overflow-hidden shadow-xl group h-80 border border-white/10 hover:border-brand-gold/60 transition-colors block"
          >
            <img
              src={outdoorSitting}
              alt="Before and after custom covered outdoor sitting area, wood deck, and backyard pavilion build in Silver Creek, GA 30173 by Nailed It Property Solutions"
              title="Silver Creek GA Custom Covered Outdoor Living & Deck Build - Nailed It Property Solutions"
              data-project-id="NIPS-2026-SCREEK-OUTDR-08"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-transparent"></div>
            <div className="absolute bottom-0 left-0 p-8 z-10">
              <span className="inline-block bg-brand-gold text-[#0A0A0A] px-3 py-1 rounded text-xs font-bold uppercase tracking-wider mb-2">Silver Creek (30173) &bull; Outdoor Living</span>
              <h3 className="text-2xl text-white font-heading font-bold uppercase tracking-wider drop-shadow">Silver Creek Covered Outdoor Living Build</h3>
            </div>
            <span className="absolute bottom-2 right-3 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
              www.naileditpropertysolutions.com
            </span>
          </Link>

          <div className="relative rounded-xl overflow-hidden shadow-xl group h-80 border border-white/10">
            <img src={fanInstall} alt="Exterior Fan Installation" className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent"></div>
            <div className="absolute bottom-0 left-0 p-8 z-10">
              <span className="inline-block bg-brand-gold text-[#0A0A0A] px-3 py-1 rounded text-xs font-bold uppercase tracking-wider mb-2">Fixture Upgrades</span>
              <h3 className="text-2xl text-white font-heading font-bold uppercase tracking-wider drop-shadow">Exterior Fans &amp; Lighting</h3>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default ResidentialRepairs;
