import { supabase } from './supabase';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const VISITOR_KEY = 'nips_visitor_id';
const SESSION_KEY = 'nips_analytics_session_id';
const SESSION_START_KEY = 'nips_analytics_started_at';
const SESSION_LAST_ACTIVITY_KEY = 'nips_analytics_last_activity';
const SESSION_ACTIVE_MS_KEY = 'nips_analytics_active_ms';
const STAFF_BYPASS_HINT_KEY = 'nips_analytics_staff_bypass';

// Cap active session duration & idle gap at 30 minutes (1800s) so idle tabs never skew averages
export const MAX_INACTIVITY_MS = 30 * 60 * 1000;
export const MAX_SESSION_DURATION_SECONDS = 30 * 60;

const IGNORED_SYSTEM_PREFIXES = ['/admin', '/.well-known', '/apple-app-site-association'];
const IGNORED_SYSTEM_EXACT = new Set(['/robots.txt', '/sitemap.xml']);

export const INTERNAL_PORTAL_CLICK_LABELS = new Set([
  'command center',
  'portal navigation menu',
  'admin navigation menu',
  'close navigation menu',
  'sign out',
  'log out',
  'logout',
  'admin',
  'client portal',
  'portal sections',
  'view density',
  'compact',
  'comfortable',
]);

let eventQueue = [];
let flushTimer = null;
let isAdminBypass = false;
let adminBypassResolved = false;
let currentPagePath = null;
let currentPageEnteredAt = Date.now();
let reachedMilestones = new Set();

function safeStorageGet(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(storage, key, val) {
  try {
    storage.setItem(key, val);
  } catch {
    // Ignore private-browsing storage errors
  }
}

function safeStorageRemove(storage, key) {
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

// Synchronously honor prior staff-session hint on boot until async verification finishes
if (typeof sessionStorage !== 'undefined' && safeStorageGet(sessionStorage, STAFF_BYPASS_HINT_KEY) === '1') {
  isAdminBypass = true;
}

function getVisitorId() {
  let id = safeStorageGet(localStorage, VISITOR_KEY);
  if (!id) {
    id = crypto.randomUUID();
    safeStorageSet(localStorage, VISITOR_KEY, id);
  }
  return id;
}

function resetAnalyticsSession(now) {
  const id = crypto.randomUUID();
  safeStorageSet(sessionStorage, SESSION_KEY, id);
  safeStorageSet(sessionStorage, SESSION_START_KEY, String(now));
  safeStorageSet(sessionStorage, SESSION_LAST_ACTIVITY_KEY, String(now));
  safeStorageSet(sessionStorage, SESSION_ACTIVE_MS_KEY, '0');
  safeStorageSet(sessionStorage, 'nips_analytics_landing', window.location.pathname || '/');
  return id;
}

function touchSessionActivity() {
  const now = Date.now();
  let id = safeStorageGet(sessionStorage, SESSION_KEY);
  const lastRaw = safeStorageGet(sessionStorage, SESSION_LAST_ACTIVITY_KEY);
  const lastActivity = lastRaw ? Number(lastRaw) : 0;

  if (!id || (lastActivity > 0 && now - lastActivity > MAX_INACTIVITY_MS)) {
    id = resetAnalyticsSession(now);
    return id;
  }

  const prevActive = Number(safeStorageGet(sessionStorage, SESSION_ACTIVE_MS_KEY) || 0);
  const delta = lastActivity > 0 ? Math.max(0, Math.min(now - lastActivity, MAX_INACTIVITY_MS)) : 0;
  const nextActive = Math.min(prevActive + delta, MAX_SESSION_DURATION_SECONDS * 1000);

  safeStorageSet(sessionStorage, SESSION_ACTIVE_MS_KEY, String(nextActive));
  safeStorageSet(sessionStorage, SESSION_LAST_ACTIVITY_KEY, String(now));
  return id;
}

function getSessionId() {
  return touchSessionActivity();
}

function getSessionDurationSeconds() {
  const now = Date.now();
  const lastRaw = safeStorageGet(sessionStorage, SESSION_LAST_ACTIVITY_KEY);
  const lastActivity = lastRaw ? Number(lastRaw) : now;
  const idleDelta = Math.max(0, now - lastActivity);

  // If the tab sat idle longer than 30 min, freeze duration at recorded active time
  const storedActiveMs = Number(safeStorageGet(sessionStorage, SESSION_ACTIVE_MS_KEY) || 0);
  const extraMs = idleDelta <= MAX_INACTIVITY_MS ? idleDelta : 0;
  const totalSeconds = Math.round((storedActiveMs + extraMs) / 1000);
  return Math.max(0, Math.min(MAX_SESSION_DURATION_SECONDS, totalSeconds));
}

function detectDeviceType() {
  const ua = navigator.userAgent || '';
  const w = window.innerWidth || 1200;
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (w >= 768 && w < 1024 && 'ontouchstart' in window)) {
    return 'tablet';
  }
  if (/Mobi|Android|iPhone|iPod/i.test(ua) || w < 768) {
    return 'mobile';
  }
  return 'desktop';
}

function detectOS() {
  const ua = navigator.userAgent || '';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Other';
}

function detectBrowser() {
  const ua = navigator.userAgent || '';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua)) return 'Opera';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'Safari';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  return 'Other';
}

