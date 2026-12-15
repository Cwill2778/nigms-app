import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, ArrowRight } from 'lucide-react';
import deckStain from '../assets/deckStainBeforeAndAfter.webp';
import deckRebuild from '../assets/deckBeforeAndAfter.webp';
import miniBarBA from '../assets/miniBarBeforeAndAfter.PNG';
import outdoorBefore from '../assets/OutdoorSittingAreaBefore.jpg';
import outdoorAfter from '../assets/OutdoorSittingAreaAfter.jpg';
import kitchenWallBefore from '../assets/exteriorHouseRoofSidingBefore.jpg';
import kitchenWallAfter from '../assets/exteriorAfter.jpg';
import kitchenBefore from '../assets/kitchenBefore_new.jpg';
import kitchenAfter from '../assets/kitchenAfter_new.jpg';
import windowsBefore from '../assets/TripleWindowsBefore.jpg';
import windowsAfter from '../assets/TripleWindowsAfter.jpg';
import clocktowerBefore from '../assets/storeFront.webp';
import clocktowerKitchen from '../assets/clocktowerKitchenAptAfter.jpg';

const CATEGORIES = ['All', 'Repairs', 'Carpentry/Decks', 'Turnovers', 'Appliances'];

// eslint-disable-next-line react-refresh/only-export-components
export const PROJECTS = [
  {
    id: 'deck-restoration',
    trackingId: 'NIPS-2026-WROME-PORCH-03',
    title: 'West Rome Porch & Deck Sealing',
    category: 'Carpentry/Decks',
    neighborhood: 'West Rome (30165)',
    summary:
      'Exterior front porch and deck restoration for a single-family home in West Rome, GA (30165). We power-washed, sanded, and sealed weathered wood decking and handrails with a rich weatherproof stain, finished with crisp white painted structural posts to protect against Georgia humidity and elevate curb appeal.',
    imageAlt:
      'Before and after front porch and deck sealing, staining, and post painting in West Rome, GA 30165 by Nailed It Property Solutions',
    imageTitle: 'West Rome GA Porch & Deck Sealing and Painting - Nailed It Property Solutions',
    combinedImage: deckStain,
  },
  {
    id: 'deck-rebuild',
    trackingId: 'NIPS-2026-GLAKES-DECK-04',
    title: 'Garden Lakes Structural Deck Rebuild',
    category: 'Carpentry/Decks',
    neighborhood: 'West Rome / Garden Lakes (30165)',
    summary:
      "Complete structural tear-down and custom covered deck rebuild in West Rome's Garden Lakes neighborhood (30165). We replaced rotted framing with reinforced joists, heavy-duty pressure-treated lumber, wide wrap-around entry steps, new roof support posts, and a custom safety railing for long-term outdoor durability.",
    imageAlt:
      'Before and after covered back deck tear-down and structural wood rebuild in Garden Lakes West Rome, GA 30165 by Nailed It Property Solutions',
    imageTitle: 'Garden Lakes West Rome GA Structural Deck Rebuild - Nailed It Property Solutions',
    combinedImage: deckRebuild,
  },
  {
    id: 'custom-minibar',
    trackingId: 'NIPS-2026-CSPRING-BAR-05',
    title: 'Cave Spring Custom Built-In Mini-Bar',
    category: 'Carpentry/Decks',
    neighborhood: 'Cave Spring (30124)',
    summary:
      'Custom interior carpentry and built-in home bar construction in Cave Spring, GA (30124). We framed and finished an open pass-through mini-bar complete with stone-look tile surround, custom countertops, clean casing trim, and modern track lighting to create a functional entertaining space.',
    imageAlt:
      'Before and after custom built-in interior mini-bar with tile surround and trim carpentry in Cave Spring, GA 30124 by Nailed It Property Solutions',
    imageTitle: 'Cave Spring GA Custom Built-In Mini-Bar Carpentry - Nailed It Property Solutions',
    combinedImage: miniBarBA,
  },
  {
    id: 'exterior-restoration',
    trackingId: 'NIPS-2026-COOSA-SIDE-06',
    title: 'Coosa House Wrap & Exterior Siding',
    category: 'Repairs',
    neighborhood: 'Coosa (30165)',
    summary:
      'Full exterior weatherproofing, house wrap installation, and new horizontal siding for a residential home in Coosa, GA (30165). We sealed the building envelope against moisture and drafts, installed precision-fitted siding and fascia trim, and delivered a clean, low-maintenance exterior finish.',
    imageAlt:
      'Before and after house wrap installation and new exterior siding and trim on a home in Coosa, GA 30165 by Nailed It Property Solutions',
    imageTitle: 'Coosa GA House Wrap & Exterior Siding Installation - Nailed It Property Solutions',
    beforeImage: kitchenWallBefore,
    afterImage: kitchenWallAfter,
  },
  {
    id: 'triple-windows',
    trackingId: 'NIPS-2026-EROME-WIND-07',
    title: 'East Rome Triple Window Replacement',
    category: 'Repairs',
    neighborhood: 'East Rome / Lindale (30161 / 30147)',
    summary:
      'Energy-efficient triple window replacement and exterior trim restoration in the East Rome / Lindale corridor (Blacks Bluff area). We removed weathered, drafty wood sashes, repaired rotted sills and casing, and installed tightly sealed modern windows to cut energy loss and stop water intrusion.',
    imageAlt:
      'Before and after triple window replacement, rotted sill repair, and exterior trim sealing in East Rome and Lindale, GA by Nailed It Property Solutions',
    imageTitle: 'East Rome & Lindale GA Window Replacement & Trim Repair - Nailed It Property Solutions',
    beforeImage: windowsBefore,
    afterImage: windowsAfter,
  },
  {
    id: 'outdoor-sitting',
    trackingId: 'NIPS-2026-SCREEK-OUTDR-08',
    title: 'Silver Creek Covered Outdoor Living Build',
    category: 'Carpentry/Decks',
    neighborhood: 'Silver Creek (30173)',
    summary:
      'Ground-up custom carpentry for a covered outdoor sitting area and backyard retreat in Silver Creek, GA (30173). We built a weather-protected timber pavilion with translucent roofing, warm wood decking, custom privacy walls, and an integrated grill station designed for year-round Georgia outdoor living.',
    imageAlt:
      'Before and after custom covered outdoor sitting area, wood deck, and backyard pavilion build in Silver Creek, GA 30173 by Nailed It Property Solutions',
    imageTitle: 'Silver Creek GA Custom Covered Outdoor Living & Deck Build - Nailed It Property Solutions',
    beforeImage: outdoorBefore,
    afterImage: outdoorAfter,
  },
  {
    id: 'kitchen-appliance',
    trackingId: 'NIPS-2026-NROME-KITCH-01',
    title: 'North Rome Full Kitchen Renovation',
    category: 'Appliances',
    neighborhood: 'North Rome (30161)',
    summary:
      'Complete kitchen remodel for a residential property in North Rome, GA (30161). Our crew transformed a dated, stripped-down space by removing popcorn ceilings, installing recessed LED lighting, custom white shaker cabinetry, open wood shelving, a stainless steel sink, tile backsplash, and new appliances for a bright, modern finish.',
    imageAlt:
      'Before and after full kitchen renovation with white cabinets, recessed lighting, and open shelving in North Rome, GA 30161 by Nailed It Property Solutions',
    imageTitle: 'North Rome GA Kitchen Remodel & Renovation - Nailed It Property Solutions',
    beforeImage: kitchenBefore,
    afterImage: kitchenAfter,
  },
  {
    id: 'rental-turnover',
    trackingId: 'NIPS-2026-ROME-TURN-02',
    title: 'Rome Property Turnovers & Maintenance',
    category: 'Turnovers',
    neighborhood: 'Rome & Floyd County (30161 / 30165)',
    summary:
      'Full-service property maintenance, commercial upkeep, and rental unit turnovers for Rome, GA landlords and property owners. From make-ready interior painting and cabinet refreshes to fixture upgrades and appliance prep, we keep Floyd County residential and commercial properties rent-ready and protected year-round.',
    imageAlt:
      'Commercial and residential property maintenance and rental unit turnover services in Rome, GA by Nailed It Property Solutions',
    imageTitle: 'Rome GA Property Maintenance & Rental Turnovers - Nailed It Property Solutions',
    beforeImage: clocktowerBefore,
    afterImage: clocktowerKitchen,
  },
];

