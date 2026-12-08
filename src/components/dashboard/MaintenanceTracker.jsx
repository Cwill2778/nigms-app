import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';

export function MaintenanceTracker({ submissions = [], onRefresh, onRequestRepair }) {
  const [processingId, setProcessingId] = useState(null);
  const [declineTarget, setDeclineTarget] = useState(null);
  const [declineNotes, setDeclineNotes] = useState('');

  const pendingApprovals = submissions
    .filter((s) => s.status === 'countered')
    .map((s) => ({ ...s, _source: 'nyp' }));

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
              const title = item.project_description || 'Budget Quote Counter-Offer';
              const priceDollars = item.admin_counter_cents != null
                ? (item.admin_counter_cents / 100).toFixed(2)
                : ((item.offered_price || 0) / 100).toFixed(2);
              const notes = item.admin_counter_notes;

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
                  <p className="text-sm text-white line-clamp-2">{sub.project_description}</p>
                  <p className="text-xs text-[#CBD5E1]">
                    Submitted {new Date(sub.created_at).toLocaleDateString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-8 text-center space-y-3">
          <p className="text-sm text-[#CBD5E1] m-0">
            Need a repair, inspection, or maintenance visit? Submit a service request and our team will follow up shortly.
          </p>
          <button
            type="button"
            onClick={onRequestRepair}
            className="gold-gradient text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-5 py-3 rounded-lg hover:opacity-90 transition-opacity shadow-md cursor-pointer min-h-[44px]"
          >
            + Submit Service Request
          </button>
        </div>
      )}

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