function getSessionPayload(exitPath) {
  const params = new URLSearchParams(window.location.search);
  const landingKey = 'nips_analytics_landing';
  let landing = safeStorageGet(sessionStorage, landingKey);
  if (!landing || isIgnoredAnalyticsPath(landing)) {
    landing = window.location.pathname || '/';
    safeStorageSet(sessionStorage, landingKey, landing);
  }

  return {
    session_id: getSessionId(),
    visitor_id: getVisitorId(),
    referrer: document.referrer || '',
    utm_source: params.get('utm_source') || '',
    utm_medium: params.get('utm_medium') || '',
    utm_campaign: params.get('utm_campaign') || '',
    landing_page: landing,
    exit_page: exitPath || window.location.pathname || '/',
    device_type: detectDeviceType(),
    os: detectOS(),
    browser: detectBrowser(),
    viewport_width: window.innerWidth || 0,
    duration_seconds: getSessionDurationSeconds(),
  };
}

export function isIgnoredAnalyticsPath(path) {
  const lower = String(path || '').trim().toLowerCase();
  if (!lower) return true;
  if (IGNORED_SYSTEM_EXACT.has(lower)) return true;
  if (IGNORED_SYSTEM_PREFIXES.some((prefix) => lower.startsWith(prefix))) return true;
  return false;
}

