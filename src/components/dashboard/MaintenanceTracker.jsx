import { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Calendar,
  Settings,
  CheckCircle2,
  PenTool,
  MapPin,
  Wrench,
  XCircle,
  Send,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { toast } from 'sonner';
import { AuditBarcode, AuditQRCode } from './AuditBarcode';
import { CHARLES_SIGNATURE_SRC } from './CharlesSignature';

const STAGES = [
  { key: 'submitted', label: 'Submitted', color: '#ff8a00', Icon: FileText },
  { key: 'estimate_sent', label: 'Estimate Sent', color: '#eab308', Icon: Send },
  { key: 'scheduled', label: 'Scheduled', color: '#2196f3', Icon: Calendar },
  { key: 'in_progress', label: 'In Progress', color: '#9c27b0', Icon: Settings },
  { key: 'completed', label: 'Completed', color: '#4caf50', Icon: CheckCircle2 },
];

function getWarrantyBadge(wo) {
  if (wo.status !== 'completed') return null;
  const days = wo.warranty_days || 90;
  const completedDate = new Date(wo.completed_at || wo.created_at);
  const expiresAt = new Date(completedDate.getTime() + days * 24 * 60 * 60 * 1000);
  const daysLeft = Math.ceil((expiresAt - Date.now()) / (1000 * 60 * 60 * 24));
  return {
    active: daysLeft > 0,
    label: daysLeft > 0 ? `Warranty: ${daysLeft}d left` : 'Warranty Expired',
  };
}

const EMPTY_STAGE_TEXT = {
  submitted: 'No submitted jobs',
  estimate_sent: 'No estimates pending',
  scheduled: 'No scheduled jobs',
  in_progress: 'No jobs currently in progress',
  completed: 'No completed jobs yet',
};

export function MaintenanceTracker({ workOrders = [], submissions = [], userId, onRefresh, onRequestRepair }) {
  const [filterUrgency, setFilterUrgency] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCompleted, setShowCompleted] = useState(true);
  const [dateRange, setDateRange] = useState('all');
  const [mountNow] = useState(() => Date.now());
  const [viewMode, setViewMode] = useState('pipeline'); // 'pipeline' | 'list'
  const [processingId, setProcessingId] = useState(null);
  const [declineTarget, setDeclineTarget] = useState(null); // { id, source, title }
  const [declineNotes, setDeclineNotes] = useState('');

  const onRefreshRef = useRef(onRefresh);
  useEffect(() => { onRefreshRef.current = onRefresh; }, [onRefresh]);

  useEffect(() => {
    if (!userId) return;

    let channel = null;
    try {
      channel = supabase
        .channel(`client-work-orders-${userId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'work_orders',
            filter: `customer_id=eq.${userId}`,
          },
          (payload) => {
            if (payload.eventType === 'UPDATE') {
              toast.info(`Work Order "${payload.new.title}" was updated!`, {
                description: `Status is now: ${payload.new.status?.toUpperCase() ?? 'UPDATED'}`,
              });
            }
            onRefreshRef.current?.();
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('Work orders realtime subscription failed:', err);
    }

    return () => {
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [userId]);

  const filteredOrders = workOrders.filter((wo) => {
    if (!showCompleted && wo.status === 'completed') return false;
    if (dateRange !== 'all') {
      const dt = wo.created_at || wo.scheduled_date;
      if (dt) {
        const ageDays = (mountNow - new Date(dt).getTime()) / (1000 * 60 * 60 * 24);
        if (dateRange === '30d' && ageDays > 30) return false;
        if (dateRange === '90d' && ageDays > 90) return false;
        if (dateRange === 'year' && new Date(dt).getFullYear() !== new Date().getFullYear()) return false;
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      if (!(wo.title || '').toLowerCase().includes(q) && !(wo.description || '').toLowerCase().includes(q)) {
        return false;
      }
    }
    if (filterUrgency === 'all') return true;
    if (filterUrgency === 'emergency') return wo.priority === 'emergency';
    if (filterUrgency === 'urgent') return wo.priority === 'urgent' || wo.priority === 'important';
    if (filterUrgency === 'routine') return wo.priority === 'routine';
    if (filterUrgency === 'preventative') return wo.source === 'preventative_schedule';
    return true;
  });

  const pendingApprovals = [
    ...workOrders
      .filter((wo) => wo.status === 'pending_approval' || wo.status === 'estimate_sent' || (wo.estimated_cost && !wo.approved && wo.status === 'scheduled'))
      .map((wo) => ({ ...wo, _source: 'work_order' })),
    ...submissions
      .filter((s) => s.status === 'countered')
      .map((s) => ({ ...s, _source: 'nyp' })),
  ];

  async function handleDecision(item, decision, notes = '') {
    setProcessingId(item.id);
    try {
      const rpcName = item._source === 'nyp'
        ? 'approve_or_decline_nyp_counter'
        : 'approve_or_decline_work_order';
      const paramKey = item._source === 'nyp' ? 'p_submission_id' : 'p_work_order_id';

      const { error } = await supabase.rpc(rpcName, {
        [paramKey]: item.id,
        p_decision: decision,
        p_notes: notes || null,
      });

      if (error) throw error;

      toast.success(
        decision === 'approved'
          ? 'Quote approved! Our team will schedule your dispatch.'
          : 'Response recorded. Our team has been notified.'
      );
      setDeclineTarget(null);
      setDeclineNotes('');
      onRefresh();
    } catch (err) {
      toast.error(err.message || 'Failed to submit decision.');
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* HEADER & CONTROLS */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/10 pb-6">
        <div>
          <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider flex items-center gap-3">
            <span>Command Center</span>
            <span className="flex items-center gap-1.5 text-xs px-2.5 py-1 bg-green-900/30 text-green-400 border border-green-700/50 rounded-full font-mono font-normal">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-ping"></span>
              Live Realtime
            </span>
          </h2>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Real-time tracking of active maintenance operations and dispatch requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search work orders..."
            className="bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
          />
          <button
            type="button"
            onClick={() => setShowCompleted(!showCompleted)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              showCompleted ? 'bg-[#161616] border-white/15 text-[#CBD5E1]' : 'bg-brand-gold border-brand-gold text-[#0A0A0A]'
            }`}
          >
            {showCompleted ? 'Hide Completed' : 'Showing Active Only'}
          </button>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            aria-label="Filter work orders by date range"
            className="bg-[#161616] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white focus:border-brand-gold focus:outline-none"
          >
            <option value="all">All Dates</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="year">This Year</option>
          </select>
          <div className="flex flex-wrap bg-[#0A0A0A] p-1 rounded-lg border border-white/10 text-xs">
            {['all', 'emergency', 'urgent', 'routine', 'preventative'].map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setFilterUrgency(u)}
                className={`px-3 py-1.5 rounded-md font-heading font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                  filterUrgency === u
                    ? u === 'emergency'
                      ? 'bg-red-600 text-white shadow-lg'
                      : 'bg-brand-gold text-[#0A0A0A]'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                {u}
              </button>
            ))}
          </div>

          <div className="flex bg-[#0A0A0A] p-1 rounded-lg border border-white/10 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('pipeline')}
              className={`px-3 py-1.5 rounded-md font-heading font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                viewMode === 'pipeline' ? 'bg-brand-gold text-[#0A0A0A]' : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              Pipeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-md font-heading font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                viewMode === 'list' ? 'bg-brand-gold text-[#0A0A0A]' : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              List
            </button>
          </div>
        </div>
      </div>

      {/* APPROVAL PORTAL BANNER */}
      {pendingApprovals.length > 0 && (
        <div className="bg-gradient-to-r from-amber-950/40 via-[#1a1405] to-amber-950/40 border border-brand-gold/60 p-6 rounded-xl shadow-xl">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-lg bg-brand-gold/20 border border-brand-gold flex items-center justify-center text-brand-gold flex-shrink-0">
              <PenTool className="w-6 h-6" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-heading font-bold text-brand-gold uppercase tracking-wider mb-1">
                Approvals Required ({pendingApprovals.length})
              </h3>
              <p className="text-sm text-[#CBD5E1] mb-4">
                Review and approve or request revisions on these estimates before our technicians begin work:
              </p>
              <div className="space-y-3">
                {pendingApprovals.map((item) => (
                  <div
                    key={`${item._source}-${item.id}`}
                    className="bg-[#0A0A0A] p-4 rounded-lg border border-white/10 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="font-bold text-white text-base">
                          {item.title || (item._source === 'nyp' ? 'Budget Estimator Counter-Offer' : 'Quote Proposal')}
                        </span>
                        <span className="text-xs px-2 py-0.5 bg-amber-500/20 text-brand-gold border border-brand-gold/30 rounded uppercase font-bold">
                          Pending Approval
                        </span>
                      </div>
                      <p className="text-xs text-[#CBD5E1] line-clamp-2">{item.description}</p>
                      {item.counter_price && (
                        <p className="text-sm text-brand-gold font-bold font-number mt-1">
                          Proposed Price: ${(item.counter_price / 100).toFixed(2)}
                        </p>
                      )}
                      {item.estimated_cost && (
                        <p className="text-sm text-brand-gold font-bold font-number mt-1">
                          Estimated Cost: ${(item.estimated_cost / 100).toFixed(2)}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-end">
                      <div className="hidden sm:flex flex-col items-center border-r border-white/10 pr-4">
                        <img
                          src={CHARLES_SIGNATURE_SRC}
                          alt="Charles Willis Signature"
                          className="h-6 object-contain invert brightness-200 pointer-events-none"
                        />
                        <span className="text-[10px] text-[#9CA3AF] font-mono">Auth: Charles Willis</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeclineTarget(item)}
                        disabled={processingId === item.id}
                        className="bg-[#161616] hover:bg-red-950/50 border border-white/15 hover:border-red-500/60 text-[#CBD5E1] hover:text-red-300 font-heading font-bold uppercase tracking-wider px-4 py-2 rounded text-xs transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Decline / Revise
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(item, 'approved')}
                        disabled={processingId === item.id}
                        className="bg-brand-gold text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider px-5 py-2 rounded text-xs transition-transform hover:scale-105 shadow-md disabled:opacity-50 cursor-pointer"
                      >
                        {processingId === item.id ? 'Approving...' : 'Sign & Approve'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PIPELINE KANBAN VIEW */}
      {viewMode === 'pipeline' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          {STAGES.map((stage) => {
            const StageIcon = stage.Icon;
            const stageOrders = filteredOrders.filter((wo) => {
              if (stage.key === 'submitted') return wo.status === 'pending' || wo.status === 'new' || wo.status === 'submitted';
              if (stage.key === 'estimate_sent') return wo.status === 'estimate_sent' || wo.status === 'pending_approval';
              if (stage.key === 'scheduled') return wo.status === 'scheduled';
              if (stage.key === 'in_progress') return wo.status === 'in_progress';
              if (stage.key === 'completed') return wo.status === 'completed';
              return false;
            });

            return (
              <div key={stage.key} className="bg-[#0A0A0A] rounded-xl border border-white/10 p-4 flex flex-col min-h-[380px]">
                <div className="flex justify-between items-center pb-3 mb-4 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <StageIcon className="w-4 h-4" style={{ color: stage.color }} />
                    <h3 className="font-heading font-bold text-white text-sm uppercase tracking-wider">
                      {stage.label}
                    </h3>
                  </div>
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold font-number"
                    style={{ background: `${stage.color}25`, color: stage.color, border: `1px solid ${stage.color}50` }}
                  >
                    {stageOrders.length}
                  </span>
                </div>

                <div className="space-y-4 flex-1 overflow-y-auto">
                  {stageOrders.length === 0 ? (
                    <div className="h-36 border border-dashed border-white/10 rounded-lg flex flex-col items-center justify-center gap-2 text-[#9CA3AF] text-xs text-center px-3">
                      <span>{EMPTY_STAGE_TEXT[stage.key] || 'No jobs in this stage'}</span>
                      {onRequestRepair && stage.key === 'requested' && (
                        <button
                          type="button"
                          onClick={onRequestRepair}
                          className="text-[11px] font-heading font-bold uppercase tracking-wider text-brand-gold hover:text-white border border-brand-gold/40 bg-brand-gold/10 px-2.5 py-1 rounded transition-colors cursor-pointer"
                        >
                          + Request Repair
                        </button>
                      )}
                    </div>
                  ) : (
                    stageOrders.map((wo) => (
                      <div
                        key={wo.id}
                        className="bg-[#111111] p-4 rounded-lg border border-white/10 hover:border-brand-gold/40 transition-all shadow-md group"
                        style={{ borderLeft: `3px solid ${wo.priority === 'emergency' ? '#f44336' : stage.color}` }}
                      >
                        <div className="flex justify-between items-start mb-2">
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                              wo.priority === 'emergency'
                                ? 'bg-red-900/50 text-red-300 border border-red-700 animate-pulse'
                                : 'bg-[#222] text-[#CBD5E1] border border-white/10'
                            }`}
                          >
                            {wo.priority}
                          </span>
                          <span className="text-[11px] text-[#9CA3AF] font-number">
                            {new Date(wo.created_at).toLocaleDateString()}
                          </span>
                        </div>

                        <h4 className="text-white font-bold text-sm mb-1 group-hover:text-brand-gold transition-colors">
                          {wo.title}
                        </h4>

                        {wo.customer_properties?.address_line1 && (
                          <p className="text-[11px] text-brand-gold/90 flex items-center gap-1 mb-1.5">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{wo.customer_properties.address_line1}</span>
                          </p>
                        )}

                        <p className="text-xs text-[#CBD5E1] line-clamp-2 mb-3">
                          {wo.description}
                        </p>

                        <div className="pt-3 border-t border-white/10 flex flex-col gap-1 text-[11px]">
                          <div className="flex items-center justify-between text-[#CBD5E1]">
                            <span>Tech:</span>
                            <span className="text-brand-gold font-medium inline-flex items-center gap-1">
                              <Wrench className="w-3 h-3" />
                              <span>{wo.assigned_technician || 'Pending Dispatch'}</span>
                            </span>
                          </div>
                          {wo.scheduled_date && (
                            <div className="flex items-center justify-between text-[#CBD5E1]">
                              <span>Date:</span>
                              <span className="text-white font-number">
                                {new Date(wo.scheduled_date).toLocaleDateString()} {wo.scheduled_time && `@ ${wo.scheduled_time}`}
                              </span>
                            </div>
                          )}
                          {wo.arrival_window && (
                            <div className="flex items-center justify-between text-[#CBD5E1]">
                              <span>Arrival:</span>
                              <span className="text-brand-gold font-number inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                <span>{wo.arrival_window}</span>
                              </span>
                            </div>
                          )}
                        </div>

                        {(() => {
                          const wb = getWarrantyBadge(wo);
                          if (!wb) return null;
                          return (
                            <div className={`mt-2.5 px-2.5 py-1 rounded text-[11px] font-number font-bold inline-flex items-center gap-1.5 ${
                              wb.active ? 'bg-green-950/40 text-green-400 border border-green-800/40' : 'bg-white/5 text-[#9CA3AF]'
                            }`}>
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>{wb.label}</span>
                            </div>
                          );
                        })()}

                        {wo.technician_notes && (
                          <div className="mt-3 p-2 bg-[#0A0A0A] rounded text-[11px] text-[#e2e8f0] border border-white/10">
                            <span className="text-brand-gold font-bold mr-1">Note:</span>
                            {wo.technician_notes}
                          </div>
                        )}

                        <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between">
                          <span className="text-[10px] font-mono text-[#9CA3AF]">
                            WO #{wo.id.slice(0, 8).toUpperCase()}
                          </span>
                          <AuditBarcode value={`WO-${wo.id.slice(0, 8).toUpperCase()}`} dark className="h-4" showText={false} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LIST VIEW */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          {filteredOrders.length === 0 ? (
            <div className="bg-[#111111] border border-white/10 rounded-xl p-12 text-center text-[#CBD5E1]">
              No active work orders match your current filter.
            </div>
          ) : (
            filteredOrders.map((wo) => (
              <div
                key={wo.id}
                className="bg-[#111111] border border-white/10 rounded-xl p-6 shadow-md flex flex-col md:flex-row justify-between items-start md:items-center gap-6"
              >
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-3 mb-2">
                    <h3 className="text-lg font-bold text-white">{wo.title}</h3>
                    <span
                      className={`text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded ${
                        wo.priority === 'emergency'
                          ? 'bg-red-900/50 text-red-300 border border-red-700'
                          : 'bg-[#222] text-[#CBD5E1]'
                      }`}
                    >
                      {wo.priority}
                    </span>
                    <span className="text-xs px-2.5 py-0.5 rounded bg-brand-gold/10 text-brand-gold border border-brand-gold/30 uppercase font-bold">
                      {wo.status?.replace('_', ' ') ?? 'unknown'}
                    </span>
                  </div>
                  <p className="text-sm text-[#CBD5E1] mb-3">{wo.description}</p>
                  <div className="flex flex-wrap gap-4 text-xs text-[#CBD5E1]">
                    {wo.customer_properties?.address_line1 && (
                      <span className="inline-flex items-center gap-1 text-white">
                        <MapPin className="w-3.5 h-3.5 text-brand-gold" />
                        <span>{wo.customer_properties.address_line1}</span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Wrench className="w-3.5 h-3.5 text-brand-gold" />
                      <span>Tech: <strong className="text-white">{wo.assigned_technician || 'Not assigned'}</strong></span>
                    </span>
                    {wo.scheduled_date && (
                      <span className="inline-flex items-center gap-1 font-number">
                        <Calendar className="w-3.5 h-3.5 text-brand-gold" />
                        <span>Scheduled: <strong className="text-white">{new Date(wo.scheduled_date).toLocaleDateString()} {wo.scheduled_time || ''}</strong></span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-4 self-end md:self-center flex-shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-white/10 w-full md:w-auto justify-between md:justify-end">
                  <div className="text-right">
                    <span className="text-[10px] font-mono text-[#9CA3AF] block uppercase">AUDIT VERIFICATION</span>
                    <span className="text-xs font-mono font-bold text-brand-gold">WO-NIPS-{wo.id.slice(0, 8).toUpperCase()}</span>
                  </div>
                  <AuditQRCode value={`WO-NIPS-${wo.id}`} size={46} label="VERIFY" dark />
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* DECLINE / REQUEST REVISION MODAL */}
      {declineTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111111] border border-white/20 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 text-white">
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <h3 className="text-lg font-heading font-bold uppercase tracking-wider flex items-center gap-2">
                <XCircle className="w-5 h-5 text-brand-gold" />
                <span>Decline or Request Revision</span>
              </h3>
              <button
                type="button"
                onClick={() => { setDeclineTarget(null); setDeclineNotes(''); }}
                className="text-[#CBD5E1] hover:text-white text-lg cursor-pointer"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-[#CBD5E1]">
              Tell us why you&apos;d like to revise or decline <strong className="text-white">{declineTarget.title || 'this quote'}</strong>:
            </p>

            <textarea
              rows={3}
              value={declineNotes}
              onChange={(e) => setDeclineNotes(e.target.value)}
              placeholder="Optional note (e.g., adjust scope, different date, or budget feedback)..."
              className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg p-3 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
            />

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleDecision(declineTarget, 'revision_requested', declineNotes)}
                disabled={processingId === declineTarget.id}
                className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-4 py-2 rounded text-xs hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                Request Revision
              </button>
              <button
                type="button"
                onClick={() => handleDecision(declineTarget, 'declined', declineNotes)}
                disabled={processingId === declineTarget.id}
                className="bg-red-700 hover:bg-red-600 text-white font-heading font-bold uppercase tracking-wider px-4 py-2 rounded text-xs cursor-pointer disabled:opacity-50"
              >
                Decline Quote
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default MaintenanceTracker;
