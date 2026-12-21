import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Eye, CheckCircle2, Ban, Send, Printer, Filter, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { getEasternDateISO } from '../../utils/date';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';
import { SITE_CONFIG } from '../../config/site';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { formatPropertyAddress } from '../../utils/propertyLabel';
import { syncInvoicePayment } from '../../utils/paymentSync';
import {
  isInvoiceOverdue,
  isSyntheticEmail,
  getRealEmail,
  isTestCustomer,
} from '../../utils/adminDisplay';
import {
  fetchReconciledRevenue,
  getExcludeTestAccountsPref,
  setExcludeTestAccountsPref,
  REVENUE_FILTER_EVENT,
} from '../../utils/revenueLedger';

const STATUS_COLORS = {
  draft: '#6b7280',
  sent: '#2563eb',
  overdue: '#dc2626',
  paid: '#10b981',
  void: '#ef4444',
};

function formatUSD(val) {
  return Number(val || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function formatCents(cents) {
  const dollars = (cents || 0) / 100;
  return dollars.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function GlobalInvoicesTab() {
  const [invoices, setInvoices] = useState([]);
  const [propertyById, setPropertyById] = useState({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewingInvoice, setViewingInvoice] = useState(null);
  const [voidTarget, setVoidTarget] = useState(null);
  const [voiding, setVoiding] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [excludeTestAccounts, setExcludeTestAccounts] = useState(() => getExcludeTestAccountsPref());
  const [revenueSummary, setRevenueSummary] = useState({
    totalMtdCents: 0,
    onlinePaidInvoicesCents: 0,
    offlinePaymentsCents: 0,
    subscriptionsCents: 0,
    subscriptionsEstimatedFromMrr: false,
    testIdSet: new Set(),
  });
  const businessAddress = useBusinessAddress();

  useEffect(() => {
    function handleFilterSync(e) {
      if (typeof e?.detail?.excludeTestAccounts === 'boolean') {
        setExcludeTestAccounts(e.detail.excludeTestAccounts);
      }
    }
    window.addEventListener(REVENUE_FILTER_EVENT, handleFilterSync);
    return () => window.removeEventListener(REVENUE_FILTER_EVENT, handleFilterSync);
  }, []);

  const fetchAllInvoices = useCallback(async () => {
    setLoading(true);
    const [invRes, crmPropsRes, portalPropsRes, revRes] = await Promise.allSettled([
      supabase
        .from('invoices')
        .select('*, customers(first_name, last_name, email, account_number, is_test), invoice_line_items(*)')
        .order('created_at', { ascending: false }),
      supabase.from('properties').select('*'),
      supabase.from('customer_properties').select('*'),
      fetchReconciledRevenue({ excludeTestAccounts }),
    ]);

    if (invRes.status === 'fulfilled' && invRes.value.error) {
      // Fallback if customers.is_test migration hasn't run yet
      const fallback = await supabase
        .from('invoices')
        .select('*, customers(first_name, last_name, email, account_number), invoice_line_items(*)')
        .order('created_at', { ascending: false });
      if (fallback.error) {
        toast.error(`Error loading invoices: ${fallback.error.message}`);
      } else {
        setInvoices(fallback.data || []);
      }
    } else if (invRes.status === 'fulfilled') {
      setInvoices(invRes.value.data || []);
    }

    const pMap = {};
    if (portalPropsRes.status === 'fulfilled' && !portalPropsRes.value.error) {
      for (const p of portalPropsRes.value.data || []) pMap[p.id] = p;
    }
    if (crmPropsRes.status === 'fulfilled' && !crmPropsRes.value.error) {
      for (const p of crmPropsRes.value.data || []) pMap[p.id] = p;
    }
    setPropertyById(pMap);

    if (revRes.status === 'fulfilled' && revRes.value) {
      setRevenueSummary(revRes.value);
    }
    setLoading(false);
  }, [excludeTestAccounts]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchAllInvoices();
    });
    return () => { active = false; };
  }, [fetchAllInvoices]);

  async function updateInvoiceStatus(inv, nextStatus) {
    const { data: updatedInv, error } = await supabase
      .from('invoices')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', inv.id)
      .select('*')
      .single();
    if (error) {
      toast.error(error.message);
    } else {
      await syncInvoicePayment({
        customer: inv.customers
          ? { id: inv.customer_id, ...inv.customers }
          : { id: inv.customer_id, account_number: inv.account_number },
        invoice: updatedInv,
      });
      toast.success(`Invoice ${inv.invoice_number} marked ${nextStatus.toUpperCase()}.`);
      fetchAllInvoices();
    }
  }

  function handleSendPaymentLink(inv) {
    const payUrl = `${window.location.origin}/dashboard?tab=billing&invoice=${encodeURIComponent(inv.invoice_number)}`;
    navigator.clipboard?.writeText(payUrl);
    const realEmail = getRealEmail(inv.customers?.email);
    if (realEmail) {
      const subject = encodeURIComponent(`Invoice ${inv.invoice_number} from Nailed It Property Solutions`);
      const body = encodeURIComponent(
        `Hello ${inv.customers.first_name || 'Client'},\n\nYour invoice ${inv.invoice_number} for ${formatUSD(inv.total_due)} is ready.\nView & pay online in your Client Portal: ${payUrl}\n\nThank you,\nNailed It Property Solutions`
      );
      window.open(`mailto:${realEmail}?subject=${subject}&body=${body}`, '_blank');
      toast.success('Payment link copied & email draft opened.');
    } else {
      toast.success('Payment link copied (no client email on file).');
    }
  }

  async function confirmVoidInvoice() {
    if (!voidTarget) return;
    setVoiding(true);
    await updateInvoiceStatus(voidTarget, 'void');
    setVoiding(false);
    setVoidTarget(null);
  }

  const todayIso = getEasternDateISO();
  const isOverdue = (inv) => isInvoiceOverdue(inv, todayIso);

  const visibleInvoices = excludeTestAccounts
    ? invoices.filter(
        (i) => !(i.customer_id && revenueSummary.testIdSet?.has(i.customer_id)) && !isTestCustomer(i.customers)
      )
    : invoices;

  const unpaidAr = visibleInvoices
    .filter((i) => i.status === 'sent' || i.status === 'draft')
    .reduce((s, i) => s + Number(i.total_due || 0), 0);
  const overdueAr = visibleInvoices
    .filter(isOverdue)
    .reduce((s, i) => s + Number(i.total_due || 0), 0);
  const paidMtdCents = revenueSummary.totalMtdCents;

  const filtered = visibleInvoices.filter((i) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'overdue') return isOverdue(i);
    return i.status === statusFilter;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* AR Summary KPIs */}
      <div className="stats-grid stats-grid--compact">
        <div className="stat-card stat-card--mini">
          <p className="stat-number">{loading ? '—' : formatUSD(unpaidAr)}</p>
          <p className="stat-label">Unpaid AR</p>
        </div>
        <div className="stat-card stat-card--mini">
          <p className="stat-number" style={{ color: overdueAr > 0 ? '#ef4444' : undefined }}>
            {loading ? '—' : formatUSD(overdueAr)}
          </p>
          <p className="stat-label">Overdue</p>
        </div>
        <div className="stat-card stat-card--mini">
          <p className="stat-number" style={{ color: '#10b981' }}>
            {loading ? '—' : formatCents(paidMtdCents)}
          </p>
          <p className="stat-label">Paid MTD</p>
        </div>
        <div className="stat-card stat-card--mini">
          <p className="stat-number">{loading ? '—' : visibleInvoices.length}</p>
          <p className="stat-label">Total Invoices</p>
        </div>
      </div>

      {/* Reconciled MTD Revenue Breakdown + Exclude Test Accounts Toggle */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          padding: '10px 14px',
          borderRadius: '6px',
          background: 'var(--admin-panel)',
          border: '1px solid var(--admin-border)',
          fontSize: '0.78rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center' }}>
          <span style={{ color: 'var(--admin-text-sub)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', fontSize: '0.7rem' }}>
            Paid MTD Breakdown
          </span>
          <span style={{ color: 'var(--admin-text-sub)' }}>
            Online Paid Invoices:{' '}
            <strong style={{ color: '#60a5fa' }}>{loading ? '—' : formatCents(revenueSummary.onlinePaidInvoicesCents)}</strong>
          </span>
          <span style={{ color: 'var(--admin-text-sub)' }}>
            Offline / Check Payments:{' '}
            <strong style={{ color: '#10b981' }}>{loading ? '—' : formatCents(revenueSummary.offlinePaymentsCents)}</strong>
          </span>
          <span style={{ color: 'var(--admin-text-sub)' }}>
            Subscriptions{revenueSummary.subscriptionsEstimatedFromMrr ? ' (Active MRR)' : ''}:{' '}
            <strong style={{ color: '#D4AF37' }}>{loading ? '—' : formatCents(revenueSummary.subscriptionsCents)}</strong>
          </span>
        </div>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            padding: '5px 11px',
            borderRadius: '999px',
            border: `1px solid ${excludeTestAccounts ? 'rgba(212,175,55,0.45)' : 'var(--admin-border)'}`,
            background: excludeTestAccounts ? 'rgba(212,175,55,0.1)' : 'var(--admin-bg)',
            fontSize: '0.73rem',
            fontWeight: 600,
            color: excludeTestAccounts ? '#D4AF37' : 'var(--admin-text-sub)',
            cursor: 'pointer',
            userSelect: 'none',
          }}
          title="Exclude customers flagged as test accounts (is_test) or test emails"
        >
          <input
            type="checkbox"
            checked={excludeTestAccounts}
            onChange={(e) => {
              setExcludeTestAccounts(e.target.checked);
              setExcludeTestAccountsPref(e.target.checked);
            }}
            style={{ margin: 0, accentColor: '#D4AF37', cursor: 'pointer' }}
          />
          <Filter size={12} />
          <span>Exclude Test Accounts</span>
        </label>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        {[
          { id: 'all', label: 'All' },
          { id: 'sent', label: 'Sent / Unpaid' },
          { id: 'overdue', label: 'Overdue' },
          { id: 'draft', label: 'Draft' },
          { id: 'paid', label: 'Paid' },
          { id: 'void', label: 'Void' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            className={`admin-subtab${statusFilter === f.id ? ' admin-subtab--active' : ''}`}
            style={{ padding: '6px 12px', fontSize: '0.76rem' }}
            onClick={() => setStatusFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="empty-state">Loading global invoices...</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">No invoices match this filter.</p>
      ) : (
        <>
          {/* Mobile Stacked Cards */}
          <div className="md:hidden space-y-3">
            {filtered.map((inv) => {
              const invProp = inv.property_id ? propertyById[inv.property_id] : null;
              return (
              <div key={`m-${inv.id}`} className="bg-[#111111] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#C5A059] whitespace-nowrap">{inv.invoice_number}</span>
                      {invProp?.property_code && (
                        <Link
                          to={`/admin/properties/${encodeURIComponent(invProp.id)}`}
                          className="font-mono text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/35 no-underline whitespace-nowrap"
                        >
                          {invProp.property_code}
                        </Link>
                      )}
                    </div>
                    <div className="text-sm font-bold text-white truncate">
                      {inv.customers ? `${inv.customers.first_name} ${inv.customers.last_name}` : inv.account_number}
                    </div>
                    {inv.customers && (
                      <div className={`text-xs truncate ${isSyntheticEmail(inv.customers.email) ? 'text-[#64748B] italic' : 'text-[#A0A0A0]'}`}>
                        {isSyntheticEmail(inv.customers.email) ? 'No email on file' : inv.customers.email}
                      </div>
                    )}
                    {invProp && (
                      <div className="text-[11px] text-[#CBD5E1] truncate mt-0.5">{formatPropertyAddress(invProp)}</div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-bold text-white">{formatUSD(inv.total_due)}</div>
                    <span
                      className="customer-badge whitespace-nowrap"
                      style={{
                        background: isOverdue(inv) ? STATUS_COLORS.overdue : (STATUS_COLORS[inv.status] || '#555'),
                      }}
                    >
                      {isOverdue(inv) ? 'OVERDUE' : inv.status?.toUpperCase()}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-[#A0A0A0] border-t border-white/10 pt-2">
                  <span>Issued: {inv.issue_date ? new Date(`${inv.issue_date}T12:00:00`).toLocaleDateString() : '—'}</span>
                  <span style={{ color: isOverdue(inv) ? '#ef4444' : undefined }}>
                    Due: {inv.due_date ? new Date(`${inv.due_date}T12:00:00`).toLocaleDateString() : '—'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="btn-sm min-h-[44px] justify-center" onClick={() => setViewingInvoice(inv)}>
                    <Eye size={14} /> View / Print
                  </button>
                  {inv.status !== 'paid' && inv.status !== 'void' && (
                    <button type="button" className="btn-sm min-h-[44px] justify-center" onClick={() => updateInvoiceStatus(inv, 'paid')}>
                      <CheckCircle2 size={14} /> Mark Paid
                    </button>
                  )}
                  {inv.status !== 'paid' && inv.status !== 'void' && (
                    <button type="button" className="btn-sm min-h-[44px] justify-center" onClick={() => handleSendPaymentLink(inv)}>
                      <Send size={14} /> Payment Link
                    </button>
                  )}
                </div>
                {inv.status !== 'paid' && inv.status !== 'void' && (
                  <div className="pt-2 border-t border-white/10 flex justify-end">
                    <button type="button" className="btn-sm btn-sm--danger min-h-[40px] px-3 justify-center" onClick={() => setVoidTarget(inv)}>
                      <Ban size={13} /> Void Invoice
                    </button>
                  </div>
                )}
              </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="admin-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Customer</th>
                <th>Property</th>
                <th>Issue Date</th>
                <th>Due Date</th>
                <th>Total</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((inv) => {
                const invProp = inv.property_id ? propertyById[inv.property_id] : null;
                return (
                <tr key={inv.id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--admin-accent)', whiteSpace: 'nowrap' }}>{inv.invoice_number}</td>
                  <td>
                    {inv.customers ? `${inv.customers.first_name} ${inv.customers.last_name}` : inv.account_number}
                    {inv.customers && (
                      <div
                        style={{
                          fontSize: '0.72rem',
                          color: isSyntheticEmail(inv.customers.email) ? '#64748b' : 'var(--admin-text-sub)',
                          fontStyle: isSyntheticEmail(inv.customers.email) ? 'italic' : 'normal',
                        }}
                      >
                        {isSyntheticEmail(inv.customers.email) ? 'No email on file' : inv.customers.email}
                      </div>
                    )}
                  </td>
                  <td>
                    {invProp ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        {invProp.property_code && (
                          <Link
                            to={`/admin/properties/${encodeURIComponent(invProp.id)}`}
                            className="inline-block w-fit font-mono text-[11px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/35 hover:bg-[#D4AF37]/25 no-underline whitespace-nowrap"
                          >
                            {invProp.property_code}
                          </Link>
                        )}
                        <span style={{ fontSize: '0.74rem', color: 'var(--admin-text-sub)' }}>{formatPropertyAddress(invProp)}</span>
                      </div>
                    ) : (
                      <span style={{ fontSize: '0.74rem', color: 'var(--admin-text-sub)' }}>—</span>
                    )}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{inv.issue_date ? new Date(`${inv.issue_date}T12:00:00`).toLocaleDateString() : '—'}</td>
                  <td style={{ color: isOverdue(inv) ? '#ef4444' : undefined, fontWeight: isOverdue(inv) ? 700 : 400, whiteSpace: 'nowrap' }}>
                    {inv.due_date ? new Date(`${inv.due_date}T12:00:00`).toLocaleDateString() : '—'}
                  </td>
                  <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{formatUSD(inv.total_due)}</td>
                  <td>
                    <span
                      className="customer-badge whitespace-nowrap"
                      style={{
                        background: isOverdue(inv) ? STATUS_COLORS.overdue : (STATUS_COLORS[inv.status] || '#555'),
                      }}
                    >
                      {isOverdue(inv) ? 'OVERDUE' : inv.status?.toUpperCase()}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <button type="button" className="btn-sm" onClick={() => setViewingInvoice(inv)} title="View / Print">
                        <Eye size={12} /> View
                      </button>
                      {inv.status !== 'paid' && inv.status !== 'void' && (
                        <>
                          <button type="button" className="btn-sm" onClick={() => updateInvoiceStatus(inv, 'paid')} title="Mark Paid">
                            <CheckCircle2 size={12} /> Paid
                          </button>
                          <button type="button" className="btn-sm" onClick={() => handleSendPaymentLink(inv)} title="Send Payment Link">
                            <Send size={12} /> Link
                          </button>
                          <span style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.12)', margin: '0 2px' }} aria-hidden="true" />
                          <button type="button" className="btn-sm btn-sm--danger" onClick={() => setVoidTarget(inv)} title="Void Invoice">
                            <Ban size={12} /> Void
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
            </table>
          </div>
        </>
      )}

      {voidTarget && (
        <div className="fixed inset-0 z-[320] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#111111] border border-red-500/40 rounded-2xl max-w-[440px] w-full p-5 sm:p-6 text-white shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 className="m-0 text-base font-bold text-white">Void Invoice?</h3>
                <p className="m-0 mt-1 text-xs text-neutral-300 leading-relaxed">
                  Are you sure you want to void invoice <code className="text-[#D4AF37]">{voidTarget.invoice_number}</code>{' '}
                  ({formatUSD(voidTarget.total_due)}) for{' '}
                  <strong>
                    {voidTarget.customers
                      ? `${voidTarget.customers.first_name} ${voidTarget.customers.last_name}`
                      : voidTarget.account_number}
                  </strong>
                  ? This removes it from unpaid AR and reverses any synced offline payment.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                className="btn-sm"
                disabled={voiding}
                onClick={() => setVoidTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-sm btn-sm--danger"
                disabled={voiding}
                onClick={confirmVoidInvoice}
              >
                {voiding ? 'Voiding...' : 'Confirm Void'}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewingInvoice && (
        <div className="fixed inset-0 z-[300] bg-black/80 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-[#111111] border border-white/10 rounded-t-2xl sm:rounded-2xl max-w-[640px] w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 text-white" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--admin-border)', paddingBottom: '10px' }}>
              <div>
                <h3 style={{ margin: 0 }}>{viewingInvoice.invoice_number}</h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--admin-text-sub)' }}>
                  {viewingInvoice.customers ? `${viewingInvoice.customers.first_name} ${viewingInvoice.customers.last_name}` : viewingInvoice.account_number}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn-sm"
                  onClick={() => {
                    setIsPrinting(true);
                    triggerPortalPrint(() => setIsPrinting(false));
                  }}
                >
                  <Printer size={12} /> Print
                </button>
                <button type="button" className="btn-sm" onClick={() => setViewingInvoice(null)}>Close</button>
              </div>
            </div>

            <table className="admin-table" style={{ marginBottom: '16px' }}>
              <thead><tr><th>Description</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead>
              <tbody>
                {(viewingInvoice.invoice_line_items || []).map((li) => (
                  <tr key={li.id}>
                    <td>{li.description}</td>
                    <td>{li.quantity}</td>
                    <td>{formatUSD(li.unit_price)}</td>
                    <td>{formatUSD(li.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ textAlign: 'right', fontSize: '0.88rem', display: 'grid', gap: '4px' }}>
              <div>Subtotal: <strong>{formatUSD(viewingInvoice.subtotal)}</strong></div>
              <div>Tax: <strong>{formatUSD(viewingInvoice.tax_amount)}</strong></div>
              <div>Credit Applied: <strong>-{formatUSD(viewingInvoice.credit_applied)}</strong></div>
              <div style={{ fontSize: '1.05rem', color: 'var(--admin-accent)' }}>
                Total Due: <strong>{formatUSD(viewingInvoice.total_due)}</strong>
              </div>
            </div>
          </div>
          {isPrinting && (
            <PrintPortal>
              <div style={{ background: '#ffffff', color: '#111111', padding: '12px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #111111', paddingBottom: '12px', marginBottom: '16px' }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '16px', textTransform: 'uppercase' }}>Nailed It Property Solutions</div>
                    <div style={{ fontSize: '11px', color: '#374151' }}>{businessAddress} &middot; {SITE_CONFIG.phoneDisplay} &middot; {SITE_CONFIG.email}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 800, fontSize: '16px' }}>INVOICE {viewingInvoice.invoice_number}</div>
                    <div style={{ fontSize: '11px', color: '#374151' }}>
                      Status: {(viewingInvoice.status || 'draft').toUpperCase()} &middot; Issued: {viewingInvoice.issue_date || '—'}
                    </div>
                  </div>
                </div>
                <div style={{ marginBottom: '16px', fontSize: '12px' }}>
                  <strong>Bill To:</strong>{' '}
                  {viewingInvoice.customers ? `${viewingInvoice.customers.first_name} ${viewingInvoice.customers.last_name}` : 'Client'}
                  {viewingInvoice.account_number ? ` (Account # ${viewingInvoice.account_number})` : ''}
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', marginBottom: '16px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1.5px solid #111111', textAlign: 'left' }}>
                      <th style={{ padding: '6px 4px' }}>Description</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Qty</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Unit</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewingInvoice.invoice_line_items || []).map((li) => (
                      <tr key={li.id} style={{ borderBottom: '1px solid #d1d5db' }}>
                        <td style={{ padding: '6px 4px' }}>{li.description}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>{li.quantity}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>{formatUSD(li.unit_price)}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>{formatUSD(li.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ marginLeft: 'auto', width: '240px', fontSize: '12px', display: 'grid', gap: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal:</span><strong>{formatUSD(viewingInvoice.subtotal)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tax:</span><strong>{formatUSD(viewingInvoice.tax_amount)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Credit Applied:</span><strong>-{formatUSD(viewingInvoice.credit_applied)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1.5px solid #111111', paddingTop: '6px', marginTop: '4px', fontSize: '14px' }}>
                    <span>Total Due:</span><strong>{formatUSD(viewingInvoice.total_due)}</strong>
                  </div>
                </div>
              </div>
            </PrintPortal>
          )}
        </div>
      )}
    </div>
  );
}
