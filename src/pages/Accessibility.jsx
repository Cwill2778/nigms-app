import useScrollReveal from '../hooks/useScrollReveal';
import usePageMeta from '../hooks/usePageMeta';
import { SITE_CONFIG } from '../config/site';

function Accessibility() {
  useScrollReveal();
  usePageMeta(
    'Accessibility Statement | Nailed It Property Solutions',
    'Nailed It Property Solutions LLC is committed to WCAG 2.1 Level AA digital accessibility for all Rome & Floyd County visitors.'
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-16 page-fade-in text-white">
      <section className="text-center mb-16 reveal">
        <h1 className="text-4xl md:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">
          Accessibility Statement
        </h1>
        <div className="h-1 w-20 bg-brand-gold mx-auto mb-6"></div>
        <p className="text-lg text-[#CBD5E1] max-w-2xl mx-auto">
          Our commitment to making our website and Client Portal accessible to every homeowner and property manager.
        </p>
      </section>

      <section className="bg-[#111111] p-8 md:p-12 rounded-xl border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6)] reveal space-y-6 leading-relaxed text-sm md:text-base text-[#e2e8f0]">
        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">
            WCAG 2.1 Level AA Commitment
          </h2>
          <p>
            Nailed It Property Solutions LLC is committed to ensuring digital accessibility for people with disabilities. We continually improve the user experience for everyone and apply relevant accessibility standards, targeting conformance with the <strong className="text-white">Web Content Accessibility Guidelines (WCAG) 2.1 Level AA</strong>.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-heading font-bold uppercase text-brand-gold mb-3">
            Need Assistance or Encountered a Barrier?
          </h2>
          <p className="mb-3">
            If you experience any difficulty accessing content, completing a service request, or using any feature on naileditpropertysolutions.com, please contact us directly and we will gladly assist you by phone or email:
          </p>
          <p className="text-sm text-[#CBD5E1] font-number">
            Phone:{' '}
            <a href={SITE_CONFIG.phoneHref} className="text-brand-gold hover:underline font-bold">
              {SITE_CONFIG.phoneDisplay}
            </a>
            <br />
            Email:{' '}
            <a href={`mailto:${SITE_CONFIG.email}`} className="text-brand-gold hover:underline font-bold">
              {SITE_CONFIG.email}
            </a>
          </p>
        </div>
      </section>
    </div>
  );
}

export default Accessibility;
