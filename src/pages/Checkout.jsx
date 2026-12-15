import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock, AlertCircle, ArrowRight, CheckCircle2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import usePageMeta from '../hooks/usePageMeta';
import { CURRENT_TERMS_VERSION } from './Terms';

const PLAN_DETAILS = {
  core: { id: 'core', name: 'Core Tier', price: '$49/mo', desc: 'Bi-Annual Safety & Baseline Audit (2 visits/yr)' },
  advanced: { id: 'advanced', name: 'Advanced Tier', price: '$129/mo', desc: 'Quarterly Seasonal Care (4 visits/yr, 5 annual hrs)' },
  premier: { id: 'premier', name: 'Premier Tier', price: '$199/mo', desc: 'Monthly White-Glove Care (12 visits/yr, 8 annual hrs)' },
  labor_5: { id: 'labor_5', name: '5-Hour Labor Block', price: '$350', desc: 'Pre-purchased punch-list hours · $70/hr · Save $50' },
  labor_10: { id: 'labor_10', name: '10-Hour Labor Block', price: '$700', desc: 'Property maintenance bundle · $70/hr · Save $100' },
  labor_20: { id: 'labor_20', name: '20-Hour Labor Block', price: '$1,400', desc: 'Investor portfolio bundle · $70/hr · Save $200' },
  diagnostic: { id: 'diagnostic', name: '$100 Onsite Diagnostic Evaluation', price: '$100', desc: 'In-person evaluation by Charles · 100% credited toward completed work if approved within 30 days' },
};

const STRIPE_KEY = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;

