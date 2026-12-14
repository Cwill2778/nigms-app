import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';

// eslint-disable-next-line react-refresh/only-export-components
export const HERO_DEALS = [
  {
    id: 'honey-do-149',
    active: true,
    badge: 'POPULAR PICK',
    title: '2-Hour "Honey-Do Knockout" — $149 Flat',
    description:
      'Knock out nagging punch-list fixes in one visit (hardware, doors, caulking, fixtures; materials separate).',
    ctaLabel: 'Book Your 2-Hour Slot',
    to: '/contact?deal=honey-do-149#estimate-form',
    bgImage: '/images/hero-deals/honey-do-149.jpg',
  },
  {
    id: 'rescue-50',
    active: true,
    badge: 'NO-GHOSTING GUARANTEE',
    title: '$50 "Ghosted Contractor" Rescue Credit',
    description:
      'Previous contractor no-showed or left a job unfinished? Take $50 off your first repair with Nailed It.',
    ctaLabel: 'Claim Rescue Credit',
    to: '/contact?deal=rescue-50#estimate-form',
    bgImage: '/images/hero-deals/rescue-50.jpg',
  },
  {
    id: 'vault-bonus-200',
    active: true,
    badge: 'THE VAULT BONUS',
    title: 'Free 5-Appliance Vault Registry',
    description:
      "Spend $200+ on any repair and we'll log 5 major appliances (model, serial & warranty info) into your Property Vault free.",
    ctaLabel: 'Request Free Photo Estimate',
    to: '/name-your-price',
    bgImage: '/images/hero-deals/vault-bonus-200.jpg',
  },
  {
    id: 'split-trip-25',
    active: true,
    badge: 'NEIGHBORHOOD SPECIAL',
    title: '"Split the Trip" Street Deal — Save $25 Each',
    description:
      'Book the same day as a neighbor on your street or subdivision and both homes save $25.',
    ctaLabel: 'Book With a Neighbor',
    to: '/contact?deal=split-trip-25#estimate-form',
    bgImage: '/images/hero-deals/split-trip-25.jpg',
  },
  {
    id: 'labor-pack-bonus',
    active: true,
    badge: 'PREPAID LABOR BONUS',
    title: 'Get 1 Free Bonus Hour on 5-Hr & 10-Hr Labor Packs',
    description:
      'Lock in discounted skilled labor rates—banked hours never expire and track live in your Client Portal.',
    ctaLabel: 'View Labor Packs & Plans',
    to: '/plans',
    bgImage: '/images/hero-deals/labor-pack-bonus.jpg',
  },
  {
    id: 'turnover-48hr',
    active: true,
    badge: 'FOR LANDLORDS',
    title: '48-Hour Turnover Guarantee',
    description:
      'If a scheduled make-ready misses its agreed handoff window, get a $100 credit toward your next turnover.',
    ctaLabel: 'Explore Landlord Solutions',
    to: '/landlords',
    bgImage: '/images/hero-deals/turnover-48hr.jpg',
  },
];

export default function HeroDealsCarousel() {
  const deals = HERO_DEALS.filter((d) => d.active !== false);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [brokenBgIds, setBrokenBgIds] = useState({});
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (paused || reducedMotion || deals.length <= 1) return undefined;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % deals.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [paused, reducedMotion, deals.length]);

  const currentIndex = deals.length > 0 ? index % deals.length : 0;
  const current = deals[currentIndex] || null;

  if (deals.length === 0 || !current) return null;

  function handlePrev() {
    setIndex((prev) => (prev - 1 + deals.length) % deals.length);
  }

  function handleNext() {
    setIndex((prev) => (prev + 1) % deals.length);
  }

  return (
    <div
      className="w-full max-w-2xl mt-5 sm:mt-6"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setPaused(false);
        }
      }}
      aria-roledescription="carousel"
      aria-label="Featured Property Care Deals"
    >
      <div className="relative overflow-hidden bg-[#141414] border border-[#D4AF37]/30 rounded-xl px-4 py-3.5 sm:px-5 sm:py-4 shadow-xl text-left">
        {/* Card-Only Background Image Stack */}
        <div className="absolute inset-0 z-0 pointer-events-none" aria-hidden="true">
          {deals.map((deal, i) => {
            if (!deal.bgImage || brokenBgIds[deal.id]) return null;
            const isActive = i === currentIndex;
            return (
              <img
                key={deal.id}
                src={deal.bgImage}
                alt=""
                loading={i === 0 ? 'eager' : 'lazy'}
                onError={() => setBrokenBgIds((prev) => ({ ...prev, [deal.id]: true }))}
                className={`absolute inset-0 w-full h-full object-cover object-center ${
                  reducedMotion ? '' : 'transition-opacity duration-1000 ease-in-out'
                } ${isActive ? 'opacity-100' : 'opacity-0'}`}
              />
            );
          })}
        </div>

        {/* Card-Only Dark Readability Scrim */}
        <div
          className="absolute inset-0 z-10 pointer-events-none bg-[#0A0A0A]/80 sm:bg-gradient-to-r sm:from-[#0A0A0A]/90 sm:via-[#0A0A0A]/75 sm:to-[#0A0A0A]/65"
          aria-hidden="true"
        />

        <div className="relative z-20">
          <div
            key={current.id}
            className="min-h-[84px] sm:min-h-[76px] flex flex-col justify-between transition-opacity duration-500"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/40">
                    {current.badge}
                  </span>
                  <h2 className="text-sm sm:text-base font-heading font-bold text-white tracking-wide m-0">
                    {current.title}
                  </h2>
                </div>
                <p className="text-xs text-[#CBD5E1] leading-snug m-0 line-clamp-2 sm:line-clamp-1">
                  {current.description}
                </p>
              </div>

              <Link
                to={current.to}
                className="shrink-0 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-[#D4AF37] hover:text-white transition-colors whitespace-nowrap pt-1 sm:pt-0"
              >
                <span>{current.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Controls: Prev/Next + Dots */}
          {deals.length > 1 && (
            <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-white/15">
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Select deal">
                {deals.map((d, i) => {
                  const isActive = i === currentIndex;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`View deal ${i + 1}: ${d.title}`}
                      onClick={() => setIndex(i)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        isActive ? 'w-5 bg-[#D4AF37]' : 'w-1.5 bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous deal"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-md bg-white/10 hover:bg-white/15 text-[#CBD5E1] hover:text-[#D4AF37] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next deal"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-md bg-white/10 hover:bg-white/15 text-[#CBD5E1] hover:text-[#D4AF37] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
