import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

const fallbackTestimonials = [
  { stars: 5, text: 'Charles repaired our back deck steps and replaced two sticking exterior doors the same week we called. Fair price and spotless finish work.', name: 'Marcus Thompson' },
  { stars: 5, text: 'We had three different contractors ghost us before finding Nailed It. Charles showed up, gave us an honest quote, and did the work right.', name: 'Sandra & Bill Henderson' },
  { stars: 5, text: "The new subscription plan has made managing my rental properties totally stress-free. Best investment I've made all year.", name: 'David Reynolds' },
];

function TestimonialCarousel() {
  const [current, setCurrent] = useState(0);
  const [testimonials, setTestimonials] = useState(fallbackTestimonials);

  useEffect(() => {
    supabase.from('reviews').select('*').eq('published', true).order('created_at', { ascending: false })
      .then(({ data }) => { if (data && data.length > 0) setTestimonials(data); });
  }, []);

  useEffect(() => {
    const interval = setInterval(() => setCurrent((prev) => (prev + 1) % testimonials.length), 10000);
    return () => clearInterval(interval);
  }, [testimonials]);

  return (
    <div className="relative w-full max-w-4xl mx-auto min-h-[260px] flex flex-col justify-center items-center py-4">
      <div className="w-full relative">
        {testimonials.map((t, i) => (
          <div
            key={i}
            className={`transition-opacity duration-700 ease-in-out flex flex-col justify-center items-center w-full py-4 ${
              i === current
                ? 'relative opacity-100 z-10'
                : 'absolute inset-0 opacity-0 pointer-events-none z-0'
            }`}
          >
            <p className="text-brand-gold text-2xl mb-4 tracking-widest">{'★'.repeat(t.stars)}</p>
            <p className="text-xl md:text-2xl text-white font-body italic leading-relaxed text-center mb-6 max-w-3xl px-4">&ldquo;{t.text}&rdquo;</p>
            <p className="text-[#CBD5E1] font-heading font-bold uppercase tracking-wider pb-1">&mdash; {t.name}</p>
          </div>
        ))}
      </div>
      <div className="flex space-x-3 mt-4 z-20 relative">
        {testimonials.map((_, i) => (
          <button 
            key={i} 
            className={`w-3 h-3 rounded-full transition-colors duration-300 ${i === current ? 'bg-brand-gold text-[#0A0A0A]' : 'bg-[#111111] border border-white/10 hover:bg-[#111111]/80'}`}
            onClick={() => setCurrent(i)} 
            aria-label={`View review ${i + 1}`} 
          />
        ))}
      </div>
    </div>
  );
}

export default TestimonialCarousel;
