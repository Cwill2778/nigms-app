import { useState, useEffect } from 'react';
import { CreditCard, Link as LinkIcon, Banknote, Copy, ExternalLink, Mail, X, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { getEffectiveHourlyRate, STANDARD_HOURLY_RATE } from '../../utils/pricing';
import { formatPropertyOption } from '../../utils/propertyLabel';
import { formatDisplayEmail, getRealEmail } from '../../utils/adminDisplay';

const ITEM_GROUPS = [
  { id: 'plan', label: 'Maintenance Plan' },
  { id: 'labor_pack', label: 'Labor Hour Pack' },
  { id: 'diagnostic', label: '$100 Diagnostic' },
  { id: 'existing_invoice', label: 'Unpaid Invoice' },
  { id: 'custom', label: 'Custom Charge' },
];

const PLAN_OPTIONS = [
  { id: 'core', label: 'Core Maintenance Plan — $49/mo (0 banked hrs)' },
  { id: 'advanced', label: 'Advanced Maintenance Plan — $129/mo (5 annual hrs)' },
  { id: 'premier', label: 'Premier Maintenance Plan — $199/mo (8 annual hrs)' },
];

const LABOR_OPTIONS = [
  { id: 'labor_5', label: '5-Hour Labor Pack — $350' },
  { id: 'labor_10', label: '10-Hour Labor Pack — $700' },
  { id: 'labor_20', label: '20-Hour Labor Pack — $1,400' },
];

export function ChargeClientModal({ customer: initialCustomer, customersList = [], onClose, onCompleted }) {
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomer?.id || customersList[0]?.id || '');
  const activeCustomer = initialCustomer || customersList.find((c) => c.id === selectedCustomerId) || null;

  const [itemType, setItemType] = useState('plan');
  const [planId, setPlanId] = useState('core');
  const [laborPackId, setLaborPackId] = useState('labor_5');
  const [invoiceId, setInvoiceId] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customDollars, setCustomDollars] = useState('');
  const [customHours, setCustomHours] = useState('');
  const [useLegacyRate, setUseLegacyRate] = useState(true);
  const [propertyId, setPropertyId] = useState('');

  const legacyRateInfo = getEffectiveHourlyRate(activeCustomer, STANDARD_HOURLY_RATE);

  const [collectionMode, setCollectionMode] = useState('payment_link');
  const [offlineMethod, setOfflineMethod] = useState('cash');
  const [referenceNote, setReferenceNote] = useState('');

  const [unpaidInvoices, setUnpaidInvoices] = useState([]);
  const [properties, setProperties] = useState([]);
  const [savedCards, setSavedCards] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resultLink, setResultLink] = useState('');
  const [resultMessage, setResultMessage] = useState('');

  useEffect(() => {
    let active = true;
    if (!activeCustomer?.id) return;
    Promise.resolve().then(() => {
      if (active) setLoadingMeta(true);
    });

    Promise.all([
      supabase
        .from('invoices')
        .select('id, invoice_number, total_due, status, issue_date')
        .eq('customer_id', activeCustomer.id)
        .in('status', ['draft', 'sent'])
        .order('created_at', { ascending: false }),
      supabase
        .from('properties')
        .select('*')
        .eq('owner_id', activeCustomer.id),
      supabase.functions.invoke('admin-billing-action', {
        body: { action: 'get_payment_methods', customerId: activeCustomer.id },
      }),
    ])
      .then(([{ data: invRows }, { data: propRows }, { data: pmRes }]) => {
        if (!active) return;
        const invs = invRows || [];
        setUnpaidInvoices(invs);
        if (invs.length > 0) setInvoiceId(invs[0].id);
        setProperties(propRows || []);
        setSavedCards(pmRes?.cards || []);
      })
      .finally(() => {
        if (active) setLoadingMeta(false);
      });

    return () => { active = false; };
  }, [activeCustomer?.id]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!activeCustomer?.id) {
      toast.error('Please select a client.');
      return;
    }

    let resolvedPlanId = null;
    let amountCents = 0;

    if (itemType === 'plan') resolvedPlanId = planId;
    else if (itemType === 'labor_pack') resolvedPlanId = laborPackId;
    else if (itemType === 'diagnostic') resolvedPlanId = 'diagnostic';
    else if (itemType === 'existing_invoice') {
      if (!invoiceId) {
        toast.error('Select an unpaid invoice.');
        return;
      }
    } else if (itemType === 'custom') {
      amountCents = Math.round((parseFloat(customDollars) || 0) * 100);
      if (amountCents <= 0) {
        toast.error('Enter a valid dollar amount greater than $0.00.');
        return;
      }
      if (!customTitle.trim()) {
        toast.error('Enter a charge description.');
        return;
      }
    }

    setSubmitting(true);
    setResultLink('');
    setResultMessage('');
    try {
      const { data, error } = await supabase.functions.invoke('admin-billing-action', {
        body: {
          action: 'create_charge',
          customerId: activeCustomer.id,
          itemType,
          planId: resolvedPlanId,
          invoiceId: itemType === 'existing_invoice' ? invoiceId : null,
          customTitle: itemType === 'custom' ? customTitle.trim() : null,
          amountCents: itemType === 'custom' ? amountCents : null,
          useGrandfatheredRate: legacyRateInfo.isGrandfathered && useLegacyRate,
          hours: itemType === 'custom' && customHours ? Number(customHours) : null,
          propertyId: propertyId || null,
          collectionMode,
          offlineMethod,
          referenceNote: referenceNote.trim() || null,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.requiresAction && data?.paymentUrl) {
        setResultLink(data.paymentUrl);
        setResultMessage(data.message || '3DS verification required — send this Payment Link to the client.');
        toast.info('3D Secure required: Payment Link generated.');
        onCompleted?.();
        return;
      }

      if (data?.paymentUrl) {
        setResultLink(data.paymentUrl);
        setResultMessage(`Payment Link created for Invoice ${data.invoiceNumber || ''} and posted to /dashboard.`);
        toast.success('Payment link generated & posted to client portal!');
        onCompleted?.();
        return;
      }

      toast.success(
        collectionMode === 'offline'
          ? `Offline payment recorded (${offlineMethod.toUpperCase()})!`
          : 'Saved card charged successfully!'
      );
      onCompleted?.();
      onClose?.();
    } catch (err) {
      toast.error(err.message || 'Could not process charge.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/80 z-[1150] flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-[#111111] border border-white/10 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-[620px] max-h-[90dvh] overflow-y-auto shadow-2xl" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h3 style={{ margin: 0 }}>Charge Client</h3>
            {activeCustomer && (
              <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--text-sub)' }}>
                {activeCustomer.first_name} {activeCustomer.last_name} ({formatDisplayEmail(activeCustomer.email)})
                {legacyRateInfo.isGrandfathered && (
                  <span style={{ marginLeft: '8px', padding: '1px 6px', borderRadius: '4px', background: 'rgba(245,158,11,0.2)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.45)', fontWeight: 700, fontSize: '0.7rem' }}>
                    Legacy Rate: ${legacyRateInfo.rate.toFixed(2)}/hr
                  </span>
                )}
              </p>
            )}
          </div>
          <button type="button" className="btn-sm" onClick={onClose}><X size={14} /></button>
        </div>

        <form className="admin-form" onSubmit={handleSubmit} style={{ maxWidth: '100%' }}>
          {!initialCustomer && (
            <div>
              <label>Select Client *</label>
              <select value={selectedCustomerId} onChange={(e) => setSelectedCustomerId(e.target.value)} required>
                <option value="">Choose client...</option>
                {customersList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.first_name} {c.last_name} ({c.account_number || formatDisplayEmail(c.email)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label>What are you charging for?</label>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
              {ITEM_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setItemType(g.id)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '5px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: itemType === g.id ? '1px solid var(--admin-accent)' : '1px solid var(--admin-border)',
                    background: itemType === g.id ? 'rgba(255,138,0,0.18)' : 'var(--bg-primary)',
                    color: itemType === g.id ? 'var(--admin-accent)' : 'var(--text-main)',
                  }}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {itemType === 'plan' && (
            <div>
              <label>Maintenance Plan</label>
              <select value={planId} onChange={(e) => setPlanId(e.target.value)}>
                {PLAN_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
          )}

          {itemType === 'labor_pack' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div>
                <label>Discounted Labor Pack</label>
                <select value={laborPackId} onChange={(e) => setLaborPackId(e.target.value)}>
                  {LABOR_OPTIONS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </div>
              {legacyRateInfo.isGrandfathered && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', borderRadius: '6px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', fontSize: '0.78rem', color: '#fde68a', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={useLegacyRate}
                    onChange={(e) => setUseLegacyRate(e.target.checked)}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <span>
                    Bill pack at client&apos;s legacy rate (${legacyRateInfo.rate.toFixed(2)}/hr &times; {laborPackId === 'labor_20' ? 20 : laborPackId === 'labor_10' ? 10 : 5} hrs = ${((Math.round(legacyRateInfo.rate * 100) * (laborPackId === 'labor_20' ? 20 : laborPackId === 'labor_10' ? 10 : 5)) / 100).toFixed(2)})
                  </span>
                </label>
              )}
            </div>
          )}

          {itemType === 'diagnostic' && (
            <div style={{ padding: '10px 12px', borderRadius: '6px', background: 'var(--bg-primary)', border: '1px solid var(--border)', fontSize: '0.82rem' }}>
              <strong>$100.00 Onsite Diagnostic Evaluation</strong> — credited 100% toward completed repair work if approved within 30 days.
            </div>
          )}

          {itemType === 'existing_invoice' && (
            <div>
              <label>Existing Unpaid Invoice</label>
              {unpaidInvoices.length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-sub)', margin: '4px 0 0' }}>
                  No unpaid (draft/sent) invoices found for this client.
                </p>
              ) : (
                <select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)}>
                  {unpaidInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} — ${Number(inv.total_due || 0).toFixed(2)} ({inv.status.toUpperCase()})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {itemType === 'custom' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {legacyRateInfo.isGrandfathered && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', padding: '8px 10px', borderRadius: '6px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', fontSize: '0.76rem', color: '#fde68a' }}>
                  <span>Hourly quick-fill @ ${legacyRateInfo.rate.toFixed(2)}/hr:</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.25"
                    min="0.25"
                    placeholder="Hrs"
                    value={customHours}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomHours(val);
                      const hrs = parseFloat(val);
                      if (hrs > 0) {
                        const cents = Math.round(Math.round(legacyRateInfo.rate * 100) * hrs);
                        setCustomDollars((cents / 100).toFixed(2));
                        if (!customTitle.trim()) {
                          setCustomTitle(`Labor Service (${hrs} hrs @ $${legacyRateInfo.rate.toFixed(2)}/hr)`);
                        }
                      }
                    }}
                    style={{ width: '76px', padding: '4px 8px' }}
                  />
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                <div>
                  <label>Description *</label>
                  <input
                    type="text"
                    placeholder="e.g., Drywall Patch & Exterior Door Trim"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label>Amount (USD) *</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.50"
                    placeholder="150.00"
                    value={customDollars}
                    onChange={(e) => {
                      setCustomDollars(e.target.value);
                      if (customHours) setCustomHours('');
                    }}
                    required
                  />
                </div>
              </div>
            </div>
          )}

          {properties.length > 0 && itemType !== 'existing_invoice' && (
            <div>
              <label>Service Property (Optional)</label>
              <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
                <option value="">Account-Level</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{formatPropertyOption(p, true)}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label>Collection Method</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => setCollectionMode('payment_link')}
                style={{
                  padding: '10px',
                  borderRadius: '6px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  border: collectionMode === 'payment_link' ? '1.5px solid var(--admin-accent)' : '1px solid var(--admin-border)',
                  background: collectionMode === 'payment_link' ? 'rgba(255,138,0,0.14)' : 'var(--bg-primary)',
                  color: 'var(--text-main)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.78rem' }}>
                  <LinkIcon size={13} /> Payment Link
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-sub)', marginTop: '2px' }}>Hosted Stripe Checkout + /dashboard Pay Now</div>
              </button>

              <button
                type="button"
                disabled={savedCards.length === 0}
                onClick={() => setCollectionMode('saved_card')}
                style={{
                  padding: '10px',
                  borderRadius: '6px',
                  textAlign: 'left',
                  cursor: savedCards.length === 0 ? 'not-allowed' : 'pointer',
                  opacity: savedCards.length === 0 ? 0.55 : 1,
                  border: collectionMode === 'saved_card' ? '1.5px solid var(--admin-accent)' : '1px solid var(--admin-border)',
                  background: collectionMode === 'saved_card' ? 'rgba(255,138,0,0.14)' : 'var(--bg-primary)',
                  color: 'var(--text-main)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.78rem' }}>
                  <CreditCard size={13} /> Saved Card
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-sub)', marginTop: '2px' }}>
                  {loadingMeta
                    ? 'Checking Stripe...'
                    : savedCards.length > 0
                      ? `${savedCards[0].brand.toUpperCase()} •••• ${savedCards[0].last4}`
                      : 'No saved card on file'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCollectionMode('offline')}
                style={{
                  padding: '10px',
                  borderRadius: '6px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  border: collectionMode === 'offline' ? '1.5px solid var(--admin-accent)' : '1px solid var(--admin-border)',
                  background: collectionMode === 'offline' ? 'rgba(255,138,0,0.14)' : 'var(--bg-primary)',
                  color: 'var(--text-main)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.78rem' }}>
                  <Banknote size={13} /> Offline Payment
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-sub)', marginTop: '2px' }}>Cash, Check, Zelle, Venmo</div>
              </button>
            </div>
          </div>

          {collectionMode === 'offline' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px' }}>
              <div>
                <label>Offline Method</label>
                <select value={offlineMethod} onChange={(e) => setOfflineMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="check">Check</option>
                  <option value="zelle">Zelle</option>
                  <option value="venmo">Venmo</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label>Reference / Note</label>
                <input
                  type="text"
                  placeholder="Check #1042, Zelle confirmation, etc."
                  value={referenceNote}
                  onChange={(e) => setReferenceNote(e.target.value)}
                />
              </div>
            </div>
          )}

          {resultLink && (
            <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(16,185,129,0.1)', border: '1px solid #10b981', fontSize: '0.8rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#10b981', marginBottom: '6px' }}>
                <CheckCircle2 size={14} /> {resultMessage}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn-sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(resultLink);
                    toast.success('Payment link copied!');
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Copy size={12} /> Copy Link
                </button>
                <a
                  href={resultLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-sm"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', textDecoration: 'none' }}
                >
                  <ExternalLink size={12} /> Open Link
                </a>
                {getRealEmail(activeCustomer?.email) && (
                  <a
                    href={`mailto:${getRealEmail(activeCustomer.email)}?subject=${encodeURIComponent('Invoice Payment Link — Nailed It Property Solutions')}&body=${encodeURIComponent(`Hello ${activeCustomer.first_name || 'Client'},\n\nPlease use this secure Stripe link to complete your payment:\n${resultLink}\n\nThank you,\nNailed It Property Solutions`)}`}
                    className="btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', textDecoration: 'none' }}
                  >
                    <Mail size={12} /> Email Link
                  </a>
                )}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
            <button
              type="submit"
              className="cta-button"
              disabled={submitting || (itemType === 'existing_invoice' && unpaidInvoices.length === 0)}
              style={{ padding: '10px 18px', fontSize: '0.82rem' }}
            >
              {submitting
                ? 'Processing...'
                : collectionMode === 'payment_link'
                  ? 'Generate Payment Link'
                  : collectionMode === 'saved_card'
                    ? 'Charge Saved Card'
                    : 'Record Offline Payment'}
            </button>
            <button type="button" className="btn-sm" onClick={onClose}>Close</button>
          </div>
        </form>
      </div>
    </div>
  );
}
