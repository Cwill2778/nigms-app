import usePageMeta from '../hooks/usePageMeta';
import NameYourPrice from '../components/NameYourPrice';

function NameYourPricePage() {
  usePageMeta(
    'Budget Estimator | Nailed It Property Solutions Rome, GA',
    'Submit your home repair or property maintenance project and target budget ($175–$2,500). Honest craftsman solutions with transparent pricing in Rome & Floyd County.'
  );

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen py-12">
      <div className="max-w-4xl mx-auto px-4 mb-4 text-center">
        <span className="text-xs font-bold uppercase tracking-widest text-brand-gold bg-brand-gold/10 px-3 py-1 rounded-full border border-brand-gold/30">
          Project Budget Tool
        </span>
        <h1 className="text-4xl md:text-5xl font-heading font-bold uppercase tracking-wider text-white mt-4 mb-3">
          Budget Estimator
        </h1>
        <p className="text-xs sm:text-sm font-heading font-bold uppercase tracking-wider text-brand-gold mb-2">
          Too Small for a General Contractor. Too Important to Cut Corners.
        </p>
        <p className="text-[#CBD5E1] max-w-xl mx-auto text-sm">
          No pushy sales calls, no surprise fees. Tell us what you need fixed and what fits your budget. We respond within 2 business hours with an honest confirmation or counter-offer.
        </p>
      </div>

      <div className="max-w-4xl mx-auto px-4">
        <NameYourPrice hideTitle />
      </div>
    </div>
  );
}

export default NameYourPricePage;
