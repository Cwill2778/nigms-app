import { useState, useEffect } from 'react';
import useScrollReveal from '../hooks/useScrollReveal';
import usePageMeta from '../hooks/usePageMeta';
import { supabase } from '../lib/supabase';
import { Link } from 'react-router-dom';

const ADDITIONAL_FAQS = [
  {
    question: 'Do you charge for estimates?',
    answer: 'Yes, we charge $100 for onsite evaluations, and if you approve the work within 30 days we credit 100% of that fee toward your bill. Over-the-phone and photo estimates that do not require an onsite visit are free.'
  }
];

function FAQ() {
  useScrollReveal();
  usePageMeta(
    'FAQ | Nailed It Property Solutions | Rome, GA',
    'Find answers to common questions about our property maintenance services, subscription plans, and service area in Rome, GA.'
  );

  const [faqs, setFaqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [openIndex, setOpenIndex] = useState(null);

  useEffect(() => {
    let active = true;
    supabase
      .from('faqs')
      .select('*')
      .eq('published', true)
      .order('sort_order')
      .then(({ data }) => {
        if (!active) return;
        const dbFaqs = data || [];
        const hasEstimateFaq = dbFaqs.some((f) => (f?.question || '').toLowerCase().includes('estimate'));
        const combined = hasEstimateFaq ? dbFaqs : [...dbFaqs, ...ADDITIONAL_FAQS];
        const seen = new Set();
        const deduped = combined.filter((item) => {
          const key = (item?.question || '').trim().toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setFaqs(deduped);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Error loading FAQs:', err);
        if (active) {
          setFaqs(ADDITIONAL_FAQS);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, []);

  const filteredFaqs = faqs.filter(
    (faq) =>
      (faq?.question || '').toLowerCase().includes(search.toLowerCase()) ||
      (faq?.answer || '').toLowerCase().includes(search.toLowerCase())
  );

  const toggleItem = (index) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-16 page-fade-in min-h-[70vh]">
      <section className="text-center mb-12 reveal">
        <h1 className="text-4xl md:text-6xl text-white font-heading font-bold uppercase tracking-wider mb-6">Frequently Asked Questions</h1>
        <p className="text-lg text-[#a0a0a0] max-w-2xl mx-auto">
          Got a question? We've got answers. Search below or browse our
          most common questions.
        </p>
      </section>

      <div className="mb-12 max-w-2xl mx-auto">
        <input
          type="text"
          placeholder="Search questions..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setOpenIndex(null); }}
          aria-label="Search frequently asked questions"
          className="w-full bg-[#111111] border-none rounded-md p-4 text-white text-lg shadow-[inset_4px_4px_8px_rgba(0,0,0,0.6),inset_-2px_-2px_6px_rgba(255,255,255,0.03)] focus:outline-none focus:ring-2 focus:ring-brand-gold transition-shadow"
        />
      </div>

      <div className="space-y-4">
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="rounded-lg bg-[#111111] border border-white/10 px-6 py-5 flex items-center justify-between animate-pulse">
                <div className="h-4 w-2/3 bg-white/10 rounded" />
                <div className="h-4 w-4 bg-brand-gold/30 rounded-full" />
              </div>
            ))}
          </div>
        ) : filteredFaqs.length > 0 ? (
          filteredFaqs.map((faq, index) => {
            const isOpen = openIndex === index;
            return (
              <div
                className={`bg-[#111111] rounded-lg overflow-hidden border border-white/10 shadow-[8px_8px_16px_rgba(0,0,0,0.6),-4px_-4px_12px_rgba(255,255,255,0.02)] transition-colors ${isOpen ? 'border-brand-gold/50' : ''}`}
                key={index}
              >
                <button
                  className="w-full text-left px-6 py-5 flex justify-between items-center focus:outline-none"
                  onClick={() => toggleItem(index)}
                  aria-expanded={isOpen}
                >
                  <span className="text-xl font-heading font-bold text-white uppercase tracking-wide pr-4">{faq.question}</span>
                  <span className={`text-2xl text-brand-gold transition-transform duration-300 ${isOpen ? 'rotate-45' : ''}`}>+</span>
                </button>
                
                <div className={`px-6 overflow-hidden transition-all duration-300 ease-in-out ${isOpen ? 'max-h-96 pb-6 opacity-100' : 'max-h-0 opacity-0'}`}>
                  <p className="text-[#a0a0a0] leading-relaxed">{faq.answer}</p>
                </div>
              </div>
            );
          })
        ) : (
          <p className="text-center text-[#a0a0a0] italic py-8">
            No questions found matching "{search}". Try a different search or <Link to="/contact" className="text-brand-gold hover:underline">contact us</Link> directly.
          </p>
        )}
      </div>
    </div>
  );
}

export default FAQ;
