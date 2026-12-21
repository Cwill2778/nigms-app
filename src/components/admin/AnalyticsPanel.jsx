import { useState, useEffect, useCallback } from 'react';
import { BarChart2, Users, Clock, LogOut, MousePointerClick, Smartphone, Globe, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  MAX_SESSION_DURATION_SECONDS,
  isIgnoredAnalyticsPath,
  isInternalPortalClick,
  truncateInteractionLabel,
} from '../../lib/analytics';

const RANGES = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
];

function isIgnoredProbePath(path) {
  if (!path) return false;
  return isIgnoredAnalyticsPath(path);
}

function capDurationSeconds(seconds) {
  return Math.max(0, Math.min(MAX_SESSION_DURATION_SECONDS, Math.round(seconds || 0)));
}

function formatCleanClickLabel(rawLabel) {
  const normalized = String(rawLabel || '')
    // Separate accidentally glued adjacent text nodes from historical clicks (e.g. "CallNow" -> "Call Now")
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  return truncateInteractionLabel(normalized || 'Unnamed click', 60);
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

function normalizeSource(session) {
  if (session.utm_source) {
    return session.utm_medium ? `${session.utm_source} / ${session.utm_medium}` : session.utm_source;
  }
  if (!session.referrer) return 'Direct';
  try {
    const url = new URL(session.referrer);
    return url.hostname.replace(/^www\./, '') || 'Direct';
  } catch {
    return session.referrer;
  }
}

export function AnalyticsPanel() {
  const [range, setRange] = useState('7d');
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [events, setEvents] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    const now = new Date();
    const since = new Date(now);
    if (range === 'today') {
      since.setHours(0, 0, 0, 0);
    } else if (range === '7d') {
      since.setDate(since.getDate() - 7);
    } else {
      since.setDate(since.getDate() - 30);
    }
    const sinceIso = since.toISOString();

    const [{ data: sessData, error: sessErr }, { data: evData, error: evErr }] = await Promise.all([
      supabase.from('site_sessions').select('*').gte('started_at', sinceIso).order('started_at', { ascending: false }).limit(2000),
      supabase.from('site_events').select('*').gte('created_at', sinceIso).order('created_at', { ascending: false }).limit(5000),
    ]);

    if (sessErr || evErr) {
      setErrorMsg(sessErr?.message || evErr?.message || 'Unable to load analytics');
    }
    setSessions(sessData || []);
    setEvents(evData || []);
    setLoading(false);
  }, [range]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchAnalytics();
    });
    return () => { active = false; };
  }, [fetchAnalytics]);

  // Exclude any historical /admin or probe sessions from visitor metrics
  const filteredSessions = sessions.filter((s) => {
    const landing = (s.landing_page || '').toLowerCase();
    const exit = (s.exit_page || '').toLowerCase();
    if (landing.startsWith('/admin') || exit.startsWith('/admin')) return false;
    if (isIgnoredProbePath(landing) && isIgnoredProbePath(exit)) return false;
    return true;
  });

  // Exclude /admin events and internal portal UI clicks from visitor metrics
  const filteredEvents = events.filter((e) => {
    if (isIgnoredProbePath(e.page_path)) return false;
    if (e.event_type === 'click' && isInternalPortalClick(e.element_label, e.target_href, e.page_path)) {
      return false;
    }
    return true;
  });

  // Summary metrics (capped at 30-min inactivity ceiling per session)
  const uniqueVisitors = new Set(filteredSessions.map((s) => s.visitor_id)).size;
  const totalSessions = filteredSessions.length;
  const avgDuration = totalSessions > 0
    ? filteredSessions.reduce((sum, s) => sum + capDurationSeconds(s.duration_seconds), 0) / totalSessions
    : 0;
  const bounceCount = filteredSessions.filter((s) => (s.page_count || 1) <= 1).length;
  const bounceRate = totalSessions > 0 ? Math.round((bounceCount / totalSessions) * 100) : 0;

  // Exit counts from sessions
  const exitMap = {};
  filteredSessions.forEach((s) => {
    const p = s.exit_page || '/';
    if (isIgnoredProbePath(p)) return;
    exitMap[p] = (exitMap[p] || 0) + 1;
  });
  const topExitPage = Object.entries(exitMap).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

  // Traffic sources
  const sourceMap = {};
  filteredSessions.forEach((s) => {
    const key = normalizeSource(s);
    if (!sourceMap[key]) sourceMap[key] = { source: key, visits: 0, totalDuration: 0 };
    sourceMap[key].visits += 1;
    sourceMap[key].totalDuration += capDurationSeconds(s.duration_seconds);
  });
  const trafficSources = Object.values(sourceMap).sort((a, b) => b.visits - a.visits);

  // Device breakdown
  const deviceCounts = { mobile: 0, tablet: 0, desktop: 0 };
  filteredSessions.forEach((s) => {
    const d = deviceCounts[s.device_type] !== undefined ? s.device_type : 'desktop';
    deviceCounts[d] += 1;
  });

  // Top clicks (cleanly space-separated and truncated)
  const clickMap = {};
  filteredEvents.filter((e) => e.event_type === 'click').forEach((e) => {
    const rawLabel = e.element_label || e.target_href || 'Unnamed click';
    const label = formatCleanClickLabel(rawLabel);
    const key = `${label}__${e.target_href || ''}`;
    if (!clickMap[key]) clickMap[key] = { label, fullLabel: rawLabel, href: e.target_href, count: 0 };
    clickMap[key].count += 1;
  });
  const topClicks = Object.values(clickMap).sort((a, b) => b.count - a.count).slice(0, 15);

  // Page performance & drop-off
  const pageMap = {};
  filteredEvents.forEach((e) => {
    const p = e.page_path || '/';
    if (isIgnoredProbePath(p)) return;
    if (!pageMap[p]) pageMap[p] = { path: p, views: 0, dwellSum: 0, dwellCount: 0, exits: exitMap[p] || 0 };
    if (e.event_type === 'page_view') {
      pageMap[p].views += 1;
    } else if (e.event_type === 'page_exit' && typeof e.dwell_seconds === 'number') {
      pageMap[p].dwellSum += capDurationSeconds(e.dwell_seconds);
      pageMap[p].dwellCount += 1;
    }
  });
  Object.keys(exitMap).forEach((p) => {
    if (!pageMap[p]) pageMap[p] = { path: p, views: 0, dwellSum: 0, dwellCount: 0, exits: exitMap[p] };
  });
  const pageRows = Object.values(pageMap)
    .map((r) => ({
      ...r,
      avgTime: r.dwellCount > 0 ? r.dwellSum / r.dwellCount : 0,
      exitRate: r.views > 0 ? Math.min(100, Math.round((r.exits / r.views) * 100)) : (r.exits > 0 ? 100 : 0),
    }))
    .sort((a, b) => b.exits - a.exits || b.views - a.views);

  return (
    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header + Date Range */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <BarChart2 size={20} color="var(--admin-accent)" />
            <span>First-Party Visitor Analytics</span>
          </h2>
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--admin-text-sub)' }}>
            Traffic sources, engagement, clicks, devices, and drop-off pages (30-min inactivity cap; excludes /admin, staff, and internal portal UI).
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`admin-subtab${range === r.id ? ' admin-subtab--active' : ''}`}
              style={{ padding: '6px 12px', fontSize: '0.76rem' }}
            >
              {r.label}
            </button>
          ))}
          <button type="button" className="btn-sm" onClick={fetchAnalytics} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <RefreshCw size={12} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ padding: '12px', borderRadius: '4px', background: 'rgba(244, 67, 54, 0.12)', border: '1px solid rgba(244, 67, 54, 0.4)', color: '#fca5a5', fontSize: '0.82rem' }}>
          {errorMsg}
        </div>
      )}

      {/* Summary KPI Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 min-w-0">
        {[
          { label: 'Unique Visitors', value: String(uniqueVisitors), icon: Users },
          { label: 'Total Sessions', value: String(totalSessions), icon: Globe },
          { label: 'Avg. Session Duration', value: formatDuration(avgDuration), icon: Clock },
          { label: 'Bounce Rate', value: `${bounceRate}%`, icon: BarChart2 },
          { label: 'Top Exit Page', value: topExitPage, icon: LogOut },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '16px', minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.8px', color: 'var(--admin-text-sub)', fontWeight: 600 }}>
                  {kpi.label}
                </span>
                <Icon size={15} color="var(--admin-accent)" />
              </div>
              {loading ? (
                <div style={{ height: '28px', width: '68%', borderRadius: '4px', background: 'rgba(255,255,255,0.08)' }} />
              ) : (
                <div style={{ fontSize: kpi.label === 'Top Exit Page' ? '1.1rem' : '1.5rem', fontWeight: 700, color: 'var(--admin-text)', fontFamily: 'var(--heading)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {kpi.value}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Traffic Sources + Device Breakdown */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px', minWidth: 0 }}>
        <div style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '18px', minWidth: 0 }}>
          <h3 style={{ margin: '0 0 12px 0' }}>Traffic Sources</h3>
          {loading ? (
            <div style={{ height: '140px', borderRadius: '4px', background: 'rgba(255,255,255,0.05)' }} />
          ) : trafficSources.length === 0 ? (
            <p className="empty-state">No sessions recorded in this date range.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="admin-table">
                <thead><tr><th>Source / Referrer</th><th>Visits</th><th>Avg. Duration</th></tr></thead>
                <tbody>
                  {trafficSources.map((src) => (
                    <tr key={src.source}>
                      <td style={{ fontWeight: 600 }}>{src.source}</td>
                      <td>{src.visits}</td>
                      <td>{formatDuration(src.totalDuration / src.visits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '18px', minWidth: 0 }}>
          <h3 style={{ margin: '0 0 12px 0', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <Smartphone size={16} color="var(--admin-accent)" />
            <span>Device Breakdown</span>
          </h3>
          {loading ? (
            <div style={{ height: '140px', borderRadius: '4px', background: 'rgba(255,255,255,0.05)' }} />
          ) : totalSessions === 0 ? (
            <p className="empty-state">No device data yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
              {[
                { key: 'mobile', label: 'Mobile', color: '#f59e0b' },
                { key: 'desktop', label: 'Desktop', color: '#3b82f6' },
                { key: 'tablet', label: 'Tablet', color: '#10b981' },
              ].map((d) => {
                const count = deviceCounts[d.key];
                const pct = totalSessions > 0 ? Math.round((count / totalSessions) * 100) : 0;
                return (
                  <div key={d.key}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '4px' }}>
                      <span style={{ fontWeight: 600 }}>{d.label}</span>
                      <span style={{ color: 'var(--admin-text-sub)' }}>{count} ({pct}%)</span>
                    </div>
                    <div style={{ height: '8px', borderRadius: '999px', background: 'var(--admin-bg)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${pct}%`, background: d.color, borderRadius: '999px' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Page Performance & Drop-off */}
      <div style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '18px', minWidth: 0 }}>
        <h3 style={{ margin: '0 0 12px 0' }}>Page Performance &amp; Drop-off</h3>
        {loading ? (
          <div style={{ height: '160px', borderRadius: '4px', background: 'rgba(255,255,255,0.05)' }} />
        ) : pageRows.length === 0 ? (
          <p className="empty-state">No page view data recorded in this date range.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="admin-table">
              <thead><tr><th>Page Path</th><th>Views</th><th>Avg. Time on Page</th><th>Exits</th><th>Exit Rate</th></tr></thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr key={row.path}>
                    <td style={{ fontWeight: 600 }}><code>{row.path}</code></td>
                    <td>{row.views}</td>
                    <td>{formatDuration(row.avgTime)}</td>
                    <td>{row.exits}</td>
                    <td style={{ color: row.exitRate >= 60 ? '#f87171' : 'var(--admin-text)' }}>{row.exitRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Top Interactions & Clicks */}
      <div style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '18px', minWidth: 0 }}>
        <h3 style={{ margin: '0 0 12px 0', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <MousePointerClick size={16} color="var(--admin-accent)" />
          <span>Top Interactions &amp; Clicks</span>
        </h3>
        {loading ? (
          <div style={{ height: '140px', borderRadius: '4px', background: 'rgba(255,255,255,0.05)' }} />
        ) : topClicks.length === 0 ? (
          <p className="empty-state">No CTA or link clicks recorded in this date range yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="admin-table">
              <thead><tr><th>Element / CTA Label</th><th>Target Link</th><th>Clicks</th></tr></thead>
              <tbody>
                {topClicks.map((c, idx) => (
                  <tr key={`${c.label}-${idx}`}>
                    <td style={{ fontWeight: 600, maxWidth: '340px' }} title={c.fullLabel || c.label}>
                      {c.label}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--admin-text-sub)' }}>{c.href || '—'}</td>
                    <td style={{ fontWeight: 700, color: 'var(--admin-accent)' }}>{c.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
