import { supabase } from './supabase';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const VISITOR_KEY = 'nips_visitor_id';
const SESSION_KEY = 'nips_analytics_session_id';
const SESSION_START_KEY = 'nips_analytics_started_at';

let eventQueue = [];
let flushTimer = null;
let isAdminBypass = false;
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

function getVisitorId() {
  let id = safeStorageGet(localStorage, VISITOR_KEY);
  if (!id) {
    id = crypto.randomUUID();
    safeStorageSet(localStorage, VISITOR_KEY, id);
  }
  return id;
}

function getSessionId() {
  let id = safeStorageGet(sessionStorage, SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    safeStorageSet(sessionStorage, SESSION_KEY, id);
    safeStorageSet(sessionStorage, SESSION_START_KEY, String(Date.now()));
  }
  return id;
}

function getSessionDurationSeconds() {
  const raw = safeStorageGet(sessionStorage, SESSION_START_KEY);
  const start = raw ? Number(raw) : Date.now();
  return Math.max(0, Math.round((Date.now() - start) / 1000));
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
  if (!landing) {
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

export async function refreshAdminTrackingBypass() {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      isAdminBypass = false;
      return false;
    }
    const { data } = await supabase
      .from('admin_profiles')
      .select('id')
      .eq('user_id', session.user.id)
      .maybeSingle();
    isAdminBypass = Boolean(data);
    if (isAdminBypass) {
      eventQueue = [];
    }
    return isAdminBypass;
  } catch {
    return false;
  }
}

const IGNORED_SYSTEM_PREFIXES = ['/admin', '/.well-known', '/apple-app-site-association'];
const IGNORED_SYSTEM_EXACT = new Set(['/robots.txt', '/sitemap.xml']);

function shouldSkipTracking(pathOverride) {
  const path = (pathOverride ?? window.location.pathname ?? '').toLowerCase();
  if (!path || IGNORED_SYSTEM_EXACT.has(path)) return true;
  if (IGNORED_SYSTEM_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  if (isAdminBypass) return true;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return true;
  return false;
}

export function flushAnalytics(useKeepalive = false) {
  if (shouldSkipTracking() || eventQueue.length === 0) return;

  const batch = eventQueue.splice(0, eventQueue.length);
  const sessionPayload = getSessionPayload(currentPagePath || window.location.pathname);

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
  eventQueue.push(ev);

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
    const dwell = Math.max(0, Math.round((now - currentPageEnteredAt) / 1000));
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
  if (!el || shouldSkipTracking()) return;
  const label =
    el.getAttribute('data-track') ||
    el.getAttribute('aria-label') ||
    (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) ||
    el.tagName.toLowerCase();
  const href = el.getAttribute('href') || null;

  enqueueEvent({
    event_type: 'click',
    page_path: window.location.pathname || '/',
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
    element_label: label,
  });
}

export function handlePageHideOrHidden() {
  if (!currentPagePath || shouldSkipTracking(currentPagePath)) return;
  const dwell = Math.max(0, Math.round((Date.now() - currentPageEnteredAt) / 1000));
  enqueueEvent({
    event_type: 'page_exit',
    page_path: currentPagePath,
    dwell_seconds: dwell,
  });
  flushAnalytics(true);
}
