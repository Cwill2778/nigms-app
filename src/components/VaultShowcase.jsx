import { Link } from 'react-router-dom';
import { ShieldCheck, Camera, FileText, Cpu, QrCode, ArrowRight, CheckCircle2 } from 'lucide-react';
import kitchenWallBefore from '../assets/HarveyKitchenWallBefore.jpg';
import kitchenWallAfter from '../assets/HarveyKitchenWallAfter.jpg';

function VaultShowcase() {
  return (
    <section className="bg-[#111111] border border-brand-gold/30 rounded-2xl p-6 sm:p-10 md:p-12 shadow-2xl relative overflow-hidden">
      <div className="absolute -top-24 -right-24 w-72 h-72 bg-brand-gold/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative z-10">
        {/* Left Copy */}
        <div className="lg:col-span-5 space-y-5">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand-gold bg-brand-gold/10 px-3.5 py-1.5 rounded-full border border-brand-gold/30">
            <ShieldCheck className="w-4 h-4" />
            <span>Included With Every Service</span>
          </span>

          <h2 className="text-2xl sm:text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider leading-tight">
            See Inside <span className="text-brand-gold">The Vault</span>
          </h2>

          <p className="text-[#CBD5E1] text-sm sm:text-base leading-relaxed">
            Unlike typical handyman services, every completed repair, inspection, and banked labor hour is tracked in your Certified Property Dossier—giving you audit-grade proof of upkeep when it matters most.
          </p>

          <ul className="space-y-3 text-sm text-[#e2e8f0]">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
              <span><strong className="text-white">Certified Property Dossier:</strong> Exportable PDF maintenance timeline for resale, appraisals, and insurance.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
              <span><strong className="text-white">Banked Labor Hours Ledger:</strong> Track included plan hours and pre-paid labor blocks in real time.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
              <span><strong className="text-white">Appliance &amp; Asset Serial Registry:</strong> Model numbers, install dates, and warranty notes in one place.</span>
            </li>
          </ul>

          <div className="pt-2 flex flex-col sm:flex-row flex-wrap gap-3">
            <Link
              to="/signup"
              className="min-h-[44px] w-full sm:w-auto gold-gradient text-[#0A0A0A] font-body font-bold text-xs uppercase tracking-widest px-6 py-3 rounded-md hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-2 shadow-lg"
            >
              <span>Create Your Property Vault</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/what-we-do"
              className="min-h-[44px] w-full sm:w-auto border border-white/20 hover:border-brand-gold text-white hover:text-brand-gold font-body font-bold text-xs uppercase tracking-widest px-5 py-3 rounded-md transition-colors inline-flex items-center justify-center"
            >
              How Logs Work
            </Link>
          </div>
        </div>

        {/* Right Sample Report Mockup */}
        <div className="lg:col-span-7">
          <div className="bg-[#0A0A0A] border border-white/15 rounded-xl p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
            {/* Mockup Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4 mb-5">
              <div>
                <p className="text-[11px] font-number uppercase tracking-widest text-brand-gold font-bold">
                  Sample Verified Dossier &bull; WO-2026-0418
                </p>
                <h3 className="text-white font-heading font-bold text-lg uppercase tracking-wide mt-0.5">
                  North Rome Area (30161) &mdash; Complete Kitchen Overhaul (Apartment)
                </h3>
              </div>
              <div className="flex items-center gap-2 bg-emerald-950/50 border border-emerald-700/40 px-3 py-1.5 rounded-md">
                <QrCode className="w-4 h-4 text-emerald-400" />
                <span className="text-[11px] font-number font-bold text-emerald-300 uppercase">Verified Log</span>
              </div>
            </div>

            {/* Before & After Thumbnails */}
            <div className="grid grid-cols-2 gap-3 mb-5" data-project-id="WO-2026-0418">
              <div className="relative rounded-lg overflow-hidden border border-white/10 h-32 sm:h-40">
                <img
                  src={kitchenWallBefore}
                  alt="Before: North Rome Area (30161) apartment kitchen overhaul by Nailed It Property Solutions"
                  title="North Rome GA Apartment Kitchen Overhaul Before - Nailed It Property Solutions"
                  data-project-id="WO-2026-0418"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2 left-2 bg-black/80 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                  Before &bull; Oct 12
                </span>
                <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                  www.naileditpropertysolutions.com
                </span>
              </div>
              <div className="relative rounded-lg overflow-hidden border border-brand-gold/40 h-32 sm:h-40">
                <img
                  src={kitchenWallAfter}
                  alt="After: North Rome Area (30161) complete apartment kitchen overhaul by Nailed It Property Solutions"
                  title="North Rome GA Apartment Kitchen Overhaul After - Nailed It Property Solutions"
                  data-project-id="WO-2026-0418"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2 left-2 bg-brand-gold text-[#0A0A0A] text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                  After &bull; Oct 12
                </span>
                <span className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 bg-black/60 backdrop-blur-sm px-3 py-0.5 rounded-full text-xs text-white tracking-wide whitespace-nowrap pointer-events-none select-none">
                  www.naileditpropertysolutions.com
                </span>
              </div>
            </div>

            {/* Structured Log Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <div className="flex items-center gap-1.5 text-brand-gold font-bold uppercase tracking-wider mb-1 text-[11px]">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Scope &amp; Cost</span>
                </div>
                <p className="text-white font-semibold">Full cabinet, countertop, fixture &amp; appliance apartment overhaul</p>
                <p className="text-[#CBD5E1] font-number mt-1">Status: Verified Vault Record</p>
              </div>

              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <div className="flex items-center gap-1.5 text-brand-gold font-bold uppercase tracking-wider mb-1 text-[11px]">
                  <Cpu className="w-3.5 h-3.5" />
                  <span>Asset Record</span>
                </div>
                <p className="text-white font-semibold">GE 30&quot; Electric Range &amp; Hood</p>
                <p className="text-[#CBD5E1] font-number mt-1">Model: JB645RKSS &bull; Installed &amp; Logged</p>
              </div>

              <div className="bg-[#111111] border border-white/10 rounded-lg p-3">
                <div className="flex items-center gap-1.5 text-brand-gold font-bold uppercase tracking-wider mb-1 text-[11px]">
                  <Camera className="w-3.5 h-3.5" />
                  <span>Signed By</span>
                </div>
                <p className="text-white font-semibold">Charles Willis</p>
                <p className="text-[#CBD5E1] font-number mt-1">90-Day Warranty Active</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default VaultShowcase;
