import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { usePwaInstall } from '../hooks/usePwaInstall';

function IosInstallPopover({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm bg-[#111111] border border-brand-gold/50 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#141414]">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-brand-gold shrink-0" />
            <h3 id="ios-install-title" className="text-xs font-heading font-bold uppercase tracking-wider text-white m-0">
              Install Nailed It App
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#CBD5E1] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-sm text-[#e2e8f0]">
          <p className="text-xs text-[#CBD5E1] leading-relaxed m-0">
            Install the Client Portal on your iPhone or iPad for one-tap access:
          </p>
          <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-3 space-y-2.5 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-md bg-brand-gold/15 border border-brand-gold/40 text-brand-gold inline-flex items-center justify-center shrink-0">
                <Share className="w-3.5 h-3.5" />
              </span>
              <span>
                1. Tap <strong className="text-white">Share</strong> in Safari&apos;s toolbar
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-md bg-brand-gold/15 border border-brand-gold/40 text-brand-gold inline-flex items-center justify-center shrink-0">
                <PlusSquare className="w-3.5 h-3.5" />
              </span>
              <span>
                2. Tap <strong className="text-white">Add to Home Screen</strong>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[40px] rounded-lg border border-brand-gold/50 bg-[#1a1a1a] hover:bg-brand-gold hover:text-[#0A0A0A] text-brand-gold font-heading font-bold uppercase tracking-wider text-xs transition-colors cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function PwaInstallControl({ variant = 'mobile-menu', onAfterAction }) {
  const { canInstall, isIosSafari, hasNativePrompt, promptInstall, dismiss } = usePwaInstall();
  const [iosOpen, setIosOpen] = useState(false);

  if (!canInstall && !iosOpen) return null;

  async function handleInstallClick() {
    if (hasNativePrompt) {
      await promptInstall();
      onAfterAction?.();
      return;
    }
    if (isIosSafari) {
      setIosOpen(true);
    }
  }

  if (variant === 'dashboard-topbar') {
    return (
      <>
        {canInstall && (
          <div className="hidden md:inline-flex items-center rounded-lg border border-brand-gold/40 bg-brand-gold/10 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="min-h-[36px] px-2.5 py-1.5 inline-flex items-center gap-1.5 text-[11px] font-heading font-bold uppercase tracking-wider text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Install App</span>
            </button>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss install app button"
              className="min-h-[36px] px-2 inline-flex items-center justify-center text-brand-gold/70 hover:text-white hover:bg-white/10 border-l border-brand-gold/25 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
        <IosInstallPopover open={iosOpen} onClose={() => setIosOpen(false)} />
      </>
    );
  }

  if (variant === 'dashboard-menu') {
    return (
      <>
        {canInstall && (
          <div className="px-3 py-2.5 border-t border-white/10 bg-[#0A0A0A]/60 flex items-center gap-2">
            <button
              type="button"
              onClick={handleInstallClick}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-lg border border-brand-gold/45 bg-brand-gold/10 hover:bg-brand-gold hover:text-[#0A0A0A] text-brand-gold inline-flex items-center justify-center gap-2 text-xs font-heading font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Install App</span>
            </button>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss install app button"
              className="min-h-[42px] min-w-[38px] rounded-lg border border-white/10 text-[#9CA3AF] hover:text-white hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <IosInstallPopover open={iosOpen} onClose={() => setIosOpen(false)} />
      </>
    );
  }

  // Default: public mobile menu drawer
  return (
    <>
      {canInstall && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleInstallClick}
            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-brand-gold/10 border border-brand-gold/40 hover:bg-brand-gold hover:text-[#0A0A0A] text-brand-gold font-body font-bold tracking-widest text-xs uppercase inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Install App</span>
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss install app button"
            className="min-h-[46px] min-w-[44px] rounded-xl bg-[#0A0A0A]/60 border border-white/10 text-[#9CA3AF] hover:text-white inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      <IosInstallPopover open={iosOpen} onClose={() => setIosOpen(false)} />
    </>
  );
}
