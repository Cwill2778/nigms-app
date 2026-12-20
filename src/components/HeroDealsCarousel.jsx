import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';

// eslint-disable-next-line react-refresh/only-export-components
export const HERO_DEALS = [
  {
    id: 'honey-do-149',
    active: true,
    badge: 'POPULAR PICK',
    code: 'KNOCKOUT',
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
    code: 'RESCUE50',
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
    code: 'VAULT5',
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
    code: 'SPLIT25',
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
    code: 'BONUSHR',
    title: 'Get 1 Free Bonus Hour on 5-Hr & 10-Hr Labor Packs',
    description:
      'Lock in discounted skilled labor rates—banked hours stay valid for 12 months and track live in your Client Portal.',
    ctaLabel: 'View Labor Packs & Plans',
    to: '/plans',
    bgImage: '/images/hero-deals/labor-pack-bonus.jpg',
  },
  {
    id: 'turnover-48hr',
    active: true,
    badge: 'FOR LANDLORDS',
    code: '48HR',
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
  const [touchStartX, setTouchStartX] = useState(null);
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
    }, 10000);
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

  function handleTouchStart(e) {
    setTouchStartX(e.changedTouches?.[0]?.clientX ?? null);
  }

  function handleTouchEnd(e) {
    if (touchStartX === null) return;
    const endX = e.changedTouches?.[0]?.clientX ?? touchStartX;
    const delta = endX - touchStartX;
    setTouchStartX(null);
    if (Math.abs(delta) < 40) return;
    if (delta > 0) handlePrev();
    else handleNext();
  }

  return (
    <div
      className="w-full max-w-5xl mt-3 sm:mt-4"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setPaused(false);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-roledescription="carousel"
      aria-label="Featured Property Care Deals"
    >
      {/* 60/40 Split Card (Mobile: stacked top photo + dark content panel) */}
      <div className="grid grid-cols-1 md:grid-cols-12 bg-[#141414] rounded-2xl border border-[#D4AF37]/35 shadow-[0_12px_36px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Left Column (7 cols / ~60% on desktop): Solid #141414 Content Panel */}
        <div className="order-last md:order-first md:col-span-7 p-5 sm:p-7 md:p-8 flex flex-col justify-center text-left min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 mb-3">
            <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/45">
              {current.badge}
            </span>
            {current.code && (
              <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#0A0A0A] text-neutral-200 border border-white/15">
                Code: {current.code}
              </span>
            )}
          </div>

          <h2 className="font-serif font-heading text-xl md:text-2xl font-semibold text-white leading-snug mb-2">
            {current.title}
          </h2>

          <p className="text-sm md:text-[15px] text-neutral-300 leading-relaxed mb-5">
            {current.description}
          </p>

          <div>
            <Link
              to={current.to}
              className="w-full md:w-auto inline-flex items-center justify-center gap-2 rounded-full border border-[#D4AF37]/75 bg-[#0A0A0A] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0A0A] transition whitespace-nowrap"
            >
              <span>{current.ctaLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </Link>
          </div>
        </div>

        {/* Right Column (5 cols / ~40% on desktop): Unobstructed Photo */}
        <div className="order-first md:order-last md:col-span-5 relative h-44 md:h-auto md:min-h-[250px] bg-[#141414] overflow-hidden">
          {deals.map((deal, i) => {
            if (!deal.bgImage || brokenBgIds[deal.id]) return null;
            const isActive = i === currentIndex;
            return (
              <img
                key={deal.id}
                src={deal.bgImage}
                alt={deal.title}
                loading={i === 0 ? 'eager' : 'lazy'}
                onError={() => setBrokenBgIds((prev) => ({ ...prev, [deal.id]: true }))}
                className={`absolute inset-0 w-full h-full object-cover object-center ${
                  reducedMotion ? '' : 'transition-opacity duration-700 ease-in-out'
                } ${isActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
              />
            );
          })}
          {/* Subtle left-edge blend into #141414 on desktop */}
          <div
            className="hidden md:block absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[#141414] to-transparent pointer-events-none"
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Centered Carousel Controls Below Card */}
      {deals.length > 1 && (
        <div className="mt-4 flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous deal"
            className="w-9 h-9 inline-flex items-center justify-center bg-[#141414] border border-white/15 hover:border-[#D4AF37]/60 text-white rounded-full transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2" role="tablist" aria-label="Select deal">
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
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    isActive ? 'w-6 bg-[#D4AF37]' : 'w-2 bg-white/30 hover:bg-white/60'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleNext}
            aria-label="Next deal"
            className="w-9 h-9 inline-flex items-center justify-center bg-[#141414] border border-white/15 hover:border-[#D4AF37]/60 text-white rounded-full transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
