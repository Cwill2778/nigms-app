import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck,
  MapPin,
  Phone,
  Play,
  Camera,
  CheckCircle2,
  MessageSquare,
  Receipt,
  RefreshCw,
  Clock,
  AlertTriangle,
  ExternalLink,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { getEasternDateISO, formatDateSafe } from '../../utils/date';
import { formatPropertyAddress, formatPropertyCityStateZip } from '../../utils/propertyLabel';
import { maskCompletedAccessNotes } from '../../utils/accessMasking';
import { sanitizeAndWatermarkImage } from '../../utils/imageSanitizer';
import { resolveUploadContentType } from '../../utils/photoAttachments';
import { resolvePortalPropertyIdForCrmProperty } from '../../utils/verifiedHistorySync';

const REVIEW_FUNNEL_URL = 'https://www.naileditpropertysolutions.com/review';

function cleanPhoneDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `+1${digits}` : digits.startsWith('1') && digits.length === 11 ? `+${digits}` : `+${digits}`;
}

function buildSmsHref(phoneRaw, body) {
  const clean = cleanPhoneDigits(phoneRaw);
  const encoded = encodeURIComponent(body);
  return clean ? `sms:${clean}?&body=${encoded}` : `sms:?&body=${encoded}`;
}

function buildGoogleMapsHref(addressLine, cityStateZip) {
  const query = [addressLine, cityStateZip].filter(Boolean).join(', ').trim();
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function buildFieldPhotoPath(orderId, stage, ext) {
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : String(Date.now());
  return `work-orders/${orderId}/${stage}-${uniqueId}.${ext}`;
}

function formatEasternTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso)) + ' ET';
  } catch {
    return '';
  }
}

function estimateElapsedHours(clockedInAt, fallbackEstimated) {
  if (clockedInAt) {
    const elapsedMs = Math.max(0, Date.now() - new Date(clockedInAt).getTime());
    const elapsedHrs = elapsedMs / (1000 * 60 * 60);
    if (elapsedHrs >= 0.1 && elapsedHrs <= 24) {
      return String(Math.max(0.25, Math.round(elapsedHrs * 4) / 4));
    }
  }
  if (fallbackEstimated && Number(fallbackEstimated) > 0) {
    return String(Number(fallbackEstimated));
  }
  return '1';
}

