import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Printer, CheckCircle2, Eye, FileText, X, AlertTriangle, Ban } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { formatPropertyAddress, formatPropertyOption } from '../../utils/propertyLabel';
import { SITE_CONFIG } from '../../config/site';
import { getEasternDateISO, formatDateSafe } from '../../utils/date';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { getEffectiveHourlyRate, STANDARD_HOURLY_RATE } from '../../utils/pricing';
import { syncInvoiceToVerifiedHistory } from '../../utils/verifiedHistorySync';
import { syncInvoicePayment } from '../../utils/paymentSync';
import { formatDisplayEmail, isInvoiceOverdue } from '../../utils/adminDisplay';

const CATEGORY_LABELS = {
  materials: 'Materials — Billed Separately',
  labor: 'One-Time Labor',
  diagnostic: 'Diagnostic Fee',
  other: 'Other',
};

const STATUS_COLORS = {
  draft: '#6b7280',
  sent: '#2563eb',
  overdue: '#dc2626',
  paid: '#10b981',
  void: '#ef4444',
};

function generateInvoiceNumber() {
  const ymd = getEasternDateISO().replace(/-/g, '');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `NIPS-INV-${ymd}-${rand}`;
}

function formatUSD(val) {
  return Number(val || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function CustomerInvoicesTab({ customer, properties = [], triggerCreateKey = 0 }) {
  const [invoices, setInvoices] = useState([]);
  const [paymentRecords, setPaymentRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('list'); // 'list' | 'create' | 'print'
  const [activeInvoice, setActiveInvoice] = useState(null);
  const [activeLines, setActiveLines] = useState([]);
  const [showGuides, setShowGuides] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);
  const [voidTarget, setVoidTarget] = useState(null);
  const [voiding, setVoiding] = useState(false);
  const businessAddress = useBusinessAddress();
  const effectiveRateInfo = getEffectiveHourlyRate(customer, STANDARD_HOURLY_RATE);

  const [form, setForm] = useState({
    property_id: '',
    issue_date: getEasternDateISO(),
    due_date: '',
    tax_amount: '0',
    apply_diagnostic_credit: false,
    credit_applied: '0',
    notes: '',
    status: 'sent',
  });

  const [lines, setLines] = useState([
    { category: 'materials', description: '', quantity: '1', unit_price: '0' },
  ]);

  const customerId = customer?.id;
  const fetchInvoices = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    const [{ data, error }, { data: payRows }] = await Promise.all([
      supabase
        .from('invoices')
        .select('*, invoice_line_items(*)')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false }),
      supabase
        .from('payment_records')
        .select('*')
        .eq('customer_id', customerId)
        .eq('status', 'paid')
        .order('paid_at', { ascending: false }),
    ]);
    if (error) {
      toast.error(`Error loading invoices: ${error.message}`);
    } else {
      setInvoices(data || []);
    }
    setPaymentRecords(payRows || []);
    setLoading(false);
  }, [customerId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchInvoices();
    });
    return () => { active = false; };
  }, [fetchInvoices]);

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        category: 'labor',
        description: '',
        quantity: '1',
        unit_price: String(effectiveRateInfo.rate),
      },
    ]);
  }

  function removeLine(idx) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateLine(idx, field, value) {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        if (field === 'category' && value === 'labor' && (l.unit_price === '0' || l.unit_price === '')) {
          return { ...l, category: value, unit_price: String(effectiveRateInfo.rate) };
        }
        return { ...l, [field]: value };
      })
    );
  }

  useEffect(() => {
    if (triggerCreateKey > 0) {
      Promise.resolve().then(() => setMode('create'));
    }
  }, [triggerCreateKey]);

  const subtotalCents = lines.reduce((sumCents, l) => {
    const qty = parseFloat(l.quantity) || 0;
    const priceCents = Math.round((parseFloat(l.unit_price) || 0) * 100);
    return sumCents + Math.round(qty * priceCents);
  }, 0);
  const taxCents = Math.round((parseFloat(form.tax_amount) || 0) * 100);
  const creditCents = form.apply_diagnostic_credit
    ? 10000
    : Math.round((parseFloat(form.credit_applied) || 0) * 100);
  const totalDueCents = Math.max(0, subtotalCents + taxCents - creditCents);
  const totalDue = totalDueCents / 100;

  async function handleSaveInvoice(e) {
    e.preventDefault();
    const validLines = lines.filter((l) => l.description.trim());
    if (validLines.length === 0) {
      toast.error('Add at least one line item with a description.');
      return;
    }

    const invNum = generateInvoiceNumber();
    const { data: inv, error: invErr } = await supabase
      .from('invoices')
      .insert({
        invoice_number: invNum,
        customer_id: customer.id,
        account_number: customer.account_number || '1000-0000',
        property_id: form.property_id || null,
        status: form.status,
        issue_date: form.issue_date || getEasternDateISO(),
        due_date: form.due_date || null,
        subtotal: Number((subtotalCents / 100).toFixed(2)),
        tax_amount: Number((taxCents / 100).toFixed(2)),
        credit_applied: Number((creditCents / 100).toFixed(2)),
        total_due: Number((totalDueCents / 100).toFixed(2)),
        notes: form.notes || null,
      })
      .select()
      .single();

    if (invErr) {
      toast.error(`Could not create invoice: ${invErr.message}`);
      return;
    }

    const lineRows = validLines.map((l) => {
      const qty = parseFloat(l.quantity) || 1;
      const unitPriceCents = Math.round((parseFloat(l.unit_price) || 0) * 100);
      const lineTotalCents = Math.round(qty * unitPriceCents);
      return {
        invoice_id: inv.id,
        category: l.category,
        description: l.description.trim(),
        quantity: qty,
        unit_price: Number((unitPriceCents / 100).toFixed(2)),
        line_total: Number((lineTotalCents / 100).toFixed(2)),
      };
    });

    const { error: lineErr } = await supabase.from('invoice_line_items').insert(lineRows);
    if (lineErr) {
      toast.error(`Invoice saved, but line items error: ${lineErr.message}`);
    } else {
      toast.success(`Invoice ${invNum} created!`);
    }

    if (inv.property_id) {
      const matchedProp = properties.find((p) => p.id === inv.property_id);
      await syncInvoiceToVerifiedHistory({
        customer,
        property: matchedProp,
        invoice: inv,
        lineItems: lineRows,
      });
    }
    if (inv.status === 'paid') {
      await syncInvoicePayment({ customer, invoice: inv });
    }

    setLines([{ category: 'materials', description: '', quantity: '1', unit_price: '0' }]);
    setForm({
      property_id: '',
      issue_date: getEasternDateISO(),
      due_date: '',
      tax_amount: '0',
      apply_diagnostic_credit: false,
      credit_applied: '0',
      notes: '',
      status: 'sent',
    });
    await fetchInvoices();
    setMode('list');
  }

  async function updateInvoiceStatus(id, nextStatus) {
    const { data: updatedInv, error } = await supabase
      .from('invoices')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      toast.error(error.message);
    } else {
      await syncInvoicePayment({ customer, invoice: updatedInv });
      toast.success(`Invoice marked as ${nextStatus}.`);
      fetchInvoices();
    }
  }

  function openPrint(inv) {
    setActiveInvoice(inv);
    setActiveLines(inv.invoice_line_items || []);
    setMode('print');
  }

  const recipientName = `${customer.first_name || ''} ${customer.last_name || ''}`.trim() || formatDisplayEmail(customer.email, 'Client');
  const todayIso = getEasternDateISO();

  async function confirmVoidInvoice() {
    if (!voidTarget) return;
    setVoiding(true);
    await updateInvoiceStatus(voidTarget.id, 'void');
    setVoiding(false);
    setVoidTarget(null);
  }
  const fallbackProp = properties[0];
  const mailingStreet = customer.mailing_address || fallbackProp?.address_line_1 || 'Address on file';
  const mailingCityStateZip = customer.mailing_address
    ? `${customer.mailing_city || 'Rome'}, ${customer.mailing_state || 'GA'} ${customer.mailing_zip || ''}`.trim()
    : fallbackProp
      ? `${fallbackProp.city || 'Rome'}, ${fallbackProp.state || 'GA'} ${fallbackProp.zip_code || ''}`.trim()
      : 'Rome, GA';

  if (mode === 'print' && activeInvoice) {
    const materialLines = activeLines.filter((l) => l.category === 'materials');
    const laborAndFeeLines = activeLines.filter((l) => l.category !== 'materials');
    const propObj = properties.find((p) => p.id === activeInvoice.property_id);

    const invoiceTrifoldSheet = (
          <div
            className="trifold-mailer-sheet"
            style={{
              position: 'relative',
              width: '8.5in',
              minHeight: '11in',
              margin: '0 auto',
              background: '#FFFFFF',
              color: '#111827',
              fontFamily: 'system-ui, -apple-system, sans-serif',
              boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
              boxSizing: 'border-box',
            }}
          >
            {/* Subtle 0.2in Edge Fold Ticks */}
            <div className="fold-tick" style={{ position: 'absolute', top: '3.67in', left: 0, width: '0.2in', borderTop: '1px solid #D1D5DB' }} />
            <div className="fold-tick" style={{ position: 'absolute', top: '3.67in', right: 0, width: '0.2in', borderTop: '1px solid #D1D5DB' }} />
            <div className="fold-tick" style={{ position: 'absolute', top: '7.33in', left: 0, width: '0.2in', borderTop: '1px solid #D1D5DB' }} />
            <div className="fold-tick" style={{ position: 'absolute', top: '7.33in', right: 0, width: '0.2in', borderTop: '1px solid #D1D5DB' }} />

            {showGuides && (
              <div className="envelope-guide-overlay" style={{ pointerEvents: 'none' }}>
                <div style={{ position: 'absolute', top: '3.67in', left: 0, right: 0, borderTop: '1px dashed rgba(37, 99, 235, 0.55)' }} />
                <div style={{ position: 'absolute', top: '7.33in', left: 0, right: 0, borderTop: '1px dashed rgba(37, 99, 235, 0.55)' }} />
                <div style={{ position: 'absolute', top: '2.0in', left: '0.875in', width: '4.5in', height: '1.125in', border: '1.5px dashed rgba(220, 38, 38, 0.65)', borderRadius: '4px' }}>
                  <span style={{ position: 'absolute', right: '6px', top: '3px', fontSize: '9px', color: '#DC2626', fontWeight: 700 }}>#10 WINDOW</span>
                </div>
              </div>
            )}

            {/* TOP PANEL (0in - 3.67in) */}
            <div style={{ position: 'relative', height: '3.67in', width: '100%' }}>
              <div style={{ position: 'absolute', top: '0.5in', left: '0.6in', width: '3.5in', fontSize: '10.5px', lineHeight: 1.4 }}>
                <div style={{ fontWeight: 800, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.6px' }}>Nailed It Property Solutions</div>
                <div>{businessAddress}</div>
                <div>{SITE_CONFIG.phoneDisplay} &middot; {SITE_CONFIG.email}</div>
                <div>naileditpropertysolutions.com</div>
              </div>

              <div style={{ position: 'absolute', top: '0.5in', right: '0.6in', textAlign: 'right', fontSize: '10.5px', lineHeight: 1.45 }}>
                <div style={{ display: 'inline-block', background: '#111827', color: '#FFFFFF', padding: '3px 9px', fontSize: '9.5px', fontWeight: 700, letterSpacing: '0.9px', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Invoice &amp; Materials Statement
                </div>
                <div><strong>Invoice #:</strong> <code>{activeInvoice.invoice_number}</code></div>
                <div><strong>Account #:</strong> <code style={{ whiteSpace: 'nowrap' }}>{activeInvoice.account_number}</code></div>
                <div><strong>Issue Date:</strong> {formatDateSafe(activeInvoice.issue_date)}</div>
                {activeInvoice.due_date && <div><strong>Due Date:</strong> {formatDateSafe(activeInvoice.due_date)}</div>}
              </div>

              {/* Recipient Mailing Block (#10 Window) */}
              <div style={{ position: 'absolute', top: '2.05in', left: '0.95in', width: '3.85in', height: '1.05in', overflow: 'hidden', fontSize: '12px', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 700, fontSize: '13px' }}>{recipientName}</div>
                <div>{mailingStreet}</div>
                <div>{mailingCityStateZip}</div>
              </div>
            </div>

            {/* MIDDLE & BOTTOM PANELS */}
            <div style={{ padding: '0.25in 0.6in 0.5in 0.6in' }}>
              <div className="record-section" style={{ marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid #D1D5DB', fontSize: '11.5px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <div><strong>Account #:</strong> <code>{activeInvoice.account_number}</code> &middot; <strong>Client:</strong> {recipientName}</div>
                <div><strong>Service Property:</strong> {propObj ? formatPropertyOption(propObj, true) : 'Account-Level'}</div>
              </div>

              {/* Materials Section */}
              {materialLines.length > 0 && (
                <div className="record-section" style={{ marginBottom: '16px' }}>
                  <h3 style={{ margin: '0 0 6px 0', fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                    Materials (Billed Separately)
                  </h3>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1.5px solid #111827', textAlign: 'left' }}>
                        <th style={{ padding: '4px 8px 4px 0' }}>Description</th>
                        <th style={{ padding: '4px 8px', textAlign: 'right', width: '60px' }}>Qty</th>
                        <th style={{ padding: '4px 8px', textAlign: 'right', width: '80px' }}>Unit</th>
                        <th style={{ padding: '4px 0', textAlign: 'right', width: '85px' }}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {materialLines.map((l) => (
                        <tr key={l.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                          <td style={{ padding: '5px 8px 5px 0' }}>{l.description}</td>
                          <td style={{ padding: '5px 8px', textAlign: 'right' }}>{l.quantity}</td>
                          <td style={{ padding: '5px 8px', textAlign: 'right' }}>{formatUSD(l.unit_price)}</td>
                          <td style={{ padding: '5px 0', textAlign: 'right', fontWeight: 600 }}>{formatUSD(l.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Labor & Fees Section */}
              {laborAndFeeLines.length > 0 && (
                <div className="record-section" style={{ marginBottom: '16px' }}>
                  <h3 style={{ margin: '0 0 6px 0', fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                    Labor, Diagnostics &amp; Service Fees
                  </h3>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1.5px solid #111827', textAlign: 'left' }}>
                        <th style={{ padding: '4px 8px 4px 0' }}>Category / Description</th>
                        <th style={{ padding: '4px 8px', textAlign: 'right', width: '60px' }}>Qty</th>
                        <th style={{ padding: '4px 8px', textAlign: 'right', width: '80px' }}>Unit</th>
                        <th style={{ padding: '4px 0', textAlign: 'right', width: '85px' }}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {laborAndFeeLines.map((l) => (
                        <tr key={l.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                          <td style={{ padding: '5px 8px 5px 0' }}><strong>{CATEGORY_LABELS[l.category] || l.category}:</strong> {l.description}</td>
                          <td style={{ padding: '5px 8px', textAlign: 'right' }}>{l.quantity}</td>
                          <td style={{ padding: '5px 8px', textAlign: 'right' }}>{formatUSD(l.unit_price)}</td>
                          <td style={{ padding: '5px 0', textAlign: 'right', fontWeight: 600 }}>{formatUSD(l.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Totals & Remittance Footer */}
              <div className="record-section" style={{ marginTop: '18px', borderTop: '2px solid #111827', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '20px', flexWrap: 'wrap' }}>
                <div style={{ fontSize: '11px', color: '#374151', maxWidth: '4.2in' }}>
                  <div style={{ fontWeight: 700, color: '#111827', marginBottom: '4px' }}>Remittance &amp; Payment Instructions</div>
                  <div>Please reference Account <strong>{activeInvoice.account_number}</strong> and Invoice <strong>{activeInvoice.invoice_number}</strong>.</div>
                  <div>Questions? Call {SITE_CONFIG.phoneDisplay} or email {SITE_CONFIG.email}.</div>
                  {activeInvoice.notes && <div style={{ marginTop: '6px' }}><strong>Notes:</strong> {activeInvoice.notes}</div>}
                </div>
                <div style={{ minWidth: '220px', fontSize: '11.5px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}><span>Subtotal:</span><span>{formatUSD(activeInvoice.subtotal)}</span></div>
                  {Number(activeInvoice.tax_amount) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}><span>Tax:</span><span>{formatUSD(activeInvoice.tax_amount)}</span></div>
                  )}
                  {Number(activeInvoice.credit_applied) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', color: '#059669' }}><span>Diagnostic / Credit Applied:</span><span>-{formatUSD(activeInvoice.credit_applied)}</span></div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1.5px solid #111827', paddingTop: '6px', marginTop: '6px', fontSize: '14px', fontWeight: 800 }}>
                    <span>Total Due ({activeInvoice.status.toUpperCase()}):</span>
                    <span>{formatUSD(activeInvoice.total_due)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
    );

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '12px 16px', background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px' }}>
          <button type="button" className="btn-sm" onClick={() => setMode('list')}>&larr; Back to Invoices</button>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={showGuides ? 'cta-button' : 'btn-sm'}
              onClick={() => setShowGuides(!showGuides)}
              style={{ padding: '7px 12px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <Eye size={13} />
              <span>{showGuides ? 'Hide #10 Window & Fold Guides' : 'Show #10 Window & Fold Guides'}</span>
            </button>
            <button
              type="button"
              className="cta-button"
              onClick={() => {
                setIsPrinting(true);
                triggerPortalPrint(() => setIsPrinting(false));
              }}
              style={{ padding: '8px 16px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Printer size={14} />
              <span>Print Invoice</span>
            </button>
          </div>
        </div>

        <div style={{ overflowX: 'auto', paddingBottom: '12px' }}>
          {invoiceTrifoldSheet}
        </div>
        {isPrinting && <PrintPortal>{invoiceTrifoldSheet}</PrintPortal>}
      </div>
    );
  }

  if (mode === 'create') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Create One-Time / Materials Invoice</h3>
          <button type="button" className="btn-sm" onClick={() => setMode('list')}>Cancel</button>
        </div>

        <form className="admin-form" onSubmit={handleSaveInvoice} style={{ maxWidth: '100%' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <div>
              <label>Service Property (Optional)</label>
              <select value={form.property_id} onChange={(e) => setForm({ ...form, property_id: e.target.value })}>
                <option value="">Account-Level / All Properties</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{formatPropertyOption(p, true)}</option>
                ))}
              </select>
            </div>
            <div>
              <label>Issue Date</label>
              <input type="date" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} required />
            </div>
            <div>
              <label>Due Date</label>
              <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
            </div>
            <div>
              <label>Initial Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="paid">Paid</option>
              </select>
            </div>
          </div>

          <div style={{ marginTop: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <label style={{ margin: 0 }}>Line Items (Materials &amp; Labor)</label>
              <button type="button" className="btn-sm" onClick={addLine} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Plus size={13} /> Add Line
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {lines.map((line, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.3fr 2fr 0.7fr 0.9fr auto', gap: '8px', alignItems: 'center' }}>
                  <select value={line.category} onChange={(e) => updateLine(idx, 'category', e.target.value)}>
                    <option value="materials">Materials — Billed Separately</option>
                    <option value="labor">One-Time Labor</option>
                    <option value="diagnostic">Diagnostic Fee</option>
                    <option value="other">Other</option>
                  </select>
                  <input placeholder="Item description (e.g. Moen cartridge, P-trap)" value={line.description} onChange={(e) => updateLine(idx, 'description', e.target.value)} required />
                  <input type="number" step="0.25" min="0" placeholder="Qty" value={line.quantity} onChange={(e) => updateLine(idx, 'quantity', e.target.value)} />
                  <input type="number" step="0.01" min="0" placeholder="Unit $" value={line.unit_price} onChange={(e) => updateLine(idx, 'unit_price', e.target.value)} />
                  {lines.length > 1 && (
                    <button type="button" className="btn-sm btn-sm--danger" onClick={() => removeLine(idx)} aria-label="Remove line">
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {effectiveRateInfo.isGrandfathered && lines.some((l) => l.category === 'labor') && (
              <p className="text-xs text-amber-300 mt-2 mb-0">
                Grandfathered rate applied (${effectiveRateInfo.rate.toFixed(2)}/hr) &mdash; tier discount not stacked.
              </p>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginTop: '16px', alignItems: 'end' }}>
            <div>
              <label>Tax Amount ($)</label>
              <input type="number" step="0.01" min="0" value={form.tax_amount} onChange={(e) => setForm({ ...form, tax_amount: e.target.value })} />
            </div>
            <div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.apply_diagnostic_credit}
                  onChange={(e) => setForm({ ...form, apply_diagnostic_credit: e.target.checked })}
                  style={{ width: '15px', height: '15px', margin: 0 }}
                />
                <span>Apply $100 Diagnostic Credit</span>
              </label>
            </div>
            {!form.apply_diagnostic_credit && (
              <div>
                <label>Other Credit ($)</label>
                <input type="number" step="0.01" min="0" value={form.credit_applied} onChange={(e) => setForm({ ...form, credit_applied: e.target.value })} />
              </div>
            )}
            <div style={{ padding: '10px 14px', background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontWeight: 700, color: 'var(--admin-accent)' }}>
              Total Due: {formatUSD(totalDue)}
            </div>
          </div>

          <div style={{ marginTop: '12px' }}>
            <label>Invoice Notes</label>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Materials receipts attached, net 15, etc." />
          </div>

          <button type="submit" className="cta-button" style={{ alignSelf: 'flex-start', marginTop: '8px' }}>
            Save Invoice
          </button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <FileText size={17} color="var(--admin-accent)" />
          <span>Invoices &amp; Separate Materials</span>
          {loading ? (
            <span className="inline-block h-4 w-8 rounded bg-white/10 animate-pulse" aria-label="Loading count" />
          ) : (
            <span>({invoices.length})</span>
          )}
        </h3>
        <button type="button" className="cta-button" style={{ padding: '7px 14px', fontSize: '0.78rem' }} onClick={() => setMode('create')}>
          + New Invoice
        </button>
      </div>

      {loading ? (
        <p className="empty-state">Loading invoices...</p>
      ) : invoices.length === 0 ? (
        <p className="empty-state">No invoices yet. Click &ldquo;+ New Invoice&rdquo; to bill one-time labor or separate materials.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Property</th>
                <th>Date</th>
                <th>Materials / Scope</th>
                <th>Total</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const hasMaterials = (inv.invoice_line_items || []).some((l) => l.category === 'materials');
                const matchedProp = inv.property_id ? properties.find((p) => p.id === inv.property_id) : null;
                const overdue = isInvoiceOverdue(inv, todayIso);
                return (
                  <tr key={inv.id}>
                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}><code>{inv.invoice_number}</code></td>
                    <td>
                      {matchedProp ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          {matchedProp.property_code && (
                            <Link
                              to={`/admin/properties/${encodeURIComponent(matchedProp.id)}`}
                              className="inline-block w-fit font-mono text-[11px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/35 hover:bg-[#D4AF37]/25 no-underline whitespace-nowrap"
                            >
                              {matchedProp.property_code}
                            </Link>
                          )}
                          <span style={{ fontSize: '0.76rem', color: 'var(--text-sub)' }}>{formatPropertyAddress(matchedProp)}</span>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-sub)' }}>Account-Level</span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDateSafe(inv.issue_date)}</td>
                    <td>{hasMaterials ? 'Includes Materials' : 'Labor / Fees'}</td>
                    <td style={{ fontWeight: 700, color: 'var(--admin-accent)', whiteSpace: 'nowrap' }}>{formatUSD(inv.total_due)}</td>
                    <td>
                      <span className="customer-badge whitespace-nowrap" style={{ background: overdue ? STATUS_COLORS.overdue : (STATUS_COLORS[inv.status] || '#6b7280') }}>
                        {overdue ? 'OVERDUE' : inv.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button type="button" className="btn-sm" onClick={() => openPrint(inv)}>View / Print</button>
                        {inv.status !== 'paid' && inv.status !== 'void' && (
                          <button type="button" className="btn-sm btn-sm--success" onClick={() => updateInvoiceStatus(inv.id, 'paid')}>
                            <CheckCircle2 size={12} /> Mark Paid
                          </button>
                        )}
                        {inv.status !== 'void' && (
                          <>
                            <span style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.12)', margin: '0 2px' }} aria-hidden="true" />
                            <button type="button" className="btn-sm btn-sm--danger" onClick={() => setVoidTarget(inv)}>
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
      )}

      {paymentRecords.length > 0 && (
        <div style={{ marginTop: '24px' }}>
          <h4 style={{ margin: '0 0 10px 0' }}>Recorded Offline &amp; Direct Payments ({paymentRecords.length})</h4>
          <div style={{ overflowX: 'auto' }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Description</th>
                  <th>Method</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {paymentRecords.map((pr) => (
                  <tr key={pr.id}>
                    <td>{new Date(pr.paid_at || pr.created_at).toLocaleDateString()}</td>
                    <td><code>{pr.reference_label || '—'}</code></td>
                    <td>{pr.description}</td>
                    <td>
                      <span className="customer-badge" style={{ background: '#10b981', color: '#0A0A0A' }}>
                        {pr.payment_method}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700, color: '#10b981' }}>
                      {formatUSD((pr.amount_cents || 0) / 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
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
                  ({formatUSD(voidTarget.total_due)})? This will remove it from active AR and reverse any synced offline payment.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button type="button" className="btn-sm" disabled={voiding} onClick={() => setVoidTarget(null)}>
                Cancel
              </button>
              <button type="button" className="btn-sm btn-sm--danger" disabled={voiding} onClick={confirmVoidInvoice}>
                {voiding ? 'Voiding...' : 'Confirm Void'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
