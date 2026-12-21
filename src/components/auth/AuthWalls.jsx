import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ShieldCheck, Lock, LogOut, ArrowRight } from 'lucide-react';
import { signOutAndClearPortalState } from '../../utils/authSession';

export function AuthLoadingScreen({ label = 'Verifying session...' }) {
  return (
    <div className="min-h-screen w-full bg-[#0A0A0A] flex flex-col items-center justify-center px-4 text-center">
      <div className="w-10 h-10 rounded-full border-2 border-[#D4AF37]/30 border-t-[#D4AF37] animate-spin mb-4" />
      <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#CBD5E1]">{label}</p>
    </div>
  );
}

export function RestrictedAccessWall() {
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    await signOutAndClearPortalState();
    setSigningOut(false);
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen w-full bg-[#0A0A0A] flex items-center justify-center px-4 py-12 text-white">
      <div className="max-w-md w-full bg-[#141414] border border-[#D4AF37]/35 rounded-2xl p-8 md:p-10 shadow-2xl text-center">
        <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-[#D4AF37]/10 border-2 border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37] shadow-[0_0_24px_rgba(212,175,55,0.2)]">
          <Lock className="w-7 h-7" />
        </div>

        <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#D4AF37] mb-2">
          Nailed It Security Gate
        </p>
        <h1 className="text-2xl md:text-3xl font-heading font-bold uppercase tracking-wider text-white mb-3">
          Restricted Access
        </h1>
        <p className="text-sm text-[#CBD5E1] leading-relaxed mb-8 font-body">
          This page is for authorized Nailed It Property Solutions administrators only.
        </p>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => navigate('/dashboard', { replace: true })}
            className="w-full min-h-[44px] gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-sm px-6 py-3 rounded-lg transition-transform hover:scale-[1.01] inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
          >
            <span>Return to Client Portal</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="w-full min-h-[44px] bg-transparent border border-white/20 hover:border-[#D4AF37]/60 text-[#CBD5E1] hover:text-white font-heading font-bold uppercase tracking-wider text-xs px-6 py-3 rounded-lg transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-4 h-4" />
            <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminSessionActiveWall({ onSignedOut }) {
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOutSwitch() {
    setSigningOut(true);
    await signOutAndClearPortalState();
    setSigningOut(false);
    if (onSignedOut) {
      onSignedOut();
    }
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen w-full bg-[#0A0A0A] flex items-center justify-center px-4 py-12 text-white">
      <div className="max-w-md w-full bg-[#141414] border border-[#D4AF37]/40 rounded-2xl p-8 md:p-10 shadow-2xl text-center">
        <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-[#D4AF37]/10 border-2 border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37] shadow-[0_0_24px_rgba(212,175,55,0.2)]">
          <ShieldCheck className="w-7 h-7" />
        </div>

        <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#D4AF37] mb-2">
          Role Separation Active
        </p>
        <h1 className="text-2xl md:text-3xl font-heading font-bold uppercase tracking-wider text-white mb-3">
          Admin Session Active
        </h1>
        <p className="text-sm text-[#CBD5E1] leading-relaxed mb-8 font-body">
          You are currently signed in as an administrator. To sign into a client account, please sign out of your admin session first.
        </p>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => navigate('/admin', { replace: true })}
            className="w-full min-h-[44px] gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-sm px-6 py-3 rounded-lg transition-transform hover:scale-[1.01] inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Go to Admin Command Center</span>
          </button>

          <button
            type="button"
            onClick={handleSignOutSwitch}
            disabled={signingOut}
            className="w-full min-h-[44px] bg-transparent border border-[#D4AF37]/40 hover:border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37]/10 font-heading font-bold uppercase tracking-wider text-xs px-6 py-3 rounded-lg transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-4 h-4" />
            <span>{signingOut ? 'Signing Out...' : 'Sign Out to Switch Account'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
