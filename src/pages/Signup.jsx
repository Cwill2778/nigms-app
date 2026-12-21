import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';
import usePageMeta from '../hooks/usePageMeta';
import { CURRENT_TERMS_VERSION } from './Terms';
import { validateStrongPassword, PASSWORD_POLICY_HINT } from '../utils/passwordPolicy';
import { verifyActiveStaffSession } from '../utils/authSession';
import { AuthLoadingScreen, AdminSessionActiveWall } from '../components/auth/AuthWalls';

function Signup() {
  usePageMeta('Create Account | Nailed It Property Solutions', 'Create a new Nailed It Property Solutions account.');

  const [searchParams] = useSearchParams();
  const redirectParam = searchParams.get('redirect');
  const safeRedirect = redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//') ? redirectParam : '/dashboard';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionCheck, setSessionCheck] = useState('checking'); // 'checking' | 'admin_active' | 'ready'
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;

    async function checkActiveAdmin(session) {
      if (!session?.user) {
        if (active) setSessionCheck('ready');
        return;
      }
      const staffRes = await verifyActiveStaffSession(session.user);
      if (!active) return;
      setSessionCheck(staffRes.isStaff ? 'admin_active' : 'ready');
    }

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => checkActiveAdmin(session))
      .catch(() => {
        if (active) setSessionCheck('ready');
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setSessionCheck('ready');
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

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

    setLoading(true);

    try {
      const nowIso = new Date().toISOString();
      const trimmedPhone = phone.trim();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}${safeRedirect}`,
          data: {
            first_name: firstName,
            last_name: lastName,
            ...(trimmedPhone ? { phone: trimmedPhone, sms_consent_at: nowIso } : {}),
            terms_version: CURRENT_TERMS_VERSION,
            terms_accepted_at: nowIso,
          }
        }
      });

      if (signUpError) throw signUpError;

      if (data.session) {
        sessionStorage.removeItem('nips_post_verify_redirect');
        navigate(safeRedirect);
      } else if (data.user) {
        if (safeRedirect !== '/dashboard') {
          sessionStorage.setItem('nips_post_verify_redirect', safeRedirect);
        }
        navigate(`/check-email${safeRedirect !== '/dashboard' ? `?redirect=${encodeURIComponent(safeRedirect)}` : ''}`, {
          state: { email, redirect: safeRedirect },
        });
      }
    } catch (error) {
      console.error('Signup error:', error);
      if (error.message?.toLowerCase().includes('error sending confirmation email') || error.status === 500) {
        setError('Email delivery is temporarily busy. Please try again in a few minutes or call/text (706) 237-8184 for immediate help.');
      } else {
        setError(error.message);
      }
    } finally {
      setLoading(false);
    }
  }

  if (sessionCheck === 'checking') {
    return <AuthLoadingScreen label="Checking session..." />;
  }

  if (sessionCheck === 'admin_active') {
    return <AdminSessionActiveWall onSignedOut={() => setSessionCheck('ready')} />;
  }

  return (
    <div className="w-full bg-[#0A0A0A] min-h-[75vh] py-12 flex items-center justify-center text-white">
      <div className="max-w-md w-full px-4">
        <div className="bg-[#111111] p-8 md:p-10 rounded-lg shadow-2xl border border-white/10">
          <h1 className="text-3xl text-brand-gold font-heading font-bold uppercase tracking-widest mb-2 text-center">Create Account</h1>
          <p className="text-[#CBD5E1] text-center mb-8 font-body text-sm">Join Nailed It to manage your property services.</p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="first-name" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">First Name</label>
                <input
                  id="first-name"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First name"
                  required
                  className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                />
              </div>
              <div>
                <label htmlFor="last-name" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">Last Name</label>
                <input
                  id="last-name"
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last name"
                  required
                  className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">Email</label>
              <input
                id="signup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
              />
            </div>

            <div>
              <label htmlFor="signup-phone" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">Phone (Optional)</label>
              <input
                id="signup-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(706) 555-0199"
                className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
              />
              <p className="text-[11px] text-[#94A3B8] mt-1.5 leading-snug">
                By providing your phone number, you agree to receive service and appointment texts from Nailed It Property Solutions. Reply STOP to opt out.
              </p>
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">Password</label>
              <div className="relative">
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  required
                  minLength={10}
                  className="w-full bg-[#0A0A0A] border border-white/20 rounded-md pl-4 pr-12 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#CBD5E1] hover:text-brand-gold transition-colors p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-[#94A3B8] mt-1.5">{PASSWORD_POLICY_HINT}.</p>
            </div>

            <div>
              <label htmlFor="signup-confirm-password" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">Confirm Password</label>
              <div className="relative">
                <input
                  id="signup-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  required
                  minLength={10}
                  className="w-full bg-[#0A0A0A] border border-white/20 rounded-md pl-4 pr-12 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#CBD5E1] hover:text-brand-gold transition-colors p-1 cursor-pointer"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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

            {error && <p className="text-red-400 text-sm font-bold bg-red-950/40 p-3 rounded border border-red-800/60">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full gold-gradient text-[#0A0A0A] font-body font-bold uppercase tracking-widest px-8 py-4 rounded-md transition-transform hover:scale-[1.02] disabled:opacity-70 disabled:cursor-not-allowed shadow-lg cursor-pointer"
            >
              {loading ? 'Creating...' : 'Create Account'}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-white/10 text-center">
            <p className="text-[#CBD5E1] font-body text-sm">
              Already have an account?{' '}
              <Link
                to={safeRedirect !== '/dashboard' ? `/login?redirect=${encodeURIComponent(safeRedirect)}` : '/login'}
                className="text-brand-gold hover:text-white transition-colors ml-2 font-bold tracking-wider uppercase"
              >
                Sign In
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Signup;