export function isInternalPortalClick(label, href = '', pagePath = '') {
  const normLabel = String(label || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const normHref = String(href || '').trim().toLowerCase();
  const normPath = String(pagePath || '').trim().toLowerCase();

  if (normPath.startsWith('/admin') || normPath.startsWith('/dashboard')) return true;
  if (normHref.startsWith('/admin')) return true;
  if (INTERNAL_PORTAL_CLICK_LABELS.has(normLabel)) return true;
  if (
    normLabel.includes('portal navigation') ||
    normLabel.includes('admin navigation') ||
    normLabel.includes('command center') ||
    normLabel === 'sign out' ||
    normLabel === 'log out'
  ) {
    return true;
  }
  return false;
}

export function truncateInteractionLabel(raw, maxLen = 60) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}…`;
}

function extractReadableText(el) {
  if (!el) return '';
  if (typeof document !== 'undefined' && typeof document.createTreeWalker === 'function') {
    const parts = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName?.toUpperCase();
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'NOSCRIPT') {
          return NodeFilter.FILTER_REJECT;
        }
        if (parent.closest?.('[aria-hidden="true"], svg, .sr-only')) {
          return NodeFilter.FILTER_REJECT;
        }
        const txt = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
        return txt ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    let current = walker.nextNode();
    while (current) {
      const txt = (current.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (txt) parts.push(txt);
      current = walker.nextNode();
    }
    if (parts.length > 0) {
      return parts.join(' ').replace(/\s+/g, ' ').trim();
    }
  }
  return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
}

export async function refreshAdminTrackingBypass() {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      isAdminBypass = false;
      adminBypassResolved = true;
      safeStorageRemove(sessionStorage, STAFF_BYPASS_HINT_KEY);
      if (eventQueue.length > 0) flushAnalytics(false);
      return false;
    }

    const { data, error } = await supabase
      .from('admin_profiles')
      .select('id, is_active')
      .eq('user_id', session.user.id)
      .maybeSingle();

    const isStaff = !error && Boolean(data);
    isAdminBypass = isStaff;
    adminBypassResolved = true;

    if (isAdminBypass) {
      safeStorageSet(sessionStorage, STAFF_BYPASS_HINT_KEY, '1');
      eventQueue = [];
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
    } else {
      safeStorageRemove(sessionStorage, STAFF_BYPASS_HINT_KEY);
      if (eventQueue.length > 0) flushAnalytics(false);
    }
    return isAdminBypass;
  } catch {
    adminBypassResolved = true;
    return isAdminBypass;
  }
}

function shouldSkipTracking(pathOverride) {
  const path = (pathOverride ?? window.location.pathname ?? '').toLowerCase();
  if (isIgnoredAnalyticsPath(path)) return true;
  if (isAdminBypass) return true;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return true;
  return false;
}

export function flushAnalytics(useKeepalive = false) {
  if (!adminBypassResolved || shouldSkipTracking() || eventQueue.length === 0) return;

  const batch = eventQueue
    .splice(0, eventQueue.length)
    .filter((ev) => !isIgnoredAnalyticsPath(ev.page_path));

  if (batch.length === 0) return;

  const sessionPayload = getSessionPayload(currentPagePath || window.location.pathname);
  if (isIgnoredAnalyticsPath(sessionPayload.landing_page) || isIgnoredAnalyticsPath(sessionPayload.exit_page)) {
    return;
  }

  fetch(`${SUPABASE_URL}/rest/v1/rpc/record_site_analytics`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify({
      p_session: sessionPayload,
      p_events: batch,
    }),
    keepalive: useKeepalive,
  }).catch(() => {
    // Analytics must never interrupt UX
  });
}

function enqueueEvent(ev) {
  if (shouldSkipTracking(ev.page_path)) return;
  touchSessionActivity();
  eventQueue.push(ev);

  if (!adminBypassResolved) return;

  if (eventQueue.length >= 10) {
    flushAnalytics(false);
    return;
  }

  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushAnalytics(false);
    }, 4000);
  }
}

export function trackPageChange(nextPath) {
  const now = Date.now();
  if (currentPagePath && currentPagePath !== nextPath && !shouldSkipTracking(currentPagePath)) {
    const rawDwell = Math.max(0, Math.round((now - currentPageEnteredAt) / 1000));
    const dwell = Math.min(MAX_SESSION_DURATION_SECONDS, rawDwell);
    enqueueEvent({
      event_type: 'page_exit',
      page_path: currentPagePath,
      dwell_seconds: dwell,
    });
  }

  currentPagePath = nextPath;
  currentPageEnteredAt = now;
  reachedMilestones = new Set();

  if (!shouldSkipTracking(nextPath)) {
    enqueueEvent({
      event_type: 'page_view',
      page_path: nextPath,
    });
  }
}

export function trackClickElement(el) {
  const path = window.location.pathname || '/';
  if (!el || shouldSkipTracking(path)) return;
  if (el.closest?.('.admin, .admin-shell, [data-analytics-ignore="true"]')) return;

  const rawLabel =
    el.getAttribute('data-track') ||
    el.getAttribute('aria-label') ||
    extractReadableText(el) ||
    el.tagName.toLowerCase();

  const label = truncateInteractionLabel(rawLabel, 60);
  const href = el.getAttribute('href') || null;

  if (!label || isInternalPortalClick(label, href || '', path)) return;

  enqueueEvent({
    event_type: 'click',
    page_path: path,
    element_label: label,
    target_href: href,
  });
}

export function trackScrollMilestone() {
  if (shouldSkipTracking()) return;
  const docHeight = document.documentElement.scrollHeight - window.innerHeight;
  if (docHeight <= 0) return;
  const pct = Math.round((window.scrollY / docHeight) * 100);
  for (const milestone of [25, 50, 75, 100]) {
    if (pct >= milestone && !reachedMilestones.has(milestone)) {
      reachedMilestones.add(milestone);
      enqueueEvent({
        event_type: 'scroll_depth',
        page_path: window.location.pathname || '/',
        element_label: `${milestone}%`,
        metadata: { depth: milestone },
      });
    }
  }
}

export function trackFormEvent(eventType, label) {
  if (shouldSkipTracking()) return;
  enqueueEvent({
    event_type: eventType,
    page_path: window.location.pathname || '/',
    element_label: truncateInteractionLabel(label, 60),
  });
}

export function handlePageHideOrHidden() {
  if (!currentPagePath || shouldSkipTracking(currentPagePath)) return;
  const rawDwell = Math.max(0, Math.round((Date.now() - currentPageEnteredAt) / 1000));
  const dwell = Math.min(MAX_SESSION_DURATION_SECONDS, rawDwell);
  enqueueEvent({
    event_type: 'page_exit',
    page_path: currentPagePath,
    dwell_seconds: dwell,
  });
  flushAnalytics(true);
}
