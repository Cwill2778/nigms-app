import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreditCard, Receipt, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { CHARLES_SIGNATURE_SRC } from './CharlesSignature';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { PrintableTimesheetSheet } from '../admin/LegacyWeeklyTimesheet';
import { formatDateSafe, parseDateSafe } from '../../utils/date';
import { formatMonthlyAmount, resolveCanonicalPortalCustomer } from '../../utils/clientPortalSync';

export function BillingLedger({
  subscriptions = [],
  profile,
  userEmail,
  userId,
  crmCustomer: initialCrmCustomer = null,
  hasLegacyRate = false,
}) {
  const navigate = useNavigate();
  const [openingPortal, setOpeningPortal] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [resolvedCrmCustomer, setResolvedCrmCustomer] = useState(initialCrmCustomer);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [mountNow] = useState(() => Date.now());
  const [isPrintingReceipt, setIsPrintingReceipt] = useState(false);
  const [payingInvoiceId, setPayingInvoiceId] = useState(null);
  const [legacyTimesheets, setLegacyTimesheets] = useState([]);
  const [printingTimesheet, setPrintingTimesheet] = useState(null);
  const businessAddress = useBusinessAddress();

  const effectiveCrm = initialCrmCustomer || resolvedCrmCustomer;
  const activeSub = subscriptions.find((s) => s.status === 'active' || s.status === 'past_due');
  const tierName = activeSub?.subscription_tiers?.name || 'Pay-As-You-Go';
  const formattedMonthlyRate = formatMonthlyAmount(activeSub?.subscription_tiers?.price_cents || 0);
  const hasSavedCard = Boolean(
    activeSub?.stripe_customer_id ||
    effectiveCrm?.stripe_customer_id ||
    profile?.stripe_customer_id
  );

  useEffect(() => {
    let active = true;
    if (!userId) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return () => { active = false; };
    }
    async function loadBillingAndVault() {
      try {
        const lookupEmail = (profile?.email || userEmail || '').trim();
        const canonicalCustomer =
          initialCrmCustomer?.id
            ? initialCrmCustomer
            : await resolveCanonicalPortalCustomer(userId, lookupEmail);
        if (active && canonicalCustomer) {
          setResolvedCrmCustomer(canonicalCustomer);
        }
        const ownCrmCustomerId = canonicalCustomer?.id || null;
        const customerIdFilter = ownCrmCustomerId && ownCrmCustomerId !== userId
          ? `customer_id.eq.${userId},customer_id.eq.${ownCrmCustomerId}`
          : null;

        const [invSettled, propsSettled, crmInvSettled, tsSettled, payRecSettled] = await Promise.allSettled([
          customerIdFilter
            ? supabase.from('billing_invoices').select('*').or(customerIdFilter).order('billed_at', { ascending: false })
            : supabase.from('billing_invoices').select('*').eq('customer_id', userId).order('billed_at', { ascending: false }),
          customerIdFilter
            ? supabase.from('customer_properties').select('id').or(customerIdFilter)
            : supabase.from('customer_properties').select('id').eq('customer_id', userId),
          ownCrmCustomerId
            ? supabase.from('invoices').select('*, invoice_line_items(*)').eq('customer_id', ownCrmCustomerId).order('created_at', { ascending: false })
            : supabase.from('invoices').select('*, invoice_line_items(*)').eq('customer_id', userId).order('created_at', { ascending: false }),
          hasLegacyRate && ownCrmCustomerId
            ? supabase.from('legacy_timesheets').select('*').eq('customer_id', ownCrmCustomerId).in('status', ['finalized', 'paid']).order('week_ending', { ascending: false })
            : Promise.resolve({ data: [] }),
          ownCrmCustomerId
            ? supabase.from('payment_records').select('*').eq('customer_id', ownCrmCustomerId).eq('status', 'paid').order('paid_at', { ascending: false })
            : supabase.from('payment_records').select('*').eq('customer_id', userId).eq('status', 'paid').order('paid_at', { ascending: false }),
        ]);

        const settledData = (res) => (res?.status === 'fulfilled' ? res.value?.data ?? [] : []);
        const existingInvs = (settledData(invSettled) ?? []).map((bi) => ({
          ...bi,
          payment_method: bi.payment_method_label || (bi.stripe_invoice_id?.startsWith('offline-') ? 'Offline' : 'Stripe'),
          payment_source: bi.stripe_invoice_id?.startsWith('offline-') ? 'offline' : 'stripe',
        }));
        const propsData = settledData(propsSettled) ?? [];
        const crmInvData = settledData(crmInvSettled) ?? [];
        const offlinePayData = settledData(payRecSettled) ?? [];
        if (active) setLegacyTimesheets(settledData(tsSettled) ?? []);

        const offlineInvoiceIds = new Set(
          offlinePayData.map((pr) => pr.invoice_id).filter(Boolean)
        );

        const offlineNormalized = offlinePayData
          .filter(
            (pr) =>
              !existingInvs.some(
                (bi) =>
                  (pr.invoice_id && bi.stripe_invoice_id === `offline-${pr.invoice_id}`) ||
                  (pr.reference_label && bi.invoice_number === pr.reference_label)
              )
          )
          .map((pr) => ({
            id: `pay-${pr.id}`,
            payment_record_id: pr.id,
            invoice_number: pr.reference_label || `PAY-${pr.id.slice(0, 6).toUpperCase()}`,
            billed_at: pr.paid_at || pr.created_at,
            description: pr.description,
            diagnostic_credit_cents: 0,
            amount_cents: pr.amount_cents || 0,
            status: 'paid',
            payment_method: pr.payment_method || 'Offline',
            payment_source: pr.payment_source || 'offline',
          }));

        const crmNormalized = crmInvData
          .filter(
            (ci) =>
              !offlineInvoiceIds.has(ci.id) &&
              !existingInvs.some((bi) => bi.invoice_number === ci.invoice_number)
          )
          .map((ci) => {
            const lineSummary = (ci.invoice_line_items || []).map((li) => li.description).filter(Boolean).join(', ');
            return {
              id: `crm-${ci.id}`,
              crm_invoice_id: ci.id,
              invoice_number: ci.invoice_number,
              billed_at: ci.issue_date || ci.created_at,
              description: lineSummary || ci.notes || `Service Invoice ${ci.invoice_number}`,
              diagnostic_credit_cents: Math.round(Number(ci.credit_applied || 0) * 100),
              amount_cents: Math.round(Number(ci.total_due || 0) * 100),
              status: ci.status === 'paid' ? 'paid' : ci.status,
              payment_method: ci.status === 'paid' ? (ci.payment_method || 'Offline') : 'Pending',
              payment_source:
                ci.status === 'paid'
                  ? String(ci.payment_method || '').toLowerCase().startsWith('stripe')
                    ? 'stripe'
                    : 'offline'
                  : 'invoice',
              hosted_invoice_url: ci.payment_url || null,
            };
          });

        const propIds = propsData.map((p) => p.id);
        let vaultReceipts = [];

        const crmInvoiceIdSet = new Set(crmInvData.map((ci) => ci.id).filter(Boolean));
        if (propIds.length > 0) {
          const { data: recData } = await supabase
            .from('property_records')
            .select('*')
            .in('property_id', propIds)
            .gt('cost', 0)
            .order('service_date', { ascending: false });

          vaultReceipts = (recData ?? [])
            .filter(
              (r) =>
                !(r.source_invoice_id && crmInvoiceIdSet.has(r.source_invoice_id)) &&
                !existingInvs.some((inv) => inv.invoice_number === `VLT-${r.id.slice(0, 6).toUpperCase()}`)
            )
            .map((r) => ({
              id: `vault-${r.id}`,
              invoice_number: `VLT-${r.id.slice(0, 6).toUpperCase()}`,
              billed_at: r.service_date,
              description: `${r.service_type}: ${r.description}`,
              diagnostic_credit_cents: 0,
              amount_cents: r.cost,
              status: 'paid',
              payment_method: 'Verified Record',
              payment_source: 'vault',
            }));
        }

        const merged = [...offlineNormalized, ...crmNormalized, ...existingInvs, ...vaultReceipts].sort(
          (a, b) => new Date(b.billed_at) - new Date(a.billed_at)
        );
        if (active) setInvoices(merged);
      } catch (err) {
        console.error('Error loading billing ledger:', err);
        if (active) setInvoices([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadBillingAndVault();
    return () => { active = false; };
  }, [userId, userEmail, profile?.email, initialCrmCustomer, hasLegacyRate]);

  function handleExportCsv() {
    if (invoices.length === 0) {
      toast.info('No billing records to export yet.');
      return;
    }
    const headers = ['Reference / Invoice #', 'Date', 'Description', 'Payment Method', 'Source', 'Diagnostic Credit ($)', 'Amount ($)', 'Status'];
    const rows = invoices.map((tx) => [
      tx.invoice_number || tx.id.slice(0, 8).toUpperCase(),
      formatDateSafe(tx.billed_at),
      `"${String(tx.description || '').replace(/"/g, '""')}"`,
      tx.payment_method || (tx.status === 'paid' ? 'Stripe' : 'Pending'),
      tx.payment_source || (tx.status === 'paid' ? 'stripe' : 'invoice'),
      ((tx.diagnostic_credit_cents || 0) / 100).toFixed(2),
      ((tx.amount_cents || 0) / 100).toFixed(2),
      tx.status,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nailed-it-expenses-${new Date().getFullYear()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalDiagnosticCredits = invoices.reduce((sum, inv) => sum + (inv.diagnostic_credit_cents || 0), 0);

  async function handleOpenStripePortal() {
    setOpeningPortal(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-portal-session');
      if (error) throw error;
      if (data?.error) {
        toast.info(data.error);
        return;
      }
      if (data?.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      toast.info(err?.message || 'Stripe Customer Portal is not configured in this environment yet. Contact (706) 237-8184 for billing help.');
    } finally {
      setOpeningPortal(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/10 pb-6">
        <div>
          <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider flex items-center gap-3 flex-wrap">
            <span>Billing &amp; Payment Ledger</span>
            <span className="text-xs px-2.5 py-1 bg-green-950/40 text-green-400 border border-green-800/40 rounded-full font-mono uppercase tracking-widest">
              Stripe Secured
            </span>
            {hasLegacyRate && (
              <span className="text-xs px-2.5 py-1 bg-amber-500/15 text-amber-300 border border-amber-500/40 rounded-full font-mono uppercase tracking-widest">
                Legacy Member Rate Active
              </span>
            )}
          </h2>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Access subscription invoices, repair receipts, diagnostic credits, and manage payment methods. Payments secured by Stripe &mdash; we never see or store your card.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full md:w-auto sm:min-w-[400px] shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={invoices.length === 0}
            title={invoices.length === 0 ? 'No invoices or receipts available to export yet.' : 'Download annual billing CSV'}
            className="w-full min-h-[42px] bg-[#161616] hover:bg-white/10 border border-white/15 text-white font-heading font-bold uppercase text-xs tracking-wider px-4 py-2.5 rounded-lg transition-all cursor-pointer inline-flex items-center justify-center disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-[#161616]"
          >
            Export Annual CSV
          </button>
          <button
            type="button"
            onClick={handleOpenStripePortal}
            disabled={openingPortal || !hasSavedCard}
            title={
              !hasSavedCard
                ? 'No card on file yet — a payment method is saved automatically during your first online plan, labor block, or invoice checkout.'
                : 'Open Stripe Customer Portal to manage saved cards'
            }
            className={`w-full min-h-[42px] font-heading font-bold uppercase text-xs tracking-wider px-4 py-2.5 rounded-lg transition-all flex items-center justify-center gap-2 ${
              hasSavedCard
                ? 'bg-brand-gold hover:opacity-90 text-[#0A0A0A] shadow-md cursor-pointer disabled:opacity-75'
                : 'bg-[#161616] border border-white/15 text-[#9CA3AF] opacity-55 cursor-not-allowed'
            }`}
          >
            {openingPortal ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <CreditCard className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{openingPortal ? 'Opening Portal...' : 'Manage Payment Methods'}</span>
          </button>
        </div>
      </div>

      {/* PAYMENT METHOD, RENEWAL & DIAGNOSTIC CREDIT */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-4">
              <span className="text-xs uppercase tracking-wider text-[#CBD5E1] font-bold">
                Billing Profile
              </span>
              <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${hasSavedCard ? 'bg-green-950/40 text-green-400 border border-green-800/40' : 'bg-white/10 text-[#CBD5E1]'}`}>
                {hasSavedCard ? 'Connected' : 'No Card on File'}
              </span>
            </div>
            <p className="text-sm text-white font-medium">
              {hasSavedCard ? 'Managed securely via Stripe Customer Portal' : 'Add a card during your first plan, labor block, or online invoice checkout.'}
            </p>
          </div>
          <div className="pt-4 mt-4 border-t border-white/10 flex justify-between items-center text-xs">
            <span className="text-[#CBD5E1]">Billing Contact:</span>
            <span className="text-white font-medium truncate ml-2">{profile?.email || userEmail}</span>
          </div>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-4">
              <span className="text-xs uppercase tracking-wider text-[#CBD5E1] font-bold">
                Subscription Status
              </span>
              {activeSub ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold uppercase bg-emerald-950/50 text-emerald-300 border border-emerald-500/35">
                  {activeSub.cancel_at_period_end ? 'Cancels at Period End' : activeSub.status}
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-white/10 text-[#CBD5E1] border border-white/15">
                  Pay-As-You-Go
                </span>
              )}
            </div>
            <p className="text-3xl font-number font-bold text-white">
              {formattedMonthlyRate}
            </p>
            <p className="text-xs text-brand-gold mt-1 font-number">
              {activeSub?.current_period_end
                ? `Next renewal: ${new Date(activeSub.current_period_end).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`
                : tierName}
            </p>
          </div>
          <div className="pt-4 mt-4 border-t border-white/10 flex justify-between items-center text-xs">
            <span className="text-[#CBD5E1]">Account ID:</span>
            <span className="text-white font-mono">{profile?.account_number || effectiveCrm?.account_number || 'Pending'}</span>
          </div>
        </div>

        <div className="bg-[#0A0A0A] border border-brand-gold/30 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <span className="text-xs uppercase tracking-wider text-brand-gold font-bold block mb-3">
              $100 Diagnostic Credits Applied
            </span>
            <p className="text-3xl font-number font-bold text-white">
              ${(totalDiagnosticCredits / 100).toFixed(2)}
            </p>
            <p className="text-xs text-[#CBD5E1] mt-2 leading-relaxed">
              Onsite <span className="font-number text-white">$100</span> diagnostic fees are credited <span className="font-number text-white">100%</span> toward your completed repair invoices if approved within 30 days.
            </p>
          </div>
        </div>
      </div>

      {/* INVOICE & TRANSACTION HISTORY */}
      {(() => {
        const filteredInvoices = invoices.filter((tx) => {
          if (statusFilter === 'paid' && tx.status !== 'paid') return false;
          if (statusFilter === 'unpaid' && tx.status === 'paid') return false;
          if (dateFilter !== 'all' && tx.billed_at) {
            const parsedDate = parseDateSafe(tx.billed_at);
            if (!parsedDate) return false;
            const ageDays = (mountNow - parsedDate.getTime()) / (1000 * 60 * 60 * 24);
            if (dateFilter === '30d' && ageDays > 30) return false;
            if (dateFilter === '90d' && ageDays > 90) return false;
            if (dateFilter === 'year' && parsedDate.getFullYear() !== new Date().getFullYear()) return false;
          }
          return true;
        });

        const handlePayOutstanding = async (tx) => {
          if (tx.hosted_invoice_url) {
            window.location.assign(tx.hosted_invoice_url);
            return;
          }
          if (tx.crm_invoice_id) {
            setPayingInvoiceId(tx.id);
            try {
              const { data, error } = await supabase.functions.invoke('create-checkout-session', {
                body: { invoiceId: tx.crm_invoice_id },
              });
              if (error) throw error;
              if (data?.error) throw new Error(data.error);
              if (data?.url) {
                window.location.assign(data.url);
                return;
              }
            } catch (err) {
              toast.error(err.message || 'Unable to start payment session.');
            } finally {
              setPayingInvoiceId(null);
            }
            return;
          }
          navigate('/contact#estimate-form');
        };

        const pendingCharges = invoices.filter((tx) => tx.status === 'sent' || tx.status === 'draft' || tx.status === 'past_due');

        return (
      <>
      {pendingCharges.length > 0 && (
        <div className="bg-amber-950/20 border border-amber-500/40 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-heading font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              <span>Unpaid Invoices &amp; Pending Charges ({pendingCharges.length})</span>
            </h3>
          </div>
          <div className="divide-y divide-white/10">
            {pendingCharges.map((tx) => (
              <div key={`pending-${tx.id}`} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-mono font-bold text-brand-gold">{tx.invoice_number}</p>
                  <p className="text-sm text-white font-medium">{tx.description}</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-base font-number font-bold text-white">${(tx.amount_cents / 100).toFixed(2)}</span>
                  <button
                    type="button"
                    disabled={payingInvoiceId === tx.id}
                    onClick={() => handlePayOutstanding(tx)}
                    className="min-h-[44px] w-full sm:w-auto bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase text-xs tracking-wider px-5 py-2.5 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {payingInvoiceId === tx.id ? 'Opening...' : 'Pay Now'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-xl overflow-hidden shadow-lg">
        <div className="p-6 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white">
              Invoice &amp; Receipt History
            </h3>
            <span className="text-xs text-[#CBD5E1] font-number">
              {filteredInvoices.length} Invoices
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter invoices by status"
              className="bg-[#161616] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white focus:border-brand-gold focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid / Due</option>
            </select>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter invoices by date"
              className="bg-[#161616] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white focus:border-brand-gold focus:outline-none"
            >
              <option value="all">All Dates</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <option value="year">This Year</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[#CBD5E1]">Loading billing history...</div>
        ) : filteredInvoices.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Receipt className="w-8 h-8 text-brand-gold mx-auto opacity-80" />
            <p className="text-white font-semibold text-sm">
              {invoices.length === 0 ? 'No invoices recorded yet' : 'No invoices match your selected filters'}
            </p>
            <p className="text-xs text-[#CBD5E1] max-w-md mx-auto">
              Completed subscription charges, labor block purchases, and repair receipts will appear here automatically.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#111111] text-xs uppercase tracking-wider text-[#CBD5E1] border-b border-white/10">
                  <tr>
                    <th className="py-3 px-6">Reference</th>
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-6">Description</th>
                    <th className="py-3 px-6">Method</th>
                    <th className="py-3 px-6 text-right">Diagnostic Credit</th>
                    <th className="py-3 px-6 text-right">Amount</th>
                    <th className="py-3 px-6 text-center">Status</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filteredInvoices.map((tx) => (
                    <tr key={tx.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-4 px-6 font-mono text-xs font-bold text-brand-gold">
                        {tx.invoice_number || tx.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="py-4 px-6 text-white text-xs font-number">
                        {formatDateSafe(tx.billed_at, { year: 'numeric', month: 'short', day: 'numeric' })}
                      </td>
                      <td className="py-4 px-6 text-white text-xs font-medium max-w-xs truncate">
                        {tx.description}
                      </td>
                      <td className="py-4 px-6">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          tx.payment_source === 'offline'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        }`}>
                          {tx.payment_method || (tx.status === 'paid' ? 'Stripe' : 'Pending')}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right font-number text-xs text-emerald-400">
                        {tx.diagnostic_credit_cents > 0 ? `-$${(tx.diagnostic_credit_cents / 100).toFixed(2)}` : '—'}
                      </td>
                      <td className="py-4 px-6 text-right font-number font-bold text-white text-xs">
                        ${(tx.amount_cents / 100).toFixed(2)}
                      </td>
                      <td className="py-4 px-6 text-center">
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                          tx.status === 'paid'
                            ? 'bg-green-950/40 text-green-400 border border-green-800/40'
                            : 'bg-red-950/40 text-red-400 border border-red-800/40'
                        }`}>
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right space-x-3">
                        {tx.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => handlePayOutstanding(tx)}
                            className="bg-brand-gold text-[#0A0A0A] px-2.5 py-1 rounded text-[11px] font-bold uppercase tracking-wider hover:opacity-90 cursor-pointer"
                          >
                            Pay Now
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(tx)}
                          className="text-xs font-bold uppercase tracking-wider text-brand-gold hover:text-white transition-colors cursor-pointer"
                        >
                          Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-white/10">
              {filteredInvoices.map((tx) => (
                <div key={tx.id} className="p-4 space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-mono text-xs font-bold text-brand-gold truncate">
                      {tx.invoice_number || tx.id.slice(0, 8).toUpperCase()}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-white/10 text-[#CBD5E1]">
                        {tx.payment_method || (tx.status === 'paid' ? 'Stripe' : 'Pending')}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        tx.status === 'paid' ? 'bg-green-950/40 text-green-400' : 'bg-red-950/40 text-red-400'
                      }`}>
                        {tx.status}
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-white font-medium">{tx.description}</p>
                  <div className="flex justify-between items-center text-xs text-[#CBD5E1] font-number">
                    <span>{formatDateSafe(tx.billed_at)}</span>
                    <span className="text-white font-bold">${(tx.amount_cents / 100).toFixed(2)}</span>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    {tx.status !== 'paid' && (
                      <button
                        type="button"
                        onClick={() => handlePayOutstanding(tx)}
                        className="bg-brand-gold text-[#0A0A0A] px-3 py-1 rounded text-[11px] font-bold uppercase tracking-wider cursor-pointer"
                      >
                        Pay Now
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(tx)}
                      className="text-xs font-bold uppercase tracking-wider text-brand-gold cursor-pointer"
                    >
                      View Receipt &rarr;
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      </>
        );
      })()}

      {/* RECEIPT VIEW MODAL */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111111] border border-white/20 rounded-2xl max-w-md w-full p-6 md:p-8 shadow-2xl space-y-6 text-white relative">
            <div className="flex justify-between items-center border-b border-white/10 pb-4">
              <div>
                <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white">
                  Payment Receipt
                </h3>
                <p className="text-xs font-mono text-brand-gold">{selectedReceipt.invoice_number || selectedReceipt.id.slice(0, 8).toUpperCase()}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="text-[#CBD5E1] hover:text-white text-lg cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="flex justify-between py-1 border-b border-white/10">
                <span className="text-[#CBD5E1]">Payment Date:</span>
                <span className="text-white font-number">{formatDateSafe(selectedReceipt.billed_at)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/10">
                <span className="text-[#CBD5E1]">Account Holder:</span>
                <span className="text-white font-medium">{profile?.first_name} {profile?.last_name || 'Valued Client'}</span>
              </div>
              <div className="py-2">
                <span className="text-[#CBD5E1] block mb-1">Item Description:</span>
                <p className="text-white font-medium bg-[#0A0A0A] p-3 rounded border border-white/10">
                  {selectedReceipt.description}
                </p>
              </div>
              {selectedReceipt.diagnostic_credit_cents > 0 && (
                <div className="flex justify-between py-1 text-emerald-400 font-number">
                  <span>$100 Diagnostic Credit Applied:</span>
                  <span>-${(selectedReceipt.diagnostic_credit_cents / 100).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between py-3 border-t-2 border-white/10 text-sm font-bold">
                <span className="text-white">Amount Paid (USD):</span>
                <span className="text-brand-gold font-number">${(selectedReceipt.amount_cents / 100).toFixed(2)}</span>
              </div>

              <div className="pt-3 border-t border-white/10 flex justify-between items-end">
                <div>
                  <span className="text-[10px] font-mono text-[#9CA3AF] uppercase block">ISSUANCE STATUS</span>
                  <span className="text-xs font-bold text-green-400 font-mono inline-flex items-center gap-1">
                    {selectedReceipt.status === 'paid' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                    <span>{selectedReceipt.status?.toUpperCase()}</span>
                  </span>
                </div>
                <div className="text-right flex flex-col items-end">
                  <div className="w-36 text-center">
                    <img
                      src={CHARLES_SIGNATURE_SRC}
                      alt="Charles Willis Signature"
                      className="h-8 mx-auto object-contain -mb-1 select-none pointer-events-none invert brightness-200"
                    />
                    <div className="border-b border-white/30 w-full mb-0.5"></div>
                  </div>
                  <span className="text-[11px] font-bold text-white">Charles Willis</span>
                  <span className="text-[9.5px] text-[#CBD5E1]">Owner &amp; Field Operations</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => {
                  setIsPrintingReceipt(true);
                  triggerPortalPrint(() => setIsPrintingReceipt(false));
                }}
                className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase text-xs tracking-wider px-5 py-2.5 rounded-lg hover:opacity-90 transition-all cursor-pointer"
              >
                Print Receipt
              </button>
            </div>
          </div>
          {isPrintingReceipt && (
            <PrintPortal>
              <div style={{ background: '#ffffff', color: '#111111', padding: '16px', fontFamily: 'system-ui, -apple-system, sans-serif', maxWidth: '640px', margin: '0 auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #111111', paddingBottom: '12px', marginBottom: '16px' }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '16px', textTransform: 'uppercase' }}>Nailed It Property Solutions</div>
                    <div style={{ fontSize: '11px', color: '#374151' }}>Official Payment Receipt &middot; {businessAddress}</div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: '12px' }}>
                    <div style={{ fontWeight: 800 }}>{selectedReceipt.invoice_number || selectedReceipt.id.slice(0, 8).toUpperCase()}</div>
                    <div>{formatDateSafe(selectedReceipt.billed_at)}</div>
                  </div>
                </div>
                <div style={{ display: 'grid', gap: '8px', fontSize: '12px', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #e5e7eb', paddingBottom: '6px' }}>
                    <span style={{ color: '#4b5563' }}>Account Holder:</span>
                    <strong>{profile?.first_name} {profile?.last_name || 'Valued Client'}</strong>
                  </div>
                  <div>
                    <div style={{ color: '#4b5563', marginBottom: '4px' }}>Item Description:</div>
                    <div style={{ padding: '10px', border: '1px solid #d1d5db', borderRadius: '4px', background: '#f9fafb' }}>
                      {selectedReceipt.description}
                    </div>
                  </div>
                  {selectedReceipt.diagnostic_credit_cents > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#059669' }}>
                      <span>$100 Diagnostic Credit Applied:</span>
                      <span>-${(selectedReceipt.diagnostic_credit_cents / 100).toFixed(2)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #111111', paddingTop: '10px', fontSize: '14px', fontWeight: 800 }}>
                    <span>Amount Paid (USD):</span>
                    <span>${(selectedReceipt.amount_cents / 100).toFixed(2)}</span>
                  </div>
                </div>
                <div className="signature-block" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', borderTop: '1px solid #d1d5db', paddingTop: '12px', fontSize: '11px' }}>
                  <div>
                    <div style={{ textTransform: 'uppercase', color: '#6b7280', fontSize: '10px' }}>Issuance Status</div>
                    <strong style={{ color: '#059669' }}>{selectedReceipt.status?.toUpperCase()}</strong>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <img src={CHARLES_SIGNATURE_SRC} alt="Charles Willis Signature" style={{ height: '32px', objectFit: 'contain', marginBottom: '2px' }} />
                    <div style={{ borderTop: '1px solid #111111', paddingTop: '3px', fontWeight: 700 }}>Charles Willis</div>
                    <div style={{ fontSize: '10px', color: '#4b5563' }}>Owner &amp; Field Operations</div>
                  </div>
                </div>
              </div>
            </PrintPortal>
          )}
        </div>
      )}

      {hasLegacyRate && legacyTimesheets.length > 0 && (
        <div className="bg-[#0A0A0A] border border-amber-500/30 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-base font-heading font-bold uppercase tracking-wider text-white m-0">
                Legacy Weekly Timesheets
              </h3>
              <p className="text-xs text-[#CBD5E1] m-0 mt-0.5">
                Finalized and paid weekly timesheet summaries for your account.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {legacyTimesheets.map((ts) => (
              <div
                key={ts.id}
                className="bg-[#111111] border border-white/10 rounded-lg p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-brand-gold">
                      {profile?.account_number || '—'}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                      {ts.status}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    Week Ending {ts.week_ending} ({ts.cycle_label})
                  </div>
                  <div className="text-xs text-[#9CA3AF] font-number">
                    {Number(ts.total_hours || 0).toFixed(2)} hrs &middot; Net Total ${Number(ts.net_total || 0).toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setPrintingTimesheet({ ...ts, template_mode: 'client' });
                    await triggerPortalPrint(() => setPrintingTimesheet(null));
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-brand-gold text-[#0A0A0A] text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer"
                >
                  Print Client Copy
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {printingTimesheet && (
        <PrintPortal>
          <PrintableTimesheetSheet
            timesheet={printingTimesheet}
            clientName={
              `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() ||
              profile?.email ||
              userEmail ||
              'Client'
            }
            clientAccountNumber={profile?.account_number || ''}
            businessAddress={businessAddress}
          />
        </PrintPortal>
      )}
    </div>
  );
}
