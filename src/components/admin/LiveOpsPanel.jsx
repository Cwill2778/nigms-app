import { useState, useEffect, useCallback } from 'react';
import { Radio, MapPin, DollarSign, Wrench, Users, Clock, Navigation, Briefcase } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { SERVICE_ZONES } from '../../config/serviceZones';
import { getTierMeta } from '../../utils/tier';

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
  const [paidInvoices, setPaidInvoices] = useState([]);
  const [offlinePayments, setOfflinePayments] = useState([]);
  const [mtdLaborHours, setMtdLaborHours] = useState(0);
  const [mtdLaborPackCents, setMtdLaborPackCents] = useState(0);
  const [activeSubMrrCents, setActiveSubMrrCents] = useState(0);
  const [feedFilter, setFeedFilter] = useState('all');
  const [realtimeStatus, setRealtimeStatus] = useState('connecting'); // 'live' | 'connecting' | 'offline'

  const [myZone, setMyZone] = useState('North Rome');
  const [myJobId, setMyJobId] = useState('');
  const [captureGps, setCaptureGps] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');

  const adminProfileId = adminProfile?.id;

  const loadAll = useCallback(async () => {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [
      { data: feedData },
      { data: techData },
      { data: woData },
      { data: blockData },
      { data: invData },
      { data: offlinePayData },
      { data: subCustData },
    ] = await Promise.all([
      supabase.from('admin_activity_feed').select('*').order('created_at', { ascending: false }).limit(60),
      supabase.from('tech_presence').select('*').order('updated_at', { ascending: false }),
      supabase.from('work_orders').select('id, title, status, priority').not('status', 'in', '("completed","cancelled")').order('created_at', { ascending: false }),
      supabase.from('labor_block_purchases').select('total_hours, amount_cents, created_at').gte('created_at', startOfMonth.toISOString()),
      supabase.from('billing_invoices').select('amount_cents, billed_at, stripe_invoice_id, invoice_number').eq('status', 'paid').gte('billed_at', startOfMonth.toISOString()),
      supabase.from('payment_records').select('*, customers(first_name, last_name, account_number)').eq('status', 'paid').gte('paid_at', startOfMonth.toISOString()).order('paid_at', { ascending: false }),
      supabase.from('customers').select('subscription_tier, status').neq('subscription_tier', 'none'),
    ]);

    setFeed(feedData || []);
    setTechs(techData || []);
    setOpenOrders(woData || []);
    setPaidInvoices(invData || []);
    setOfflinePayments(offlinePayData || []);
    const hoursSum = (blockData || []).reduce((acc, row) => acc + (Number(row.total_hours) || 0), 0);
    setMtdLaborHours(hoursSum);

    const packPriceByHours = { 5: 35000, 10: 70000, 20: 140000 };
    const packCents = (blockData || []).reduce((acc, row) => {
      if (row.amount_cents) return acc + Number(row.amount_cents);
      return acc + (packPriceByHours[Number(row.total_hours)] || 0);
    }, 0);
    setMtdLaborPackCents(packCents);

    const mrrCents = (subCustData || []).reduce((acc, c) => {
      if (c.status && c.status !== 'active') return acc;
      return acc + getTierMeta(c.subscription_tier).priceCents;
    }, 0);
    setActiveSubMrrCents(mrrCents);

    if (adminProfileId && techData) {
      const mine = techData.find((t) => t.tech_id === adminProfileId);
      if (mine) {
        if (mine.current_zone) setMyZone(mine.current_zone);
        if (mine.active_work_order_id) setMyJobId(mine.active_work_order_id);
      }
    }

    setLoading(false);
  }, [adminProfileId]);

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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders' }, () => {
        supabase
          .from('work_orders')
          .select('id, title, status, priority')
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
      loadAll();
    }
    setUpdatingStatus(false);
  }

  // Live KPI calculations
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const invoiceTodayCents = paidInvoices.reduce((sum, inv) => {
    return new Date(inv.billed_at).getTime() >= startOfToday ? sum + (inv.amount_cents || 0) : sum;
  }, 0);
  const invoiceMtdCents = paidInvoices.reduce((sum, inv) => sum + (inv.amount_cents || 0), 0);

  // Deduplicate offlinePayments against billing_invoices so nothing is double-counted
  const dedupedOffline = offlinePayments.filter(
    (pr) =>
      !paidInvoices.some(
        (bi) =>
          (pr.invoice_id && bi.stripe_invoice_id === `offline-${pr.invoice_id}`) ||
          (pr.reference_label && bi.invoice_number === pr.reference_label)
      )
  );
  const offlineTodayCents = dedupedOffline.reduce((sum, pr) => {
    const ts = new Date(pr.paid_at || pr.created_at).getTime();
    return ts >= startOfToday ? sum + (pr.amount_cents || 0) : sum;
  }, 0);
  const offlineMtdCents = dedupedOffline.reduce((sum, pr) => sum + (pr.amount_cents || 0), 0);

  const feedOfflineIds = new Set(
    feed
      .filter((f) => f.event_type === 'offline_payment' && f.metadata?.source_id)
      .map((f) => f.metadata.source_id)
  );
  const synthesizedOfflineFeed = dedupedOffline
    .filter((pr) => !feedOfflineIds.has(pr.source_id))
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

  const unifiedFeed = [...feed, ...synthesizedOfflineFeed].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );

  const stripeTodayCents = Math.max(
    feed
      .filter((f) => f.event_type !== 'offline_payment' && REVENUE_EVENT_TYPES.has(f.event_type) && f.amount_cents && new Date(f.created_at).getTime() >= startOfToday)
      .reduce((s, f) => s + f.amount_cents, 0),
    invoiceTodayCents
  );
  const stripeMtdCents = Math.max(
    feed
      .filter((f) => f.event_type !== 'offline_payment' && REVENUE_EVENT_TYPES.has(f.event_type) && f.amount_cents && new Date(f.created_at).getTime() >= startOfMonth)
      .reduce((s, f) => s + f.amount_cents, 0),
    invoiceMtdCents
  );

  const todayRevenueCents = stripeTodayCents + offlineTodayCents;
  const collectedMtdCents = stripeMtdCents + offlineMtdCents;
  const mtdRevenueCents = collectedMtdCents > 0 ? collectedMtdCents : (activeSubMrrCents + mtdLaborPackCents);

  const activeTechsCount = techs.filter((t) => ['available', 'en_route', 'on_site'].includes(t.status)).length;

  const filteredFeed = unifiedFeed.filter((item) => {
    if (feedFilter === 'all') return true;
    if (feedFilter === 'revenue') return REVENUE_EVENT_TYPES.has(item.event_type);
    if (feedFilter === 'labor_packs') return item.event_type === 'labor_pack_purchased';
    if (feedFilter === 'dispatch') return item.event_type === 'work_order_updated' || item.event_type === 'tech_status_changed';
    if (feedFilter === 'leads') return item.event_type === 'lead_submitted';
    return true;
  });

  const orderTitleById = Object.fromEntries(openOrders.map((o) => [o.id, o.title]));
  const myPresence = techs.find((t) => t.tech_id === adminProfile?.id);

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

      {/* Top KPI Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 min-w-0">
        {[
          { label: "Today's Revenue", value: formatMoney(todayRevenueCents), icon: DollarSign, accent: '#10b981' },
          { label: 'MTD Revenue', value: formatMoney(mtdRevenueCents), icon: DollarSign, accent: 'var(--admin-accent)' },
          { label: 'Labor Pack Hrs (MTD)', value: `${mtdLaborHours} hrs`, icon: Clock, accent: '#3b82f6' },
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
                const jobTitle = tech.active_work_order_id ? orderTitleById[tech.active_work_order_id] : null;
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
                    {jobTitle && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--admin-accent)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Briefcase size={12} /> {jobTitle}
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
