import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Eye, CheckCircle2, Ban, Send, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { getEasternDateISO } from '../../utils/date';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';
import { SITE_CONFIG } from '../../config/site';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { formatPropertyAddress } from '../../utils/propertyLabel';
import { syncInvoicePayment } from '../../utils/paymentSync';

const STATUS_COLORS = {
  draft: '#6b7280',
  sent: '#2563eb',
  paid: '#10b981',
  void: '#ef4444',
};

function formatUSD(val) {
  return Number(val || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function GlobalInvoicesTab() {
  const [invoices, setInvoices] = useState([]);
  const [propertyById, setPropertyById] = useState({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewingInvoice, setViewingInvoice] = useState(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const businessAddress = useBusinessAddress();

  const fetchAllInvoices = useCallback(async () => {
    setLoading(true);
    const [invRes, crmPropsRes, portalPropsRes] = await Promise.allSettled([
      supabase
        .from('invoices')
        .select('*, customers(first_name, last_name, email, account_number), invoice_line_items(*)')
        .order('created_at', { ascending: false }),
      supabase.from('properties').select('*'),
      supabase.from('customer_properties').select('*'),
    ]);
    if (invRes.status === 'fulfilled' && invRes.value.error) {
      toast.error(`Error loading invoices: ${invRes.value.error.message}`);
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
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      supabase
        .from('invoices')
        .select('*, customers(first_name, last_name, email, account_number), invoice_line_items(*)')
        .order('created_at', { ascending: false }),
      supabase.from('properties').select('*'),
      supabase.from('customer_properties').select('*'),
    ]).then(([invRes, crmPropsRes, portalPropsRes]) => {
      if (!active) return;
      if (invRes.status === 'fulfilled' && invRes.value.error) {
        toast.error(`Error loading invoices: ${invRes.value.error.message}`);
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
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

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
    if (inv.customers?.email) {
      const subject = encodeURIComponent(`Invoice ${inv.invoice_number} from Nailed It Property Solutions`);
      const body = encodeURIComponent(
        `Hello ${inv.customers.first_name || 'Client'},\n\nYour invoice ${inv.invoice_number} for ${formatUSD(inv.total_due)} is ready.\nView & pay online in your Client Portal: ${payUrl}\n\nThank you,\nNailed It Property Solutions`
      );
      window.open(`mailto:${inv.customers.email}?subject=${subject}&body=${body}`, '_blank');
    }
    toast.success('Payment link copied & email draft opened.');
  }

  const todayIso = getEasternDateISO();
  const monthPrefix = todayIso.slice(0, 7); // YYYY-MM in America/New_York

  const isOverdue = (inv) => inv.status === 'sent' && inv.due_date && inv.due_date < todayIso;

  const unpaidAr = invoices
    .filter((i) => i.status === 'sent' || i.status === 'draft')
    .reduce((s, i) => s + Number(i.total_due || 0), 0);
  const overdueAr = invoices
    .filter(isOverdue)
    .reduce((s, i) => s + Number(i.total_due || 0), 0);
  const paidMtd = invoices
    .filter((i) => {
      if (i.status !== 'paid') return false;
      const dt = i.issue_date || (i.updated_at ? getEasternDateISO(new Date(i.updated_at)) : getEasternDateISO(new Date(i.created_at)));
      return dt.startsWith(monthPrefix);
    })
    .reduce((s, i) => s + Number(i.total_due || 0), 0);

  const filtered = invoices.filter((i) => {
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
            {loading ? '—' : formatUSD(paidMtd)}
          </p>
          <p className="stat-label">Paid MTD</p>
        </div>
        <div className="stat-card stat-card--mini">
          <p className="stat-number">{loading ? '—' : invoices.length}</p>
          <p className="stat-label">Total Invoices</p>
        </div>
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
                      <span className="font-mono text-xs font-bold text-[#C5A059] truncate">{inv.invoice_number}</span>
                      {invProp?.property_code && (
                        <Link
                          to={`/admin/properties/${encodeURIComponent(invProp.id)}`}
                          className="font-mono text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/35 no-underline"
                        >
                          {invProp.property_code}
                        </Link>
                      )}
                    </div>
                    <div className="text-sm font-bold text-white truncate">
                      {inv.customers ? `${inv.customers.first_name} ${inv.customers.last_name}` : inv.account_number}
                    </div>
                    {inv.customers?.email && (
                      <div className="text-xs text-[#A0A0A0] truncate">{inv.customers.email}</div>
                    )}
                    {invProp && (
                      <div className="text-[11px] text-[#CBD5E1] truncate mt-0.5">{formatPropertyAddress(invProp)}</div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-bold text-white">{formatUSD(inv.total_due)}</div>
                    <span className="customer-badge" style={{ background: STATUS_COLORS[inv.status] || '#555' }}>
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
                  {inv.status !== 'paid' && inv.status !== 'void' && (
                    <button type="button" className="btn-sm btn-sm--danger min-h-[44px] justify-center" onClick={() => updateInvoiceStatus(inv, 'void')}>
                      <Ban size={14} /> Void
                    </button>
                  )}
                </div>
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
                  <td style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--admin-accent)' }}>{inv.invoice_number}</td>
                  <td>
                    {inv.customers ? `${inv.customers.first_name} ${inv.customers.last_name}` : inv.account_number}
                    {inv.customers?.email && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--admin-text-sub)' }}>{inv.customers.email}</div>
                    )}
                  </td>
                  <td>
                    {invProp ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        {invProp.property_code && (
                          <Link
                            to={`/admin/properties/${encodeURIComponent(invProp.id)}`}
                            className="inline-block w-fit font-mono text-[11px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/35 hover:bg-[#D4AF37]/25 no-underline"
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
                  <td>{inv.issue_date ? new Date(`${inv.issue_date}T12:00:00`).toLocaleDateString() : '—'}</td>
                  <td style={{ color: isOverdue(inv) ? '#ef4444' : undefined, fontWeight: isOverdue(inv) ? 700 : 400 }}>
                    {inv.due_date ? new Date(`${inv.due_date}T12:00:00`).toLocaleDateString() : '—'}
                  </td>
                  <td style={{ fontWeight: 700 }}>{formatUSD(inv.total_due)}</td>
                  <td>
                    <span className="customer-badge" style={{ background: STATUS_COLORS[inv.status] || '#555' }}>
                      {isOverdue(inv) ? 'OVERDUE' : inv.status?.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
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
                        <button type="button" className="btn-sm btn-sm--danger" onClick={() => updateInvoiceStatus(inv, 'void')} title="Void Invoice">
                          <Ban size={12} /> Void
                        </button>
                      </>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
            </table>
          </div>
        </>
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
