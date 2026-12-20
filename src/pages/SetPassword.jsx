import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import usePageMeta from '../hooks/usePageMeta';
import { validateStrongPassword, PASSWORD_POLICY_HINT } from '../utils/passwordPolicy';

export default function SetPassword() {
  usePageMeta(
    'Verify Email & Set Password | Nailed It Property Solutions',
    'Verify your email address and set your password to access Nailed It Property Solutions.'
  );

  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [sessionUser, setSessionUser] = useState(null);
  const [linkError, setLinkError] = useState('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let active = true;

    async function resolveInviteSession() {
      try {
        const hashRaw = window.location.hash ? window.location.hash.replace(/^#/, '') : '';
        const hashParams = new URLSearchParams(hashRaw);

        const urlError =
          searchParams.get('error_description') ||
          searchParams.get('error') ||
          hashParams.get('error_description') ||
          hashParams.get('error');

        if (urlError) {
          if (active) {
            setLinkError(decodeURIComponent(urlError.replace(/\+/g, ' ')));
            setChecking(false);
          }
          return;
        }

        // 1. Check if Supabase detectSessionInUrl already established a session
        const { data: initialData } = await supabase.auth.getSession();
        if (initialData?.session?.user) {
          if (active) {
            setSessionUser(initialData.session.user);
            setChecking(false);
          }
          return;
        }

        // 2. PKCE code exchange (?code=...)
        const code = searchParams.get('code');
        if (code) {
          const { data: exchanged, error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
          if (!exchangeErr && exchanged?.session?.user) {
            if (active) {
              setSessionUser(exchanged.session.user);
              setChecking(false);
            }
            return;
          }
          const { data: retrySession } = await supabase.auth.getSession();
          if (retrySession?.session?.user) {
            if (active) {
              setSessionUser(retrySession.session.user);
              setChecking(false);
            }
            return;
          }
          if (exchangeErr && active) {
            setLinkError(exchangeErr.message || 'This invite link is invalid or has expired.');
            setChecking(false);
            return;
          }
        }

        // 3. Token hash verification (?token_hash=...&type=invite|recovery)
        const tokenHash = searchParams.get('token_hash');
        const tokenType = searchParams.get('type') || 'invite';
        if (tokenHash) {
          const { data: otpData, error: otpErr } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: tokenType,
          });
          if (!otpErr && otpData?.session?.user) {
            if (active) {
              setSessionUser(otpData.session.user);
              setChecking(false);
            }
            return;
          }
          if (otpErr && active) {
            setLinkError(otpErr.message || 'This invite link is invalid or has expired.');
            setChecking(false);
            return;
          }
        }

        // 4. Hash fragment (#access_token=...&refresh_token=...)
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { data: setSessData, error: setSessErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (!setSessErr && setSessData?.session?.user) {
            if (active) {
              setSessionUser(setSessData.session.user);
              setChecking(false);
            }
            return;
          }
          if (setSessErr && active) {
            setLinkError(setSessErr.message || 'This invite link is invalid or has expired.');
            setChecking(false);
            return;
          }
        }

        if (active) {
          setLinkError('Your invite link is missing or has expired.');
          setChecking(false);
        }
      } catch (err) {
        if (active) {
          setLinkError(err?.message || 'Unable to verify invite link.');
          setChecking(false);
        }
      }
    }

    resolveInviteSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (
        (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') &&
        session?.user
      ) {
        setSessionUser(session.user);
        setLinkError('');
        setChecking(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [searchParams]);

  async function resolveRedirectDestination(user) {
    try {
      const { data: adminRow } = await supabase
        .from('admin_profiles')
        .select('id, is_active')
        .eq('user_id', user.id)
        .maybeSingle();
      if (adminRow && adminRow.is_active !== false) {
        return '/admin';
      }
    } catch {
      // Fallback to metadata check below
    }
    if (user?.user_metadata?.is_staff) {
      return '/admin';
    }
    return '/dashboard';
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');

    const pwError = validateStrongPassword(newPassword);
    if (pwError) {
      setFormError(pwError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
        data: { needs_password_setup: false },
      });
      if (updateError) throw updateError;

      // Stamp password_set_at and mark invite active in admin_profiles (best-effort)
      try {
        const { error: setupErr } = await supabase.rpc('complete_staff_password_setup');
        if (setupErr) {
          await supabase.rpc('complete_staff_invite');
        }
      } catch {
        // Non-blocking if migration hasn't been applied yet
      }

      setCompleted(true);
      toast.success('Email verified and password set!');

      const dest = await resolveRedirectDestination(data?.user || sessionUser);
      setTimeout(() => {
        navigate(dest, { replace: true });
      }, 1500);
    } catch (err) {
      setFormError(err?.message || 'Could not set password. Please request a fresh invite link.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full bg-[#0A0A0A] min-h-[75vh] py-12 flex items-center justify-center text-white">
      <div className="max-w-md w-full px-4">
        <div className="bg-[#111111] p-8 md:p-10 rounded-lg shadow-2xl border border-white/10">
          {checking ? (
            <div className="text-center py-8 space-y-3">
              <div className="w-10 h-10 mx-auto rounded-full border-2 border-brand-gold border-t-transparent animate-spin" />
              <p className="text-sm text-[#CBD5E1] font-body">Verifying your invite link...</p>
            </div>
          ) : completed ? (
            <div className="text-center py-6 space-y-4">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
              <h1 className="text-2xl text-brand-gold font-heading font-bold uppercase tracking-wider">
                Account Verified
              </h1>
              <p className="text-sm text-[#CBD5E1] font-body">
                Your email is verified and your password is set. Redirecting you to your portal...
              </p>
            </div>
          ) : !sessionUser || linkError ? (
            <div className="text-center py-4 space-y-4">
              <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto" />
              <h1 className="text-2xl text-brand-gold font-heading font-bold uppercase tracking-wider">
                Invite Link Expired
              </h1>
              <p className="text-sm text-[#CBD5E1] font-body leading-relaxed">
                {linkError || 'This verification link has expired or has already been used.'}
              </p>
              <p className="text-xs text-[#94A3B8] font-body leading-relaxed bg-[#0A0A0A] border border-white/10 rounded-md p-3">
                Please ask an administrator to click <strong className="text-white">Resend Invite</strong> next to your name in{' '}
                <strong className="text-brand-gold">/admin &rarr; Team</strong> to send a fresh welcome email.
              </p>
              <div className="pt-2">
                <Link
                  to="/login"
                  className="inline-block w-full text-center bg-brand-gold text-[#0A0A0A] font-body font-bold uppercase tracking-widest text-xs py-3 px-6 rounded-md hover:bg-white transition-colors"
                >
                  Go to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-center mb-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-gold/15 border border-brand-gold/30 text-brand-gold text-xs font-semibold uppercase tracking-wider">
                  <ShieldCheck size={14} /> Team Onboarding
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl text-brand-gold font-heading font-bold uppercase tracking-wider mb-2 text-center">
                Welcome to the Nailed It Team &mdash; Set Your Password
              </h1>
              <p className="text-[#CBD5E1] text-center mb-6 font-body text-sm">
                Verify your email (<span className="text-white font-medium">{sessionUser.email}</span>) and set your password to get started.
              </p>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label
                    htmlFor="set-new-password"
                    className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="set-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 10 characters"
                      required
                      minLength={10}
                      className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 pr-11 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white"
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    >
                      {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#94A3B8] mt-1.5">{PASSWORD_POLICY_HINT}.</p>
                </div>

                <div>
                  <label
                    htmlFor="set-confirm-password"
                    className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-widest mb-2 font-body"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <input
                      id="set-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      required
                      minLength={10}
                      className="w-full bg-[#0A0A0A] border border-white/20 rounded-md px-4 py-3 pr-11 text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold font-body"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white"
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                {formError && (
                  <p className="text-red-400 text-sm font-body bg-red-950/40 border border-red-500/30 rounded-md px-3 py-2">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] bg-brand-gold text-[#0A0A0A] font-body font-bold uppercase tracking-widest text-xs py-3.5 px-6 rounded-md hover:bg-white transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Verifying & Saving...' : 'Verify & Set Password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
