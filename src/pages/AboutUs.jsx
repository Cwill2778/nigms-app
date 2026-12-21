import { Link } from 'react-router-dom';
import { ShieldCheck, FileCheck2, Award, ArrowRight } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import portrait from '../assets/charlesImg.jpg';
import working1 from '../assets/CharlesWorking1.jpg';
import working2 from '../assets/CharlesWorking2.jpg';
import working3 from '../assets/charlesAtWorkIII.jpg';

function AboutUs() {
  useScrollToTop();
  usePageMeta(
    'About Nailed It Property Solutions | Insured & Trusted Rome Property Maintenance',
    'Discover why Rome & Floyd County, GA trusts Nailed It Property Solutions LLC for insured, transparent home repairs and property maintenance.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen pb-24">
      <section className="max-w-6xl mx-auto px-4 py-16">

        {/* Intro & Credentials */}
        <div className="text-center mb-16">
          <h1 className="text-4xl md:text-5xl lg:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">
            About Nailed It Property Solutions
          </h1>
          <div className="h-1 w-24 bg-brand-gold mx-auto mb-8"></div>
          <p className="text-base sm:text-lg text-brand-gold font-heading font-bold uppercase tracking-wider mb-3">
            Repairs You Don&apos;t Have to Babysit&mdash;and Proof You Can Keep.
          </p>
          <p className="text-lg text-[#CBD5E1] max-w-3xl mx-auto leading-relaxed">
            Founded by Charles Willis, Nailed It Property Solutions LLC delivers dependable craftsmanship, upfront flat-rate pricing, and audit-grade service documentation for homeowners and landlords across Northwest Georgia.
          </p>
        </div>

        {/* Founder Bio & Portrait */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center bg-[#111111] border border-white/10 p-8 md:p-12 rounded-xl shadow-2xl mb-16">
          <div className="order-2 lg:order-1 flex flex-col">
            <div className="overflow-hidden rounded-xl border border-white/15 shadow-2xl">
              <img
                src={portrait}
                alt="Charles Willis, Owner & Field Operations"
                className="w-full h-auto object-cover block"
              />
            </div>
            <div className="mt-4 bg-[#0A0A0A] border border-brand-gold/60 px-5 py-3.5 rounded-lg flex items-center justify-between shadow-lg">
              <div>
                <p className="text-white font-heading font-bold uppercase tracking-wider text-base">Charles Willis</p>
                <p className="text-brand-gold text-xs font-bold uppercase tracking-widest">Owner &amp; Field Operations</p>
              </div>
              <span className="text-xs text-[#CBD5E1] font-body uppercase tracking-wider hidden sm:inline">Rome, GA</span>
            </div>
          </div>

          <div className="order-1 lg:order-2">
            <h2 className="text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider mb-6">
              Built on Trust. <span className="block text-brand-gold mt-2">Driven by Craftsmanship.</span>
            </h2>
            <div className="h-1 w-16 bg-brand-gold mb-8"></div>
            <p className="text-lg text-[#CBD5E1] leading-relaxed mb-6">
              Charles Willis is a skilled tradesman and Rome, GA native who built Nailed It Property Solutions to fix an industry plagued by unreliability.
            </p>
            <p className="text-md text-[#e2e8f0] leading-relaxed mb-6 border-l-4 border-brand-gold pl-6 italic">
              &ldquo;I started this company because I saw too many homeowners getting ghosted by contractors, overcharged for simple fixes, or left with sub-par work. I wanted to bring professionalism and transparency back to the trades.&rdquo;
            </p>
            <p className="text-md text-[#CBD5E1] leading-relaxed">
              With a diverse background in heavy equipment operation, fine carpentry, and comprehensive property management, Charles brings a sharp diagnostic eye to everyday home maintenance while maintaining an unwavering standard for finish details.
            </p>
          </div>
        </div>

        {/* Insurance, Warranty & Compliance Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
          <div className="bg-[#111111] border border-brand-gold/40 rounded-xl p-8 shadow-xl flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-5">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-brand-gold mb-1.5">
                Insured &amp; Verified &mdash; Next Insurance
              </span>
              <h2 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-3 font-number">
                $1M Commercial General Liability + E&amp;O
              </h2>
              <p className="text-sm text-[#CBD5E1] leading-relaxed mb-5">
                Fully insured local team serving <strong className="text-white">Rome &amp; Floyd County</strong>. Instant Certificates of Insurance (COI) and Additional Insured endorsements are available upon request for homeowners, HOAs, and property managers.
              </p>
            </div>
            <a
              href="mailto:info@naileditpropertysolutions.com?subject=Certificate%20of%20Insurance%20(COI)%20Request"
              className="inline-flex items-center gap-1.5 w-fit px-3.5 py-2 rounded-md border border-brand-gold/50 bg-[#0A0A0A] hover:bg-brand-gold hover:text-[#0A0A0A] text-brand-gold text-xs font-bold uppercase tracking-wider transition-colors"
            >
              <span>Request Instant COI</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="bg-[#111111] border border-brand-gold/40 rounded-xl p-8 shadow-xl">
            <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-5">
              <FileCheck2 className="w-6 h-6" />
            </div>
            <h2 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-3">90-Day Workmanship Warranty</h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              We stand behind our work with a <span className="font-number font-bold text-white">90-day</span> workmanship guarantee and verified digital service logs in The Vault with scannable audit barcodes.
            </p>
          </div>

          <div className="bg-[#111111] border border-brand-gold/40 rounded-xl p-8 shadow-xl">
            <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-5">
              <Award className="w-6 h-6" />
            </div>
            <h2 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-3">O.C.G.A. &sect; 43-41 &amp; Trade Partners</h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              Residential preventative maintenance and repair specialists operating under Georgia O.C.G.A. &sect; 43-41, coordinating directly with licensed and insured trade contractors whenever permitted electrical, plumbing, HVAC, or structural work is needed.
            </p>
          </div>
        </div>

        {/* Action Gallery */}
        <div className="bg-[#111111] border border-white/10 py-14 px-6 rounded-xl shadow-2xl">
          <div className="max-w-6xl mx-auto">
            <h2 className="text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider mb-6 text-center">
              Our Work Speaks For Itself
            </h2>
            <div className="h-1 w-24 bg-brand-gold mx-auto mb-12"></div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="rounded-lg overflow-hidden border border-white/10 shadow-xl group">
                <img src={working1} alt="Charles working on site" className="w-full h-64 object-cover transition-transform duration-500 group-hover:scale-105" />
                <div className="bg-[#0A0A0A] p-4 border-t border-brand-gold/30">
                  <p className="text-white font-heading font-bold uppercase tracking-wider text-sm">Roofing &amp; Exterior Work</p>
                </div>
              </div>
              <div className="rounded-lg overflow-hidden border border-white/10 shadow-xl group">
                <img src={working2} alt="Charles executing precision woodwork" className="w-full h-64 object-cover transition-transform duration-500 group-hover:scale-105" />
                <div className="bg-[#0A0A0A] p-4 border-t border-brand-gold/30">
                  <p className="text-white font-heading font-bold uppercase tracking-wider text-sm">Precision Carpentry</p>
                </div>
              </div>
              <div className="rounded-lg overflow-hidden border border-white/10 shadow-xl group">
                <img src={working3} alt="Charles reviewing plans" className="w-full h-64 object-cover transition-transform duration-500 group-hover:scale-105" />
                <div className="bg-[#0A0A0A] p-4 border-t border-brand-gold/30">
                  <p className="text-white font-heading font-bold uppercase tracking-wider text-sm">Onsite Diagnostics &amp; Repairs</p>
                </div>
              </div>
            </div>

            <div className="text-center mt-12">
              <Link to="/contact" className="inline-flex items-center gap-2 text-brand-gold hover:text-white font-bold uppercase tracking-widest border-b-2 border-transparent hover:border-brand-gold transition-colors text-lg">
                <span>Start Your Project</span>
                <ArrowRight className="w-5 h-5" />
              </Link>
            </div>
          </div>
        </div>

      </section>
    </div>
  );
}

export default AboutUs;
