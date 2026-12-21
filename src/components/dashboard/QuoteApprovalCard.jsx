import { useState, useRef, useEffect } from 'react';
import { CheckCircle2, FileSignature, RotateCcw, ShieldCheck, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { formatPropertyOption } from '../../utils/propertyLabel';

function formatEasternTimestamp(iso) {
  if (!iso) return '';
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
    return `${formatted} ET`;
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function formatCents(cents) {
  const value = Number(cents || 0) / 100;
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function QuoteApprovalCard({ quote, property = null, onApproved }) {
  const [signerName, setSignerName] = useState(quote.quote_signer_name || '');
  const [confirmed, setConfirmed] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localApproval, setLocalApproval] = useState(null);

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef(null);

  const status = localApproval?.quote_approval_status || quote.quote_approval_status || 'draft';
  const isApproved = status === 'approved';
  const approvedAt = localApproval?.quote_approved_at || quote.quote_approved_at;
  const approvedSigner = localApproval?.quote_signer_name || quote.quote_signer_name;
  const approvedSignature = localApproval?.quote_signature_data || quote.quote_signature_data;

  useEffect(() => {
    if (isApproved) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssWidth = Math.max(rect.width || 480, 260);
    const cssHeight = 140;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, cssWidth, cssHeight);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#0A0A0A';
    }
  }, [isApproved]);

  function getPoint(e) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = e.clientX ?? e.touches?.[0]?.clientX ?? 0;
    const clientY = e.clientY ?? e.touches?.[0]?.clientY ?? 0;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  function handlePointerDown(e) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    lastPointRef.current = pt;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = '#0A0A0A';
      ctx.fill();
    }
    setHasDrawn(true);
  }

  function handlePointerMove(e) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    const prev = lastPointRef.current || pt;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = '#0A0A0A';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPointRef.current = pt;
  }

  function handlePointerUp(e) {
    drawingRef.current = false;
    lastPointRef.current = null;
    canvasRef.current?.releasePointerCapture?.(e.pointerId);
  }

  function handleClearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, rect.width || canvas.width, 140);
    setHasDrawn(false);
  }

  async function handleApproveAndSign(e) {
    e.preventDefault();
    const trimmedName = signerName.trim();
    if (!trimmedName) {
      toast.error('Please enter your full name to confirm your approval.');
      return;
    }
    if (!confirmed) {
      toast.error('Please check the box confirming you approve this scope and flat-rate total.');
      return;
    }

    let signatureData = `typed:${trimmedName}`;
    if (hasDrawn && canvasRef.current) {
      try {
        signatureData = canvasRef.current.toDataURL('image/png');
      } catch {
        signatureData = `typed:${trimmedName}`;
      }
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('approve_my_quote', {
        p_record_id: quote.id,
        p_signer_name: trimmedName,
        p_signature_data: signatureData,
      });
      if (error) throw error;

      const approvedResult = {
        quote_approval_status: 'approved',
        quote_approved_at: data?.quote_approved_at || new Date().toISOString(),
        quote_signer_name: data?.quote_signer_name || trimmedName,
        quote_signature_data: signatureData,
      };
      setLocalApproval(approvedResult);
      toast.success('Estimate approved & signed! Our team will confirm your arrival window.');
      onApproved?.();
    } catch (err) {
      toast.error(err?.message || 'Unable to submit signature right now.');
    } finally {
      setSubmitting(false);
    }
  }

  const scopeText = (quote.quote_scope || quote.description || 'Flat-rate bundled service scope as discussed.').trim();
  const exclusionsText = (quote.quote_exclusions || '').trim();
  const hasTotal = quote.quote_total_cents !== null && quote.quote_total_cents !== undefined;

  return (
    <div
      className={`rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl border-2 ${
        isApproved
          ? 'bg-[#0A0A0A] border-emerald-500/45'
          : 'bg-[#141414] border-[#D4AF37]/65'
      }`}
    >
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {isApproved ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approved &amp; Signed</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/60 text-[#D4AF37] text-[11px] font-bold uppercase tracking-wider">
                <FileSignature className="w-3.5 h-3.5" />
                <span>Ready for Your Approval</span>
              </span>
            )}
            {property && (
              <span className="text-[11px] font-mono text-[#CBD5E1]">
                {formatPropertyOption(property)}
              </span>
            )}
          </div>
          <h3 className="text-lg sm:text-xl font-heading font-bold uppercase tracking-wider text-white m-0">
            {quote.title || 'Bundled Flat-Rate Estimate'}
          </h3>
        </div>

        {hasTotal && (
          <div className="text-left sm:text-right shrink-0 bg-[#0A0A0A] border border-[#D4AF37]/35 rounded-xl px-4 py-2.5">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-[#CBD5E1]">
              Flat-Rate Total
            </span>
            <span className="text-2xl sm:text-3xl font-number font-bold text-[#D4AF37]">
              {formatCents(quote.quote_total_cents)}
            </span>
          </div>
        )}
      </div>

      {/* BUNDLED PLAIN-ENGLISH SCOPE & EXPLICIT EXCLUSIONS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 space-y-1.5">
          <p className="text-[11px] font-heading font-bold uppercase tracking-wider text-[#D4AF37] m-0">
            Included Scope of Work
          </p>
          <p className="text-sm text-white leading-relaxed whitespace-pre-wrap m-0">
            {scopeText}
          </p>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-1.5">
            <p className="text-[11px] font-heading font-bold uppercase tracking-wider text-[#CBD5E1] flex items-center gap-1.5 m-0">
              <AlertCircle className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span>Explicit Exclusions</span>
            </p>
            <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed whitespace-pre-wrap m-0">
              {exclusionsText ||
                'Hidden structural damage, concealed utility issues discovered after opening walls, or additional items outside the listed scope above require a separate written change order before work begins.'}
            </p>
          </div>

          <div className="pt-2.5 border-t border-white/10 flex items-center gap-2 text-xs text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Backed by our 90-Day Workmanship Guarantee &bull; All-inclusive flat-rate price.</span>
          </div>
        </div>
      </div>

      {/* SIGNED STATE OR INTERACTIVE SIGNATURE PAD */}
      {isApproved ? (
        <div className="bg-emerald-950/25 border border-emerald-500/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-heading font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5 m-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Approved &amp; Signed</span>
            </p>
            <p className="text-sm text-white m-0">
              Signed by <strong>{approvedSigner || 'Property Owner'}</strong>
            </p>
            {approvedAt && (
              <p className="text-xs text-[#CBD5E1] font-mono m-0">
                Timestamp: {formatEasternTimestamp(approvedAt)}
              </p>
            )}
          </div>
          {approvedSignature?.startsWith('data:image/') && (
            <div className="bg-[#F8FAFC] border border-white/20 rounded-lg p-2 shrink-0 max-w-[220px]">
              <img
                src={approvedSignature}
                alt={`Signature of ${approvedSigner || 'Client'}`}
                className="h-12 w-auto object-contain"
              />
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleApproveAndSign} className="space-y-4 pt-2 border-t border-white/10">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[#CBD5E1]">
                Draw Your Signature (Touch or Mouse)
              </label>
              <button
                type="button"
                onClick={handleClearSignature}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#CBD5E1] hover:text-[#D4AF37] px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
            <div className="rounded-xl overflow-hidden border-2 border-[#D4AF37]/45 bg-[#F8FAFC]">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ touchAction: 'none', width: '100%', height: '140px', display: 'block' }}
                className="cursor-crosshair"
              />
            </div>
            <p className="text-[11px] text-[#9CA3AF] m-0">
              Sign in the box above or confirm with your typed full name below.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">
              Full Name Confirmation *
            </label>
            <input
              type="text"
              required
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Type your full legal name"
              className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#0A0A0A] border border-white/10 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="accent-[#D4AF37] w-4 h-4 mt-0.5 shrink-0"
            />
            <span className="text-xs sm:text-sm text-[#e2e8f0] leading-snug">
              I approve this scope and flat-rate total
              {hasTotal ? ` of ${formatCents(quote.quote_total_cents)}` : ''}, including the exclusions noted above.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting || !signerName.trim() || !confirmed}
            className="min-h-[48px] w-full bg-[#D4AF37] hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-sm px-6 py-3 rounded-xl transition-opacity shadow-lg cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            <FileSignature className="w-4 h-4 shrink-0" />
            <span>{submitting ? 'Recording Digital Signature...' : 'Approve & Sign Estimate'}</span>
          </button>
        </form>
      )}
    </div>
  );
}