function BeforeAfterGallery({ showLinkToResidential = false }) {
  const [activeCategory, setActiveCategory] = useState('All');

  const filtered = activeCategory === 'All'
    ? PROJECTS
    : PROJECTS.filter((p) => p.category === activeCategory);

  return (
    <section className="w-full">
      <div className="text-center mb-10">
        <h2 className="text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider mb-3">
          Before &amp; After Project Gallery
        </h2>
        <div className="h-1 w-20 bg-brand-gold mx-auto mb-4"></div>
        <p className="text-sm text-[#CBD5E1] max-w-2xl mx-auto">
          Real residential repairs, carpentry, appliance setups, and rental turnovers across Rome and Floyd County neighborhoods.
        </p>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap justify-center gap-2.5 mb-10">
        {CATEGORIES.map((cat) => {
          const isActive = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                isActive
                  ? 'gold-gradient text-[#0A0A0A] shadow-md'
                  : 'bg-[#111111] border border-white/15 text-[#CBD5E1] hover:border-brand-gold hover:text-white'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Project Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-7 items-stretch">
        {filtered.map((project) => (
          <Link
            key={project.id}
            to={`/contact?project=${encodeURIComponent(project.id)}#estimate-form`}
            data-project-id={project.trackingId}
            aria-label={`Request estimate similar to ${project.title}`}
            className="bg-[#111111] border border-white/10 hover:border-brand-gold/60 rounded-xl overflow-hidden shadow-xl flex flex-col h-full group transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-gold/60"
          >
            {project.beforeImage && project.afterImage ? (
              <div className="grid grid-cols-2 h-56 shrink-0 relative">
                <span className="absolute top-3 left-3 z-10 bg-[#0A0A0A]/85 border border-brand-gold/40 text-brand-gold text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded">
                  {project.category}
                </span>
                <div className="relative overflow-hidden border-r border-black">
                  <img
                    src={project.beforeImage}
                    alt={`Before: ${project.imageAlt}`}
                    title={project.imageTitle}
                    data-project-id={project.trackingId}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-3 right-2 bg-black/85 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                    Before
                  </span>
                </div>
                <div className="relative overflow-hidden">
                  <img
                    src={project.afterImage}
                    alt={`After: ${project.imageAlt}`}
                    title={project.imageTitle}
                    data-project-id={project.trackingId}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-3 right-3 bg-brand-gold text-[#0A0A0A] text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                    After
                  </span>
                </div>
                <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                  www.naileditpropertysolutions.com
                </span>
              </div>
            ) : (
              <div className="relative h-56 overflow-hidden shrink-0">
                <img
                  src={project.combinedImage}
                  alt={project.imageAlt}
                  title={project.imageTitle}
                  data-project-id={project.trackingId}
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <span className="absolute top-3 left-3 bg-[#0A0A0A]/85 border border-brand-gold/40 text-brand-gold text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded">
                  {project.category}
                </span>
                <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                  www.naileditpropertysolutions.com
                </span>
              </div>
            )}

            <div className="p-6 flex-1 flex flex-col">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-gold mb-2 font-number">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{project.neighborhood}</span>
              </div>
              <h3 className="text-lg text-white font-heading font-bold uppercase tracking-wide mb-2 group-hover:text-brand-gold transition-colors">
                {project.title}
              </h3>
              <p className="text-sm text-[#CBD5E1] leading-relaxed mb-4 flex-1">{project.summary}</p>
              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-brand-gold">
                <span>Request Similar Project</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </div>
          </Link>
        ))}
      </div>

      {showLinkToResidential && (
        <div className="text-center mt-10">
          <Link
            to="/services/residential-repairs"
            className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-widest transition-colors"
          >
            <span>Explore Full Residential Repair Services</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}
    </section>
  );
}

export default BeforeAfterGallery;
