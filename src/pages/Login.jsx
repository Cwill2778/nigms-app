import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import usePageMeta from '../hooks/usePageMeta';
import { validateStrongPassword, PASSWORD_POLICY_HINT } from '../utils/passwordPolicy';
import { verifyActiveStaffSession } from '../utils/authSession';
import { AuthLoadingScreen, AdminSessionActiveWall } from '../components/auth/AuthWalls';

function Login() {
  usePageMeta('Sign In | Nailed It Property Solutions', 'Sign in to your Nailed It Property Solutions account to manage properties and service requests.');

  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState(() => (searchParams.get('reset') === 'true' ? 'update' : 'login')); // 'login' | 'forgot' | 'update'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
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
      if (event === 'PASSWORD_RECOVERY') {
        setMode('update');
        setSessionCheck('ready');
      } else if (event === 'SIGNED_OUT') {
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
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        setError(error.message);
      } else {
        const redirectTo = searchParams.get('redirect');
        const safeRedirect = redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')
          ? redirectTo
          : null;

        const staffRes = await verifyActiveStaffSession(data?.user);
        if (staffRes.isStaff) {
          if (staffRes.needsPasswordSetup) {
            navigate('/set-password', { replace: true });
          } else if (safeRedirect && safeRedirect.startsWith('/admin') && safeRedirect !== '/admin/login') {
            navigate(safeRedirect, { replace: true });
          } else {
            navigate('/admin', { replace: true });
          }
        } else {
          navigate(safeRedirect || '/dashboard', { replace: true });
        }
      }
    } catch (err) {
      setError(err?.message || 'Unable to sign in right now. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword(e) {
    e.preventDefault();
    setError('');
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login?reset=true`,
      });
      if (resetError) throw resetError;
      setResetSent(true);
      toast.success('Password reset email sent!');
    } catch (err) {
      setError(err?.message || 'Unable to send reset email. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdatePassword(e) {
    e.preventDefault();
    setError('');
    const pwError = validateStrongPassword(newPassword);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      toast.success('Password updated! You can now sign in.');
      setMode('login');
      setPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setError(err?.message || 'Unable to update password.');
    } finally {
      setLoading(false);
    }
  }

  if (mode !== 'update') {
    if (sessionCheck === 'checking') {
      return <AuthLoadingScreen label="Checking session..." />;
    }
    if (sessionCheck === 'admin_active') {
      return <AdminSessionActiveWall onSignedOut={() => setSessionCheck('ready')} />;
    }
  }

  return (
    <div className="w-full bg-[#0A0A0A] min-h-[75vh] py-12 flex items-center justify-center text-white">
      <div className="max-w-md w-full px-4">
        <div className="bg-[#111111] p-8 md:p-10 rounded-lg shadow-2xl border border-white/10">
          {mode === 'login' && (
            <>
              <h1 className="text-3xl text-brand-gold font-heading font-bold uppercase tracking-widest mb-2 text-center">Sign In</h1>
              <p className="text-[#CBD5E1] text-center mb-8 font-body text-sm">Welcome back. Sign in to manage your account.</p>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">Email</label>
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label htmlFor="login-password" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest font-body">Password</label>
                    <button
                      type="button"
                      onClick={() => { setMode('forgot'); setError(''); setResetSent(false); }}
                      className="text-xs text-brand-gold hover:text-white transition-colors font-body font-semibold cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Your password"
                      required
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
                </div>

                {error && <p className="text-red-400 text-sm font-bold bg-red-950/40 p-3 rounded border border-red-800/60">{error}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full gold-gradient text-[#0A0A0A] font-body font-bold uppercase tracking-widest px-8 py-4 rounded-md transition-transform hover:scale-[1.02] disabled:opacity-70 disabled:cursor-not-allowed shadow-lg cursor-pointer"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>
              </form>

              <div className="mt-8 pt-6 border-t border-white/10 text-center">
                <p className="text-[#CBD5E1] font-body text-sm">
                  Don&rsquo;t have an account?{' '}
                  <Link
                    to={searchParams.get('redirect') ? `/signup?redirect=${encodeURIComponent(searchParams.get('redirect'))}` : '/signup'}
                    className="text-brand-gold hover:text-white transition-colors ml-2 font-bold tracking-wider uppercase"
                  >
                    Create one
                  </Link>
                </p>
              </div>
            </>
          )}

          {mode === 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className="inline-flex items-center gap-1.5 text-xs text-[#CBD5E1] hover:text-brand-gold uppercase tracking-wider font-bold mb-4 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
              </button>
              <h1 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-widest mb-2 text-center">Reset Password</h1>
              <p className="text-[#CBD5E1] text-center mb-6 font-body text-sm">
                Enter your account email and we&rsquo;ll send you a secure password reset link.
              </p>

              {resetSent ? (
                <div className="bg-emerald-950/40 border border-emerald-700/50 rounded-lg p-6 text-center space-y-3">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                  <p className="text-white font-semibold">Check your inbox</p>
                  <p className="text-xs text-[#CBD5E1]">
                    If an account exists for <strong className="text-white">{email}</strong>, a password reset link has been sent.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="mt-2 inline-block text-xs font-bold uppercase tracking-wider text-brand-gold hover:text-white cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotPassword} className="space-y-6">
                  <div>
                    <label htmlFor="reset-email" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">Account Email</label>
                    <input
                      id="reset-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                      className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                    />
                  </div>

                  {error && <p className="text-red-400 text-sm font-bold bg-red-950/40 p-3 rounded border border-red-800/60">{error}</p>}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full gold-gradient text-[#0A0A0A] font-body font-bold uppercase tracking-widest px-8 py-4 rounded-md transition-transform hover:scale-[1.02] disabled:opacity-70 disabled:cursor-not-allowed shadow-lg cursor-pointer"
                  >
                    {loading ? 'Sending Link...' : 'Send Reset Link'}
                  </button>
                </form>
              )}
            </>
          )}

          {mode === 'update' && (
            <>
              <h1 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-widest mb-2 text-center">Set New Password</h1>
              <p className="text-[#CBD5E1] text-center mb-6 font-body text-sm">
                Choose a strong new password for your Nailed It portal account.
              </p>

              <form onSubmit={handleUpdatePassword} className="space-y-5">
                <div>
                  <label htmlFor="new-password" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">New Password</label>
                  <div className="relative">
                    <input
                      id="new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Create a strong password"
                      minLength={10}
                      required
                      className="w-full bg-[#0A0A0A] border border-white/20 rounded-md pl-4 pr-12 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#CBD5E1] hover:text-brand-gold transition-colors p-1 cursor-pointer"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#94A3B8] mt-1.5">{PASSWORD_POLICY_HINT}.</p>
                </div>

                <div>
                  <label htmlFor="confirm-new-password" className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body">Confirm New Password</label>
                  <input
                    id="confirm-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    required
                    className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                  />
                </div>

                {error && <p className="text-red-400 text-sm font-bold bg-red-950/40 p-3 rounded border border-red-800/60">{error}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full gold-gradient text-[#0A0A0A] font-body font-bold uppercase tracking-widest px-8 py-4 rounded-md transition-transform hover:scale-[1.02] disabled:opacity-70 disabled:cursor-not-allowed shadow-lg cursor-pointer"
                >
                  {loading ? 'Updating...' : 'Update Password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default Login;
