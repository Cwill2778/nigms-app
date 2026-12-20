import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Plus,
  Trash2,
  Printer,
  Upload,
  Save,
  CheckCircle2,
  FileText,
  Clock,
  X,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { resolveSignedUrl } from '../../lib/storageUrls';
import { getEasternDateISO } from '../../utils/date';
import { getEffectiveHourlyRate } from '../../utils/pricing';
import { formatPropertyAddress } from '../../utils/propertyLabel';
import { syncTimesheetToVerifiedHistory } from '../../utils/verifiedHistorySync';
import { syncTimesheetPayment } from '../../utils/paymentSync';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';
import { DEFAULT_BUSINESS_ADDRESS } from '../../hooks/useBusinessAddress';
import { CHARLES_SIGNATURE_SRC } from '../dashboard/CharlesSignature';
import { resolveUploadContentType } from '../../utils/photoAttachments';
import { sanitizeAndWatermarkImage } from '../../utils/imageSanitizer';

const PAYMENT_METHODS = ['Check', 'Cash', 'CashApp', 'Zelle', 'Venmo', 'Card', 'ACH / Bank Transfer'];

const EMPTY_ENTRY = () => ({
  dayDate: '',
  property_id: '',
  address: '',
  timeIn: '',
  timeOut: '',
  hrs: '',
  details: '',
});

function generateTimesheetCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TS-${suffix}`;
}

function parseTimeString(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;

  const ampmMatch = cleaned.match(/^(\d{1,2})(?::(\d{1,2}))?\s*(AM|PM)$/);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const mins = ampmMatch[2] ? parseInt(ampmMatch[2], 10) : 0;
    const period = ampmMatch[3];
    if (hours < 1 || hours > 12 || mins < 0 || mins > 59) return null;
    if (period === 'AM' && hours === 12) hours = 0;
    if (period === 'PM' && hours !== 12) hours += 12;
    return hours * 60 + mins;
  }

  const militaryMatch = cleaned.match(/^(\d{1,2}):(\d{2})$/);
  if (militaryMatch) {
    const hours = parseInt(militaryMatch[1], 10);
    const mins = parseInt(militaryMatch[2], 10);
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
    return hours * 60 + mins;
  }

  return null;
}

function calcHoursFromRange(timeIn, timeOut) {
  const start = parseTimeString(timeIn);
  const end = parseTimeString(timeOut);
  if (start === null || end === null) return null;
  let diff = end - start;
  if (diff < 0) diff += 24 * 60;
  const hrs = Math.round((diff / 60) * 100) / 100;
  return Number.isFinite(hrs) ? hrs : null;
}

function formatUsdFromCents(cents) {
  const val = (cents || 0) / 100;
  return val.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function computeTimesheetTotals(entries = [], adjustments = [], hourlyRate = 0) {
  const rawHours = (entries || []).reduce((sum, row) => {
    const h = Number(row?.hrs);
    return sum + (Number.isFinite(h) && h > 0 ? h : 0);
  }, 0);
  const totalHours = Math.round(rawHours * 100) / 100;
  const rateCents = Math.round((Number(hourlyRate) || 0) * 100);
  const grossPayCents = Math.round(totalHours * rateCents);

  let netTotalCents = grossPayCents;
  const normalizedAdjustments = (adjustments || []).map((adj) => {
    const amtCents = Math.round((Number(adj?.amount) || 0) * 100);
    if (adj?.type === 'deduct') {
      netTotalCents -= amtCents;
    } else {
      netTotalCents += amtCents;
    }
    return { ...adj, amtCents };
  });

  return {
    totalHours,
    rateCents,
    grossPayCents,
    netTotalCents,
    grossPay: Number((grossPayCents / 100).toFixed(2)),
    netTotal: Number((netTotalCents / 100).toFixed(2)),
    normalizedAdjustments,
  };
}

export function PrintableTimesheetSheet({
  timesheet,
  clientName,
  clientAccountNumber = '',
  checkSignedUrl = '',
}) {
  const resolvedAccountNumber =
    clientAccountNumber ||
    timesheet?.client_account_number ||
    timesheet?.customers?.account_number ||
    '—';
  const mode = timesheet?.template_mode === 'client' ? 'client' : 'standard';
  const entries = Array.isArray(timesheet?.entries) ? timesheet.entries : [];
  const adjustments = Array.isArray(timesheet?.adjustments) ? timesheet.adjustments : [];
  const totals = computeTimesheetTotals(entries, adjustments, timesheet?.hourly_rate);

  return (
    <div
      className="nips-timesheet-sheet print:border-0 print:shadow-none print:outline-none print:rounded-none print:bg-white"
      style={{
        background: '#ffffff',
        color: '#111111',
        padding: '0.45in 0.5in',
        fontFamily: "'Montserrat', Arial, sans-serif",
        fontSize: '11px',
        lineHeight: 1.35,
        maxWidth: '8.5in',
        margin: '0 auto',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          borderBottom: '2px solid #111111',
          paddingBottom: '10px',
          marginBottom: '12px',
          gap: '16px',
        }}
      >
        <div>
          <div style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Nailed It Property Solutions
          </div>
          <div style={{ marginTop: '4px', fontSize: '10.5px', color: '#222222' }}>
            <div>
              <strong>Contractor:</strong> {timesheet?.contractor_name || 'Charles Willis'} &middot;{' '}
              {timesheet?.contractor_phone || '(706) 844-8059'}
            </div>
            <div>
              <strong>Office:</strong> {timesheet?.office_phone || '(706) 237-8184'}
            </div>
            {mode === 'client' && (
              <div>
                <strong>Email:</strong> {timesheet?.billing_email || 'billing@naileditpropertysolutions.com'}
              </div>
            )}
          </div>
        </div>

        <div style={{ textAlign: 'right', minWidth: '180px' }}>
          {mode === 'client' && (
            <div
              style={{
                display: 'inline-block',
                border: '2px solid #111111',
                padding: '2px 8px',
                fontSize: '10px',
                fontWeight: 800,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                marginBottom: '4px',
              }}
            >
              CLIENT COPY
            </div>
          )}
          <div style={{ fontSize: '15px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            WEEKLY TIMESHEET
          </div>
          {mode === 'client' ? (
            <div style={{ marginTop: '4px', fontSize: '10.5px' }}>
              <div style={{ fontWeight: 800, fontSize: '12px', marginBottom: '2px' }}>{clientName}</div>
              <div>
                <strong>Client Account #:</strong> {resolvedAccountNumber}
              </div>
              <div>
                <strong>Cycle:</strong> {timesheet?.cycle_label || 'Weekend'}
              </div>
              <div>
                <strong>Week Ending:</strong> {timesheet?.week_ending || '—'}
              </div>
            </div>
          ) : (
            <div style={{ marginTop: '4px', fontSize: '10.5px' }}>
              <div>
                <strong>Client Account #:</strong> {resolvedAccountNumber}
              </div>
              <div>
                <strong>Client:</strong> {clientName}
              </div>
              <div>
                <strong>Cycle:</strong> {timesheet?.cycle_label || 'Weekday'} &middot;{' '}
                <strong>Date:</strong> {timesheet?.week_ending || '—'}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Entries Table */}
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          marginBottom: '14px',
          border: '1.5px solid #111111',
        }}
      >
        <thead>
          <tr style={{ background: '#f3f4f6' }}>
            <th style={{ border: '1px solid #111111', padding: '6px 8px', textAlign: 'left', width: '16%' }}>Day &amp; Date</th>
            <th style={{ border: '1px solid #111111', padding: '6px 8px', textAlign: 'left', width: '36%' }}>Job Address</th>
            <th style={{ border: '1px solid #111111', padding: '6px 8px', textAlign: 'center', width: '15%' }}>Time In</th>
            <th style={{ border: '1px solid #111111', padding: '6px 8px', textAlign: 'center', width: '15%' }}>Time Out</th>
            <th style={{ border: '1px solid #111111', padding: '6px 8px', textAlign: 'right', width: '18%' }}>Hrs</th>
          </tr>
        </thead>
        <tbody>
          {entries.length === 0 ? (
            <tr>
              <td colSpan={5} style={{ border: '1px solid #111111', padding: '12px', textAlign: 'center', color: '#555' }}>
                No time entries recorded.
              </td>
            </tr>
          ) : (
            entries.map((row, idx) => (
              <tr key={idx} style={{ breakInside: 'avoid' }}>
                <td colSpan={5} style={{ padding: 0, border: '1px solid #111111' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <tbody>
                      <tr>
                        <td style={{ padding: '6px 8px', width: '16%', fontWeight: 700, borderRight: '1px solid #d1d5db' }}>
                          {row.dayDate || '—'}
                        </td>
                        <td style={{ padding: '6px 8px', width: '36%', borderRight: '1px solid #d1d5db' }}>
                          {row.address || '—'}
                        </td>
                        <td style={{ padding: '6px 8px', width: '15%', textAlign: 'center', borderRight: '1px solid #d1d5db' }}>
                          {row.timeIn || '—'}
                        </td>
                        <td style={{ padding: '6px 8px', width: '15%', textAlign: 'center', borderRight: '1px solid #d1d5db' }}>
                          {row.timeOut || '—'}
                        </td>
                        <td style={{ padding: '6px 8px', width: '18%', textAlign: 'right', fontWeight: 700 }}>
                          {row.hrs !== '' && row.hrs != null ? Number(row.hrs).toFixed(2) : '0.00'}
                        </td>
                      </tr>
                      <tr>
                        <td
                          colSpan={5}
                          style={{
                            padding: '5px 8px 7px 8px',
                            borderTop: '1px dashed #d1d5db',
                            fontStyle: 'italic',
                            color: '#222222',
                            background: '#fafafa',
                          }}
                        >
                          <strong style={{ fontStyle: 'normal' }}>Task Details:</strong>{' '}
                          {row.details || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      {/* Bottom Grid: Check Box / Signature + Financial Summary */}
      <div style={{ display: 'flex', gap: '16px', alignItems: 'stretch', breakInside: 'avoid' }}>
        <div
          style={{
            flex: '1.15',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div
            style={{
              border: '1.5px solid #111111',
              padding: '10px',
              minHeight: '115px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
              {mode === 'standard' ? 'Check / Payment Attachment' : 'Payment & Verification'}
            </div>
            {mode === 'standard' && checkSignedUrl ? (
              <img
                src={checkSignedUrl}
                alt="Check Attachment"
                style={{ maxHeight: '120px', maxWidth: '100%', objectFit: 'contain', border: '1px solid #d1d5db' }}
              />
            ) : (
              <div style={{ fontSize: '10.5px', color: '#444444', padding: '10px 0' }}>
                {mode === 'standard'
                  ? timesheet?.check_image_path
                    ? 'Check image archived on file.'
                    : 'No check image attached.'
                  : `Payment Method: ${timesheet?.payment_method || 'Check'} • Status: ${(timesheet?.status || 'finalized').toUpperCase()}`}
              </div>
            )}
          </div>

          <div style={{ paddingTop: '8px' }}>
            <div style={{ borderBottom: '1.5px solid #111111', minHeight: '32px', marginBottom: '4px', display: 'flex', alignItems: 'flex-end' }}>
              <img
                src={CHARLES_SIGNATURE_SRC}
                alt="Charles Willis Signature"
                style={{ height: '30px', objectFit: 'contain', display: 'block', marginBottom: '-2px' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontWeight: 700, textTransform: 'uppercase' }}>
              <span>Authorized Signature ({timesheet?.contractor_name || 'Charles Willis'})</span>
              <span>Date: {timesheet?.week_ending || getEasternDateISO()}</span>
            </div>
          </div>
        </div>

        <div
          style={{
            flex: '0.85',
            border: '1.5px solid #111111',
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                borderBottom: '1px solid #111111',
                paddingBottom: '4px',
                marginBottom: '8px',
              }}
            >
              Financial Summary
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
              <span>Total Hours:</span>
              <strong>{totals.totalHours.toFixed(2)} hrs</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
              <span>Hourly Rate:</span>
              <strong>{formatUsdFromCents(totals.rateCents)}/hr</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', paddingBottom: '6px', borderBottom: '1px dashed #d1d5db' }}>
              <span>Gross Pay:</span>
              <strong>{formatUsdFromCents(totals.grossPayCents)}</strong>
            </div>

            {totals.normalizedAdjustments.map((adj, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '10.5px' }}>
                <span>
                  {adj.type === 'deduct' ? '−' : '+'} {adj.label || (adj.type === 'deduct' ? 'Deduction' : 'Addition')}
                </span>
                <span>
                  {adj.type === 'deduct' ? '-' : '+'}
                  {formatUsdFromCents(adj.amtCents)}
                </span>
              </div>
            ))}
          </div>

          <div style={{ borderTop: '2px solid #111111', paddingTop: '8px', marginTop: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}>
              <span>NET TOTAL</span>
              <span>{formatUsdFromCents(totals.netTotalCents)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', marginTop: '4px', color: '#333333' }}>
              <span>Payment Method:</span>
              <strong>{timesheet?.payment_method || 'Check'}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AutoTextarea({ value, onChange, placeholder }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = `${Math.max(40, ref.current.scrollHeight)}px`;
    }
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className="w-full bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-xs italic text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#C5A059] resize-none overflow-hidden"
    />
  );
}

export function LegacyWeeklyTimesheet({ customer, properties = [] }) {
  const editorRef = useRef(null);
  const [savedList, setSavedList] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncingId, setSyncingId] = useState(null);
  const [syncFeedback, setSyncFeedback] = useState(null);
  const [uploadingCheck, setUploadingCheck] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [businessInfo, setBusinessInfo] = useState({
    business_address: DEFAULT_BUSINESS_ADDRESS,
    office_phone: '(706) 237-8184',
    billing_email: 'billing@naileditpropertysolutions.com',
  });

  const legacyRateInfo = getEffectiveHourlyRate(customer, 0);
  const defaultRate = customer?.custom_hourly_rate != null
    ? Number(customer.custom_hourly_rate)
    : Number(legacyRateInfo.rate || 0);

  const [editingId, setEditingId] = useState(null);
  const [timesheetCode, setTimesheetCode] = useState(() => generateTimesheetCode());
  const [clientAccountInput, setClientAccountInput] = useState(() => customer?.account_number || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [templateMode, setTemplateMode] = useState('standard');
  const [cycleLabel, setCycleLabel] = useState('Weekday');
  const [weekEnding, setWeekEnding] = useState(() => getEasternDateISO());
  const [contractorName, setContractorName] = useState('Charles Willis');
  const [contractorPhone, setContractorPhone] = useState('(706) 844-8059');
  const [officePhone, setOfficePhone] = useState('(706) 237-8184');
  const [billingEmail, setBillingEmail] = useState('billing@naileditpropertysolutions.com');
  const [hourlyRate, setHourlyRate] = useState(() => String(defaultRate || 0));
  const [paymentMethod, setPaymentMethod] = useState('Check');
  const [status, setStatus] = useState('draft');
  const [checkImagePath, setCheckImagePath] = useState('');
  const [checkSignedUrl, setCheckSignedUrl] = useState('');
  const [entries, setEntries] = useState(() => [EMPTY_ENTRY()]);
  const [adjustments, setAdjustments] = useState([]);

  const customerId = customer?.id;
  const clientName = `${customer?.first_name || ''} ${customer?.last_name || ''}`.trim() || customer?.email || 'Client';

  const loadTimesheets = useCallback(async () => {
    if (!customerId) return;
    setLoadingList(true);
    const { data, error } = await supabase
      .from('legacy_timesheets')
      .select('*, customers(account_number)')
      .eq('customer_id', customerId)
      .order('week_ending', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) {
      console.error('loadTimesheets error:', error);
    } else {
      setSavedList(data || []);
    }
    setLoadingList(false);
  }, [customerId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadTimesheets();
    });
    supabase
      .from('business_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        const addr = data.business_address?.trim() || DEFAULT_BUSINESS_ADDRESS;
        const phone = data.office_phone?.trim() || '(706) 237-8184';
        const bEmail = data.billing_email?.trim() || 'billing@naileditpropertysolutions.com';
        setBusinessInfo({ business_address: addr, office_phone: phone, billing_email: bEmail });
        setOfficePhone(phone);
        setBillingEmail(bEmail);
      });
    return () => { active = false; };
  }, [loadTimesheets]);

  useEffect(() => {
    let active = true;
    if (!checkImagePath) {
      Promise.resolve().then(() => {
        if (active) setCheckSignedUrl('');
      });
      return () => { active = false; };
    }
    resolveSignedUrl(checkImagePath, 'property-records', 3600).then((url) => {
      if (active) setCheckSignedUrl(url);
    });
    return () => { active = false; };
  }, [checkImagePath]);

  function startNewTimesheet() {
    setEditingId(null);
    setTimesheetCode(generateTimesheetCode());
    setClientAccountInput(customer?.account_number || '');
    setTemplateMode('standard');
    setCycleLabel('Weekday');
    setWeekEnding(getEasternDateISO());
    setContractorName('Charles Willis');
    setContractorPhone('(706) 844-8059');
    setOfficePhone(businessInfo.office_phone);
    setBillingEmail(businessInfo.billing_email);
    setHourlyRate(String(defaultRate || 0));
    setPaymentMethod('Check');
    setStatus('draft');
    setCheckImagePath('');
    setCheckSignedUrl('');
    setEntries([EMPTY_ENTRY()]);
    setAdjustments([]);
  }

  function openSavedTimesheet(ts) {
    setEditingId(ts.id);
    setTimesheetCode(ts.timesheet_code);
    setClientAccountInput(ts.customers?.account_number || customer?.account_number || '');
    setTemplateMode(ts.template_mode === 'client' ? 'client' : 'standard');
    setCycleLabel(ts.cycle_label || 'Weekday');
    setWeekEnding(ts.week_ending || getEasternDateISO());
    setContractorName(ts.contractor_name || 'Charles Willis');
    setContractorPhone(ts.contractor_phone || '(706) 844-8059');
    setOfficePhone(ts.office_phone || businessInfo.office_phone);
    setBillingEmail(ts.billing_email || businessInfo.billing_email);
    setHourlyRate(String(ts.hourly_rate ?? defaultRate ?? 0));
    setPaymentMethod(ts.payment_method || 'Check');
    setStatus(ts.status || 'draft');
    setCheckImagePath(ts.check_image_path || '');
    setEntries(Array.isArray(ts.entries) && ts.entries.length > 0 ? ts.entries : [EMPTY_ENTRY()]);
    setAdjustments(Array.isArray(ts.adjustments) ? ts.adjustments : []);
    setSyncFeedback(null);
    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleModeSwitch(nextMode) {
    setTemplateMode(nextMode);
    if (nextMode === 'client' && cycleLabel === 'Weekday') {
      setCycleLabel('Weekend');
    } else if (nextMode === 'standard' && cycleLabel === 'Weekend') {
      setCycleLabel('Weekday');
    }
  }

  function updateEntry(idx, field, val) {
    setEntries((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [field]: val };
        if (field === 'timeIn' || field === 'timeOut') {
          const autoHrs = calcHoursFromRange(next.timeIn, next.timeOut);
          if (autoHrs !== null) {
            next.hrs = String(autoHrs);
          }
        }
        return next;
      })
    );
  }

  async function handleUploadCheck(e) {
    const file = e.target.files?.[0];
    if (!file || !customer?.id) return;
    setUploadingCheck(true);
    try {
      const sanitizedFile = await sanitizeAndWatermarkImage(file, { mode: 'public_clean' });
      const safeName = (sanitizedFile.name || file.name || 'check.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `timesheets/${customer.id}/${timesheetCode}/${Date.now()}-${safeName}`;
      const { error } = await supabase.storage.from('property-records').upload(path, sanitizedFile, {
        cacheControl: '3600',
        upsert: false,
        contentType: resolveUploadContentType(sanitizedFile),
      });
      if (error) throw error;
      setCheckImagePath(path);
      toast.success('Check image attached securely.');
    } catch (err) {
      toast.error(err?.message || 'Failed to upload check image.');
    } finally {
      setUploadingCheck(false);
      e.target.value = '';
    }
  }

  const totals = computeTimesheetTotals(entries, adjustments, hourlyRate);

  function reportSyncOutcome(syncRes, actionLabel = 'Saved timesheet') {
    if (!syncRes) return;
    if (syncRes.error) {
      const msg = `${actionLabel}, but Property History sync failed: ${syncRes.error}`;
      setSyncFeedback({ type: 'error', text: msg });
      toast.error(msg);
      return;
    }
    if (syncRes.syncedCount > 0 && syncRes.skippedCount === 0) {
      const msg = `${actionLabel} & synced ${syncRes.syncedCount} ${syncRes.syncedCount === 1 ? 'entry' : 'entries'} to Property History.`;
      setSyncFeedback({ type: 'success', text: msg });
      toast.success(msg);
      return;
    }
    if (syncRes.syncedCount > 0 && syncRes.skippedCount > 0) {
      const msg = `${actionLabel}: synced ${syncRes.syncedCount}, skipped ${syncRes.skippedCount} (${syncRes.reasons[0] || 'no matching saved property'}).`;
      setSyncFeedback({ type: 'warning', text: msg });
      toast.warning(msg);
      return;
    }
    if (syncRes.skippedCount > 0) {
      const msg = `${actionLabel} (${syncRes.skippedCount} ${syncRes.skippedCount === 1 ? 'entry' : 'entries'} skipped — ${syncRes.reasons[0] || 'select a saved property to sync'}).`;
      setSyncFeedback({ type: 'warning', text: msg });
      toast.warning(msg);
      return;
    }
    setSyncFeedback({ type: 'success', text: `${actionLabel}.` });
    toast.success(`${actionLabel}.`);
  }

  async function handleSyncSavedTimesheet(ts) {
    if (!ts?.id) return;
    setSyncingId(ts.id);
    setSyncFeedback(null);
    const syncRes = await syncTimesheetToVerifiedHistory({ customer, properties, timesheet: ts });
    reportSyncOutcome(syncRes, `Synced ${ts.timesheet_code || 'timesheet'}`);
    setSyncingId(null);
  }

  async function handleSave(nextStatus = status) {
    if (!customer?.id) return;
    if (!weekEnding) {
      toast.error('Please select a Week Ending date.');
      return;
    }
    setSaving(true);
    setSyncFeedback(null);
    try {
      const payload = {
        timesheet_code: timesheetCode,
        customer_id: customer.id,
        template_mode: templateMode,
        cycle_label: cycleLabel.trim() || (templateMode === 'client' ? 'Weekend' : 'Weekday'),
        week_ending: weekEnding,
        contractor_name: contractorName.trim() || 'Charles Willis',
        contractor_phone: contractorPhone.trim() || '(706) 844-8059',
        office_phone: officePhone.trim() || '(706) 237-8184',
        billing_email: billingEmail.trim() || 'billing@naileditpropertysolutions.com',
        entries,
        adjustments,
        hourly_rate: Number((totals.rateCents / 100).toFixed(2)),
        total_hours: totals.totalHours,
        gross_pay: totals.grossPay,
        net_total: totals.netTotal,
        payment_method: paymentMethod,
        check_image_path: checkImagePath || null,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      };

      if (editingId) {
        const { data, error } = await supabase
          .from('legacy_timesheets')
          .update(payload)
          .eq('id', editingId)
          .select('*')
          .single();
        if (error) throw error;
        setStatus(data.status);
        const [syncRes, payRes] = await Promise.all([
          syncTimesheetToVerifiedHistory({ customer, properties, timesheet: data }),
          syncTimesheetPayment({ customer, timesheet: data }),
        ]);
        if (!payRes?.ok && payRes?.error) {
          toast.error(`Payment ledger sync warning: ${payRes.error}`);
        }
        reportSyncOutcome(syncRes, `Saved timesheet (${data.status})`);
      } else {
        const { data, error } = await supabase
          .from('legacy_timesheets')
          .insert(payload)
          .select('*')
          .single();
        if (error) throw error;
        setEditingId(data.id);
        setStatus(data.status);
        const [syncRes, payRes] = await Promise.all([
          syncTimesheetToVerifiedHistory({ customer, properties, timesheet: data }),
          syncTimesheetPayment({ customer, timesheet: data }),
        ]);
        if (!payRes?.ok && payRes?.error) {
          toast.error(`Payment ledger sync warning: ${payRes.error}`);
        }
        reportSyncOutcome(syncRes, `Created timesheet (${data.status})`);
      }
      await loadTimesheets();
    } catch (err) {
      toast.error(err?.message || 'Error saving timesheet.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePrint() {
    setPrinting(true);
    await triggerPortalPrint(() => setPrinting(false));
  }

  const addressOptions = (properties || [])
    .map((p) => formatPropertyAddress(p))
    .filter(Boolean);

  function handleExportCsv() {
    if (filteredSavedList.length === 0) {
      toast.info('No timesheets to export.');
      return;
    }
    const headers = [
      'Client Account #',
      'Week Ending',
      'Cycle',
      'Mode',
      'Total Hours',
      'Hourly Rate ($)',
      'Gross Pay ($)',
      'Net Total ($)',
      'Payment Method',
      'Status',
    ];
    const rows = filteredSavedList.map((ts) => [
      ts.customers?.account_number || customer?.account_number || '—',
      ts.week_ending || '',
      ts.cycle_label || '',
      ts.template_mode || 'standard',
      Number(ts.total_hours || 0).toFixed(2),
      Number(ts.hourly_rate || 0).toFixed(2),
      Number(ts.gross_pay || 0).toFixed(2),
      Number(ts.net_total || 0).toFixed(2),
      ts.payment_method || 'Check',
      ts.status || 'draft',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `timesheets-${(customer?.account_number || 'client').replace(/[^a-zA-Z0-9_-]/g, '')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const filteredSavedList = savedList.filter((ts) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const acct = (ts.customers?.account_number || customer?.account_number || '').toLowerCase();
    return (
      acct.includes(q) ||
      (ts.week_ending || '').toLowerCase().includes(q) ||
      (ts.cycle_label || '').toLowerCase().includes(q) ||
      (ts.status || '').toLowerCase().includes(q)
    );
  });

  const currentSheetObject = {
    timesheet_code: timesheetCode,
    client_account_number: clientAccountInput || customer?.account_number || '',
    template_mode: templateMode,
    cycle_label: cycleLabel,
    week_ending: weekEnding,
    contractor_name: contractorName,
    contractor_phone: contractorPhone,
    office_phone: officePhone,
    billing_email: billingEmail,
    entries,
    adjustments,
    hourly_rate: Number(hourlyRate || 0),
    payment_method: paymentMethod,
    check_image_path: checkImagePath,
    status,
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* Saved Timesheets Strip */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#C5A059]" />
            <h3 className="m-0 text-sm font-bold uppercase tracking-wider text-white">
              Saved Weekly Timesheets ({filteredSavedList.length})
            </h3>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {savedList.length > 0 && (
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Client Account #, date, cycle..."
                aria-label="Search timesheets by Client Account #"
                className="min-h-[40px] bg-[#111111] border border-white/15 rounded-lg px-3 py-1.5 text-base sm:text-xs text-white placeholder:text-[#64748B]"
              />
            )}
            {filteredSavedList.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="btn-sm min-h-[40px] flex items-center gap-1.5"
              >
                Export CSV
              </button>
            )}
            <button
              type="button"
              onClick={startNewTimesheet}
              className="btn-sm min-h-[40px] flex items-center gap-1.5"
            >
              <Plus size={14} /> New Timesheet
            </button>
          </div>
        </div>

        {loadingList ? (
          <p className="text-xs text-[#9CA3AF] m-0">Loading saved timesheets...</p>
        ) : filteredSavedList.length === 0 ? (
          <p className="text-xs text-[#9CA3AF] m-0">
            {savedList.length === 0
              ? `No saved timesheets for ${clientName} yet. Fill out the sheet below and click Save Draft or Finalize.`
              : 'No saved timesheets match your search.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Client Account #</th>
                  <th>Week Ending</th>
                  <th>Cycle</th>
                  <th>Hours</th>
                  <th>Net Total</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredSavedList.map((ts) => {
                  const active = editingId === ts.id;
                  const acctDisplay = ts.customers?.account_number || customer?.account_number || '—';
                  return (
                    <tr
                      key={ts.id}
                      style={{ background: active ? 'rgba(197, 160, 89, 0.12)' : 'transparent' }}
                    >
                      <td className="font-mono font-bold text-[#C5A059] whitespace-nowrap">{acctDisplay}</td>
                      <td className="whitespace-nowrap">{ts.week_ending}</td>
                      <td>{ts.cycle_label}</td>
                      <td className="font-number">{Number(ts.total_hours || 0).toFixed(2)} hrs</td>
                      <td className="font-number font-bold">${Number(ts.net_total || 0).toFixed(2)}</td>
                      <td>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            ts.status === 'paid'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : ts.status === 'finalized'
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-white/10 text-[#CBD5E1]'
                          }`}
                        >
                          {ts.status}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openSavedTimesheet(ts)}
                            className="btn-sm min-h-[36px]"
                          >
                            {active ? 'Editing' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            disabled={syncingId === ts.id}
                            onClick={() => handleSyncSavedTimesheet(ts)}
                            className="btn-sm min-h-[36px] inline-flex items-center gap-1"
                            style={{ borderColor: '#C5A059', color: '#C5A059' }}
                          >
                            <RefreshCw size={12} className={syncingId === ts.id ? 'animate-spin' : ''} />
                            <span>{syncingId === ts.id ? 'Syncing...' : 'Sync to Property History'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mode Switcher & Action Bar */}
      <div ref={editorRef} className="bg-[#0A0A0A] border border-white/10 rounded-xl p-4 space-y-4">
        {editingId && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#C5A059]/15 border border-[#C5A059]/40 text-xs text-[#C5A059] font-semibold flex-wrap">
            <span>
              Editing Saved Timesheet &middot; Week Ending {weekEnding} ({status.toUpperCase()})
            </span>
            <button
              type="button"
              onClick={startNewTimesheet}
              className="text-[11px] font-bold uppercase tracking-wider text-white underline cursor-pointer"
            >
              Start New Timesheet
            </button>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex rounded-lg bg-[#111111] border border-white/15 p-1 gap-1" role="group" aria-label="Timesheet Copy Mode">
            <button
              type="button"
              onClick={() => handleModeSwitch('standard')}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer ${
                templateMode === 'standard' ? 'bg-[#C5A059] text-[#0A0A0A]' : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              Standard Copy (Weekday)
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('client')}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer ${
                templateMode === 'client' ? 'bg-[#C5A059] text-[#0A0A0A]' : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              Client Copy (Weekend)
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('draft')}
              className="btn-sm min-h-[44px] flex items-center gap-1.5"
            >
              <Save size={14} /> {saving ? 'Saving...' : 'Save Draft'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('finalized')}
              className="btn-sm min-h-[44px] flex items-center gap-1.5"
              style={{ borderColor: '#38bdf8', color: '#38bdf8' }}
            >
              <FileText size={14} /> Mark Finalized
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('paid')}
              className="btn-sm min-h-[44px] flex items-center gap-1.5"
              style={{ borderColor: '#10b981', color: '#10b981' }}
            >
              <CheckCircle2 size={14} /> Mark Paid
            </button>
            {editingId && (
              <button
                type="button"
                disabled={syncingId === editingId}
                onClick={() => handleSyncSavedTimesheet({ ...currentSheetObject, id: editingId })}
                className="btn-sm min-h-[44px] flex items-center gap-1.5"
                style={{ borderColor: '#C5A059', color: '#C5A059' }}
              >
                <RefreshCw size={14} className={syncingId === editingId ? 'animate-spin' : ''} />
                <span>{syncingId === editingId ? 'Syncing...' : 'Sync to Property History'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handlePrint}
              className="cta-button min-h-[44px] flex items-center gap-1.5"
              style={{ padding: '8px 14px', fontSize: '0.78rem' }}
            >
              <Printer size={14} /> Print / Save PDF
            </button>
          </div>
        </div>

        {syncFeedback && (
          <div
            role="status"
            className={`p-3 rounded-lg border text-xs font-semibold ${
              syncFeedback.type === 'error'
                ? 'bg-red-950/50 border-red-500/50 text-red-200'
                : syncFeedback.type === 'warning'
                  ? 'bg-amber-950/50 border-amber-500/50 text-amber-200'
                  : 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200'
            }`}
          >
            {syncFeedback.text}
          </div>
        )}

        {/* Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF] mb-1">
              Client Account #
            </label>
            <input
              type="text"
              value={clientAccountInput}
              readOnly={Boolean(customer?.account_number)}
              onChange={(e) => setClientAccountInput(e.target.value)}
              placeholder="e.g., 1010-9634 (or blank)"
              className="w-full min-h-[44px] bg-[#111111] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-sm text-[#C5A059] font-mono font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF] mb-1">
              Cycle Label
            </label>
            <input
              type="text"
              value={cycleLabel}
              onChange={(e) => setCycleLabel(e.target.value)}
              className="w-full min-h-[44px] bg-[#111111] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF] mb-1">
              Week Ending *
            </label>
            <input
              type="date"
              value={weekEnding}
              onChange={(e) => setWeekEnding(e.target.value)}
              className="w-full min-h-[44px] bg-[#111111] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-sm text-white [color-scheme:dark]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF] mb-1">
              Hourly Rate ($/hr)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={hourlyRate}
              onChange={(e) => setHourlyRate(e.target.value)}
              className="w-full min-h-[44px] bg-[#111111] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-sm text-white font-number"
            />
          </div>
        </div>

        {/* Entries List */}
        <datalist id="ts-prop-addresses">
          {addressOptions.map((addr) => (
            <option key={addr} value={addr} />
          ))}
        </datalist>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="m-0 text-xs font-bold uppercase tracking-wider text-[#C5A059]">
              Daily Time Entries ({entries.length})
            </h4>
            <button
              type="button"
              onClick={() => setEntries((prev) => [...prev, EMPTY_ENTRY()])}
              className="btn-sm min-h-[44px] flex items-center gap-1"
            >
              <Plus size={14} /> + Add Day
            </button>
          </div>

          {entries.map((row, idx) => (
            <div key={idx} className="bg-[#111111] border border-white/10 rounded-xl p-3 space-y-2.5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-[#9CA3AF] mb-1">Day &amp; Date</label>
                  <input
                    type="text"
                    placeholder="Mon 12/07"
                    value={row.dayDate}
                    onChange={(e) => updateEntry(idx, 'dayDate', e.target.value)}
                    className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-xs text-white"
                  />
                </div>
                <div className="md:col-span-4 space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-[#9CA3AF] mb-1">Job Address (Property / Unit)</label>
                  <select
                    value={
                      row.property_id
                        ? row.property_id
                        : row.address && !properties.some((p) => formatPropertyAddress(p) === row.address)
                          ? '__custom__'
                          : ''
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        setEntries((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, property_id: '', address: r.address || '' } : r))
                        );
                        return;
                      }
                      const matched = properties.find((p) => p.id === val);
                      setEntries((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                property_id: matched ? matched.id : '',
                                address: matched ? formatPropertyAddress(matched) : '',
                              }
                            : r
                        )
                      );
                    }}
                    className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-xs text-white"
                  >
                    <option value="">Select Saved Property...</option>
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatPropertyAddress(p)}
                      </option>
                    ))}
                    <option value="__custom__">Custom Address...</option>
                  </select>
                  {(!row.property_id && (row.address !== '' || properties.length === 0)) && (
                    <input
                      type="text"
                      list="ts-prop-addresses"
                      placeholder="Type custom job address..."
                      value={row.address}
                      onChange={(e) => updateEntry(idx, 'address', e.target.value)}
                      className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-xs text-white"
                    />
                  )}
                </div>
                <div className="grid grid-cols-3 md:col-span-5 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#9CA3AF] mb-1">Time In</label>
                    <input
                      type="text"
                      placeholder="8:30 AM"
                      value={row.timeIn}
                      onChange={(e) => updateEntry(idx, 'timeIn', e.target.value)}
                      className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-2.5 py-2 text-base sm:text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#9CA3AF] mb-1">Time Out</label>
                    <input
                      type="text"
                      placeholder="4:00 PM"
                      value={row.timeOut}
                      onChange={(e) => updateEntry(idx, 'timeOut', e.target.value)}
                      className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-2.5 py-2 text-base sm:text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#9CA3AF] mb-1">Hrs</label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      placeholder="0.00"
                      value={row.hrs}
                      onChange={(e) => updateEntry(idx, 'hrs', e.target.value)}
                      className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-2.5 py-2 text-base sm:text-xs text-white font-number"
                    />
                  </div>
                </div>
                <div className="md:col-span-1 flex justify-end">
                  <button
                    type="button"
                    aria-label="Remove day row"
                    onClick={() => setEntries((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : [EMPTY_ENTRY()]))}
                    className="btn-sm btn-sm--danger min-h-[44px] w-full md:w-auto flex items-center justify-center"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div>
                <AutoTextarea
                  value={row.details}
                  onChange={(e) => updateEntry(idx, 'details', e.target.value)}
                  placeholder="Task Details: Describe repairs, installations, materials used, or unit notes..."
                />
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Grid: Check Attachment + Financial Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          {/* Check Attachment (Standard Copy) */}
          <div className="bg-[#111111] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#C5A059]">
                {templateMode === 'standard' ? 'Check / Payment Attachment' : 'Client Copy Info'}
              </span>
              {templateMode === 'standard' && checkImagePath && (
                <button
                  type="button"
                  onClick={() => {
                    setCheckImagePath('');
                    setCheckSignedUrl('');
                  }}
                  className="btn-sm btn-sm--danger min-h-[36px] flex items-center gap-1 text-xs"
                >
                  <X size={13} /> Remove Image
                </button>
              )}
            </div>

            {templateMode === 'standard' ? (
              <div className="space-y-3">
                <label className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0A0A0A] hover:bg-white/5 border border-dashed border-[#C5A059]/50 text-xs font-bold uppercase tracking-wider text-[#C5A059] cursor-pointer inline-flex items-center gap-2">
                  <Upload size={14} />
                  <span>{uploadingCheck ? 'Uploading Check...' : 'Attach Check Now'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingCheck}
                    onChange={handleUploadCheck}
                  />
                </label>
                {checkSignedUrl && (
                  <div className="rounded-lg overflow-hidden border border-white/15 bg-[#0A0A0A] p-2">
                    <img
                      src={checkSignedUrl}
                      alt="Attached check preview"
                      className="max-h-44 w-auto object-contain mx-auto"
                    />
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#9CA3AF] m-0 leading-relaxed">
                Client Copy hides internal check upload controls and displays the bordered <strong className="text-white">CLIENT COPY</strong> header badge, email row, and client name (<strong className="text-white">{clientName}</strong>).
              </p>
            )}
          </div>

          {/* Financial Summary Box */}
          <div className="bg-[#111111] border border-[#C5A059]/40 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#C5A059]">Financial Summary</span>
              <span className="text-xs text-[#9CA3AF] font-number">
                {totals.totalHours.toFixed(2)} hrs @ {formatUsdFromCents(totals.rateCents)}/hr
              </span>
            </div>

            <div className="flex justify-between text-sm text-white">
              <span>Gross Pay</span>
              <strong className="font-number">{formatUsdFromCents(totals.grossPayCents)}</strong>
            </div>

            {/* Dynamic Additions & Deductions */}
            <div className="space-y-2">
              {adjustments.map((adj, i) => (
                <div key={i} className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <select
                    value={adj.type}
                    onChange={(e) => {
                      const next = [...adjustments];
                      next[i] = { ...next[i], type: e.target.value };
                      setAdjustments(next);
                    }}
                    className="min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-2.5 py-2 text-base sm:text-xs text-white"
                  >
                    <option value="add">+ Addition</option>
                    <option value="deduct">- Deduction</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Label (e.g., Bonus, Materials, Advance)"
                    value={adj.label}
                    onChange={(e) => {
                      const next = [...adjustments];
                      next[i] = { ...next[i], label: e.target.value };
                      setAdjustments(next);
                    }}
                    className="flex-1 min-w-[120px] min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-xs text-white"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={adj.amount}
                    onChange={(e) => {
                      const next = [...adjustments];
                      next[i] = { ...next[i], amount: e.target.value };
                      setAdjustments(next);
                    }}
                    className="w-28 min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-2.5 py-2 text-base sm:text-xs text-white font-number"
                  />
                  <button
                    type="button"
                    aria-label="Remove adjustment"
                    onClick={() => setAdjustments((prev) => prev.filter((_, idx2) => idx2 !== i))}
                    className="btn-sm btn-sm--danger min-h-[44px]"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}

              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setAdjustments((prev) => [...prev, { type: 'add', label: 'Bonus / Reimbursement', amount: '' }])}
                  className="btn-sm min-h-[40px] text-xs"
                >
                  + Addition / Bonus
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustments((prev) => [...prev, { type: 'deduct', label: 'Advance / Deduction', amount: '' }])}
                  className="btn-sm min-h-[40px] text-xs"
                >
                  - Deduction / Advance
                </button>
              </div>
            </div>

            <div className="border-t border-white/15 pt-3 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#9CA3AF] font-bold">NET TOTAL</div>
                <div className="text-2xl font-extrabold text-[#C5A059] font-number">
                  {formatUsdFromCents(totals.netTotalCents)}
                </div>
              </div>
              <div className="min-w-[160px]">
                <label className="block text-[10px] font-bold uppercase text-[#9CA3AF] mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-xs text-white"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>{pm}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      {printing && (
        <PrintPortal>
          <PrintableTimesheetSheet
            timesheet={currentSheetObject}
            clientName={clientName}
            clientAccountNumber={clientAccountInput || customer?.account_number || ''}
            businessAddress={businessInfo.business_address}
            checkSignedUrl={checkSignedUrl}
          />
        </PrintPortal>
      )}
    </div>
  );
}