export function FieldTechMode({ adminProfile = null }) {
  const roleLower = String(adminProfile?.role || '').toLowerCase();
  const isAdminRole = ['admin', 'owner', 'super_admin'].includes(roleLower);
  const techFirstName = (adminProfile?.first_name || '').trim() || 'Charles';
  const techFullName = [adminProfile?.first_name, adminProfile?.last_name].filter(Boolean).join(' ').trim() || techFirstName;

  const [scopeFilter, setScopeFilter] = useState(() => (isAdminRole ? 'all' : 'mine'));
  const [orders, setOrders] = useState([]);
  const [portalProperties, setPortalProperties] = useState([]);
  const [activeTenants, setActiveTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyMap, setBusyMap] = useState({});
  const [photoStageByOrder, setPhotoStageByOrder] = useState({});
  const [photoCountByOrder, setPhotoCountByOrder] = useState({});
  const [completingOrder, setCompletingOrder] = useState(null);
  const [completeForm, setCompleteForm] = useState({
    actualHours: '1',
    summary: '',
    logToVault: true,
    deductLaborLedger: false,
  });
  const [recentlyCompleted, setRecentlyCompleted] = useState([]);

  const todayET = getEasternDateISO();

  const loadFieldJobs = useCallback(async () => {
    setLoading(true);
    try {
      const [ordersRes, portalPropsRes, tenantsRes] = await Promise.allSettled([
        supabase
          .from('work_orders')
          .select('*, customers(id, auth_user_id, first_name, last_name, phone, email, account_number), properties(*)')
          .not('status', 'in', '("completed","cancelled","declined")')
          .order('scheduled_date', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false }),
        supabase.from('customer_properties').select('*'),
        supabase.from('property_tenants').select('*').eq('is_active', true),
      ]);

      const rawOrders =
        ordersRes.status === 'fulfilled' && !ordersRes.value.error
          ? ordersRes.value.data || []
          : [];
      setOrders(rawOrders);
      setPortalProperties(
        portalPropsRes.status === 'fulfilled' && !portalPropsRes.value.error
          ? portalPropsRes.value.data || []
          : []
      );
      setActiveTenants(
        tenantsRes.status === 'fulfilled' && !tenantsRes.value.error
          ? tenantsRes.value.data || []
          : []
      );
    } catch (err) {
      console.error('FieldTechMode load error:', err);
      toast.error('Could not load field jobs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadFieldJobs();
    });

    const channel = supabase
      .channel('admin-field-tech-mode')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders' }, () => {
        if (active) loadFieldJobs();
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [loadFieldJobs]);

  function resolveJobDetails(wo) {
    const cust = wo.customers || null;
    const crmProp = wo.properties || null;
    const directPortal = portalProperties.find((cp) => cp.id === wo.property_id) || null;
    const pairedPortal =
      directPortal ||
      (crmProp
        ? portalProperties.find(
            (cp) =>
              (crmProp.property_code && cp.property_code === crmProp.property_code) ||
              ((cp.address_line1 || '').trim().toLowerCase() === (crmProp.address_line_1 || '').trim().toLowerCase() &&
                (cp.unit_label || '').trim().toLowerCase() === (crmProp.unit_label || '').trim().toLowerCase())
          )
        : null);

    const prop = crmProp || pairedPortal || null;
    const addressLine = prop ? formatPropertyAddress(prop) : '';
    const cityStateZip = prop ? formatPropertyCityStateZip(prop) : 'Rome, GA';
    const propertyCode = crmProp?.property_code || pairedPortal?.property_code || null;

    const tenant =
      activeTenants.find(
        (t) =>
          (crmProp?.id && t.crm_property_id === crmProp.id) ||
          (wo.property_id && (t.property_id === wo.property_id || t.crm_property_id === wo.property_id)) ||
          (pairedPortal?.id && t.property_id === pairedPortal.id)
      ) || null;

    const customerName = cust
      ? [cust.first_name, cust.last_name].filter(Boolean).join(' ').trim() || cust.email || 'Client'
      : 'Client';
    const customerFirst = (cust?.first_name || customerName.split(/\s+/)[0] || 'there').trim();
    const primaryPhone =
      (tenant?.allow_direct_maintenance_contact && tenant?.phone) || cust?.phone || '';

    const schedDate = wo.scheduled_date ? String(wo.scheduled_date).slice(0, 10) : '';
    const isOverdue = Boolean(schedDate && schedDate < todayET);
    const isToday = Boolean(schedDate && schedDate === todayET);

    return {
      cust,
      crmProp,
      pairedPortal,
      prop,
      addressLine,
      cityStateZip,
      propertyCode,
      tenant,
      customerName,
      customerFirst,
      primaryPhone,
      schedDate,
      isOverdue,
      isToday,
    };
  }

  function isAssignedToMe(wo) {
    const assigned = String(wo.assigned_technician || '').trim().toLowerCase();
    if (!assigned) return false;
    const first = techFirstName.toLowerCase();
    const full = techFullName.toLowerCase();
    const email = String(adminProfile?.email || '').trim().toLowerCase();
    return (
      assigned === full ||
      assigned === first ||
      assigned.includes(first) ||
      (email && assigned === email)
    );
  }

  // Strictly show Today's & Overdue Active Work Orders (plus currently in-progress/en-route jobs)
  const todaysAndOverdueOrders = orders.filter((wo) => {
    const sched = wo.scheduled_date ? String(wo.scheduled_date).slice(0, 10) : '';
    const status = String(wo.status || '').toLowerCase();
    const isDueNow =
      !sched ||
      sched <= todayET ||
      status === 'in_progress' ||
      wo.field_status === 'en_route' ||
      wo.field_status === 'on_site';
    if (!isDueNow) return false;
    if (scopeFilter === 'mine') {
      return isAssignedToMe(wo);
    }
    return true;
  });

  function setOrderBusy(orderId, action) {
    setBusyMap((prev) => ({ ...prev, [orderId]: action }));
  }

  async function updateTechPresenceSafe(nextStatus, activeOrderId = null) {
    if (!adminProfile?.id) return;
    try {
      await supabase
        .from('tech_presence')
        .upsert(
          {
            tech_id: adminProfile.id,
            display_name: techFullName,
            status: nextStatus,
            active_work_order_id: activeOrderId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'tech_id' }
        );
    } catch {
      // Non-blocking presence update
    }
  }

  async function updateWorkOrderWithColumnFallback(orderId, fullPayload, fallbackPayload) {
    let { error } = await supabase.from('work_orders').update(fullPayload).eq('id', orderId);
    if (error && error.message?.toLowerCase().includes('column')) {
      const retry = await supabase.from('work_orders').update(fallbackPayload).eq('id', orderId);
      error = retry.error;
    }
    if (error) throw error;
  }

  // STEP 1: ON MY WAY
  async function handleOnMyWay(wo) {
    const details = resolveJobDetails(wo);
    const nowIso = new Date().toISOString();
    setOrderBusy(wo.id, 'en_route');
    try {
      await updateWorkOrderWithColumnFallback(
        wo.id,
        { field_status: 'en_route', en_route_at: nowIso, status: wo.status === 'pending' ? 'scheduled' : wo.status },
        { status: wo.status === 'pending' ? 'scheduled' : wo.status }
      );
      await updateTechPresenceSafe('en_route', wo.id);

      setOrders((prev) =>
        prev.map((item) =>
          item.id === wo.id
            ? { ...item, field_status: 'en_route', en_route_at: nowIso }
            : item
        )
      );

      const smsMessage = `Hi ${details.customerFirst}, this is ${techFirstName} with Nailed It Property Solutions. I'm on my way to ${details.addressLine || 'your property'} now — ETA is about 20–30 minutes!`;
      if (details.primaryPhone) {
        toast.success('Marked On My Way — opening pre-filled arrival text.');
        window.location.assign(buildSmsHref(details.primaryPhone, smsMessage));
      } else {
        if (details.cust?.id || details.cust?.auth_user_id) {
          await supabase.from('client_notifications').insert({
            customer_id: details.cust?.id || null,
            auth_user_id: details.cust?.auth_user_id || null,
            type: 'system',
            title: `${techFirstName} Is On The Way`,
            body: `Your technician is en route to ${details.addressLine || 'your property'} (ETA 20–30 min).`,
            target_tab: 'request',
          });
        }
        toast.success('Marked On My Way & notified client portal.');
      }
    } catch (err) {
      toast.error(err?.message || 'Could not update On My Way status.');
    } finally {
      setOrderBusy(wo.id, null);
    }
  }

  // STEP 2: START JOB (CLOCK IN)
  async function handleStartJob(wo) {
    const nowIso = new Date().toISOString();
    setOrderBusy(wo.id, 'clock_in');
    try {
      await updateWorkOrderWithColumnFallback(
        wo.id,
        {
          status: 'in_progress',
          field_status: 'on_site',
          clocked_in_at: wo.clocked_in_at || nowIso,
          assigned_technician: wo.assigned_technician || techFullName,
        },
        {
          status: 'in_progress',
          assigned_technician: wo.assigned_technician || techFullName,
        }
      );
      await updateTechPresenceSafe('on_site', wo.id);

      setOrders((prev) =>
        prev.map((item) =>
          item.id === wo.id
            ? {
                ...item,
                status: 'in_progress',
                field_status: 'on_site',
                clocked_in_at: item.clocked_in_at || nowIso,
              }
            : item
        )
      );
      toast.success(`Clocked in at ${formatEasternTime(nowIso)} — job is now In Progress.`);
    } catch (err) {
      toast.error(err?.message || 'Could not clock in to this job.');
    } finally {
      setOrderBusy(wo.id, null);
    }
  }

  // STEP 3: ADD BEFORE / AFTER PHOTOS
  async function handlePhotoSelected(wo, e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const stage = photoStageByOrder[wo.id] || 'before';
    const details = resolveJobDetails(wo);
    setOrderBusy(wo.id, 'photo');
    let uploadedCount = 0;
    let vaultLinkedCount = 0;

    try {
      let portalPropId = details.pairedPortal?.id || null;
      if (!portalPropId && details.cust && details.crmProp) {
        const resolved = await resolvePortalPropertyIdForCrmProperty(details.cust, details.crmProp);
        portalPropId = resolved?.portalPropId || null;
      }

      const existingAttachments = Array.isArray(wo.attachments) ? [...wo.attachments] : [];

      for (const file of files) {
        const sanitizedFile = await sanitizeAndWatermarkImage(file, {
          mode: 'admin_proof_of_work',
          employeeId: adminProfile?.employee_id || 'STAFF',
        });
        const ext = (sanitizedFile.name?.split('.').pop() || 'jpg').toLowerCase();
        const path = buildFieldPhotoPath(wo.id, stage, ext);
        const contentType = resolveUploadContentType(sanitizedFile);

        const { error: upErr } = await supabase.storage
          .from('property-records')
          .upload(path, sanitizedFile, { contentType });
        if (upErr) throw upErr;

        existingAttachments.push(path);
        uploadedCount += 1;

        if (portalPropId) {
          const { data: rec } = await supabase
            .from('property_records')
            .insert({
              property_id: portalPropId,
              service_type: 'Repair',
              service_date: getEasternDateISO(),
              description: `${wo.title || 'Field Service'} (${stage.toUpperCase()} photo)`,
              performed_by: wo.assigned_technician || techFullName || 'Nailed It Property Solutions',
              verified: true,
            })
            .select('id')
            .maybeSingle();

          if (rec?.id) {
            const { error: attErr } = await supabase.from('record_attachments').insert({
              record_id: rec.id,
              file_path: path,
              file_type: contentType,
              label: `${stage.toUpperCase()} - ${wo.title || 'Field Service'}`,
            });
            if (!attErr) vaultLinkedCount += 1;
          }
        }
      }

      await supabase
        .from('work_orders')
        .update({ attachments: existingAttachments })
        .eq('id', wo.id);

      setOrders((prev) =>
        prev.map((item) =>
          item.id === wo.id ? { ...item, attachments: existingAttachments } : item
        )
      );
      setPhotoCountByOrder((prev) => ({
        ...prev,
        [wo.id]: (prev[wo.id] || 0) + uploadedCount,
      }));
      setPhotoStageByOrder((prev) => ({ ...prev, [wo.id]: 'after' }));

      toast.success(
        vaultLinkedCount > 0
          ? `Uploaded ${uploadedCount} ${stage.toUpperCase()} photo${uploadedCount === 1 ? '' : 's'} & synced to client Vault.`
          : `Uploaded ${uploadedCount} ${stage.toUpperCase()} photo${uploadedCount === 1 ? '' : 's'} to work order.`
      );
    } catch (err) {
      toast.error(err?.message || 'Photo upload failed.');
    } finally {
      setOrderBusy(wo.id, null);
    }
  }

  // STEP 4: COMPLETE JOB (PROMPT ACTUAL LABOR HOURS + SYNC)
  function openCompleteModal(wo) {
    setCompletingOrder(wo);
    setCompleteForm({
      actualHours: estimateElapsedHours(wo.clocked_in_at, wo.estimated_hours),
      summary: '',
      logToVault: true,
      deductLaborLedger: false,
    });
  }

  async function handleConfirmComplete(e) {
    e.preventDefault();
    if (!completingOrder) return;
    const wo = completingOrder;
    const details = resolveJobDetails(wo);
    const hrs = Math.max(0, parseFloat(completeForm.actualHours) || 0);
    const nowIso = new Date().toISOString();

    setOrderBusy(wo.id, 'complete');
    try {
      await updateWorkOrderWithColumnFallback(
        wo.id,
        {
          status: 'completed',
          field_status: 'completed',
          completed_at: nowIso,
          actual_hours: hrs,
          labor_hours: hrs,
        },
        {
          status: 'completed',
          completed_at: nowIso,
          labor_hours: hrs,
        }
      );

      await updateTechPresenceSafe('available', null);

      // Sync verified completion summary to client's Vault (property_records)
      if (completeForm.logToVault) {
        let portalPropId = details.pairedPortal?.id || null;
        if (!portalPropId && details.cust && details.crmProp) {
          const resolved = await resolvePortalPropertyIdForCrmProperty(details.cust, details.crmProp);
          portalPropId = resolved?.portalPropId || null;
        }
        if (portalPropId) {
          const summaryNote = completeForm.summary.trim()
            ? `${wo.title || 'Service Visit'} — ${completeForm.summary.trim()}`
            : `${wo.title || 'Service Visit'} — Completed (${hrs.toFixed(2)} hrs)`;
          await supabase.from('property_records').insert({
            property_id: portalPropId,
            service_type: 'Repair',
            service_date: getEasternDateISO(),
            description: summaryNote,
            performed_by: wo.assigned_technician || techFullName || 'Nailed It Property Solutions',
            verified: true,
          });
        }
      }

      // Optionally deduct actual labor hours from client's Skilled Labor Hours Ledger
      if (completeForm.deductLaborLedger && hrs > 0 && details.cust?.id) {
        const { data: latest } = await supabase
          .from('labor_hour_transactions')
          .select('running_balance')
          .eq('customer_id', details.cust.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        const prevBalance = Number(latest?.running_balance || 0);
        const nextBalance = Number((prevBalance - hrs).toFixed(2));
        const { error: txErr } = await supabase.from('labor_hour_transactions').insert({
          customer_id: details.cust.id,
          account_number: details.cust.account_number || 'NIPS-ACCT-PENDING',
          transaction_type: 'work_order_usage',
          hours_delta: -hrs,
          cost_amount: 0,
          running_balance: nextBalance,
          work_order_id: wo.id,
          description: `Field Completion: ${wo.title || 'Work Order'} (${hrs.toFixed(2)} hrs)`,
        });
        if (txErr) {
          console.warn('Labor ledger sync warning:', txErr.message);
        }
      }

      const completedSnapshot = {
        id: wo.id,
        title: wo.title || 'Service Visit',
        customerName: details.customerName,
        customerFirst: details.customerFirst,
        primaryPhone: details.primaryPhone,
        addressLine: details.addressLine,
        actualHours: hrs,
        completedAt: nowIso,
      };
      setRecentlyCompleted((prev) => [completedSnapshot, ...prev.filter((c) => c.id !== wo.id)]);
      setOrders((prev) => prev.filter((item) => item.id !== wo.id));
      setCompletingOrder(null);
      toast.success(`Job completed (${hrs.toFixed(2)} hrs logged)!`);
    } catch (err) {
      toast.error(err?.message || 'Could not complete work order.');
    } finally {
      setOrderBusy(wo.id, null);
    }
  }

  const overdueCount = todaysAndOverdueOrders.filter((wo) => {
    const s = wo.scheduled_date ? String(wo.scheduled_date).slice(0, 10) : '';
    return Boolean(s && s < todayET);
  }).length;

  return (
    <div className="space-y-5 pb-10">
      {/* HEADER + MY JOBS / ALL ACTIVE TOGGLE */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/45 text-[#D4AF37] text-[11px] font-mono font-bold uppercase tracking-wider">
              <Truck className="w-3.5 h-3.5" />
              <span>Field Tech Mode</span>
            </span>
            <span className="text-xs font-mono text-[#9CA3AF]">
              {formatDateSafe(todayET, { weekday: 'short', month: 'short', day: 'numeric' })} (ET)
            </span>
            {overdueCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-950/60 border border-red-500/50 text-red-300 text-[10px] font-bold uppercase tracking-wider">
                <AlertTriangle className="w-3 h-3" />
                <span>{overdueCount} Overdue</span>
              </span>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-heading font-bold uppercase tracking-wider text-white m-0">
            Today&apos;s &amp; Overdue Active Jobs ({todaysAndOverdueOrders.length})
          </h2>
          <p className="text-xs text-[#CBD5E1] m-0">
            Signed in as <strong className="text-white">{techFullName}</strong> &bull; Tap actions below in sequence on site.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-[#141414] border border-white/15 p-1">
            <button
              type="button"
              onClick={() => setScopeFilter('mine')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-heading font-bold uppercase tracking-wider cursor-pointer transition-none ${
                scopeFilter === 'mine'
                  ? 'bg-[#D4AF37] text-[#0A0A0A]'
                  : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              My Jobs
            </button>
            <button
              type="button"
              onClick={() => setScopeFilter('all')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-heading font-bold uppercase tracking-wider cursor-pointer transition-none ${
                scopeFilter === 'all'
                  ? 'bg-[#D4AF37] text-[#0A0A0A]'
                  : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              All Active
            </button>
          </div>

          <button
            type="button"
            onClick={loadFieldJobs}
            disabled={loading}
            aria-label="Refresh field jobs"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-[#141414] border border-white/15 text-[#CBD5E1] hover:text-[#D4AF37] hover:border-[#D4AF37]/50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* RECENTLY COMPLETED JOBS WITH INSTANT FOLLOW-UP ACTIONS */}
      {recentlyCompleted.length > 0 && (
        <div className="space-y-3">
          {recentlyCompleted.map((done) => {
            const reviewSmsHref = buildSmsHref(
              done.primaryPhone,
              `Hi ${done.customerFirst}, thanks for choosing Nailed It Property Solutions today! We'd love your quick feedback here: ${REVIEW_FUNNEL_URL}`
            );
            return (
              <div
                key={done.id}
                className="bg-emerald-950/30 border-2 border-emerald-500/50 rounded-2xl p-4 sm:p-5 space-y-3 shadow-lg"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Completed &bull; {done.actualHours.toFixed(2)} hrs logged</span>
                    </span>
                    <h3 className="text-base sm:text-lg font-heading font-bold text-white uppercase tracking-wide m-0 mt-0.5">
                      {done.title} — {done.customerName}
                    </h3>
                    {done.addressLine && (
                      <p className="text-xs text-[#CBD5E1] m-0 mt-0.5">{done.addressLine}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRecentlyCompleted((prev) => prev.filter((c) => c.id !== done.id))}
                    aria-label="Dismiss completed card"
                    className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href={reviewSmsHref}
                    className="min-h-[48px] bg-[#D4AF37] hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-4 py-3 rounded-xl inline-flex items-center justify-center gap-2 no-underline shadow-md"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span>Text Review Link</span>
                  </a>
                  <Link
                    to="/admin/billing/invoices"
                    className="min-h-[48px] bg-[#141414] hover:bg-white/10 border border-[#D4AF37]/50 text-white font-heading font-bold uppercase tracking-wider text-xs px-4 py-3 rounded-xl inline-flex items-center justify-center gap-2 no-underline"
                  >
                    <Receipt className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <span>Open Invoice / Billing</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ACTIVE FIELD JOB CARDS */}
      {loading ? (
        <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-10 text-center text-sm text-[#CBD5E1]">
          Loading today&apos;s field schedule...
        </div>
      ) : todaysAndOverdueOrders.length === 0 ? (
        <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-10 text-center space-y-3">
          <Truck className="w-10 h-10 text-[#D4AF37]/70 mx-auto" />
          <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white m-0">
            {scopeFilter === 'mine' ? 'No Active Jobs Assigned to You Today' : 'All Caught Up for Today'}
          </h3>
          <p className="text-xs text-[#9CA3AF] max-w-md mx-auto m-0">
            {scopeFilter === 'mine'
              ? 'Switch to "All Active" above to view all scheduled or overdue team work orders.'
              : 'There are no overdue or scheduled jobs due today.'}
          </p>
          {scopeFilter === 'mine' && (
            <button
              type="button"
              onClick={() => setScopeFilter('all')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D4AF37] text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs cursor-pointer"
            >
              Show All Active Jobs
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {todaysAndOverdueOrders.map((wo) => {
            const details = resolveJobDetails(wo);
            const mapsHref = buildGoogleMapsHref(details.addressLine, details.cityStateZip);
            const isEnRoute = wo.field_status === 'en_route' || Boolean(wo.en_route_at);
            const isInProgress = wo.status === 'in_progress' || wo.field_status === 'on_site' || Boolean(wo.clocked_in_at);
            const photoStage = photoStageByOrder[wo.id] || 'before';
            const totalPhotos = (Array.isArray(wo.attachments) ? wo.attachments.length : 0);
            const sessionPhotos = photoCountByOrder[wo.id] || 0;
            const busyAction = busyMap[wo.id];
            const scopeDisplay = maskCompletedAccessNotes(
              wo.quote_scope || wo.description || 'No additional scope notes recorded.',
              wo.status
            );

            return (
              <div
                key={wo.id}
                className="bg-[#141414] border border-white/15 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl flex flex-col justify-between"
              >
                <div className="space-y-3.5">
                  {/* TOP STATUS PILLS */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {details.isOverdue && (
                        <span className="px-2.5 py-0.5 rounded-full bg-red-950/75 border border-red-500/60 text-red-200 text-[10px] font-bold uppercase tracking-wider">
                          Overdue ({formatDateSafe(details.schedDate)})
                        </span>
                      )}
                      {details.isToday && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/55 text-[#D4AF37] text-[10px] font-bold uppercase tracking-wider">
                          Today{wo.scheduled_time ? ` · ${wo.scheduled_time}` : ''}
                        </span>
                      )}
                      {isInProgress ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                          In Progress{wo.clocked_in_at ? ` · ${formatEasternTime(wo.clocked_in_at)}` : ''}
                        </span>
                      ) : isEnRoute ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-sky-950/70 border border-sky-500/50 text-sky-300 text-[10px] font-bold uppercase tracking-wider">
                          On My Way{wo.en_route_at ? ` · ${formatEasternTime(wo.en_route_at)}` : ''}
                        </span>
                      ) : null}
                      {wo.priority && wo.priority !== 'routine' && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-950/60 border border-amber-500/50 text-amber-300 text-[10px] font-bold uppercase tracking-wider">
                          {String(wo.priority).toUpperCase()}
                        </span>
                      )}
                    </div>
                    {wo.assigned_technician && (
                      <span className="text-[11px] font-mono text-[#9CA3AF]">
                        Tech: <strong className="text-white">{wo.assigned_technician}</strong>
                      </span>
                    )}
                  </div>

                  {/* CUSTOMER + TITLE */}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-heading font-bold uppercase tracking-wide text-white m-0">
                        {details.customerName}
                      </h3>
                      {details.cust?.account_number && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#0A0A0A] border border-[#D4AF37]/35 text-[#D4AF37]">
                          {details.cust.account_number}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-[#D4AF37] m-0 mt-1">
                      {wo.title || 'Maintenance Visit'}
                    </p>
                  </div>

                  {/* ADDRESS (MAPS) + PHONE (TAP-TO-CALL) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {mapsHref ? (
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[48px] bg-[#0A0A0A] hover:border-[#D4AF37]/60 border border-white/15 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-left no-underline transition-colors"
                      >
                        <MapPin className="w-5 h-5 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <span className="block text-[10px] uppercase tracking-wider font-bold text-[#9CA3AF]">
                            Directions {details.propertyCode ? `· ${details.propertyCode}` : ''}
                          </span>
                          <span className="block text-xs font-semibold text-white truncate">
                            {details.addressLine || details.cityStateZip}
                          </span>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                      </a>
                    ) : (
                      <div className="min-h-[48px] bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#9CA3AF]">
                        <MapPin className="w-4 h-4 shrink-0" />
                        <span>No property address on file</span>
                      </div>
                    )}

                    {details.primaryPhone ? (
                      <a
                        href={`tel:${cleanPhoneDigits(details.primaryPhone)}`}
                        className="min-h-[48px] bg-[#0A0A0A] hover:border-[#D4AF37]/60 border border-white/15 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 no-underline transition-colors"
                      >
                        <Phone className="w-5 h-5 text-[#D4AF37] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <span className="block text-[10px] uppercase tracking-wider font-bold text-[#9CA3AF]">
                            {details.tenant?.allow_direct_maintenance_contact && details.tenant?.phone
                              ? `Call Tenant (${details.tenant.full_name})`
                              : 'Call Customer'}
                          </span>
                          <span className="block text-xs font-number font-bold text-white truncate">
                            {details.primaryPhone}
                          </span>
                        </div>
                      </a>
                    ) : (
                      <div className="min-h-[48px] bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#9CA3AF]">
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>No phone on file</span>
                      </div>
                    )}
                  </div>

                  {/* SCOPE & NOTES */}
                  <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-3.5 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF] block">
                      Scope &amp; Field Notes
                    </span>
                    <p className="text-xs sm:text-sm text-[#e2e8f0] leading-relaxed whitespace-pre-wrap m-0 line-clamp-4">
                      {scopeDisplay}
                    </p>
                  </div>
                </div>

                {/* 4-STEP SEQUENTIAL ACTION BAR */}
                <div className="pt-3 border-t border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
                    <span className="font-bold uppercase tracking-wider">Field Workflow Steps</span>
                    <div className="inline-flex items-center gap-1.5">
                      <span>Photo tag:</span>
                      {['before', 'after'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setPhotoStageByOrder((prev) => ({ ...prev, [wo.id]: st }))}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
                            photoStage === st
                              ? 'bg-[#D4AF37] text-[#0A0A0A]'
                              : 'bg-white/10 text-[#CBD5E1]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {/* STEP 1: ON MY WAY */}
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleOnMyWay(wo)}
                      className={`min-h-[48px] px-3 py-2.5 rounded-xl font-heading font-bold uppercase tracking-wider text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                        isEnRoute
                          ? 'bg-sky-950/60 border border-sky-500/60 text-sky-200'
                          : 'bg-[#0A0A0A] hover:bg-white/5 border border-white/20 text-white'
                      }`}
                    >
                      <Truck className="w-4 h-4 shrink-0" />
                      <span>{busyAction === 'en_route' ? 'Updating...' : '1. On My Way'}</span>
                    </button>

                    {/* STEP 2: START JOB (CLOCK IN) */}
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleStartJob(wo)}
                      className={`min-h-[48px] px-3 py-2.5 rounded-xl font-heading font-bold uppercase tracking-wider text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                        isInProgress
                          ? 'bg-emerald-950/60 border border-emerald-500/60 text-emerald-200'
                          : 'bg-[#D4AF37] hover:opacity-90 text-[#0A0A0A]'
                      }`}
                    >
                      <Play className="w-4 h-4 shrink-0" />
                      <span>{busyAction === 'clock_in' ? 'Clocking In...' : isInProgress ? '2. Clocked In' : '2. Start Job'}</span>
                    </button>

                    {/* STEP 3: ADD BEFORE / AFTER PHOTOS */}
                    <label
                      className={`min-h-[48px] px-3 py-2.5 rounded-xl font-heading font-bold uppercase tracking-wider text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors border ${
                        totalPhotos > 0 || sessionPhotos > 0
                          ? 'bg-[#D4AF37]/15 border-[#D4AF37]/60 text-[#D4AF37]'
                          : 'bg-[#0A0A0A] hover:bg-white/5 border-white/20 text-white'
                      } ${busyAction ? 'opacity-50 pointer-events-none' : ''}`}
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {busyAction === 'photo'
                          ? 'Uploading...'
                          : `3. ${photoStage === 'before' ? 'Before' : 'After'} Photo${totalPhotos > 0 ? ` (${totalPhotos})` : ''}`}
                      </span>
                      <input
                        type="file"
                        accept="image/*,.heic,.heif"
                        capture="environment"
                        multiple
                        className="hidden"
                        onChange={(e) => handlePhotoSelected(wo, e)}
                      />
                    </label>

                    {/* STEP 4: COMPLETE JOB */}
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => openCompleteModal(wo)}
                      className="min-h-[48px] px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-bold uppercase tracking-wider text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-md disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>4. Complete Job</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* COMPLETE JOB MODAL (ACTUAL HOURS + SYNC) */}
      {completingOrder && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCompletingOrder(null)}
        >
          <form
            onSubmit={handleConfirmComplete}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-[#141414] border-t sm:border border-[#D4AF37]/50 rounded-t-2xl sm:rounded-2xl p-6 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#D4AF37] block">
                  Step 4 &bull; Job Sign-Off
                </span>
                <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white m-0">
                  Complete Work Order
                </h3>
                <p className="text-xs text-[#CBD5E1] m-0 mt-0.5">
                  {completingOrder.title || 'Service Visit'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletingOrder(null)}
                aria-label="Close completion modal"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-white/5 text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Actual Labor Hours Worked *</span>
                </span>
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                max="40"
                required
                value={completeForm.actualHours}
                onChange={(e) => setCompleteForm({ ...completeForm, actualHours: e.target.value })}
                className="w-full min-h-[46px] bg-[#0A0A0A] border border-white/15 rounded-xl px-3.5 py-2.5 text-base font-number font-bold text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#CBD5E1] mb-1">
                Completion Summary (Optional)
              </label>
              <textarea
                rows={3}
                value={completeForm.summary}
                onChange={(e) => setCompleteForm({ ...completeForm, summary: e.target.value })}
                placeholder="Brief summary of work completed for client Vault record..."
                className="w-full bg-[#0A0A0A] border border-white/15 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0A0A0A] border border-white/10 cursor-pointer text-xs text-white">
                <input
                  type="checkbox"
                  checked={completeForm.logToVault}
                  onChange={(e) => setCompleteForm({ ...completeForm, logToVault: e.target.checked })}
                  className="accent-[#D4AF37] w-4 h-4 shrink-0"
                />
                <span>Log verified completion entry to client&apos;s Vault (Property Records)</span>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0A0A0A] border border-white/10 cursor-pointer text-xs text-white">
                <input
                  type="checkbox"
                  checked={completeForm.deductLaborLedger}
                  onChange={(e) => setCompleteForm({ ...completeForm, deductLaborLedger: e.target.checked })}
                  className="accent-[#D4AF37] w-4 h-4 shrink-0"
                />
                <span>Deduct actual hours from client&apos;s Banked Labor Hours Ledger</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCompletingOrder(null)}
                className="min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-heading font-bold uppercase tracking-wider text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyMap[completingOrder.id])}
                className="min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-bold uppercase tracking-wider text-xs cursor-pointer shadow-md disabled:opacity-50"
              >
                {busyMap[completingOrder.id] === 'complete' ? 'Completing...' : 'Confirm Complete'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default FieldTechMode;
