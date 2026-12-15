import { Link } from 'react-router-dom';
import { ShieldCheck, FileCheck2, Award, ArrowRight } from 'lucide-react';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import working1 from '../assets/CharlesWorking1.jpg';
import working2 from '../assets/CharlesWorking2.jpg';
import working3 from '../assets/charlesAtWorkIII.jpg';

function AboutUs() {
  useScrollToTop();
  usePageMeta(
    'About Nailed It Property Solutions | Licensed & Insured Rome Handyman',
    'Discover why Rome & Floyd County, GA trusts Nailed It Property Solutions LLC for licensed, insured, and transparent home repairs and property maintenance.'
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

        {/* Licensing, Insurance & Compliance Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
          <div className="bg-[#111111] border border-brand-gold/40 rounded-xl p-8 shadow-xl">
            <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-5">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h2 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-3">$1M Insured Local Team</h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              Fully insured local team (<strong className="text-white">Rome &amp; Floyd County</strong>) backed by <span className="font-number font-semibold text-white">$1M</span> in Commercial General Liability &amp; Contractors E&amp;O coverage through Next Insurance.
            </p>
          </div>

          <div className="bg-[#111111] border border-brand-gold/40 rounded-xl p-8 shadow-xl">
            <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-5">
              <Award className="w-6 h-6" />
            </div>
            <h2 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-3">General Liability Insured</h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              Every job is backed by active commercial general liability coverage. Certificates of Insurance (COI) are available upon request for homeowners, HOAs, and property managers.
            </p>
          </div>

          <div className="bg-[#111111] border border-brand-gold/40 rounded-xl p-8 shadow-xl">
            <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-5">
              <FileCheck2 className="w-6 h-6" />
            </div>
            <h2 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-3">90-Day Workmanship Warranty</h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              We stand behind our work with a <span className="font-number font-bold text-white">90-day</span> workmanship guarantee and verified digital service logs with scannable audit barcodes.
            </p>
          </div>
        </div>

        {/* Insurance & Service Standards */}
        <div className="bg-[#111111] border border-brand-gold/40 rounded-xl p-6 sm:p-8 md:p-10 shadow-xl mb-16">
          <h2 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-4">
            Insurance &amp; Service Standards
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-[#CBD5E1] leading-relaxed">
            <div>
              <h3 className="text-white font-heading font-bold uppercase tracking-wide text-sm mb-1.5">
                Fully Insured Local Team
              </h3>
              <p>
                Nailed It Property Solutions is a locally owned, fully insured team proudly serving homeowners, landlords, and property managers across Rome &amp; Floyd County.
              </p>
            </div>
            <div className="bg-[#0A0A0A] border border-brand-gold/40 rounded-lg p-4">
              <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-brand-gold mb-1">
                Insured &amp; Verified &mdash; Next Insurance
              </span>
              <h3 className="text-white font-heading font-bold uppercase tracking-wide text-sm mb-1.5 font-number">
                $1,000,000 Commercial General Liability + Contractors E&amp;O
              </h3>
              <p className="text-xs text-[#CBD5E1] mb-3">
                Instant COI (and Additional Insured certificates for landlords/property managers) sent upon request.
              </p>
              <a
                href="mailto:info@naileditpropertysolutions.com?subject=Certificate%20of%20Insurance%20(COI)%20Request"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-brand-gold/50 bg-[#141414] hover:bg-brand-gold hover:text-[#0A0A0A] text-brand-gold text-xs font-bold uppercase tracking-wider transition-colors"
              >
                <span>Request Instant COI</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
            <div>
              <h3 className="text-white font-heading font-bold uppercase tracking-wide text-sm mb-1.5">
                O.C.G.A. &sect; 43-41 &amp; Trade Partners
              </h3>
              <p>
                Residential preventative maintenance and repair specialists operating under Georgia O.C.G.A. &sect; 43-41, coordinating directly with licensed and insured trade contractors whenever permitted electrical, plumbing, HVAC, or structural work is needed.
              </p>
            </div>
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
