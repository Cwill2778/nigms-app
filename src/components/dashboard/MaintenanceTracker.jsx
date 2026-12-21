import { useState } from 'react';
import { Calendar, FileSignature, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { formatDateSafe } from '../../utils/date';
import { formatPropertyOption } from '../../utils/propertyLabel';
import { QuoteApprovalCard } from './QuoteApprovalCard';

const REQUEST_STATUS_STYLES = {
  pending: { label: 'Submitted', cls: 'bg-amber-950/50 text-amber-300 border-amber-500/40' },
  submitted: { label: 'Submitted', cls: 'bg-amber-950/50 text-amber-300 border-amber-500/40' },
  new: { label: 'Submitted', cls: 'bg-amber-950/50 text-amber-300 border-amber-500/40' },
  scheduled: { label: 'Scheduled', cls: 'bg-sky-950/50 text-sky-300 border-sky-500/40' },
  in_progress: { label: 'In Progress', cls: 'bg-brand-gold/15 text-brand-gold border-brand-gold/40' },
  completed: { label: 'Completed', cls: 'bg-emerald-950/50 text-emerald-300 border-emerald-500/40' },
  cancelled: { label: 'Cancelled', cls: 'bg-white/10 text-[#9CA3AF] border-white/15' },
  declined: { label: 'Declined', cls: 'bg-white/10 text-[#9CA3AF] border-white/15' },
};

export function MaintenanceTracker({
  submissions = [],
  serviceRequests = [],
  properties = [],
  onRefresh,
  onRequestRepair,
}) {
  const [processingId, setProcessingId] = useState(null);
  const [declineTarget, setDeclineTarget] = useState(null);
  const [declineNotes, setDeclineNotes] = useState('');

  const pendingApprovals = submissions
    .filter((s) => s.status === 'countered')
    .map((s) => ({ ...s, _source: 'nyp' }));

  const sentBundledQuotes = serviceRequests.filter(
    (r) => r.quote_approval_status === 'sent'
  );
  const signedBundledQuotes = serviceRequests.filter(
    (r) => r.quote_approval_status === 'approved' && r.quote_approved_at
  );

  async function handleDecision(item, decision, notes = '') {
    setProcessingId(item.id);
    try {
      const { error } = await supabase.rpc('approve_or_decline_nyp_counter', {
        p_submission_id: item.id,
        p_decision: decision,
        p_notes: notes || null,
      });

      if (error) throw error;
      toast.success(
        decision === 'approved'
          ? 'Quote approved! Our team will follow up shortly to schedule your service.'
          : 'Counter-offer declined.'
      );
      setDeclineTarget(null);
      setDeclineNotes('');
      onRefresh?.();
    } catch (err) {
      toast.error(err.message || 'Failed to submit decision.');
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* HEADER & REQUEST CTA */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/10 pb-6">
        <div>
          <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider">
            Service Requests &amp; Quotes
          </h2>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Submit a new maintenance or repair request and review any budget quote responses. Completed work is recorded in The Vault.
          </p>
        </div>

        <button
          type="button"
          onClick={onRequestRepair}
          className="gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-5 py-3 rounded-lg hover:opacity-90 transition-opacity shadow-md cursor-pointer min-h-[44px]"
        >
          + Submit Service Request
        </button>
      </div>

      {/* BUNDLED FLAT-RATE ESTIMATES READY FOR DIGITAL APPROVAL */}
      {sentBundledQuotes.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-[#D4AF37] flex items-center gap-2">
            <FileSignature className="w-5 h-5 shrink-0" />
            <span>
              Review &amp; Approve Estimate{sentBundledQuotes.length === 1 ? '' : 's'} ({sentBundledQuotes.length})
            </span>
          </h3>
          <div className="space-y-4">
            {sentBundledQuotes.map((quote) => (
              <QuoteApprovalCard
                key={quote.id}
                quote={quote}
                property={properties.find((p) => p.id === quote.property_id) || null}
                onApproved={onRefresh}
              />
            ))}
          </div>
        </div>
      )}

      {/* RECENTLY SIGNED BUNDLED ESTIMATES */}
      {signedBundledQuotes.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-2">
            <FileSignature className="w-5 h-5 shrink-0" />
            <span>Approved &amp; Signed Estimates ({signedBundledQuotes.length})</span>
          </h3>
          <div className="space-y-4">
            {signedBundledQuotes.map((quote) => (
              <QuoteApprovalCard
                key={quote.id}
                quote={quote}
                property={properties.find((p) => p.id === quote.property_id) || null}
                onApproved={onRefresh}
              />
            ))}
          </div>
        </div>
      )}

      {/* CLIENT COUNTER-OFFER APPROVALS */}
      {pendingApprovals.length > 0 && (
        <div className="bg-amber-950/25 border-2 border-amber-500/50 rounded-xl p-5 space-y-4 shadow-lg">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-base font-heading font-bold uppercase tracking-wider text-amber-300">
                Action Required — Review Quote Offer ({pendingApprovals.length})
              </h3>
              <p className="text-xs text-[#CBD5E1]">
                Review our team&apos;s counter-offer below to approve or decline.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingApprovals.map((item) => {
              const title = item.description || 'Budget Quote Counter-Offer';
              const priceDollars = item.counter_price != null
                ? (item.counter_price / 100).toFixed(2)
                : ((item.offered_price || 0) / 100).toFixed(2);
              const notes = item.admin_notes;

              return (
                <div key={item.id} className="bg-[#0A0A0A] border border-amber-500/40 rounded-lg p-4 space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <h4 className="text-sm font-bold text-white line-clamp-2">{title}</h4>
                    <span className="text-base font-black text-amber-300 font-number whitespace-nowrap">
                      ${priceDollars}
                    </span>
                  </div>
                  {notes && (
                    <p className="text-xs text-[#CBD5E1] bg-white/5 p-2.5 rounded border border-white/10">
                      {notes}
                    </p>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={processingId === item.id}
                      onClick={() => handleDecision(item, 'approved')}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase text-xs py-2.5 px-3 rounded transition-colors cursor-pointer disabled:opacity-50 min-h-[44px]"
                    >
                      {processingId === item.id ? 'Processing...' : 'Approve & Schedule'}
                    </button>
                    <button
                      type="button"
                      disabled={processingId === item.id}
                      onClick={() => setDeclineTarget({ id: item.id, title })}
                      className="bg-red-950/40 hover:bg-red-900/50 border border-red-700/50 text-red-300 font-bold uppercase text-xs py-2.5 px-3 rounded transition-colors cursor-pointer disabled:opacity-50 min-h-[44px]"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CLIENT SERVICE REQUESTS (SAFE CLIENT-FACING SUMMARY) */}
      {serviceRequests.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white flex items-center gap-2">
            <Wrench className="w-4 h-4 text-brand-gold" />
            <span>Your Service Requests ({serviceRequests.length})</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {serviceRequests.map((req) => {
              const statusKey = String(req.status || 'pending').toLowerCase();
              const statusMeta = REQUEST_STATUS_STYLES[statusKey] || {
                label: statusKey.replace(/_/g, ' '),
                cls: 'bg-white/10 text-[#CBD5E1] border-white/15',
              };
              const prop = properties.find((p) => p.id === req.property_id);
              const priorityLabel = req.priority
                ? String(req.priority).replace(/_/g, ' ')
                : null;

              return (
                <div
                  key={req.id}
                  className="bg-[#0A0A0A] border border-white/10 p-5 rounded-xl space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <h4 className="text-sm font-bold text-white m-0 leading-snug">
                        {req.title || 'Maintenance Request'}
                      </h4>
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${statusMeta.cls}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    {prop && (
                      <p className="text-xs text-brand-gold/90 font-medium m-0">
                        {formatPropertyOption(prop)}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#CBD5E1]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-brand-gold" />
                      {req.scheduled_date
                        ? `Scheduled: ${formatDateSafe(req.scheduled_date)}`
                        : `Submitted ${formatDateSafe(req.created_at)}`}
                    </span>
                    {priorityLabel && (
                      <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[#CBD5E1]">
                        {priorityLabel}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* BUDGET QUOTE / REQUEST SUBMISSIONS */}
      {submissions.length > 0 ? (
        <div className="space-y-4">
          <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white">
            Submitted Quotes &amp; Requests ({submissions.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {submissions.map((sub) => (
              <div key={sub.id} className="bg-[#0A0A0A] border border-white/10 p-5 rounded-xl flex justify-between items-start gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-brand-gold font-bold font-number text-lg">
                      ${(sub.offered_price / 100).toFixed(2)}
                    </span>
                    <span className="text-xs uppercase px-2 py-0.5 rounded bg-white/10 text-[#CBD5E1]">
                      {sub.status}
                    </span>
                  </div>
                  <p className="text-sm text-white line-clamp-2">{sub.description}</p>
                  <p className="text-xs text-[#CBD5E1]">
                    Submitted {formatDateSafe(sub.created_at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : serviceRequests.length === 0 ? (
        <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-8 text-center">
          <p className="text-sm text-[#CBD5E1] m-0">
            Need a repair, inspection, or maintenance visit? Use the <strong className="text-brand-gold">+ Submit Service Request</strong> button above and our team will follow up shortly.
          </p>
        </div>
      ) : null}

      {/* DECLINE REASON MODAL */}
      {declineTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111111] border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-heading font-bold uppercase text-white">
              Decline Quote Offer
            </h3>
            <p className="text-xs text-[#CBD5E1]">
              Optionally let our team know why you are declining <strong className="text-white">{declineTarget.title}</strong>:
            </p>
            <textarea
              rows={3}
              value={declineNotes}
              onChange={(e) => setDeclineNotes(e.target.value)}
              placeholder="Optional note (e.g., too high, postponed, no longer needed)..."
              className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-3 text-base sm:text-sm text-white focus:border-brand-gold focus:outline-none"
            />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => handleDecision(declineTarget, 'declined', declineNotes)}
                disabled={processingId === declineTarget.id}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white font-bold uppercase text-xs py-2.5 rounded cursor-pointer min-h-[44px]"
              >
                {processingId === declineTarget.id ? 'Submitting...' : 'Confirm Decline'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeclineTarget(null);
                  setDeclineNotes('');
                }}
                className="px-4 py-2.5 bg-white/10 text-white font-bold uppercase text-xs rounded cursor-pointer min-h-[44px]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default MaintenanceTracker;
