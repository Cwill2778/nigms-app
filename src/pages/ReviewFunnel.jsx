import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Star, ExternalLink, CheckCircle2, MessageSquareHeart, Phone, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import { SITE_CONFIG } from '../config/site';
import { supabase } from '../lib/supabase';
import logo from '../assets/logo.png';

const STAR_LABELS = {
  1: 'Needs Immediate Attention',
  2: 'Below Expectations',
  3: 'Okay — Room to Improve',
  4: 'Great Experience',
  5: 'Outstanding Service!',
};

function ReviewFunnel() {
  useScrollToTop();
  usePageMeta(
    'Share Your Feedback | Nailed It Property Solutions (Rome, GA)',
    'Rate your recent visit with Nailed It Property Solutions in Rome & Floyd County, GA. Share a Google review or send direct feedback to Charles Willis.'
  );

  const [selectedStars, setSelectedStars] = useState(0);
  const [hoveredStars, setHoveredStars] = useState(0);
  const [googleReviewUrl, setGoogleReviewUrl] = useState(SITE_CONFIG.socialLinks.googleReview);

  // Optional onsite testimonial (4-5 stars)
  const [showOnsiteForm, setShowOnsiteForm] = useState(false);
  const [testimonialName, setTestimonialName] = useState('');
  const [testimonialText, setTestimonialText] = useState('');
  const [submittingTestimonial, setSubmittingTestimonial] = useState(false);
  const [testimonialSaved, setTestimonialSaved] = useState(false);

  // Direct private feedback (1-3 stars)
  const [feedbackName, setFeedbackName] = useState('');
  const [feedbackContact, setFeedbackContact] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    supabase
      .from('business_settings')
      .select('setting_value')
      .eq('setting_key', 'google_review_url')
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        const val = typeof data?.setting_value === 'string'
          ? data.setting_value.trim()
          : data?.setting_value?.url?.trim?.();
        if (val && /^https?:\/\//i.test(val)) {
          setGoogleReviewUrl(val);
        }
      })
      .catch(() => {
        // Fallback silently to SITE_CONFIG.socialLinks.googleReview
      });
    return () => { active = false; };
  }, []);

  async function handleOnsiteTestimonialSubmit(e) {
    e.preventDefault();
    if (!testimonialName.trim() || !testimonialText.trim()) {
      toast.error('Please enter your name and a short comment.');
      return;
    }
    setSubmittingTestimonial(true);
    try {
      const { error } = await supabase.from('reviews').insert({
        name: testimonialName.trim(),
        stars: selectedStars || 5,
        text: testimonialText.trim(),
        date: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        published: false,
      });
      if (error) throw error;
      setTestimonialSaved(true);
      setTestimonialName('');
      setTestimonialText('');
      toast.success('Thank you! Your testimonial has been submitted for our website.');
    } catch (err) {
      toast.error(err?.message || 'Could not save testimonial right now.');
    } finally {
      setSubmittingTestimonial(false);
    }
  }

  async function handlePrivateFeedbackSubmit(e) {
    e.preventDefault();
    if (honeypot.trim()) {
      setFeedbackSubmitted(true);
      return;
    }
    if (!feedbackName.trim() || !feedbackContact.trim() || !feedbackMessage.trim()) {
      toast.error('Please fill in your name, phone or email, and what happened.');
      return;
    }

    setSubmittingFeedback(true);
    try {
      const payload = {
        rating: selectedStars,
        customer_name: feedbackName.trim(),
        contact_info: feedbackContact.trim(),
        message: feedbackMessage.trim(),
        source_page: '/review',
        status: 'new',
      };

      const { error: fbErr } = await supabase.from('private_feedback').insert(payload);

      if (fbErr) {
        // Graceful fallback to contact_submissions if migration hasn't been applied yet
        const contactPayload = {
          name: feedbackName.trim(),
          email: feedbackContact.includes('@') ? feedbackContact.trim() : 'private-feedback@naileditpropertysolutions.com',
          phone: feedbackContact.includes('@') ? '' : feedbackContact.trim(),
          service_needed: `Private Feedback (${selectedStars}★)`,
          message: `[category: private_feedback | ${selectedStars}★ | Contact: ${feedbackContact.trim()}]\n\n${feedbackMessage.trim()}`,
        };
        const { error: fallbackErr } = await supabase.from('contact_submissions').insert(contactPayload);
        if (fallbackErr) throw fbErr;
      }

      // Trigger owner email alert via existing Formspree flow (non-blocking)
      try {
        const fd = new FormData();
        fd.append('category', 'private_feedback');
        fd.append('rating', `${selectedStars} out of 5 stars`);
        fd.append('name', feedbackName.trim());
        fd.append('contact', feedbackContact.trim());
        fd.append('message', feedbackMessage.trim());
        fetch('https://formspree.io/f/mwvjjrqp', {
          method: 'POST',
          body: fd,
          headers: { Accept: 'application/json' },
        }).catch(() => {});
      } catch {
        // Ignore third-party alert failure; DB record is saved
      }

      setFeedbackSubmitted(true);
      toast.success('Your feedback was sent directly to Charles Willis.');
    } catch (err) {
      toast.error(err?.message || 'Unable to send feedback right now. Please call (706) 237-8184.');
    } finally {
      setSubmittingFeedback(false);
    }
  }

  const activeStarCount = hoveredStars || selectedStars;
  const isPositive = selectedStars >= 4;
  const isNeedsCare = selectedStars >= 1 && selectedStars <= 3;

  return (
    <div className="w-full bg-[#0A0A0A] min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12 sm:py-16">
      <div className="w-full max-w-xl bg-[#141414] border border-[#D4AF37]/35 rounded-2xl p-6 sm:p-10 shadow-2xl space-y-6">
        {/* BRAND HEADER */}
        <div className="text-center space-y-3">
          <img
            src={logo}
            alt="Nailed It Property Solutions"
            className="h-14 w-auto mx-auto"
          />
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#D4AF37] m-0">
            Rome &amp; Floyd County, GA &bull; Client Feedback
          </p>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold uppercase tracking-wider text-white leading-tight m-0">
            How did Nailed It Property Solutions do on your recent visit?
          </h1>
          <p className="text-xs sm:text-sm text-[#CBD5E1] m-0">
            Tap a star below — your honest feedback helps Charles and our local team serve you better.
          </p>
        </div>

        {/* 1-5 LARGE TAPPABLE STAR BUTTONS */}
        <div className="space-y-2.5">
          <div
            className="flex items-center justify-center gap-2 sm:gap-3"
            role="radiogroup"
            aria-label="Rate your recent visit from 1 to 5 stars"
            onMouseLeave={() => setHoveredStars(0)}
          >
            {[1, 2, 3, 4, 5].map((star) => {
              const filled = star <= activeStarCount;
              const isSelected = selectedStars === star;
              return (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={`${star} ${star === 1 ? 'star' : 'stars'} — ${STAR_LABELS[star]}`}
                  onMouseEnter={() => setHoveredStars(star)}
                  onClick={() => {
                    setSelectedStars(star);
                    setFeedbackSubmitted(false);
                    setTestimonialSaved(false);
                  }}
                  className={`min-w-[52px] min-h-[52px] sm:min-w-[60px] sm:min-h-[60px] rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
                    filled
                      ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#D4AF37] scale-105 shadow-[0_0_20px_rgba(212,175,55,0.2)]'
                      : 'bg-[#0A0A0A] border-white/15 text-[#64748B] hover:border-[#D4AF37]/50 hover:text-[#D4AF37]/80'
                  }`}
                >
                  <Star className={`w-7 h-7 sm:w-8 sm:h-8 ${filled ? 'fill-[#D4AF37]' : ''}`} />
                </button>
              );
            })}
          </div>
          <p className="text-center text-xs font-heading font-bold uppercase tracking-wider text-[#D4AF37] min-h-[18px] m-0">
            {activeStarCount > 0 ? `${activeStarCount} / 5 — ${STAR_LABELS[activeStarCount]}` : 'Select a rating above'}
          </p>
        </div>

        {/* 4 OR 5 STARS: GOOGLE REVIEW CTA + OPTIONAL ONSITE TESTIMONIAL */}
        {isPositive && (
          <div className="border-t border-white/10 pt-6 space-y-5">
            <div className="bg-[#0A0A0A] border border-[#D4AF37]/40 rounded-xl p-5 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] mx-auto">
                <MessageSquareHeart className="w-5 h-5" />
              </div>
              <h2 className="text-lg sm:text-xl font-heading font-bold uppercase tracking-wider text-white m-0">
                Thank You So Much!
              </h2>
              <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed m-0">
                We&apos;re thrilled we nailed it for you. As a local Rome business, a quick 30-second Google review helps your neighbors find reliable property care.
              </p>
              <a
                href={googleReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-track="Review Funnel: Google Review CTA"
                className="min-h-[48px] w-full bg-[#D4AF37] hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-sm px-6 py-3.5 rounded-xl transition-opacity shadow-lg inline-flex items-center justify-center gap-2 no-underline"
              >
                <span>Leave a Google Review</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            </div>

            {/* OPTIONAL ONSITE TESTIMONIAL */}
            {testimonialSaved ? (
              <div className="bg-emerald-950/35 border border-emerald-500/40 rounded-xl p-4 flex items-center gap-3 text-emerald-200 text-xs">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <span>Your onsite testimonial has been received — thank you for supporting Nailed It!</span>
              </div>
            ) : !showOnsiteForm ? (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setShowOnsiteForm(true)}
                  className="text-xs font-semibold text-[#CBD5E1] hover:text-[#D4AF37] underline cursor-pointer"
                >
                  Want to also post a short testimonial to our website? (Optional)
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleOnsiteTestimonialSubmit}
                className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 sm:p-5 space-y-3"
              >
                <p className="text-xs font-heading font-bold uppercase tracking-wider text-[#D4AF37] m-0">
                  Optional Website Testimonial
                </p>
                <input
                  type="text"
                  required
                  value={testimonialName}
                  onChange={(e) => setTestimonialName(e.target.value)}
                  placeholder="Your Name (e.g., Sarah M. — West Rome)"
                  className="w-full min-h-[44px] bg-[#141414] border border-white/15 rounded-lg px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37]"
                />
                <textarea
                  rows={3}
                  required
                  value={testimonialText}
                  onChange={(e) => setTestimonialText(e.target.value)}
                  placeholder="Share a quick sentence about your experience..."
                  className="w-full bg-[#141414] border border-white/15 rounded-lg px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="submit"
                  disabled={submittingTestimonial}
                  className="min-h-[44px] w-full bg-[#1a1a1a] hover:bg-white/10 border border-[#D4AF37]/50 text-[#D4AF37] font-heading font-bold uppercase tracking-wider text-xs px-4 py-2.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submittingTestimonial ? 'Submitting...' : 'Submit Website Testimonial'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* 1, 2, OR 3 STARS: IMMEDIATE PRIVATE FEEDBACK TO CHARLES */}
        {isNeedsCare && (
          <div className="border-t border-white/10 pt-6 space-y-4">
            {feedbackSubmitted ? (
              <div className="bg-emerald-950/35 border border-emerald-500/40 rounded-xl p-5 text-center space-y-2.5">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                <h2 className="text-lg font-heading font-bold uppercase tracking-wider text-white m-0">
                  Sent Directly to Charles
                </h2>
                <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed m-0">
                  Thank you for letting us know. Charles Willis reviews every private note personally and will follow up right away to make this right.
                </p>
                <a
                  href={SITE_CONFIG.phoneHref}
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#D4AF37] hover:underline no-underline pt-1"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Need us right now? Call {SITE_CONFIG.phoneDisplay}</span>
                </a>
              </div>
            ) : (
              <form
                onSubmit={handlePrivateFeedbackSubmit}
                className="bg-[#0A0A0A] border border-white/15 rounded-xl p-5 space-y-4"
              >
                <div className="space-y-1">
                  <h2 className="text-lg font-heading font-bold uppercase tracking-wider text-white m-0">
                    Tell Charles directly so we can make it right
                  </h2>
                  <p className="text-xs text-[#CBD5E1] m-0">
                    We stand behind every job with our 90-day workmanship guarantee. Share what went wrong below and Charles will reach out personally.
                  </p>
                </div>

                {/* Hidden honeypot for spam bots */}
                <div className="hidden" aria-hidden="true">
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                    placeholder="Leave blank"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={feedbackName}
                    onChange={(e) => setFeedbackName(e.target.value)}
                    placeholder="Full name"
                    className="w-full min-h-[44px] bg-[#141414] border border-white/15 rounded-lg px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">
                    Phone or Email *
                  </label>
                  <input
                    type="text"
                    required
                    value={feedbackContact}
                    onChange={(e) => setFeedbackContact(e.target.value)}
                    placeholder="(706) 555-0192 or you@example.com"
                    className="w-full min-h-[44px] bg-[#141414] border border-white/15 rounded-lg px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">
                    What Happened? *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={feedbackMessage}
                    onChange={(e) => setFeedbackMessage(e.target.value)}
                    placeholder="Tell us what fell short so we can resolve it promptly..."
                    className="w-full bg-[#141414] border border-white/15 rounded-lg px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingFeedback}
                  className="min-h-[48px] w-full bg-[#D4AF37] hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-sm px-6 py-3 rounded-xl transition-opacity shadow-md cursor-pointer disabled:opacity-50"
                >
                  {submittingFeedback ? 'Sending to Charles...' : 'Send Direct Feedback'}
                </button>
              </form>
            )}

            <p className="text-center text-[11px] text-[#9CA3AF] m-0">
              Prefer to leave a public review instead?{' '}
              <a
                href={googleReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#CBD5E1] hover:text-[#D4AF37] underline"
              >
                Open Google Reviews
              </a>
            </p>
          </div>
        )}

        {/* TRUST FOOTER */}
        <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>90-Day Workmanship Guarantee</span>
          </span>
          <Link to="/" className="text-[#CBD5E1] hover:text-[#D4AF37] no-underline font-semibold">
            Back to Home &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}

export default ReviewFunnel;
