import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Phone,
  MessageSquare,
  CheckCircle2,
  ShieldCheck,
  Award,
  MapPin,
  FileCheck2,
  ArrowRight,
  Snowflake,
} from 'lucide-react';
import { toast } from 'sonner';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageMeta from '../hooks/usePageMeta';
import { supabase } from '../lib/supabase';

const INCLUDED_ITEMS = [
  '✓ Hose-Bib & Freeze Covers',
  '✓ Door Weatherstripping',
  '✓ Crawlspace Pipe Check',
  '✓ Smoke/CO Test + Vault Log',
];

const TRUST_ITEMS = [
  { icon: MapPin, label: 'Rome & Floyd County, GA' },
  { icon: Award, label: '90-Day Workmanship Warranty' },
  { icon: ShieldCheck, label: '$3M Liability + E&O Insured' },
  { icon: FileCheck2, label: 'Verified Vault Log Included' },
];

export default function WinterFreezePrep() {
  useScrollToTop();
  usePageMeta(
    '$139 Winter Freeze-Prep Flat-Rate Visit | Nailed It Property Solutions (Rome, GA)',
    'Seasonal Winter Freeze-Prep flat-rate visit for $139 in Rome & Floyd County, GA. Includes hose-bib & freeze covers, door weatherstripping, crawlspace pipe check, and smoke/CO test + Vault log.'
  );

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    propertyAddress: '',
    preferredWindow: '',
    contactPreference: 'SMS',
    notes: '',
    smsConsent: false,
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  }

  function validateForm() {
    const nextErrors = {};
    if (form.name.trim().length < 2) {
      nextErrors.name = 'Please enter your full name.';
    }
    const digits = form.phone.replace(/\D/g, '');
    if (digits.length < 10) {
      nextErrors.phone = 'Please enter a valid 10-digit phone number.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (form.propertyAddress.trim().length < 5) {
      nextErrors.propertyAddress = 'Please enter your property address or ZIP code.';
    }
    if (form.contactPreference === 'SMS' && !form.smsConsent) {
      nextErrors.smsConsent = 'Please check the SMS & Terms consent box above when selecting SMS.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const preferredWindowText = form.preferredWindow.trim() || 'Flexible / Next Available';
      const notesText = form.notes.trim() || 'None provided';

      const dbPayload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        interest: 'Seasonal Offer: $139 Winter Freeze-Prep',
        message: [
          'Source: google_offer_winter_freeze_prep',
          'Subject: Seasonal Offer: $139 Winter Freeze-Prep',
          `Property Address / ZIP: ${form.propertyAddress.trim()}`,
          `Preferred Day / Time Window: ${preferredWindowText}`,
          `Preferred Contact Method: ${form.contactPreference}`,
          `SMS Consent: ${form.smsConsent ? 'Yes' : 'No'}`,
          `Notes: ${notesText}`,
        ].join('\n'),
      };

      const { error: dbErr } = await supabase.from('contact_submissions').insert(dbPayload);
      if (dbErr) {
        console.warn('Supabase contact_submissions insert warning:', dbErr);
      }

      if (window.rkp) {
        window.rkp('event', 'CONTACT');
      }

      const res = await fetch('https://formspree.io/f/xqeooyyl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          source: 'google_offer_winter_freeze_prep',
          subject: 'Seasonal Offer: $139 Winter Freeze-Prep',
          name: form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          property_address: form.propertyAddress.trim(),
          preferred_window: preferredWindowText,
          contact_preference: form.contactPreference,
          sms_consent: Boolean(form.smsConsent),
          notes: notesText,
        }),
      });

      if (!res.ok) {
        throw new Error('Submission failed');
      }

      toast.success('$139 Winter Freeze-Prep Request Received!', {
        description: "Charles's team will confirm your visit window shortly.",
      });
      setSubmittedSuccess(true);
    } catch {
      toast.error('Something went wrong.', {
        description: 'Please try again or call/text us directly at (706) 237-8184.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen text-white pb-20">
      {/* Hero Offer Section */}
      <section className="relative border-b border-brand-gold/20 bg-gradient-to-b from-[#141414] via-[#0E0E0E] to-[#0A0A0A] pt-10 pb-12 md:pt-14 md:pb-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-4 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-brand-gold/70 bg-brand-gold/10 text-brand-gold text-xs font-bold uppercase tracking-[0.16em]">
                <Snowflake className="w-3.5 h-3.5" />
                <span>SEASONAL SPECIAL &bull; NOV &ndash; JAN</span>
              </div>

              <h1 className="font-heading text-4xl sm:text-5xl md:text-6xl font-extrabold uppercase tracking-tight leading-[1.02]">
                <span className="text-white block">WINTER</span>
                <span className="text-brand-gold block">FREEZE-PREP</span>
              </h1>

              <p className="font-body text-base sm:text-lg text-[#CBD5E1] leading-relaxed">
                Protect your Rome or Floyd County home before temperatures drop&mdash;one flat-rate visit, documented in The Vault.
              </p>
            </div>

            {/* Gold Price Badge */}
            <div className="shrink-0">
              <div className="gold-gradient text-[#0A0A0A] rounded-2xl px-8 py-6 shadow-2xl border border-brand-gold/80 text-center min-w-[230px]">
                <div className="font-number text-5xl sm:text-6xl font-black tracking-tight leading-none">
                  $139
                </div>
                <div className="font-heading text-sm sm:text-base font-extrabold uppercase tracking-[0.14em] mt-2">
                  FLAT-RATE VISIT
                </div>
              </div>
            </div>
          </div>

          {/* 4 Included Service Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-8">
            {INCLUDED_ITEMS.map((item) => (
              <div
                key={item}
                className="bg-[#12161F] border border-white/10 border-l-4 border-l-brand-gold rounded-lg px-5 py-4 flex items-center text-white font-body font-semibold text-base sm:text-lg shadow-md"
              >
                {item}
              </div>
            ))}
          </div>

          {/* Trust Bar */}
          <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#CBD5E1]">
            {TRUST_ITEMS.map(({ icon: Icon, label }) => (
              <span key={label} className="inline-flex items-center gap-1.5 font-medium">
                <Icon className="w-4 h-4 text-brand-gold shrink-0" />
                <span>{label}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Booking Form + Call/Text Bar */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-10 md:pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Inline Claim $139 Offer Form */}
          <div className="lg:col-span-8 bg-[#111111] border border-white/15 rounded-2xl p-6 sm:p-8 shadow-2xl">
            {submittedSuccess ? (
              <div className="py-8 text-center space-y-4">
                <CheckCircle2 className="w-14 h-14 text-emerald-400 mx-auto" />
                <h2 className="font-heading text-2xl sm:text-3xl font-bold text-brand-gold uppercase tracking-wide">
                  $139 Winter Freeze-Prep Request Received
                </h2>
                <p className="font-body text-[#CBD5E1] text-base max-w-lg mx-auto leading-relaxed">
                  Thank you, <strong className="text-white">{form.name}</strong>! Your{' '}
                  <strong className="text-white">$139 Winter Freeze-Prep</strong> request for{' '}
                  <strong className="text-white">{form.propertyAddress}</strong> has been received.
                  Charles&rsquo;s team will reach out shortly via{' '}
                  <strong className="text-brand-gold">{form.contactPreference}</strong> to confirm your visit window.
                </p>
                <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
                  <a
                    href="tel:7062378184"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-brand-gold text-[#0A0A0A] font-bold text-sm uppercase tracking-wider hover:bg-white transition-colors"
                  >
                    <Phone className="w-4 h-4" /> Call (706) 237-8184
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedSuccess(false);
                      setForm({
                        name: '',
                        phone: '',
                        email: '',
                        propertyAddress: '',
                        preferredWindow: '',
                        contactPreference: 'SMS',
                        notes: '',
                        smsConsent: false,
                      });
                    }}
                    className="px-5 py-3 rounded-lg border border-white/20 text-sm font-semibold text-white hover:border-brand-gold transition-colors cursor-pointer"
                  >
                    Submit Another Property
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-brand-gold">
                    Claim Seasonal Offer
                  </span>
                  <h2 className="font-heading text-2xl sm:text-3xl font-bold text-white uppercase tracking-wide mt-1">
                    Book Your $139 Winter Freeze-Prep
                  </h2>
                  <p className="text-sm text-[#94A3B8] mt-1 font-body">
                    Flat-rate visit &mdash; no hidden fees. Submit below and we&rsquo;ll confirm your arrival window.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="wfp-name" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1.5">
                        Full Name <span className="text-brand-gold">*</span>
                      </label>
                      <input
                        id="wfp-name"
                        type="text"
                        required
                        value={form.name}
                        onChange={(e) => updateField('name', e.target.value)}
                        placeholder="Jane Smith"
                        className="w-full min-h-[46px] bg-[#0A0A0A] border border-white/20 rounded-lg px-4 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                      />
                      {errors.name && <p className="text-red-400 text-xs mt-1">{errors.name}</p>}
                    </div>

                    <div>
                      <label htmlFor="wfp-phone" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1.5">
                        Phone Number <span className="text-brand-gold">*</span>
                      </label>
                      <input
                        id="wfp-phone"
                        type="tel"
                        required
                        value={form.phone}
                        onChange={(e) => updateField('phone', e.target.value)}
                        placeholder="(706) 555-0199"
                        className="w-full min-h-[46px] bg-[#0A0A0A] border border-white/20 rounded-lg px-4 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                      />
                      {errors.phone && <p className="text-red-400 text-xs mt-1">{errors.phone}</p>}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="wfp-email" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1.5">
                        Email Address <span className="text-brand-gold">*</span>
                      </label>
                      <input
                        id="wfp-email"
                        type="email"
                        required
                        value={form.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        placeholder="you@example.com"
                        className="w-full min-h-[46px] bg-[#0A0A0A] border border-white/20 rounded-lg px-4 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                      />
                      {errors.email && <p className="text-red-400 text-xs mt-1">{errors.email}</p>}
                    </div>

                    <div>
                      <label htmlFor="wfp-address" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1.5">
                        Property Address / ZIP <span className="text-brand-gold">*</span>
                      </label>
                      <input
                        id="wfp-address"
                        type="text"
                        required
                        value={form.propertyAddress}
                        onChange={(e) => updateField('propertyAddress', e.target.value)}
                        placeholder="123 Main St, Rome, GA 30161"
                        className="w-full min-h-[46px] bg-[#0A0A0A] border border-white/20 rounded-lg px-4 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                      />
                      {errors.propertyAddress && <p className="text-red-400 text-xs mt-1">{errors.propertyAddress}</p>}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="wfp-window" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1.5">
                        Preferred Day / Time Window <span className="text-[#64748B] font-normal">(Optional)</span>
                      </label>
                      <input
                        id="wfp-window"
                        type="text"
                        value={form.preferredWindow}
                        onChange={(e) => updateField('preferredWindow', e.target.value)}
                        placeholder="e.g. Weekday mornings, Thu afternoon"
                        className="w-full min-h-[46px] bg-[#0A0A0A] border border-white/20 rounded-lg px-4 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                      />
                    </div>

                    <div>
                      <span className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1.5">
                        Preferred Contact Method
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {['SMS', 'Call', 'Email'].map((method) => {
                          const active = form.contactPreference === method;
                          return (
                            <button
                              key={method}
                              type="button"
                              onClick={() => updateField('contactPreference', method)}
                              className={`min-h-[46px] rounded-lg border text-sm font-bold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-brand-gold text-[#0A0A0A] border-brand-gold'
                                  : 'bg-[#0A0A0A] text-[#CBD5E1] border-white/20 hover:border-brand-gold/60'
                              }`}
                            >
                              {method}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="wfp-notes" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1.5">
                      Notes <span className="text-[#64748B] font-normal">(Optional &mdash; crawlspace access, # of hose bibs, pets)</span>
                    </label>
                    <textarea
                      id="wfp-notes"
                      rows={3}
                      value={form.notes}
                      onChange={(e) => updateField('notes', e.target.value)}
                      placeholder="Crawlspace door is on the back left side, 2 outdoor hose bibs, friendly dog inside..."
                      className="w-full bg-[#0A0A0A] border border-white/20 rounded-lg px-4 py-3 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                    />
                  </div>

                  <div>
                    <label className="flex items-start gap-3 p-3.5 rounded-lg bg-[#0A0A0A] border border-white/15 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.smsConsent}
                        onChange={(e) => updateField('smsConsent', e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-brand-gold shrink-0"
                      />
                      <span className="text-xs text-[#CBD5E1] leading-relaxed">
                        I agree to the{' '}
                        <Link to="/terms" className="text-brand-gold hover:underline font-semibold">
                          Terms of Service
                        </Link>{' '}
                        and{' '}
                        <Link to="/privacy" className="text-brand-gold hover:underline font-semibold">
                          Privacy Policy
                        </Link>{' '}
                        and consent to receive SMS scheduling and dispatch updates from Nailed It Property Solutions LLC. Message &amp; data rates may apply. Reply STOP to opt out, HELP for help.
                        {form.contactPreference === 'SMS' && <span className="text-brand-gold font-bold"> *</span>}
                      </span>
                    </label>
                    {errors.smsConsent && <p className="text-red-400 text-xs mt-1">{errors.smsConsent}</p>}
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    data-track="WinterFreezePrep: Book $139 Offer"
                    className="w-full min-h-[54px] gold-gradient text-[#0A0A0A] hover:opacity-95 font-heading font-extrabold uppercase tracking-wider px-8 py-4 rounded-lg transition-all text-base sm:text-lg shadow-xl disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isSubmitting ? 'Submitting Request...' : 'BOOK $139 WINTER FREEZE-PREP'}
                  </button>
                </form>
              </>
            )}
          </div>

          {/* Call or Text Bar */}
          <div className="lg:col-span-4 space-y-5">
            <div className="bg-[#141414] text-white rounded-2xl p-6 border-2 border-brand-gold shadow-2xl space-y-4">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-[0.14em] text-brand-gold">
                  Prefer to Book Directly?
                </div>
                <h3 className="font-heading text-xl sm:text-2xl font-black uppercase tracking-tight mt-1 text-white">
                  CALL OR TEXT (706) 237-8184
                </h3>
                <p className="text-sm text-[#CBD5E1] font-medium mt-1">
                  naileditpropertysolutions.com &bull; Rome &amp; Floyd County, GA
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                <a
                  href="tel:7062378184"
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg gold-gradient text-[#0A0A0A] font-bold text-sm uppercase tracking-wider px-4 py-3 hover:opacity-90 transition-opacity"
                >
                  <Phone className="w-4 h-4" /> Call (706) 237-8184
                </a>
                <a
                  href="sms:7062378184"
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] border border-brand-gold text-brand-gold font-bold text-sm uppercase tracking-wider px-4 py-3 hover:bg-brand-gold/10 transition-colors"
                >
                  <MessageSquare className="w-4 h-4" /> Text (706) 237-8184
                </a>
              </div>
            </div>

            <div className="bg-[#111111] border border-white/10 rounded-2xl p-5 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-brand-gold">
                What Happens Next?
              </div>
              <ul className="space-y-2 text-xs sm:text-sm text-[#CBD5E1] font-body">
                <li>1. Submit your address &amp; preferred time window.</li>
                <li>2. Charles&rsquo;s team confirms your appointment slot.</li>
                <li>3. Complete freeze-prep checklist + Verified Vault log delivered.</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Subtle Secondary Link */}
        <div className="mt-12 text-center">
          <Link
            to="/maintenance-plans"
            className="inline-flex items-center gap-1.5 text-sm text-[#CBD5E1] hover:text-brand-gold transition-colors font-body"
          >
            <span>Want year-round seasonal care?</span>
            <span className="text-brand-gold font-semibold inline-flex items-center gap-1">
              View Maintenance Plans <ArrowRight className="w-4 h-4" />
            </span>
          </Link>
        </div>
      </section>
    </div>
  );
}