function Checkout() {
  const [searchParams] = useSearchParams();
  const tier = searchParams.get('tier') || 'core';
  const propertyId = searchParams.get('propertyId') || '';
  const status = searchParams.get('status') || '';
  const [loading, setLoading] = useState(false);
  const [configError, setConfigError] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  usePageMeta('Checkout | Nailed It Property Solutions', 'Securely checkout and subscribe to your property maintenance plan.');

  const selectedPlan = PLAN_DETAILS[tier];
  const isDiagnostic = tier === 'diagnostic';

  async function handleStartCheckout() {
    setConfigError('');
    if (!termsAccepted) {
      setConfigError('Please agree to the Terms of Use and Privacy Policy before proceeding to checkout.');
      return;
    }
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session && !isDiagnostic) {
        toast.info('Please sign in first to link this plan to your property account.');
        window.location.href = `/login?redirect=${encodeURIComponent(`/checkout?tier=${tier}`)}`;
        return;
      }

      if (session?.user) {
        const nowIso = new Date().toISOString();
        await supabase.auth.updateUser({
          data: {
            terms_version: CURRENT_TERMS_VERSION,
            terms_accepted_at: nowIso,
          },
        }).catch(() => {});
      }

      const successUrl = isDiagnostic
        ? `${window.location.origin}/checkout?tier=diagnostic&status=success`
        : `${window.location.origin}/dashboard?tab=subscription&checkout=success`;

      const { data, error } = await supabase.functions.invoke('create-checkout-session', {
        body: {
          planId: selectedPlan.id,
          propertyId,
          successUrl,
          cancelUrl: `${window.location.origin}/checkout?tier=${tier}`,
        },
      });

      if (error) throw error;
      if (data?.error) {
        setConfigError(data.error);
        return;
      }
      if (data?.url) {
        window.location.href = data.url;
      } else {
        setConfigError('Stripe Checkout URL was not returned. Verify Stripe secrets in Supabase.');
      }
    } catch (err) {
      setConfigError(err?.message || 'Unable to initialize Stripe Checkout. Ensure Edge Functions & Stripe secrets are deployed.');
    } finally {
      setLoading(false);
    }
  }

  if (!selectedPlan) {
    return (
      <div className="w-full bg-[#0A0A0A] min-h-[70vh] py-16 flex items-center justify-center">
        <div className="max-w-md w-full px-4 text-center">
          <h1 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-4">Invalid Plan</h1>
          <p className="text-[#CBD5E1] mb-6">Please return to Maintenance Plans and select a valid tier or labor block.</p>
          <Link to="/maintenance-plans" className="gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-6 py-3 rounded-md inline-block text-xs">
            View Maintenance Plans
          </Link>
        </div>
      </div>
    );
  }

  if (isDiagnostic && status === 'success') {
    return (
      <div className="w-full bg-[#0A0A0A] min-h-[75vh] py-16">
        <div className="max-w-2xl mx-auto px-4">
          <div className="bg-[#111111] border border-brand-gold/50 p-8 md:p-12 rounded-xl shadow-2xl text-center space-y-6">
            <CheckCircle2 className="w-14 h-14 text-emerald-400 mx-auto" />
            <div>
              <h1 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-2">
                $100 Diagnostic Fee Paid!
              </h1>
              <div className="h-1 w-16 bg-brand-gold mx-auto"></div>
            </div>
            <p className="text-base text-[#CBD5E1] max-w-lg mx-auto leading-relaxed">
              Thank you for choosing Nailed It Property Solutions! We have received your <span className="font-number font-bold text-white">$100</span> onsite evaluation payment. Charles will reach out shortly to confirm your appointment &mdash; and remember, <strong className="text-white">100% of this fee is credited toward your completed repair if approved within 30 days</strong>.
            </p>

            <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-6 text-left space-y-3">
              <div className="flex items-center gap-2 text-brand-gold font-heading font-bold uppercase tracking-wider text-sm">
                <UserPlus className="w-4 h-4" />
                <span>Want to track your repairs &amp; property history?</span>
              </div>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                No account was needed to book your evaluation. Whenever you&apos;re ready, you can create a free account to access The Vault, view service records, or manage maintenance plans.
              </p>
              <div className="pt-1 flex flex-col sm:flex-row gap-3">
                <Link
                  to="/signup"
                  className="gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-6 py-3 rounded-md text-center hover:opacity-90 transition-opacity"
                >
                  Create Free Account
                </Link>
                <Link
                  to="/"
                  className="border border-white/20 text-[#CBD5E1] hover:text-white hover:border-brand-gold font-heading font-bold uppercase tracking-wider text-xs px-6 py-3 rounded-md text-center transition-colors"
                >
                  Continue Browsing the Site
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-[#0A0A0A] min-h-[75vh] py-16">
      <div className="max-w-2xl mx-auto px-4">
        <div className="bg-[#111111] border border-white/10 p-8 md:p-12 rounded-xl shadow-2xl text-center">
          <h1 className="text-3xl text-white font-heading font-bold uppercase tracking-wider mb-2">
            Complete Your Selection
          </h1>
          <div className="h-1 w-16 bg-brand-gold mx-auto mb-8"></div>

          <div className="bg-[#0A0A0A] border-2 border-brand-gold p-6 rounded-xl shadow-lg mb-6">
            <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider">{selectedPlan.name}</h2>
            <p className="text-brand-gold text-2xl font-bold font-number mt-1">{selectedPlan.price}</p>
            <p className="text-xs text-[#CBD5E1] mt-2">{selectedPlan.desc}</p>
          </div>

          {!STRIPE_KEY && (
            <div className="bg-amber-950/40 border border-amber-700/50 rounded-lg p-4 mb-6 text-left text-xs text-amber-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
              <span>
                <strong>Local Dev Notice:</strong> <code>VITE_STRIPE_PUBLISHABLE_KEY</code> is not set in <code>.env</code>. Deploy the <code>create-checkout-session</code> Edge Function and configure Stripe keys to process live payments.
              </span>
            </div>
          )}

          {configError && (
            <div className="bg-red-950/40 border border-red-800/60 rounded-lg p-4 mb-6 text-left text-xs text-red-200">
              {configError}
            </div>
          )}

          <label className="flex items-start gap-2.5 text-left text-xs text-[#CBD5E1] mb-5 cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-gold shrink-0"
            />
            <span>
              I agree to the{' '}
              <Link to="/terms" className="text-brand-gold hover:underline font-semibold">Terms of Use</Link> and{' '}
              <Link to="/privacy" className="text-brand-gold hover:underline font-semibold">Privacy Policy</Link>.
            </span>
          </label>

          <button
            type="button"
            onClick={handleStartCheckout}
            disabled={loading}
            className="w-full gold-gradient text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-8 py-4 rounded-md transition-all text-base shadow-lg disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <span>{loading ? 'Connecting to Stripe...' : `Proceed to Secure Checkout (${selectedPlan.price})`}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="text-xs text-[#CBD5E1] flex items-center justify-center gap-1.5 mt-5">
            <Lock className="w-3.5 h-3.5 text-brand-gold" />
            <span>
              Payments secured by Stripe &mdash; we never see or store your card
              {['core', 'advanced', 'premier'].includes(tier)
                ? ' · Cancel anytime'
                : ' · 90-Day Workmanship Guarantee'}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

export default Checkout;
