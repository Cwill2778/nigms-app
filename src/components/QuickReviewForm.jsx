import { useState } from 'react';
import { Star, ExternalLink, CheckCircle2, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { SITE_CONFIG } from '../config/site';

function QuickReviewForm() {
  const [name, setName] = useState('');
  const [stars, setStars] = useState(5);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedReview, setSubmittedReview] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim() || !text.trim()) {
      toast.error('Please enter your name and review.');
      return;
    }

    setSubmitting(true);
    try {
      const reviewPayload = {
        name: name.trim(),
        stars,
        text: text.trim(),
        date: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        published: false,
      };

      const { error } = await supabase.from('reviews').insert(reviewPayload);
      if (error) throw error;

      // Also notify via Formspree matching /reviews
      const formBody = new FormData();
      formBody.append('name', reviewPayload.name);
      formBody.append('rating', String(stars));
      formBody.append('review', reviewPayload.text);

      fetch('https://formspree.io/f/mwvjjrqp', {
        method: 'POST',
        body: formBody,
        headers: { Accept: 'application/json' },
      }).catch(() => {});

      setSubmittedReview(reviewPayload);
      setName('');
      setText('');
      setStars(5);
      toast.success('Thank you! Your review was submitted for our onsite testimonials.');
    } catch (err) {
      toast.error(err?.message || 'Unable to submit review. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyAndOpenGoogle() {
    if (submittedReview?.text && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(submittedReview.text);
        toast.success('Review copied! Paste it into Google Reviews.');
      } catch {
        // Ignore clipboard errors
      }
    }
    window.open(SITE_CONFIG.socialLinks.googleReview, '_blank', 'noopener,noreferrer');
  }

  if (submittedReview) {
    return (
      <div className="bg-[#0A0A0A] border border-brand-gold/50 rounded-xl p-6 text-center space-y-4">
        <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
        <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider">
          Thank You, {submittedReview.name}!
        </h3>
        <p className="text-xs text-[#CBD5E1] leading-relaxed">
          Your <span className="font-number font-bold text-brand-gold">{submittedReview.stars}-star</span> review has been saved to our onsite testimonials queue.
        </p>
        <div className="pt-2 space-y-2.5">
          <button
            type="button"
            onClick={handleCopyAndOpenGoogle}
            className="w-full gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs py-3 px-4 rounded-md hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy &amp; Post on Google Reviews</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSubmittedReview(null)}
            className="text-xs text-[#CBD5E1] hover:text-brand-gold underline cursor-pointer"
          >
            Write another review
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#0A0A0A] border border-brand-gold/35 rounded-xl p-6 shadow-xl">
      <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider mb-1">
        Dealt With Nailed It Recently?
      </h3>
      <p className="text-xs text-[#CBD5E1] mb-4 leading-relaxed">
        Leave a quick review for our onsite testimonials and share it on Google Reviews to help your Rome neighbors.
      </p>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label htmlFor="quick-review-name" className="block text-[11px] font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">
            Your Name
          </label>
          <input
            id="quick-review-name"
            type="text"
            required
            placeholder="e.g. John & Sarah M."
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-[#111111] border border-white/15 rounded-md px-3 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
          />
        </div>

        <div>
          <span className="block text-[11px] font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">
            Rating
          </span>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => setStars(num)}
                aria-label={`${num} star${num > 1 ? 's' : ''}`}
                className="p-1 cursor-pointer transition-transform hover:scale-110"
              >
                <Star
                  className={`w-5 h-5 ${
                    num <= stars ? 'text-brand-gold fill-[#C5A059]' : 'text-[#475569]'
                  }`}
                />
              </button>
            ))}
            <span className="ml-2 text-xs text-brand-gold font-number font-bold">{stars}/5</span>
          </div>
        </div>

        <div>
          <label htmlFor="quick-review-text" className="block text-[11px] font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">
            Your Experience
          </label>
          <textarea
            id="quick-review-text"
            rows={3}
            required
            placeholder="Tell us how Charles and the team did..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full bg-[#111111] border border-white/15 rounded-md px-3 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs py-3 rounded-md hover:opacity-90 transition-opacity disabled:opacity-60 cursor-pointer shadow-md"
        >
          {submitting ? 'Submitting...' : 'Submit Review'}
        </button>

        <div className="pt-2 border-t border-white/10 text-center">
          <a
            href={SITE_CONFIG.socialLinks.googleReview}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-gold hover:text-white transition-colors"
          >
            <span>Or post directly on Google Reviews</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </form>
    </div>
  );
}

export default QuickReviewForm;
