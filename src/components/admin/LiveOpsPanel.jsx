import { useState, useEffect, useCallback } from 'react';
import { Radio, MapPin, DollarSign, Wrench, Users, Clock, Navigation, Briefcase, Filter } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { SERVICE_ZONES } from '../../config/serviceZones';
import { getEasternDateISO } from '../../utils/date';
import { formatHours } from '../../utils/adminDisplay';
import {
  fetchReconciledRevenue,
  getExcludeTestAccountsPref,
  setExcludeTestAccountsPref,
  REVENUE_FILTER_EVENT,
} from '../../utils/revenueLedger';

const FEED_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'revenue', label: 'Revenue' },
  { id: 'labor_packs', label: 'Labor Packs' },
  { id: 'dispatch', label: 'Dispatch' },
  { id: 'leads', label: 'Leads' },
];

const TECH_STATUSES = [
  { id: 'available', label: 'Available', color: '#10b981', bg: 'rgba(16, 185, 129, 0.16)' },
  { id: 'en_route', label: 'En Route', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)' },
  { id: 'on_site', label: 'On Site', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.16)' },
  { id: 'off_duty', label: 'Off Duty', color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.14)' },
];

const ZONES = SERVICE_ZONES.map((z) => z.name);

const REVENUE_EVENT_TYPES = new Set(['subscription_paid', 'labor_pack_purchased', 'diagnostic_paid', 'offline_payment']);

function formatRelativeTime(iso) {
  if (!iso) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function formatMoney(cents) {
  const dollars = (cents || 0) / 100;
  return dollars.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: dollars % 1 === 0 ? 0 : 2 });
}

