import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  Wrench,
  Siren,
  ClipboardCheck,
  ShieldCheck,
  Award,
  UserCheck,
  MapPin,
  HelpCircle,
  ArrowRight,
  Phone,
  Clock,
  CheckCircle2,
  X,
} from 'lucide-react';
import useScrollReveal from '../hooks/useScrollReveal';
import usePageMeta from '../hooks/usePageMeta';
import { SITE_CONFIG } from '../config/site';
import heroImage from '../assets/skyOverRome.jpg';
import NameYourPrice from '../components/NameYourPrice';
import TestimonialCarousel from '../components/TestimonialCarousel';
import QuickReviewForm from '../components/QuickReviewForm';
import VaultShowcase from '../components/VaultShowcase';
import HeroDealsCarousel from '../components/HeroDealsCarousel';
import BeforeAfterGallery from '../components/BeforeAfterGallery';

function Home() {
  useScrollReveal();
  usePageMeta(
    'Property Maintenance & Home Repairs Rome, GA | Nailed It Property Solutions',
    'Trusted residential repairs, appliance diagnostics, rental turnovers, and 24/7 emergency maintenance in Rome & Floyd County, GA. Free photo estimates.'
  );
  const [evalModalOpen, setEvalModalOpen] = useState(false);

  useEffect(() => {
    if (!evalModalOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setEvalModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [evalModalOpen]);

  return (
    <div className="w-full bg-[#0A0A0A] text-white">

      {/* FULL-BLEED HERO SECTION */}
      <section
        className="relative w-full flex flex-col items-center justify-center bg-cover bg-center text-center px-4 pt-10 pb-8 md:pt-14 md:pb-12"
        style={{ backgroundImage: `url(${heroImage})` }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/65 to-[#0A0A0A]"></div>

        <div className="relative z-10 max-w-5xl mx-auto flex flex-col items-center w-full">
          <h1 className="max-w-4xl text-balance text-[1.65rem] sm:text-3xl md:text-4xl lg:text-[3.1rem] text-brand-gold font-heading font-bold uppercase tracking-wide leading-tight mb-3 md:mb-4 drop-shadow-2xl">
            The Last Repair Number <br className="hidden sm:inline" />You&apos;ll Ever Save.
          </h1>

          <p className="text-sm sm:text-base md:text-lg text-white/95 font-body font-medium mb-6 md:mb-7 tracking-wide drop-shadow-md max-w-2xl">
            Repairs you don&apos;t have to babysit&mdash;backed by a 90-day workmanship warranty and photo-verified Vault logs.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-4 w-full sm:w-auto">
            <Link
              to="/contact#estimate-form"
              data-track="Hero: Free Photo/Video Estimate"
              className="min-h-[44px] inline-flex items-center justify-center gold-gradient text-[#0A0A0A] font-body font-bold tracking-wider sm:tracking-widest text-xs sm:text-sm uppercase px-6 sm:px-10 py-3.5 sm:py-4 rounded-full hover:scale-105 transition-transform shadow-[0_10px_30px_rgba(197,160,89,0.25)]"
            >
              GET A FREE PHOTO / VIDEO ESTIMATE
            </Link>
            <button
              type="button"
              onClick={() => setEvalModalOpen(true)}
              data-track="Hero: $100 Onsite Evaluation"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 bg-[#111111]/90 hover:bg-[#1a1a1a] border border-brand-gold/60 text-brand-gold font-body font-bold tracking-wider sm:tracking-widest text-xs uppercase px-6 sm:px-7 py-3.5 sm:py-4 rounded-full hover:scale-105 transition-transform font-number cursor-pointer"
            >
              <CalendarCheck className="w-4 h-4 shrink-0" />
              <span>$100 Onsite Evaluation by Charles</span>
            </button>
          </div>

          <p className="mt-4 text-xs sm:text-sm text-[#CBD5E1] font-body font-number">
            $100 diagnostic credited within 30 days &bull; Own rentals or investment properties?{' '}
            <Link to="/landlords" className="text-brand-gold hover:underline font-semibold whitespace-nowrap">
              View Landlord &amp; Portfolio Solutions &rarr;
            </Link>
          </p>
        </div>
      </section>

      {/* 24/7 EMERGENCY PROOF & TRANSPARENT DISPATCH STRIP */}
      <section aria-label="24/7 Emergency Response Guarantees" className="relative z-20 bg-[#0A0A0A] pt-3 pb-4 px-4">
        <div className="max-w-[1400px] mx-auto">
          <div className="bg-[#111111] border border-brand-gold/35 rounded-xl px-4 py-3.5 sm:px-6 sm:py-4 shadow-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="space-y-1.5 text-left">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-body">
                <span className="inline-flex items-center gap-1.5 text-brand-gold font-bold uppercase tracking-wider">
                  <Siren className="w-3.5 h-3.5 shrink-0" />
                  <span>24/7 Emergency Stabilization</span>
                </span>
                <span className="text-white/25 hidden sm:inline">&bull;</span>
                <span className="inline-flex items-center gap-1 text-white font-semibold font-number">
                  <Clock className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                  <span>15-Min Emergency Callback</span>
                </span>
                <span className="text-white/25 hidden sm:inline">&bull;</span>
                <span className="text-emerald-300 font-semibold font-number">
                  2-Hr Guaranteed Arrival + 30-Min Arrival Text
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#CBD5E1] font-number leading-relaxed">
                <strong className="text-white">Door/Lock Securing from $135 &bull; Leak Shutoff from $150 &bull; Board-Up/Tarping from $195</strong>
                <span className="text-white/30 mx-1.5">|</span>
                <span>After-Hours Dispatch Fee: <strong className="text-brand-gold">$150</strong> (50% off for Advanced &bull; Waived for Premier)</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={SITE_CONFIG.phoneHref}
                data-track="Emergency Strip: Call Now"
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 gold-gradient text-[#0A0A0A] font-number font-bold uppercase tracking-wider text-xs px-4 py-2 rounded-lg hover:opacity-90 transition-opacity"
              >
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>Call {SITE_CONFIG.phoneDisplay}</span>
              </a>
              <Link
                to="/services/emergency-maintenance"
                className="min-h-[40px] inline-flex items-center justify-center gap-1 border border-white/15 hover:border-brand-gold text-[#CBD5E1] hover:text-brand-gold font-body font-bold uppercase tracking-wider text-[11px] px-3.5 py-2 rounded-lg transition-colors"
              >
                <span>Emergency Details</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* $100 ONSITE EVALUATION SUMMARY MODAL */}
      {evalModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEvalModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="onsite-eval-modal-title"
        >
          <div
            className="bg-[#111111] border border-brand-gold/50 rounded-2xl max-w-lg w-full p-6 sm:p-8 shadow-2xl text-left relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setEvalModalOpen(false)}
              aria-label="Close evaluation details"
              className="absolute top-4 right-4 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-white/15 text-[#CBD5E1] hover:text-white hover:border-brand-gold cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-brand-gold bg-brand-gold/10 border border-brand-gold/30 px-3 py-1 rounded-full mb-3">
              <CalendarCheck className="w-3.5 h-3.5" />
              <span>In-Person Diagnostic Visit</span>
            </span>

            <h2 id="onsite-eval-modal-title" className="text-2xl font-heading font-bold uppercase tracking-wider text-white mb-2 font-number">
              $100 Onsite Evaluation by Charles
            </h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed mb-5">
              When photos aren&apos;t enough, Charles visits your Rome or Floyd County property in person to inspect, troubleshoot, and build a clear flat-rate repair plan.
            </p>

            <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 mb-5 space-y-2.5 text-sm text-[#e2e8f0]">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-gold mb-1">What&apos;s Included:</p>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                <span>Hands-on onsite inspection &amp; troubleshooting by Owner Charles Willis</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                <span>Upfront flat-rate repair quote &amp; prioritized scope recommendations</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                <span>Photo-documented evaluation logged in your private Property Vault</span>
              </div>
              <div className="flex items-start gap-2.5 pt-2 border-t border-white/10">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span className="text-emerald-300 font-semibold font-number">
                  100% Credited: Your full $100 fee is credited toward your completed repair when approved within 30 days.
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Link
                to="/checkout?tier=diagnostic"
                onClick={() => setEvalModalOpen(false)}
                className="min-h-[44px] flex-1 gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs sm:text-sm px-5 py-3 rounded-lg inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity shadow-lg font-number"
              >
                <span>Proceed to $100 Booking</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/contact#estimate-form"
                onClick={() => setEvalModalOpen(false)}
                className="min-h-[44px] border border-white/20 hover:border-brand-gold text-[#CBD5E1] hover:text-white font-heading font-bold uppercase tracking-wider text-xs px-4 py-3 rounded-lg inline-flex items-center justify-center transition-colors"
              >
                Free Photo Estimate
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* STANDOUT DEALS CAROUSEL BAND */}
      <section aria-label="Featured Property Care Deals" className="relative z-20 bg-[#0A0A0A] pt-1 pb-6 md:pt-2 md:pb-8 px-4 border-b border-white/5">
        <div className="max-w-[1400px] mx-auto flex justify-center">
          <HeroDealsCarousel />
        </div>
      </section>

      {/* MAIN BODY SECTION */}
      <section className="relative z-20 pt-8 pb-12 md:pt-12 md:pb-20 px-4 bg-[#0A0A0A]">
        <div className="max-w-[1400px] mx-auto space-y-16 md:space-y-24">

          {/* 4 CORE SERVICE CARDS */}
          <div>
            <div className="text-center mb-12">
              <h2 className="font-body font-bold text-sm uppercase tracking-[0.3em] text-white">
                COMPREHENSIVE PROPERTY CARE
              </h2>
              <p className="text-sm sm:text-base text-brand-gold font-heading font-bold uppercase tracking-wider mt-2">
                Too Small for a General Contractor. Too Important to Cut Corners.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
              <Link to="/maintenance-plans" className="bg-[#111111] rounded-lg p-10 flex flex-col items-center text-center shadow-2xl relative overflow-hidden group border border-white/10 hover:border-brand-gold/50 transition-colors">
                <div className="absolute top-0 left-0 w-32 h-32 bg-brand-gold opacity-5 rounded-full blur-2xl group-hover:opacity-10 transition-opacity"></div>
                <div className="w-14 h-14 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6 group-hover:scale-110 transition-transform">
                  <CalendarCheck className="w-7 h-7" />
                </div>
                <h3 className="text-white font-body font-bold text-sm uppercase tracking-widest leading-relaxed">PREVENTATIVE<br />MAINTENANCE</h3>
                <p className="text-[#CBD5E1] text-xs mt-4 leading-relaxed">Scheduled inspections and seasonal tasks to catch issues before they become emergencies.</p>
              </Link>

              <Link to="/services/residential-repairs" className="bg-[#111111] rounded-lg p-10 flex flex-col items-center text-center shadow-2xl relative overflow-hidden group border border-white/10 hover:border-brand-gold/50 transition-colors">
                <div className="absolute top-0 right-0 w-32 h-32 bg-brand-gold opacity-5 rounded-full blur-2xl group-hover:opacity-10 transition-opacity"></div>
                <div className="w-14 h-14 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6 group-hover:scale-110 transition-transform">
                  <Wrench className="w-7 h-7" />
                </div>
                <h3 className="text-white font-body font-bold text-sm uppercase tracking-widest leading-relaxed">GENERAL<br />REPAIRS</h3>
                <p className="text-[#CBD5E1] text-xs mt-4 leading-relaxed">Dependable solutions for drywall, doors, trim, fixtures, hardware, and everyday home issues.</p>
              </Link>

              <Link to="/services/emergency-maintenance" className="bg-[#111111] rounded-lg p-10 flex flex-col items-center text-center shadow-2xl relative overflow-hidden group border border-white/10 hover:border-brand-gold/50 transition-colors">
                <div className="absolute bottom-0 left-0 w-32 h-32 bg-brand-gold opacity-5 rounded-full blur-2xl group-hover:opacity-10 transition-opacity"></div>
                <div className="w-14 h-14 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6 group-hover:scale-110 transition-transform">
                  <Siren className="w-7 h-7" />
                </div>
                <h3 className="text-white font-body font-bold text-sm uppercase tracking-widest leading-relaxed">24/7 EMERGENCY<br />RESPONSE</h3>
                <p className="text-[#CBD5E1] text-xs mt-4 leading-relaxed">Urgent support for leaks, broken entry points, and hazards to minimize property damage.</p>
              </Link>

              <Link to="/what-we-do" className="bg-[#111111] rounded-lg p-10 flex flex-col items-center text-center shadow-2xl relative overflow-hidden group border border-white/10 hover:border-brand-gold/50 transition-colors">
                <div className="absolute bottom-0 right-0 w-32 h-32 bg-brand-gold opacity-5 rounded-full blur-2xl group-hover:opacity-10 transition-opacity"></div>
                <div className="w-14 h-14 rounded-full bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-6 group-hover:scale-110 transition-transform">
                  <ClipboardCheck className="w-7 h-7" />
                </div>
                <h3 className="text-white font-body font-bold text-sm uppercase tracking-widest leading-relaxed">VERIFIED<br />SERVICE LOGS</h3>
                <p className="text-[#CBD5E1] text-xs mt-4 leading-relaxed">Detailed records and condition reports to support sales, refinancing, and insurance.</p>
              </Link>
            </div>
          </div>

          {/* WORKMANSHIP GUARANTEE & VERIFIED TRUST STRIP */}
          <div className="bg-[#111111] border border-brand-gold/35 rounded-2xl p-8 md:p-10 shadow-xl">
            <div className="text-center mb-8">
              <h2 className="font-heading font-bold text-2xl md:text-3xl text-brand-gold uppercase tracking-wider">
                Backed By Our Workmanship Guarantee
              </h2>
              <p className="text-sm text-[#CBD5E1] mt-2">
                No ghosting, no surprise hourly clocks—just accountable local craftsmanship.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-6 flex items-start gap-4">
                <div className="w-11 h-11 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-white font-heading font-bold uppercase tracking-wide text-base font-number">
                    {SITE_CONFIG.workmanshipGuarantee}
                  </h3>
                  <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed">
                    Every completed repair is backed by our written labor guarantee—if something isn&apos;t right, we make it right.
                  </p>
                </div>
              </div>

              <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-6 flex items-start gap-4">
                <div className="w-11 h-11 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-white font-heading font-bold uppercase tracking-wide text-base">
                    Insured &amp; COI Ready
                  </h3>
                  <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed">
                    Active general liability coverage with Certificates of Insurance (COI) available on request for homeowners and landlords.
                  </p>
                </div>
              </div>

              <Link to="/about" className="bg-[#0A0A0A] border border-white/10 hover:border-brand-gold/50 transition-colors rounded-xl p-6 flex items-start gap-4">
                <div className="w-11 h-11 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-white font-heading font-bold uppercase tracking-wide text-base">
                    Rome &amp; Floyd County Native
                  </h3>
                  <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed">
                    Owner-operated by {SITE_CONFIG.ownerName} ({SITE_CONFIG.ownerTitle})—a familiar local tradesman who stands behind every job.
                  </p>
                </div>
              </Link>
            </div>
          </div>

          {/* SEE INSIDE THE VAULT */}
          <VaultShowcase />

          {/* WHY NAILED IT VS. TYPICAL LOCAL HANDYMEN */}
          <section aria-label="Why Nailed It Comparison" className="bg-[#111111] border border-brand-gold/30 rounded-2xl p-6 sm:p-8 md:p-10 shadow-xl">
            <div className="text-center max-w-2xl mx-auto mb-7">
              <span className="text-xs font-bold uppercase tracking-widest text-brand-gold bg-brand-gold/10 px-3 py-1 rounded-full border border-brand-gold/30">
                The Difference
              </span>
              <h2 className="font-heading font-bold text-2xl md:text-3xl text-white uppercase tracking-wider mt-3">
                Why Nailed It vs. Typical Local Handymen
              </h2>
            </div>

            {/* Mobile Stacked Cards (< md) */}
            <div className="md:hidden space-y-3">
              {[
                {
                  label: 'Pricing',
                  typical: 'Guesswork quotes & surprise add-ons',
                  ours: 'Upfront rates, $100 diagnostic credited 100% to work & Budget Estimator.',
                },
                {
                  label: 'Quality & Proof',
                  typical: 'Verbal promises, no documentation',
                  ours: '90-Day Workmanship Warranty & photo-verified logs in The Vault.',
                },
                {
                  label: 'Communication',
                  typical: 'Missed calls, late arrivals & ghosting',
                  ours: 'Direct line (706) 237-8184, SMS arrival alerts & live Client Portal updates.',
                },
                {
                  label: 'Protection',
                  typical: 'Often uninsured or cash-only',
                  ours: (
                    <>
                      $1M General Liability + Contractors E&amp;O Insured.{' '}
                      <a
                        href="mailto:info@naileditpropertysolutions.com?subject=Certificate%20of%20Insurance%20(COI)%20Request"
                        className="text-brand-gold hover:underline font-semibold inline"
                      >
                        Request Instant COI &rarr;
                      </a>
                    </>
                  ),
                },
              ].map((row) => (
                <div key={row.label} className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 space-y-2">
                  <div className="text-xs font-heading font-bold uppercase tracking-wider text-brand-gold">
                    {row.label}
                  </div>
                  <div className="text-xs text-[#94A3B8]">
                    <span className="font-semibold text-red-400/90">Typical Handyman:</span> {row.typical}
                  </div>
                  <div className="text-xs text-white font-medium pt-1 border-t border-white/10">
                    <span className="font-bold text-brand-gold">Nailed It:</span> {row.ours}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop 2-Column Comparison Table (>= md) */}
            <div className="hidden md:block overflow-hidden rounded-xl border border-white/10 bg-[#0A0A0A]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-[#141414]">
                    <th className="py-3.5 px-5 text-xs font-heading font-bold uppercase tracking-wider text-[#94A3B8] w-44">Category</th>
                    <th className="py-3.5 px-5 text-xs font-heading font-bold uppercase tracking-wider text-[#94A3B8]">Typical Local Handyman</th>
                    <th className="py-3.5 px-5 text-xs font-heading font-bold uppercase tracking-wider text-brand-gold bg-brand-gold/[0.06] border-l border-brand-gold/25">Nailed It Property Solutions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-sm">
                  <tr>
                    <td className="py-4 px-5 font-heading font-bold text-white uppercase tracking-wide text-xs">Pricing</td>
                    <td className="py-4 px-5 text-[#94A3B8]">Guesswork quotes &amp; surprise add-ons</td>
                    <td className="py-4 px-5 text-white bg-brand-gold/[0.04] border-l border-brand-gold/25">
                      Upfront rates, <strong className="text-brand-gold">$100</strong> diagnostic credited 100% to work &amp; Budget Estimator.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-4 px-5 font-heading font-bold text-white uppercase tracking-wide text-xs">Quality &amp; Proof</td>
                    <td className="py-4 px-5 text-[#94A3B8]">Verbal promises, no documentation</td>
                    <td className="py-4 px-5 text-white bg-brand-gold/[0.04] border-l border-brand-gold/25">
                      <strong className="text-brand-gold">90-Day Workmanship Warranty</strong> &amp; photo-verified logs in <strong className="text-brand-gold">The Vault</strong>.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-4 px-5 font-heading font-bold text-white uppercase tracking-wide text-xs">Communication</td>
                    <td className="py-4 px-5 text-[#94A3B8]">Missed calls, late arrivals &amp; ghosting</td>
                    <td className="py-4 px-5 text-white bg-brand-gold/[0.04] border-l border-brand-gold/25">
                      Direct line <span className="font-number text-brand-gold font-semibold">(706) 237-8184</span>, SMS arrival alerts &amp; live Client Portal updates.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-4 px-5 font-heading font-bold text-white uppercase tracking-wide text-xs">Protection</td>
                    <td className="py-4 px-5 text-[#94A3B8]">Often uninsured or cash-only</td>
                    <td className="py-4 px-5 text-white bg-brand-gold/[0.04] border-l border-brand-gold/25">
                      <strong className="text-brand-gold">$1M General Liability + Contractors E&amp;O Insured</strong>{' '}
                      <a
                        href="mailto:info@naileditpropertysolutions.com?subject=Certificate%20of%20Insurance%20(COI)%20Request"
                        className="ml-1 text-xs font-bold text-brand-gold hover:underline inline"
                      >
                        Request Instant COI &rarr;
                      </a>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* BEFORE & AFTER PROJECT GALLERY */}
          <BeforeAfterGallery showLinkToResidential />

          {/* SECONDARY OPTION: BUDGET ESTIMATOR (NAME YOUR PRICE) */}
          <div className="bg-[#111111]/60 border border-white/10 rounded-2xl p-6 sm:p-10">
            <div className="text-center max-w-2xl mx-auto mb-4">
              <span className="text-xs font-bold uppercase tracking-widest text-brand-gold bg-brand-gold/10 px-3 py-1 rounded-full border border-brand-gold/30">
                Optional Budget Estimator
              </span>
              <h2 className="text-2xl md:text-3xl text-white font-heading font-bold uppercase tracking-wider mt-4 mb-2">
                Have a Set Budget? Try Our Budget Estimator
              </h2>
              <p className="text-sm text-[#CBD5E1]">
                Prefer to propose your target price first? Use the estimator below or{' '}
                <Link to="/contact" className="text-brand-gold hover:underline font-semibold">request a free photo estimate</Link>.
              </p>
            </div>
            <NameYourPrice hideTitle />
          </div>

          {/* CUSTOMER REVIEWS SECTION (2-Column: Testimonials Left + Leave Review Right) */}
          <div id="homepage-reviews" className="bg-[#111111] border border-white/10 rounded-xl py-12 px-6 md:px-10 scroll-mt-28">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-7">
                <h2 className="text-2xl md:text-3xl text-white font-heading font-bold uppercase tracking-wider mb-3 text-center">
                  What Rome Homeowners &amp; Landlords Say
                </h2>
                <div className="h-1 w-16 bg-brand-gold mx-auto mb-8"></div>
                <TestimonialCarousel />
                <div className="text-center mt-6">
                  <Link to="/reviews" className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-widest transition-colors">
                    <span>Read All Reviews</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-5">
                <QuickReviewForm />
              </div>
            </div>
          </div>

          {/* QUICK FAQ & ROME / FLOYD COUNTY SERVICE AREA */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-[#111111] border border-white/10 rounded-xl p-8">
              <div className="flex items-center gap-3 mb-4">
                <HelpCircle className="w-6 h-6 text-brand-gold" />
                <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider">Common Questions</h2>
              </div>
              <div className="space-y-4 text-sm text-[#CBD5E1] mb-6">
                <div>
                  <h3 className="text-white font-bold uppercase tracking-wide text-xs mb-1">How do estimates and diagnostics work?</h3>
                  <p>Online and photo estimates are free. When an in-person diagnostic is needed, there is a <span className="font-number font-semibold text-white">$100</span> onsite diagnostic fee that is credited <span className="font-number font-semibold text-white">100%</span> toward your completed repair if approved within 30 days.</p>
                </div>
                <div>
                  <h3 className="text-white font-bold uppercase tracking-wide text-xs mb-1">What are Verified Service Logs (The Vault)?</h3>
                  <p>Every job is logged in your Customer Portal with timestamps, technician notes, photos, and a scannable audit barcode for insurance, resale, or landlord records.</p>
                </div>
                <div>
                  <h3 className="text-white font-bold uppercase tracking-wide text-xs mb-1">Do you work with landlords &amp; property managers?</h3>
                  <p>Yes—we handle flat-rate make-ready turnovers, direct tenant scheduling, COI documentation, and multi-property labor blocks.</p>
                </div>
              </div>
              <Link to="/faq" className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-widest transition-colors">
                <span>View Full FAQ</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="bg-[#111111] border border-white/10 rounded-xl p-8">
              <div className="flex items-center gap-3 mb-4">
                <MapPin className="w-6 h-6 text-brand-gold" />
                <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider">Rome &amp; Floyd County Service Area</h2>
              </div>
              <p className="text-sm text-[#CBD5E1] mb-6 leading-relaxed">
                Locally operated out of Rome, Georgia with rapid dispatch across all Floyd County neighborhoods and ZIP codes:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                {SITE_CONFIG.serviceZips.map((item) => (
                  <div key={item.zip} className="bg-[#0A0A0A] border border-white/10 rounded-lg p-3 text-center">
                    <span className="block text-brand-gold font-bold font-number text-sm">{item.zip}</span>
                    <span className="block text-[11px] text-[#CBD5E1] mt-0.5">{item.area}</span>
                  </div>
                ))}
              </div>
              <Link to="/contact" className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-body font-bold text-xs uppercase tracking-widest transition-colors">
                <span>Check Availability for Your Address</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

        </div>
      </section>
    </div>
  );
}

export default Home;
