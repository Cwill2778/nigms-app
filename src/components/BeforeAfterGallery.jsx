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

const PROJECTS = [
  {
    id: 'deck-restoration',
    title: 'Deck Restoration & Re-Stain',
    category: 'Carpentry/Decks',
    neighborhood: 'West Rome (30165)',
    summary: 'Full power-wash, board tightening, sanding, and weatherproof stain finish.',
    combinedImage: deckStain,
  },
  {
    id: 'deck-rebuild',
    title: 'Structural Deck Rebuild',
    category: 'Carpentry/Decks',
    neighborhood: 'Armuchee (30105)',
    summary: 'Complete structural tear-down, joist reinforcement, and new railing system.',
    combinedImage: deckRebuild,
  },
  {
    id: 'custom-minibar',
    title: 'Custom Built-In Mini-Bar',
    category: 'Carpentry/Decks',
    neighborhood: 'North Rome (30161)',
    summary: 'Converted unused alcove into custom cabinetry, trim, and bar shelving.',
    combinedImage: miniBarBA,
  },
  {
    id: 'exterior-restoration',
    title: 'Exterior Siding & Trim Restoration',
    category: 'Repairs',
    neighborhood: 'Lindale (30147)',
    summary: 'Replaced weathered siding, repaired fascia trim, and applied protective exterior finish.',
    beforeImage: kitchenWallBefore,
    afterImage: kitchenWallAfter,
  },
  {
    id: 'triple-windows',
    title: 'Triple Window Trim & Sill Restoration',
    category: 'Repairs',
    neighborhood: 'Cave Spring (30124)',
    summary: 'Replaced rotted exterior casing and sealed window framing against moisture.',
    beforeImage: windowsBefore,
    afterImage: windowsAfter,
  },
  {
    id: 'outdoor-sitting',
    title: 'Porch & Outdoor Sitting Upgrade',
    category: 'Carpentry/Decks',
    neighborhood: 'West Rome (30165)',
    summary: 'Refinished outdoor living area for year-round durability and curb appeal.',
    beforeImage: outdoorBefore,
    afterImage: outdoorAfter,
  },
  {
    id: 'kitchen-appliance',
    title: 'Kitchen Range & Cabinet Reset',
    category: 'Appliances',
    neighborhood: 'East Rome (30161)',
    summary: 'Appliance hookup, cabinetry alignment, and full functional testing.',
    beforeImage: kitchenBefore,
    afterImage: kitchenAfter,
  },
  {
    id: 'rental-turnover',
    title: 'Clocktower Apartment Turnover',
    category: 'Turnovers',
    neighborhood: 'Downtown Rome (30161)',
    summary: 'Make-ready paint, hardware, fixture swaps, and appliance readiness between tenants.',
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
          <div
            key={project.id}
            className="bg-[#111111] border border-white/10 hover:border-brand-gold/50 rounded-xl overflow-hidden shadow-xl flex flex-col h-full group transition-colors"
          >
            {project.beforeImage && project.afterImage ? (
              <div className="grid grid-cols-2 h-56 shrink-0 relative">
                <span className="absolute top-3 left-3 z-10 bg-[#0A0A0A]/85 border border-brand-gold/40 text-brand-gold text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded">
                  {project.category}
                </span>
                <div className="relative overflow-hidden border-r border-black">
                  <img src={project.beforeImage} alt={`${project.title} before`} className="w-full h-full object-cover" />
                  <span className="absolute bottom-2 left-2 bg-black/85 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                    Before
                  </span>
                </div>
                <div className="relative overflow-hidden">
                  <img src={project.afterImage} alt={`${project.title} after`} className="w-full h-full object-cover" />
                  <span className="absolute bottom-2 right-2 bg-brand-gold text-[#0A0A0A] text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                    After
                  </span>
                </div>
              </div>
            ) : (
              <div className="relative h-56 overflow-hidden shrink-0">
                <img
                  src={project.combinedImage}
                  alt={project.title}
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <span className="absolute top-3 left-3 bg-[#0A0A0A]/85 border border-brand-gold/40 text-brand-gold text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded">
                  {project.category}
                </span>
              </div>
            )}

            <div className="p-6 flex-1 flex flex-col">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-gold mb-2 font-number">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{project.neighborhood}</span>
              </div>
              <h3 className="text-lg text-white font-heading font-bold uppercase tracking-wide mb-2">
                {project.title}
              </h3>
              <p className="text-sm text-[#CBD5E1] leading-relaxed">{project.summary}</p>
            </div>
          </div>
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