export function LiveOpsPanel({ adminProfile, onNavigate }) {
  const [loading, setLoading] = useState(true);
  const [feed, setFeed] = useState([]);
  const [techs, setTechs] = useState([]);
  const [openOrders, setOpenOrders] = useState([]);
  const [excludeTestAccounts, setExcludeTestAccounts] = useState(() => getExcludeTestAccountsPref());
  const [revenueSummary, setRevenueSummary] = useState({
    totalMtdCents: 0,
    todayTotalCents: 0,
    onlinePaidInvoicesCents: 0,
    offlinePaymentsCents: 0,
    subscriptionsCents: 0,
    subscriptionsEstimatedFromMrr: false,
    mtdLaborHours: 0,
    filteredPaymentRecords: [],
    testCustomerCount: 0,
    testIdSet: new Set(),
  });
  const [feedFilter, setFeedFilter] = useState('all');
  const [realtimeStatus, setRealtimeStatus] = useState('connecting'); // 'live' | 'connecting' | 'offline'

  const [myZone, setMyZone] = useState('North Rome');
  const [myJobId, setMyJobId] = useState('');
  const [captureGps, setCaptureGps] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');

  const adminProfileId = adminProfile?.id;

  useEffect(() => {
    function handleFilterSync(e) {
      if (typeof e?.detail?.excludeTestAccounts === 'boolean') {
        setExcludeTestAccounts(e.detail.excludeTestAccounts);
      }
    }
    window.addEventListener(REVENUE_FILTER_EVENT, handleFilterSync);
    return () => window.removeEventListener(REVENUE_FILTER_EVENT, handleFilterSync);
  }, []);

  const loadAll = useCallback(async () => {
    const [
      { data: feedData },
      { data: techData },
      { data: woData },
      reconciled,
    ] = await Promise.all([
      supabase.from('admin_activity_feed').select('*').order('created_at', { ascending: false }).limit(60),
      supabase.from('tech_presence').select('*').order('updated_at', { ascending: false }),
      supabase
        .from('work_orders')
        .select('id, title, status, priority, assigned_technician, scheduled_date')
        .not('status', 'in', '("completed","cancelled")')
        .order('created_at', { ascending: false }),
      fetchReconciledRevenue({ excludeTestAccounts }),
    ]);

    setFeed(feedData || []);
    setTechs(techData || []);
    setOpenOrders(woData || []);
    setRevenueSummary(reconciled);

    if (adminProfileId && techData) {
      const mine = techData.find((t) => t.tech_id === adminProfileId);
      if (mine) {
        if (mine.current_zone) setMyZone(mine.current_zone);
        setMyJobId(mine.active_work_order_id || '');
      }
    }

    setLoading(false);
  }, [adminProfileId, excludeTestAccounts]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadAll();
    });

    const channel = supabase
      .channel('admin-live-ops')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_activity_feed' }, (payload) => {
        if (payload.new) {
          setFeed((prev) => [payload.new, ...prev.filter((item) => item.id !== payload.new.id)].slice(0, 60));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tech_presence' }, () => {
        supabase.from('tech_presence').select('*').order('updated_at', { ascending: false }).then(({ data }) => {
          if (data) setTechs(data);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_records' }, () => {
        if (active) loadAll();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, () => {
        if (active) loadAll();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'billing_invoices' }, () => {
        if (active) loadAll();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders' }, () => {
        supabase
          .from('work_orders')
          .select('id, title, status, priority, assigned_technician, scheduled_date')
          .not('status', 'in', '("completed","cancelled")')
          .order('created_at', { ascending: false })
          .then(({ data }) => {
            if (active && data) setOpenOrders(data);
          });
      })
      .subscribe((status) => {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('live');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeStatus('offline');
        }
      });

    // Polling fallback every 20s in case Realtime publication isn't active yet
    const poll = setInterval(() => {
      if (active) loadAll();
    }, 20000);

    return () => {
      active = false;
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [loadAll]);

  async function handleQuickStatus(nextStatus) {
    if (!adminProfile?.id) {
      setStatusError('Your admin profile record is not linked in admin_profiles yet.');
      return;
    }
    setStatusError('');
    setUpdatingStatus(true);

    let coords = { lat: null, lng: null };
    if (captureGps && (nextStatus === 'en_route' || nextStatus === 'on_site') && 'geolocation' in navigator) {
      try {
        const pos = await new Promise((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 4000 })
        );
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      } catch {
        // Geolocation is optional; proceed without coordinates if declined/unavailable
      }
    }

    const displayName =
      [adminProfile.first_name, adminProfile.last_name].filter(Boolean).join(' ').trim() ||
      adminProfile.email ||
      'Tech';

    const { error } = await supabase.from('tech_presence').upsert({
      tech_id: adminProfile.id,
      display_name: displayName,
      status: nextStatus,
      current_zone: myZone || 'Rome',
      active_work_order_id: myJobId || null,
      last_lat: coords.lat,
      last_lng: coords.lng,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      setStatusError(error.message);
    } else {
      // Keep Dispatch work_orders assignee & status in sync with Live Ops active job
      if (myJobId && (nextStatus === 'en_route' || nextStatus === 'on_site')) {
        const selectedOrder = openOrders.find((wo) => wo.id === myJobId);
        const woUpdates = { assigned_technician: displayName };
        if (
          nextStatus === 'on_site' &&
          selectedOrder &&
          ['pending', 'scheduled'].includes(selectedOrder.status)
        ) {
          woUpdates.status = 'in_progress';
        }
        await supabase.from('work_orders').update(woUpdates).eq('id', myJobId);
      }
      loadAll();
    }
    setUpdatingStatus(false);
  }

  // Reconciled KPI calculations (identical source of truth as Billing > Invoices & AR)
  const todayIso = getEasternDateISO();
  const visibleFeed = excludeTestAccounts
    ? feed.filter((f) => !(f.customer_id && revenueSummary.testIdSet?.has(f.customer_id)))
    : feed;

  const feedOfflineIds = new Set(
    visibleFeed
      .filter((f) => f.event_type === 'offline_payment' && f.metadata?.source_id)
      .map((f) => f.metadata.source_id)
  );
  const synthesizedOfflineFeed = (revenueSummary.filteredPaymentRecords || [])
    .filter((pr) => (pr.payment_source || 'offline') !== 'stripe' && !feedOfflineIds.has(pr.source_id))
    .map((pr) => {
      const custName = `${pr.customers?.first_name || ''} ${pr.customers?.last_name || ''}`.trim() || 'Client';
      const acct = pr.client_account_number || pr.customers?.account_number;
      return {
        id: `offline-pr-${pr.id}`,
        event_type: 'offline_payment',
        title: `Offline Payment (${pr.payment_method}): ${custName}${acct ? ` (${acct})` : ''}`,
        subtitle: pr.reference_label || pr.description,
        amount_cents: pr.amount_cents || 0,
        customer_id: pr.customer_id,
        metadata: { payment_method: pr.payment_method, payment_source: pr.payment_source || 'offline' },
        created_at: pr.paid_at || pr.created_at,
      };
    });

  const unifiedFeed = [...visibleFeed, ...synthesizedOfflineFeed].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );

  const todayRevenueCents = revenueSummary.todayTotalCents;
  const mtdRevenueCents = revenueSummary.totalMtdCents;
  const mtdLaborHours = revenueSummary.mtdLaborHours;

  const activeTechsCount = techs.filter((t) => ['available', 'en_route', 'on_site'].includes(t.status)).length;

  const filteredFeed = unifiedFeed.filter((item) => {
    if (feedFilter === 'all') return true;
    if (feedFilter === 'revenue') return REVENUE_EVENT_TYPES.has(item.event_type);
    if (feedFilter === 'labor_packs') return item.event_type === 'labor_pack_purchased';
    if (feedFilter === 'dispatch') return item.event_type === 'work_order_updated' || item.event_type === 'tech_status_changed';
    if (feedFilter === 'leads') return item.event_type === 'lead_submitted';
    return true;
  });

  const orderById = Object.fromEntries(openOrders.map((o) => [o.id, o]));
  const myPresence = techs.find((t) => t.tech_id === adminProfile?.id);

  function getOrdersForTech(tech) {
    const matched = [];
    const seen = new Set();
    if (tech.active_work_order_id && orderById[tech.active_work_order_id]) {
      matched.push(orderById[tech.active_work_order_id]);
      seen.add(tech.active_work_order_id);
    }
    const techFull = (tech.display_name || '').trim().toLowerCase();
    const techFirst = techFull.split(/\s+/)[0] || '';
    if (techFull) {
      for (const wo of openOrders) {
        if (seen.has(wo.id)) continue;
        const assignee = (wo.assigned_technician || '').trim().toLowerCase();
        if (!assignee) continue;
        if (assignee === techFull || (techFirst.length >= 3 && assignee === techFirst) || assignee.startsWith(`${techFirst} `)) {
          matched.push(wo);
          seen.add(wo.id);
        }
      }
    }
    return matched;
  }

  function handleFeedClick(item) {
    if (item.work_order_id) {
      onNavigate?.('dispatch');
    } else if (item.customer_id) {
      onNavigate?.('crm');
    } else if (item.event_type === 'lead_submitted') {
      const src = item.metadata?.source;
      onNavigate?.('inbox', src === 'contact_submissions' ? 'contacts' : 'quotes');
    } else if (REVENUE_EVENT_TYPES.has(item.event_type)) {
      onNavigate?.('billing');
    }
  }

  return (
    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Live Ops — God&apos;s Eye View</h2>
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--admin-text-sub)' }}>
            Real-time revenue, leads, dispatch updates, and field technician presence.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '6px 12px',
              borderRadius: '999px',
              border: `1px solid ${excludeTestAccounts ? 'rgba(212,175,55,0.45)' : 'var(--admin-border)'}`,
              background: excludeTestAccounts ? 'rgba(212,175,55,0.1)' : 'var(--admin-panel)',
              fontSize: '0.74rem',
              fontWeight: 600,
              color: excludeTestAccounts ? '#D4AF37' : 'var(--admin-text-sub)',
              cursor: 'pointer',
              userSelect: 'none',
            }}
            title="Exclude customers flagged as test accounts (is_test) or test emails from MTD revenue totals"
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
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '6px 12px',
              borderRadius: '999px',
              border: '1px solid var(--admin-border)',
              background: 'var(--admin-panel)',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: realtimeStatus === 'live' ? '#10b981' : realtimeStatus === 'offline' ? '#f59e0b' : 'var(--admin-text-sub)',
            }}
          >
            <Radio size={14} />
            <span>{realtimeStatus === 'live' ? 'Live' : realtimeStatus === 'offline' ? 'Polling (20s)' : 'Connecting...'}</span>
          </div>
        </div>
      </div>

      {/* Top KPI Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 min-w-0">
        {[
          { label: "Today's Revenue", value: formatMoney(todayRevenueCents), icon: DollarSign, accent: '#10b981' },
          { label: 'MTD Revenue', value: formatMoney(mtdRevenueCents), icon: DollarSign, accent: 'var(--admin-accent)' },
          { label: 'Labor Pack Hrs (MTD)', value: formatHours(mtdLaborHours), icon: Clock, accent: '#3b82f6' },
          { label: 'Active Techs on Road', value: String(activeTechsCount), icon: Users, accent: '#f59e0b' },
          { label: 'Open Work Orders', value: String(openOrders.length), icon: Wrench, accent: '#ec4899' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              style={{
                background: 'var(--admin-panel)',
                border: '1px solid var(--admin-border)',
                borderRadius: '6px',
                padding: '16px',
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.8px', color: 'var(--admin-text-sub)', fontWeight: 600 }}>
                  {kpi.label}
                </span>
                <Icon size={15} color={kpi.accent} />
              </div>
              {loading ? (
                <div style={{ height: '28px', width: '70%', borderRadius: '4px', background: 'rgba(255,255,255,0.08)' }} />
              ) : (
                <div style={{ fontSize: '1.55rem', fontWeight: 700, color: 'var(--admin-text)', fontFamily: 'var(--heading)' }}>
                  {kpi.value}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Reconciled MTD Revenue Breakdown (shared with Billing > Invoices & AR) */}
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
        <span style={{ color: 'var(--admin-text-sub)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', fontSize: '0.7rem' }}>
          MTD Revenue Breakdown
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center' }}>
          <span style={{ color: 'var(--admin-text-sub)' }}>
            Online Paid Invoices:{' '}
            <strong style={{ color: '#60a5fa' }}>{loading ? '—' : formatMoney(revenueSummary.onlinePaidInvoicesCents)}</strong>
          </span>
          <span style={{ color: 'var(--admin-text-sub)' }}>
            Offline / Check Payments:{' '}
            <strong style={{ color: '#10b981' }}>{loading ? '—' : formatMoney(revenueSummary.offlinePaymentsCents)}</strong>
          </span>
          <span style={{ color: 'var(--admin-text-sub)' }}>
            Subscriptions{revenueSummary.subscriptionsEstimatedFromMrr ? ' (Active MRR)' : ''}:{' '}
            <strong style={{ color: '#D4AF37' }}>{loading ? '—' : formatMoney(revenueSummary.subscriptionsCents)}</strong>
          </span>
        </div>
      </div>

      {/* Two-column Ops Grid (60% Activity / 40% Techs on the Road) */}
      <div className="live-ops-grid">
        {/* LEFT COLUMN (60%): Live Activity Stream */}
        <div
          style={{
            gridColumn: 'span 1',
            background: 'var(--admin-panel)',
            border: '1px solid var(--admin-border)',
            borderRadius: '6px',
            padding: '18px',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
            <h3 style={{ margin: 0 }}>Live Activity Stream</h3>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {FEED_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFeedFilter(f.id)}
                  className={`admin-subtab${feedFilter === f.id ? ' admin-subtab--active' : ''}`}
                  style={{ padding: '5px 10px', fontSize: '0.74rem' }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {[1, 2, 3, 4].map((n) => (
                <div key={n} style={{ height: '58px', borderRadius: '4px', background: 'rgba(255,255,255,0.05)' }} />
              ))}
            </div>
          ) : filteredFeed.length === 0 ? (
            <p className="empty-state">No live events recorded in this filter yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '560px', overflowY: 'auto' }}>
              {filteredFeed.map((item) => {
                const isRevenue = REVENUE_EVENT_TYPES.has(item.event_type);
                const clickable = Boolean(item.work_order_id || item.customer_id || item.event_type === 'lead_submitted' || isRevenue);
                return (
                  <div
                    key={item.id}
                    onClick={() => clickable && handleFeedClick(item)}
                    style={{
                      padding: '12px 14px',
                      background: 'var(--admin-bg)',
                      border: '1px solid var(--admin-border)',
                      borderLeft: `3px solid ${isRevenue ? '#10b981' : item.event_type === 'lead_submitted' ? '#f59e0b' : 'var(--admin-accent)'}`,
                      borderRadius: '4px',
                      cursor: clickable ? 'pointer' : 'default',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '12px',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--admin-text)', wordBreak: 'break-word' }}>
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-sub)', marginTop: '3px', wordBreak: 'break-word' }}>
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                      {item.amount_cents > 0 && (
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: '999px',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            background: isRevenue ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                            color: isRevenue ? '#10b981' : '#f59e0b',
                          }}
                        >
                          {isRevenue ? `+${formatMoney(item.amount_cents)}` : formatMoney(item.amount_cents)}
                        </span>
                      )}
                      <span style={{ fontSize: '0.7rem', color: 'var(--admin-text-sub)', whiteSpace: 'nowrap' }}>
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (40%): Techs on the Road */}
        <div
          style={{
            background: 'var(--admin-panel)',
            border: '1px solid var(--admin-border)',
            borderRadius: '6px',
            padding: '18px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>Techs on the Road</h3>
            <span style={{ fontSize: '0.75rem', color: 'var(--admin-text-sub)' }}>{activeTechsCount} active</span>
          </div>

          {/* Mobile-friendly quick status switcher */}
          <div style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', color: 'var(--admin-accent)' }}>
              My Field Status {myPresence ? `(${myPresence.status.replace('_', ' ')})` : ''}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <select
                value={myZone}
                onChange={(e) => setMyZone(e.target.value)}
                aria-label="Current Zone"
                style={{ padding: '7px 8px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.78rem' }}
              >
                {ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
              </select>
              <select
                value={myJobId}
                onChange={(e) => setMyJobId(e.target.value)}
                aria-label="Active Work Order"
                style={{ padding: '7px 8px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.78rem' }}
              >
                <option value="">No active job</option>
                {openOrders.map((wo) => <option key={wo.id} value={wo.id}>{wo.title}</option>)}
              </select>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', color: 'var(--admin-text-sub)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={captureGps}
                onChange={(e) => setCaptureGps(e.target.checked)}
                style={{ margin: 0 }}
              />
              <Navigation size={12} />
              <span>Capture GPS on En Route / On Site</span>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
              {TECH_STATUSES.map((st) => {
                const isCurrent = myPresence?.status === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleQuickStatus(st.id)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '4px',
                      border: `1px solid ${isCurrent ? st.color : 'var(--admin-border)'}`,
                      background: isCurrent ? st.bg : 'var(--admin-panel)',
                      color: isCurrent ? st.color : 'var(--admin-text)',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      textTransform: 'uppercase',
                      letterSpacing: '0.5px',
                    }}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
            {statusError && <p style={{ margin: 0, fontSize: '0.75rem', color: '#f44336' }}>{statusError}</p>}
          </div>

          {/* Live Tech Presence List */}
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {[1, 2].map((n) => (
                <div key={n} style={{ height: '64px', borderRadius: '4px', background: 'rgba(255,255,255,0.05)' }} />
              ))}
            </div>
          ) : techs.length === 0 ? (
            <p className="empty-state">No technicians registered in tech_presence yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {techs.map((tech) => {
                const meta = TECH_STATUSES.find((s) => s.id === tech.status) || TECH_STATUSES[3];
                const techOrders = getOrdersForTech(tech);
                return (
                  <div
                    key={tech.tech_id}
                    style={{
                      padding: '12px',
                      background: 'var(--admin-bg)',
                      border: '1px solid var(--admin-border)',
                      borderRadius: '4px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <strong style={{ fontSize: '0.88rem', color: 'var(--admin-text)' }}>{tech.display_name}</strong>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          color: meta.color,
                          background: meta.bg,
                          textTransform: 'uppercase',
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', color: 'var(--admin-text-sub)', flexWrap: 'wrap', gap: '6px' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <MapPin size={12} /> {tech.current_zone || 'Rome'}
                        {tech.last_lat && tech.last_lng ? ` (${tech.last_lat.toFixed(3)}, ${tech.last_lng.toFixed(3)})` : ''}
                      </span>
                      <span>Checked in {formatRelativeTime(tech.updated_at)}</span>
                    </div>
                    {techOrders.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '2px' }}>
                        {techOrders.slice(0, 3).map((wo) => {
                          const woOverdue = wo.status === 'in_progress' && wo.scheduled_date && wo.scheduled_date < todayIso;
                          return (
                            <button
                              key={wo.id}
                              type="button"
                              onClick={() => onNavigate?.('dispatch')}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                padding: 0,
                                textAlign: 'left',
                                cursor: 'pointer',
                                fontSize: '0.76rem',
                                color: 'var(--admin-accent)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                flexWrap: 'wrap',
                              }}
                            >
                              <Briefcase size={12} style={{ flexShrink: 0 }} />
                              <span>{wo.title}</span>
                              {woOverdue && (
                                <span style={{ fontSize: '0.62rem', padding: '1px 5px', borderRadius: '3px', background: '#dc2626', color: '#fff', fontWeight: 700 }}>
                                  OVERDUE
                                </span>
                              )}
                            </button>
                          );
                        })}
                        {techOrders.length > 3 && (
                          <span style={{ fontSize: '0.7rem', color: 'var(--admin-text-sub)' }}>
                            +{techOrders.length - 3} more assigned in Dispatch
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
