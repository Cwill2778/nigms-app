import { useState, useEffect, useCallback } from 'react';
import { Clock, PlusCircle, MinusCircle, Printer, Eye, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { SITE_CONFIG } from '../../config/site';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';

const TYPE_LABELS = {
  pack_purchase: 'Labor Pack Purchase',
  plan_allotment: 'Plan Allotment',
  work_order_usage: 'Work Order Usage',
  admin_credit: 'Admin Credit',
  admin_adjustment: 'Admin Adjustment',
};

function formatUSD(val) {
  if (val === null || val === undefined) return '—';
  return Number(val).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function CustomerLaborLedgerTab({ customer, properties = [], currentAdmin, triggerCreditKey = 0 }) {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [showDeductModal, setShowDeductModal] = useState(false);
  const [deductHoursInput, setDeductHoursInput] = useState('');
  const [deductReasonInput, setDeductReasonInput] = useState('');
  const [deductConfirmChecked, setDeductConfirmChecked] = useState(false);
  const [showPrint, setShowPrint] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);
  const businessAddress = useBusinessAddress();

  const [hoursInput, setHoursInput] = useState('');
  const [costInput, setCostInput] = useState('0.00');
  const [reasonInput, setReasonInput] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isStrictAdmin = (currentAdmin?.role || '').toLowerCase() === 'admin';

  const customerId = customer?.id;
  const fetchTransactions = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('labor_hour_transactions')
      .select('*, work_orders(title)')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });

    if (error) {
      toast.error(`Error loading ledger: ${error.message}`);
    } else {
      setTransactions(data || []);
    }
    setLoading(false);
  }, [customerId]);

  useEffect(() => {
    let active = true;
    if (!customerId) return;
    supabase
      .from('labor_hour_transactions')
      .select('*, work_orders(title)')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) toast.error(`Error loading ledger: ${error.message}`);
        else setTransactions(data || []);
        setLoading(false);
      });
    return () => { active = false; };
  }, [customerId]);

  useEffect(() => {
    if (triggerCreditKey > 0) {
      Promise.resolve().then(() => setShowCreditModal(true));
    }
  }, [triggerCreditKey]);

  const currentBalance = transactions.length > 0 ? Number(transactions[0].running_balance || 0) : 0;
  const totalCredited = transactions
    .filter((t) => Number(t.hours_delta) > 0)
    .reduce((sum, t) => sum + Number(t.hours_delta), 0);
  const totalUsed = transactions
    .filter((t) => Number(t.hours_delta) < 0)
    .reduce((sum, t) => sum + Math.abs(Number(t.hours_delta)), 0);

  const parsedHours = parseFloat(hoursInput) || 0;
  const projectedBalance = (currentBalance + parsedHours).toFixed(2);

  async function handleCreditSubmit(e) {
    e.preventDefault();
    if (!isStrictAdmin) {
      toast.error('Only verified Admin users can credit labor hours.');
      return;
    }
    if (parsedHours <= 0) {
      toast.error('Enter a positive number of hours to credit.');
      return;
    }
    if (!reasonInput.trim()) {
      toast.error('An audit reason is required.');
      return;
    }
    if (!confirmChecked) {
      toast.error('Please check the confirmation box before applying this credit.');
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.rpc('admin_credit_labor_hours', {
      p_customer_id: customer.id,
      p_hours: parsedHours,
      p_reason: reasonInput.trim(),
      p_cost: parseFloat(costInput) || 0,
    });

    if (error) {
      toast.error(`Credit failed: ${error.message}`);
    } else {
      toast.success(`Credited +${parsedHours.toFixed(2)} hrs to ${customer.account_number}`);
      setShowCreditModal(false);
      setHoursInput('');
      setCostInput('0.00');
      setReasonInput('');
      setConfirmChecked(false);
      fetchTransactions();
    }
    setSubmitting(false);
  }

  const parsedDeductHours = parseFloat(deductHoursInput) || 0;
  const projectedDeductBalance = (currentBalance - parsedDeductHours).toFixed(2);

  async function handleDeductSubmit(e) {
    e.preventDefault();
    if (!isStrictAdmin) {
      toast.error('Only verified Admin users can deduct labor hours.');
      return;
    }
    if (parsedDeductHours <= 0) {
      toast.error('Enter a positive number of hours to deduct.');
      return;
    }
    if (!deductReasonInput.trim()) {
      toast.error('A reason or work order reference is required.');
      return;
    }
    if (!deductConfirmChecked) {
      toast.error('Please check the confirmation box before applying this deduction.');
      return;
    }

    setSubmitting(true);
    const nextBalance = Number((currentBalance - parsedDeductHours).toFixed(2));
    const { error } = await supabase.from('labor_hour_transactions').insert({
      customer_id: customer.id,
      account_number: customer.account_number || 'NIPS-ACCT-PENDING',
      transaction_type: 'admin_adjustment',
      hours_delta: -parsedDeductHours,
      cost_amount: 0,
      running_balance: nextBalance,
      description: deductReasonInput.trim(),
    });

    if (error) {
      toast.error(`Deduction failed: ${error.message}`);
    } else {
      toast.success(`Deducted -${parsedDeductHours.toFixed(2)} hrs from ${customer.account_number}`);
      setShowDeductModal(false);
      setDeductHoursInput('');
      setDeductReasonInput('');
      setDeductConfirmChecked(false);
      fetchTransactions();
    }
    setSubmitting(false);
  }

  const recipientName = `${customer.first_name || ''} ${customer.last_name || ''}`.trim() || customer.email;
  const fallbackProp = properties[0];
  const mailingStreet = customer.mailing_address || fallbackProp?.address_line_1 || 'Address on file';
  const mailingCityStateZip = customer.mailing_address
    ? `${customer.mailing_city || 'Rome'}, ${customer.mailing_state || 'GA'} ${customer.mailing_zip || ''}`.trim()
    : fallbackProp
      ? `${fallbackProp.city || 'Rome'}, ${fallbackProp.state || 'GA'} ${fallbackProp.zip_code || ''}`.trim()
      : 'Rome, GA';

  if (showPrint) {
    const ledgerTrifoldSheet = (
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
                  Skilled Labor Hours Statement
                </div>
                <div><strong>Account #:</strong> <code style={{ whiteSpace: 'nowrap' }}>{customer.account_number}</code></div>
                <div><strong>Statement Date:</strong> {new Date().toLocaleDateString()}</div>
                <div><strong>Available Balance:</strong> {currentBalance.toFixed(2)} hrs</div>
              </div>

              <div style={{ position: 'absolute', top: '2.05in', left: '0.95in', width: '3.85in', height: '1.05in', overflow: 'hidden', fontSize: '12px', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 700, fontSize: '13px' }}>{recipientName}</div>
                <div>{mailingStreet}</div>
                <div>{mailingCityStateZip}</div>
              </div>
            </div>

            {/* MIDDLE & BOTTOM PANELS */}
            <div style={{ padding: '0.25in 0.6in 0.5in 0.6in' }}>
              <div className="record-section" style={{ marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid #D1D5DB', display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', flexWrap: 'wrap', gap: '8px' }}>
                <div><strong>Account #:</strong> <code style={{ whiteSpace: 'nowrap' }}>{customer.account_number}</code></div>
                <div><strong>Credited:</strong> +{totalCredited.toFixed(2)} hrs</div>
                <div><strong>Used:</strong> -{totalUsed.toFixed(2)} hrs</div>
                <div><strong>Current Balance:</strong> <strong>{currentBalance.toFixed(2)} hrs</strong></div>
              </div>

              <div className="record-section">
                <h3 style={{ margin: '0 0 8px 0', fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                  Transaction History
                </h3>
                {transactions.length === 0 ? (
                  <p style={{ fontSize: '11.5px', color: '#6B7280', margin: 0 }}>No labor hour transactions recorded yet.</p>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1.5px solid #111827', textAlign: 'left' }}>
                        <th style={{ padding: '5px 6px 5px 0' }}>Date</th>
                        <th style={{ padding: '5px 6px' }}>Type</th>
                        <th style={{ padding: '5px 6px' }}>Description</th>
                        <th style={{ padding: '5px 6px', textAlign: 'right' }}>Cost</th>
                        <th style={{ padding: '5px 6px', textAlign: 'right' }}>Hours</th>
                        <th style={{ padding: '5px 0', textAlign: 'right' }}>Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.slice(0, 25).map((tx) => (
                        <tr key={tx.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                          <td style={{ padding: '5px 6px 5px 0', whiteSpace: 'nowrap' }}>{new Date(tx.created_at).toLocaleDateString()}</td>
                          <td style={{ padding: '5px 6px' }}>{TYPE_LABELS[tx.transaction_type] || tx.transaction_type}</td>
                          <td style={{ padding: '5px 6px' }}>{tx.description}</td>
                          <td style={{ padding: '5px 6px', textAlign: 'right' }}>{formatUSD(tx.cost_amount)}</td>
                          <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 700, color: Number(tx.hours_delta) >= 0 ? '#059669' : '#DC2626' }}>
                            {Number(tx.hours_delta) >= 0 ? `+${Number(tx.hours_delta).toFixed(2)}` : Number(tx.hours_delta).toFixed(2)}
                          </td>
                          <td style={{ padding: '5px 0', textAlign: 'right', fontWeight: 700 }}>{Number(tx.running_balance).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
    );

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '12px 16px', background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px' }}>
          <button type="button" className="btn-sm" onClick={() => setShowPrint(false)}>&larr; Back to Ledger</button>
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
              <span>Print Account Statement</span>
            </button>
          </div>
        </div>

        <div style={{ overflowX: 'auto', paddingBottom: '12px' }}>
          {ledgerTrifoldSheet}
        </div>
        {isPrinting && <PrintPortal>{ledgerTrifoldSheet}</PrintPortal>}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <Clock size={17} color="var(--admin-accent)" />
          <span>Skilled Labor Hours Ledger</span>
        </h3>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn-sm" onClick={() => setShowPrint(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Printer size={13} />
            <span>Print Account Statement</span>
          </button>
          {isStrictAdmin && (
            <>
              <button
                type="button"
                className="btn-sm btn-sm--danger"
                onClick={() => setShowDeductModal(true)}
                style={{ padding: '7px 14px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <MinusCircle size={14} />
                <span>- Deduct Hours (Admin Only)</span>
              </button>
              <button
                type="button"
                className="cta-button"
                onClick={() => setShowCreditModal(true)}
                style={{ padding: '7px 14px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <PlusCircle size={14} />
                <span>+ Credit Hours (Admin Only)</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
        <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: '6px', padding: '12px' }}>
          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--admin-text-sub)' }}>Account Number</div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: '4px', whiteSpace: 'nowrap' }}><code>{customer.account_number || '—'}</code></div>
        </div>
        <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--admin-accent)', borderRadius: '6px', padding: '12px' }}>
          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--admin-text-sub)' }}>Available Balance</div>
          <div style={{ fontWeight: 800, fontSize: '1.35rem', color: 'var(--admin-accent)', marginTop: '2px' }}>{currentBalance.toFixed(2)} hrs</div>
        </div>
        <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: '6px', padding: '12px' }}>
          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--admin-text-sub)' }}>Total Credited / Purchased</div>
          <div style={{ fontWeight: 700, fontSize: '1.1rem', color: '#10b981', marginTop: '4px' }}>+{totalCredited.toFixed(2)} hrs</div>
        </div>
        <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: '6px', padding: '12px' }}>
          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--admin-text-sub)' }}>Total Used</div>
          <div style={{ fontWeight: 700, fontSize: '1.1rem', color: '#f87171', marginTop: '4px' }}>-{totalUsed.toFixed(2)} hrs</div>
        </div>
      </div>

      {/* Statement Table */}
      {loading ? (
        <p className="empty-state">Loading labor ledger...</p>
      ) : transactions.length === 0 ? (
        <p className="empty-state">No labor hour transactions recorded for this account yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Description / Work Order</th>
                <th>Cost</th>
                <th>Hours (+/-)</th>
                <th>Running Balance</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => {
                const pos = Number(tx.hours_delta) >= 0;
                return (
                  <tr key={tx.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{new Date(tx.created_at).toLocaleDateString()}</td>
                    <td><span className="customer-badge">{TYPE_LABELS[tx.transaction_type] || tx.transaction_type}</span></td>
                    <td>
                      {tx.description}
                      {tx.work_orders?.title && <div style={{ fontSize: '0.74rem', color: 'var(--admin-text-sub)' }}>WO: {tx.work_orders.title}</div>}
                    </td>
                    <td>{formatUSD(tx.cost_amount)}</td>
                    <td style={{ fontWeight: 700, color: pos ? '#10b981' : '#f87171' }}>
                      {pos ? `+${Number(tx.hours_delta).toFixed(2)}` : Number(tx.hours_delta).toFixed(2)}
                    </td>
                    <td style={{ fontWeight: 700 }}>{Number(tx.running_balance).toFixed(2)} hrs</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Strict Admin-Only Credit Modal */}
      {isStrictAdmin && showCreditModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: 'var(--admin-card)', border: '1px solid var(--admin-accent)', borderRadius: '10px', padding: '24px', width: '100%', maxWidth: '480px', boxShadow: '0 20px 50px rgba(0,0,0,0.85)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--admin-accent)' }}>
                <ShieldAlert size={18} />
                <span>Credit Labor Hours (Admin Only)</span>
              </h3>
              <button type="button" className="btn-sm" onClick={() => setShowCreditModal(false)}>Close</button>
            </div>

            <form className="admin-form" onSubmit={handleCreditSubmit} style={{ maxWidth: '100%' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label>Hours to Credit *</label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    placeholder="e.g. 2.5"
                    value={hoursInput}
                    onChange={(e) => setHoursInput(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label>Cost / Value ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={costInput}
                    onChange={(e) => setCostInput(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label>Reason / Audit Note *</label>
                <input
                  type="text"
                  placeholder="e.g. Courtesy credit or Offline 5-hr pack payment"
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  required
                />
              </div>

              <div style={{ padding: '12px', background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', borderRadius: '6px', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div><strong>Account:</strong> <code>{customer.account_number}</code></div>
                <div><strong>Current Balance:</strong> {currentBalance.toFixed(2)} hrs</div>
                <div style={{ color: '#10b981', fontWeight: 700 }}><strong>Projected New Balance:</strong> {projectedBalance} hrs</div>
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  style={{ width: '15px', height: '15px', margin: 0 }}
                />
                <span>I confirm this immutable ledger credit for account {customer.account_number}.</span>
              </label>

              <button type="submit" className="cta-button" disabled={submitting}>
                {submitting ? 'Applying Credit...' : 'Confirm & Credit Hours'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Strict Admin-Only Deduct Modal */}
      {isStrictAdmin && showDeductModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: 'var(--admin-card)', border: '1px solid #ef4444', borderRadius: '10px', padding: '24px', width: '100%', maxWidth: '480px', boxShadow: '0 20px 50px rgba(0,0,0,0.85)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#f87171' }}>
                <ShieldAlert size={18} />
                <span>Deduct Labor Hours (Admin Only)</span>
              </h3>
              <button type="button" className="btn-sm" onClick={() => setShowDeductModal(false)}>Close</button>
            </div>

            <form className="admin-form" onSubmit={handleDeductSubmit} style={{ maxWidth: '100%' }}>
              <div>
                <label>Hours to Deduct *</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  placeholder="e.g. 1.5"
                  value={deductHoursInput}
                  onChange={(e) => setDeductHoursInput(e.target.value)}
                  required
                />
              </div>

              <div>
                <label>Reason / Work Order Reference *</label>
                <input
                  type="text"
                  placeholder="e.g. WO-1042 Kitchen Leak Repair"
                  value={deductReasonInput}
                  onChange={(e) => setDeductReasonInput(e.target.value)}
                  required
                />
              </div>

              <div style={{ padding: '12px', background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', borderRadius: '6px', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div><strong>Account:</strong> <code>{customer.account_number}</code></div>
                <div><strong>Current Balance:</strong> {currentBalance.toFixed(2)} hrs</div>
                <div style={{ color: '#f87171', fontWeight: 700 }}><strong>Projected New Balance:</strong> {projectedDeductBalance} hrs</div>
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={deductConfirmChecked}
                  onChange={(e) => setDeductConfirmChecked(e.target.checked)}
                  style={{ width: '15px', height: '15px', margin: 0 }}
                />
                <span>I confirm this immutable ledger deduction for account {customer.account_number}.</span>
              </label>

              <button type="submit" className="btn-sm btn-sm--danger" disabled={submitting} style={{ padding: '10px 16px' }}>
                {submitting ? 'Applying Deduction...' : 'Confirm & Deduct Hours'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
