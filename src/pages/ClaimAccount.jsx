import { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck, Phone, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import usePageMeta from '../hooks/usePageMeta';
import { CURRENT_TERMS_VERSION } from './Terms';
import { validateStrongPassword, PASSWORD_POLICY_HINT } from '../utils/passwordPolicy';

function ClaimAccount() {
  usePageMeta(
    'Activate Your Client Portal | Nailed It Property Solutions',
    'Set your password and activate your Nailed It Property Solutions client portal.'
  );

  const { token } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(null);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!token) {
      Promise.resolve().then(() => {
        if (active) {
          setPreview({ valid: false });
          setLoading(false);
        }
      });
      return () => { active = false; };
    }

    supabase
      .rpc('get_claim_preview', { p_token: token })
      .then(({ data, error: rpcErr }) => {
        if (!active) return;
        if (rpcErr || !data?.valid) {
          setPreview({ valid: false });
        } else {
          setPreview(data);
        }
        setLoading(false);
      })
      .catch((err) => {
        console.error('Claim preview lookup failed:', err);
        if (active) {
          setPreview({ valid: false });
          setLoading(false);
        }
      });

    return () => { active = false; };
  }, [token]);

  async function handleClaimSubmit(e) {
    e.preventDefault();
    setError('');

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    const pwError = validateStrongPassword(password);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter your password.');
      return;
    }
    if (!termsAccepted) {
      setError('Please agree to the Terms of Use and Privacy Policy to continue.');
      return;
    }

    setSubmitting(true);
    try {
      localStorage.setItem('nips_pending_claim_token', token);
      sessionStorage.setItem('nips_post_verify_redirect', '/dashboard');

      const nowIso = new Date().toISOString();
      const trimmedPhone = phone.trim();
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/dashboard`,
          data: {
            claim_token: token,
            first_name: preview?.first_name || '',
            ...(trimmedPhone ? { phone: trimmedPhone, sms_consent_at: nowIso } : {}),
            terms_version: CURRENT_TERMS_VERSION,
            terms_accepted_at: nowIso,
          },
        },
      });

      if (signUpErr) throw signUpErr;

      if (data.session) {
        await supabase.rpc('finalize_client_claim', { p_token: token });
        localStorage.removeItem('nips_pending_claim_token');
        sessionStorage.removeItem('nips_post_verify_redirect');
        toast.success('Portal activated! Welcome to Nailed It Property Solutions.');
        navigate('/dashboard', { replace: true });
      } else if (data.user) {
        navigate('/check-email?redirect=/dashboard', {
          state: { email: email.trim(), redirect: '/dashboard' },
        });
      }
    } catch (err) {
      setError(err.message || 'Unable to activate your portal. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full bg-[#0A0A0A] min-h-[75vh] py-10 px-4 flex items-center justify-center text-white">
      <div className="max-w-md w-full">
        {loading ? (
          <div className="bg-[#111111] border border-white/10 rounded-2xl p-8 text-center text-[#CBD5E1] text-sm">
            Verifying your account claim link...
          </div>
        ) : !preview?.valid ? (
          <div className="bg-[#111111] border border-white/15 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5 text-center">
            <AlertCircle className="w-10 h-10 text-amber-400 mx-auto" />
            <h1 className="text-2xl font-heading font-bold uppercase tracking-wider text-white">
              Link Expired or Already Claimed
            </h1>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              This portal activation link is invalid or has already been used. If you already set your password, sign in below.
            </p>
            <div className="space-y-3 pt-2">
              <Link
                to="/login"
                className="min-h-[44px] w-full inline-flex items-center justify-center bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-5 py-3 rounded-lg hover:opacity-90 transition-all no-underline"
              >
                Sign In to Your Portal
              </Link>
              <a
                href="tel:+17062378184"
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 bg-[#161616] border border-white/15 text-white hover:text-brand-gold font-heading font-bold uppercase tracking-wider text-xs px-5 py-3 rounded-lg no-underline"
              >
                <Phone className="w-4 h-4 text-brand-gold" />
                <span>Need Help? Call (706) 237-8184</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="bg-[#111111] border border-brand-gold/30 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-gold/15 border border-brand-gold/40 text-brand-gold text-[11px] font-bold uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Portal Invitation</span>
              </span>
              <h1 className="text-2xl sm:text-3xl font-heading font-bold uppercase tracking-wider text-white">
                Welcome, {preview.first_name || 'Homeowner'}!
              </h1>
              {preview.account_number && (
                <div className="inline-block px-3 py-1 rounded bg-[#0A0A0A] border border-white/15 font-mono text-xs text-brand-gold font-bold">
                  Account #{preview.account_number}
                </div>
              )}
              <p className="text-xs sm:text-sm text-[#CBD5E1] pt-1">
                Set your password below to access your property portal
                {preview.property_count > 0 || preview.record_count > 0
                  ? ` (${preview.property_count} ${preview.property_count === 1 ? 'property' : 'properties'} & ${preview.record_count} Vault ${preview.record_count === 1 ? 'record' : 'records'} ready)`
                  : '.'}
              </p>
            </div>

            {preview.masked_email && (
              <div className="bg-[#0A0A0A] border border-white/10 rounded-xl px-4 py-3 text-xs text-[#CBD5E1] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Email on file: <strong className="text-white">{preview.masked_email}</strong></span>
              </div>
            )}

            <form onSubmit={handleClaimSubmit} className="space-y-4">
              <div>
                <label htmlFor="claim-email" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-1.5 font-body">
                  Email Address
                </label>
                <input
                  id="claim-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/20 rounded-lg px-4 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                />
              </div>

              <div>
                <label htmlFor="claim-phone" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-1.5 font-body">
                  Phone Number (Optional)
                </label>
                <input
                  id="claim-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(706) 555-0199"
                  className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/20 rounded-lg px-4 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                />
                <p className="text-[11px] text-[#94A3B8] mt-1 leading-snug">
                  By providing your phone number, you agree to receive service and appointment texts from Nailed It Property Solutions. Reply STOP to opt out.
                </p>
              </div>

              <div>
                <label htmlFor="claim-password" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-1.5 font-body">
                  Create Password
                </label>
                <div className="relative">
                  <input
                    id="claim-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    required
                    minLength={10}
                    className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/20 rounded-lg pl-4 pr-12 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#CBD5E1] hover:text-brand-gold p-2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-[#94A3B8] mt-1">{PASSWORD_POLICY_HINT}.</p>
              </div>

              <div>
                <label htmlFor="claim-confirm" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-1.5 font-body">
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    id="claim-confirm"
                    type={showConfirm ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    required
                    minLength={10}
                    className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/20 rounded-lg pl-4 pr-12 py-2.5 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#CBD5E1] hover:text-brand-gold p-2 cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#CBD5E1] cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  required
                  className="mt-0.5 w-4 h-4 accent-brand-gold shrink-0"
                />
                <span>
                  I agree to the{' '}
                  <Link to="/terms" className="text-brand-gold hover:underline font-semibold">Terms of Use</Link> and{' '}
                  <Link to="/privacy" className="text-brand-gold hover:underline font-semibold">Privacy Policy</Link>.
                </span>
              </label>

              {error && (
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[48px] w-full bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-sm py-3 rounded-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Activating Portal...' : 'Activate My Portal'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export default ClaimAccount;
