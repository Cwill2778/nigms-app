import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  LayoutDashboard, Inbox, Wrench, Users, ShieldCheck, Box, CreditCard,
  UserCog, FileText, Settings as SettingsIcon, ExternalLink, Search, X, Trash2, UserPlus, Radio, BarChart2,
  Eye, EyeOff, Copy, Phone, MapPin, ArrowLeft, LayoutGrid, ChevronDown, LogOut
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { resolveSignedUrlsBatch } from '../lib/storageUrls';
import { subscribeToPush, registerServiceWorker } from '../lib/pushNotifications';
import { WorkOrdersPanel } from './AdminWorkOrders';
import { AssetsPanel } from './AdminAssets';
import { PropertyRecordsPanel } from '../components/admin/PropertyRecordsPanel';
import { LiveOpsPanel } from '../components/admin/LiveOpsPanel';
import { AnalyticsPanel as SiteAnalyticsPanel } from '../components/admin/AnalyticsPanel';
import { CustomerInvoicesTab } from '../components/admin/CustomerInvoicesTab';
import { CustomerLaborLedgerTab } from '../components/admin/CustomerLaborLedgerTab';
import { GlobalInvoicesTab } from '../components/admin/GlobalInvoicesTab';
import { CustomerWorkOrdersTab } from '../components/admin/CustomerWorkOrdersTab';
import { CustomerPropertyHistoryTab } from '../components/admin/CustomerPropertyHistoryTab';
import { ChargeClientModal } from '../components/admin/ChargeClientModal';
import { LegacyWeeklyTimesheet } from '../components/admin/LegacyWeeklyTimesheet';
import { WelcomeOnboardingModal } from '../components/WelcomeOnboardingModal';
import { AdminMessagesMenu, AdminNotificationsMenu } from '../components/admin/AdminTopBarMenus';
import { AdminPropertyProfileView } from '../components/admin/AdminPropertyProfileView';
import { markAdminChatSeen } from '../utils/adminChatSync';
import { SERVICE_ZONES, getZoneId } from '../config/serviceZones';
import { resolvePortalProfileId } from '../utils/portalSync';
import { normalizeTier, getTierMeta } from '../utils/tier';
import { getEffectiveHourlyRate, STANDARD_HOURLY_RATE } from '../utils/pricing';
import { formatPropertyAddress, isMultiUnitProperty } from '../utils/propertyLabel';
import './Admin.css';

const NAV_GROUPS = [
  {
    label: 'Operations',
    items: [
      { id: 'live-ops', label: 'Live Ops', icon: Radio },
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'analytics', label: 'Analytics', icon: BarChart2 },
      { id: 'inbox', label: 'Inbox', icon: Inbox },
      { id: 'dispatch', label: 'Dispatch', icon: Wrench },
    ],
  },
  {
    label: 'Clients & Property',
    items: [
      { id: 'crm', label: 'CRM', icon: Users },
      { id: 'records', label: 'Records', icon: ShieldCheck },
      { id: 'assets', label: 'Assets', icon: Box },
    ],
  },
  {
    label: 'Business',
    items: [
      { id: 'billing', label: 'Billing', icon: CreditCard },
      { id: 'team', label: 'Team', icon: UserCog },
      { id: 'content', label: 'Content', icon: FileText },
      { id: 'settings', label: 'Settings', icon: SettingsIcon },
    ],
  },
];

const VALID_TABS = new Set(['live-ops', 'dashboard', 'analytics', 'inbox', 'dispatch', 'crm', 'records', 'assets', 'billing', 'team', 'content', 'settings']);

function Admin() {
  const location = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [adminProfile, setAdminProfile] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [loading, setLoading] = useState(true);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const searchRef = useRef(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const [error, setError] = useState('');
  const [pushEnabled, setPushEnabled] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted');
  const [newLeadCount, setNewLeadCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [selectedChatConvoId, setSelectedChatConvoId] = useState(null);
  const [focusCustomerId, setFocusCustomerId] = useState(null);
  const [staffOnboardingDismissed, setStaffOnboardingDismissed] = useState(false);
  const [savingStaffOnboarding, setSavingStaffOnboarding] = useState(false);
  const [viewDensity, setViewDensity] = useState(() => {
    try {
      return localStorage.getItem('nips_admin_density') === 'compact' ? 'compact' : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });
  const navMenuRef = useRef(null);

  function setAdminDensity(next) {
    setViewDensity(next);
    try {
      localStorage.setItem('nips_admin_density', next);
    } catch {
      // Ignore storage errors
    }
  }

  const pathSegments = location.pathname.replace(/^\/admin\/?/, '').split('/').filter(Boolean);
  const activePropertyId = pathSegments[0] === 'properties' && pathSegments[1]
    ? decodeURIComponent(pathSegments[1])
    : null;
  const tab = activePropertyId ? 'crm' : (VALID_TABS.has(pathSegments[0]) ? pathSegments[0] : 'live-ops');
  const subtab = activePropertyId ? '' : (pathSegments[1] || '');
  const activeNavItem = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === tab);
  const activeNavLabel = activeNavItem?.label || 'Command Center';
  const ActiveNavIcon = activeNavItem?.icon || LayoutGrid;

  function goToTab(nextTab, nextSubtab = '') {
    navigate(nextSubtab ? `/admin/${nextTab}/${nextSubtab}` : `/admin/${nextTab}`);
  }

  async function handleCompleteStaffOnboarding() {
    const nowIso = new Date().toISOString();
    setSavingStaffOnboarding(true);
    setStaffOnboardingDismissed(true);
    setAdminProfile((prev) => (prev ? { ...prev, onboarding_completed_at: nowIso } : prev));
    try {
      if (session?.user?.id) {
        localStorage.setItem(`nips_staff_onboarding_${session.user.id}`, '1');
      }
    } catch {
      // Ignore storage errors
    }
    try {
      await supabase.rpc('complete_staff_onboarding');
    } catch (err) {
      console.warn('complete_staff_onboarding warning:', err);
    } finally {
      setSavingStaffOnboarding(false);
    }
  }

  const fetchAdminProfile = useCallback(async (user) => {
    const { data } = await supabase
      .from('admin_profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    const allowedRoles = ['admin', 'owner', 'super_admin', 'dispatcher', 'technician', 'worker'];
    if (data && data.is_active === false) {
      setAdminProfile(null);
      setIsAdminUser(false);
      setAuthChecked(true);
      setError('Access revoked. Please contact an administrator.');
      toast.error('Your staff access has been revoked.');
      await supabase.auth.signOut();
      return;
    }

    if (data && allowedRoles.includes((data.role || '').toLowerCase())) {
      if (user?.user_metadata?.needs_password_setup === true && !data.password_set_at) {
        setAdminProfile(data);
        setIsAdminUser(false);
        setAuthChecked(true);
        navigate('/set-password', { replace: true });
        return;
      }
      setAdminProfile(data);
      setIsAdminUser(true);
      setAuthChecked(true);
    } else {
      setAdminProfile(null);
      setIsAdminUser(false);
      setAuthChecked(true);
      navigate('/dashboard', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data: { session: s } }) => {
      if (!active) return;
      setSession(s);
      if (s) {
        await fetchAdminProfile(s.user);
      } else {
        setAuthChecked(true);
      }
      if (active) setLoading(false);
    }).catch((err) => {
      console.error('Admin auth session check failed:', err);
      if (active) {
        setAuthChecked(true);
        setLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, s) => {
      if (!active) return;
      setSession(s);
      if (s) {
        await fetchAdminProfile(s.user);
      } else {
        setAdminProfile(null);
        setIsAdminUser(false);
        setAuthChecked(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [fetchAdminProfile]);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
      if (navMenuOpen && navMenuRef.current && !navMenuRef.current.contains(e.target)) {
        setNavMenuOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNavMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [navMenuOpen]);

  // Global header search across customers, quotes, and contact forms
  useEffect(() => {
    let active = true;
    const q = globalSearch.trim();
    if (!session || q.length < 2) {
      Promise.resolve().then(() => {
        if (!active) return;
        setSearchResults([]);
        setIsSearching(false);
      });
      return () => { active = false; };
    }
    Promise.resolve().then(() => {
      if (active) setIsSearching(true);
    });
    const timer = setTimeout(async () => {
      const searchCrmProperties = async () => {
        const res = await supabase
          .from('properties')
          .select('*')
          .or(`property_code.ilike.%${q}%,address_line_1.ilike.%${q}%,city.ilike.%${q}%,unit_label.ilike.%${q}%`)
          .limit(6);
        if (!res.error) return res.data || [];
        const fallback = await supabase
          .from('properties')
          .select('*')
          .or(`address_line_1.ilike.%${q}%,city.ilike.%${q}%`)
          .limit(6);
        return fallback.data || [];
      };
      const searchPortalProperties = async () => {
        const res = await supabase
          .from('customer_properties')
          .select('*')
          .or(`property_code.ilike.%${q}%,address_line1.ilike.%${q}%,label.ilike.%${q}%,city.ilike.%${q}%`)
          .limit(6);
        if (!res.error) return res.data || [];
        const fallback = await supabase
          .from('customer_properties')
          .select('*')
          .or(`address_line1.ilike.%${q}%,label.ilike.%${q}%`)
          .limit(6);
        return fallback.data || [];
      };

      const [{ data: custs }, crmProps, portalProps, { data: quotes }, { data: contacts }] = await Promise.all([
        supabase
          .from('customers')
          .select('id, first_name, last_name, email, account_number, phone')
          .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%,account_number.ilike.%${q}%,phone.ilike.%${q}%`)
          .limit(6),
        searchCrmProperties(),
        searchPortalProperties(),
        supabase.from('name_your_price').select('id, customer_name, offered_price').ilike('customer_name', `%${q}%`).limit(3),
        supabase.from('contact_submissions').select('id, name, phone, email').or(`name.ilike.%${q}%,email.ilike.%${q}%`).limit(3),
      ]);

      // Deduplicate properties that share property_code or street+unit across both tables
      const seenPropKeys = new Set();
      const propResults = [];
      for (const p of [...crmProps, ...portalProps]) {
        const dedupKey = p.property_code
          ? `code:${p.property_code.toLowerCase()}`
          : `addr:${(p.address_line_1 || p.address_line1 || '').trim().toLowerCase()}|${(p.unit_label || '').trim().toLowerCase()}`;
        if (seenPropKeys.has(dedupKey)) continue;
        seenPropKeys.add(dedupKey);
        propResults.push({
          id: `p-${p.id}`,
          type: 'Property',
          label: p.property_code ? `${p.property_code} · ${formatPropertyAddress(p)}` : formatPropertyAddress(p),
          sub: [p.city, p.state, p.zone || p.area].filter(Boolean).join(' · ') || 'Property Profile',
          path: `/admin/properties/${encodeURIComponent(p.id)}`,
        });
      }

      const results = [
        ...propResults.slice(0, 6),
        ...(custs || []).map((c) => ({
          id: `c-${c.id}`,
          type: 'Customer',
          label: `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.email,
          sub: [c.account_number, c.email].filter(Boolean).join(' · '),
          queryValue: c.email || `${c.first_name || ''} ${c.last_name || ''}`.trim(),
          tab: 'crm',
          subtab: '',
        })),
        ...(quotes || []).map((qt) => ({
          id: `q-${qt.id}`,
          type: 'Quote',
          label: qt.customer_name,
          sub: `$${((qt.offered_price || 0) / 100).toFixed(0)} Budget Quote`,
          tab: 'inbox',
          subtab: 'quotes',
        })),
        ...(contacts || []).map((ct) => ({
          id: `ct-${ct.id}`,
          type: 'Contact',
          label: ct.name,
          sub: ct.phone || ct.email || 'Contact Form',
          tab: 'inbox',
          subtab: 'contacts',
        })),
      ];
      if (!active) return;
      setSearchResults(results);
      setIsSearching(false);
      setSearchOpen(true);
    }, 250);
    return () => clearTimeout(timer);
  }, [globalSearch, session]);

  async function enableDispatchAlerts() {
    await registerServiceWorker();
    if (!('Notification' in window)) return;
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      if ('PushManager' in window && import.meta.env.VITE_VAPID_PUBLIC_KEY) {
        await subscribeToPush();
      }
      setPushEnabled(true);
    }
  }

  // Realtime listener for new leads (no auto permission prompt on sign-in)
  useEffect(() => {
    if (!session) return;

    const channel = supabase
      .channel('admin-nyp')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'name_your_price' }, (payload) => {
        setNewLeadCount((c) => c + 1);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          navigator.serviceWorker?.getRegistration().then((reg) => {
            if (reg) {
              reg.showNotification('New Lead!', {
                body: `${payload.new.customer_name} submitted a $${(payload.new.offered_price / 100).toFixed(0)} offer`,
                icon: '/favicon.jpg',
                tag: 'nyp-' + payload.new.id,
                data: { url: '/admin/inbox/quotes' },
              });
            }
          });
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [session]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setResetMessage('');
    setAuthSubmitting(true);
    try {
      const { error: loginErr } = await supabase.auth.signInWithPassword({ email, password });
      if (loginErr) setError(loginErr.message);
    } catch (err) {
      setError(err?.message || 'Unable to sign in right now. Please check your connection and try again.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!email.trim()) {
      setError('Enter your business email first to send a password reset link.');
      return;
    }
    setError('');
    setResetMessage('');
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/login?reset=true`,
    });
    if (resetErr) {
      setError(resetErr.message);
    } else {
      setResetMessage('Password reset email sent. Check your inbox.');
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    await supabase.auth.signOut();
    setLoggingOut(false);
    navigate('/admin/login', { replace: true });
  };

  if (loading || (session && !authChecked)) {
    return <div className="admin"><p>Verifying access...</p></div>;
  }

  if (!session) {
    return (
      <div className="admin-login">
        <div className="admin-login-badge">🔒</div>
        <h1>Admin Portal</h1>
        <p>Nailed It Property Solutions — Authorized Personnel Only</p>
        <form onSubmit={handleLogin}>
          <input type="email" placeholder="Business Email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <div style={{ position: 'relative', width: '100%' }}>
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              style={{ width: '100%', paddingRight: '40px' }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--admin-text-sub)', cursor: 'pointer', padding: '4px' }}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {error && <p className="admin-error">{error}</p>}
          {resetMessage && <p style={{ color: '#10b981', fontSize: '0.82rem', margin: '4px 0' }}>{resetMessage}</p>}
          <button type="submit" className="cta-button" disabled={authSubmitting}>
            {authSubmitting ? 'Signing In...' : 'Sign In'}
          </button>
          <button
            type="button"
            onClick={handlePasswordReset}
            style={{ background: 'none', border: 'none', color: 'var(--admin-accent)', fontSize: '0.78rem', cursor: 'pointer', marginTop: '8px', textDecoration: 'underline' }}
          >
            Forgot password?
          </button>
        </form>
      </div>
    );
  }

  if (!isAdminUser) {
    return null;
  }

  return (
    <div className={`admin admin-shell${viewDensity === 'compact' ? ' admin-density--compact' : ''}`}>
      {/* MAIN CONTENT AREA */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--admin-bg)' }}>
        {/* Slim Sticky Top Utility Bar */}
        <div className="admin-top-bar print:hidden" style={{ gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <span className="sm:hidden shrink-0" style={{ fontFamily: 'var(--heading)', fontSize: '0.85rem', fontWeight: 700, color: 'var(--admin-accent)', textTransform: 'uppercase', letterSpacing: '0.08em', whiteSpace: 'nowrap' }}>
              Admin
            </span>
            <span className="hidden sm:inline shrink-0" style={{ fontFamily: 'var(--heading)', fontSize: '0.95rem', fontWeight: 700, color: 'var(--admin-accent)', textTransform: 'uppercase', letterSpacing: '0.08em', whiteSpace: 'nowrap' }}>
              Command Center
            </span>
            <span className="hidden sm:inline text-xs text-[#A0A0A0] font-mono">
              {adminProfile?.first_name} {adminProfile?.last_name}
            </span>
          </div>
          <form
            ref={searchRef}
            onSubmit={(e) => {
              e.preventDefault();
              if (searchResults.length > 0) {
                const top = searchResults[0];
                setSearchOpen(false);
                if (top.path) {
                  setGlobalSearch('');
                  navigate(top.path);
                } else {
                  if (top.queryValue) setGlobalSearch(top.queryValue);
                  goToTab(top.tab, top.subtab);
                }
              } else if (globalSearch.trim()) {
                setSearchOpen(false);
                goToTab('crm');
              }
            }}
            style={{ position: 'relative', flex: '1 1 220px', maxWidth: '420px' }}
          >
            <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--admin-text-sub)' }} />
            <input
              type="text"
              value={globalSearch}
              onFocus={() => globalSearch.trim().length >= 2 && setSearchOpen(true)}
              onChange={(e) => { setGlobalSearch(e.target.value); setSearchOpen(true); }}
              placeholder="Search customers, Property ID (-P01), address, or leads..."
              style={{ width: '100%', padding: '7px 12px 7px 34px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }}
            />
            {searchOpen && globalSearch.trim().length >= 2 && (
              <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '4px', background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', boxShadow: '0 12px 28px rgba(0,0,0,0.6)', zIndex: 200, maxHeight: '280px', overflowY: 'auto' }}>
                {isSearching ? (
                  <div style={{ padding: '10px 12px', fontSize: '0.8rem', color: 'var(--admin-text-sub)' }}>Searching...</div>
                ) : searchResults.length === 0 ? (
                  <div style={{ padding: '10px 12px', fontSize: '0.8rem', color: 'var(--admin-text-sub)' }}>No matches found. Press Enter to filter CRM.</div>
                ) : (
                  searchResults.map((res) => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        if (res.path) {
                          setGlobalSearch('');
                          navigate(res.path);
                        } else {
                          if (res.queryValue) setGlobalSearch(res.queryValue);
                          goToTab(res.tab, res.subtab);
                        }
                      }}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', padding: '9px 12px', background: 'transparent', border: 'none', borderBottom: '1px solid var(--admin-border)', color: 'var(--admin-text)', textAlign: 'left', cursor: 'pointer', fontSize: '0.8rem' }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>{res.label}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--admin-text-sub)' }}>{res.sub}</div>
                      </div>
                      <span style={{ fontSize: '0.68rem', padding: '2px 6px', borderRadius: '4px', background: 'var(--admin-bg)', color: 'var(--admin-accent)', fontWeight: 700 }}>{res.type}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </form>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {/* Header Navigation Menu Trigger + Popover */}
            <div ref={navMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !navMenuOpen;
                  setNavMenuOpen(next);
                  if (next) {
                    setMessagesOpen(false);
                    setAlertsOpen(false);
                    setSearchOpen(false);
                  }
                }}
                aria-expanded={navMenuOpen}
                aria-haspopup="menu"
                aria-label="Admin navigation menu"
                className={`relative min-h-[44px] h-11 px-3 sm:px-3.5 inline-flex items-center justify-center gap-2 rounded-full border transition-colors cursor-pointer ${
                  navMenuOpen
                    ? 'bg-[#C5A059]/20 border-[#C5A059]/60 text-[#C5A059]'
                    : 'bg-white/10 hover:bg-white/15 border-white/15 text-white hover:text-[#C5A059]'
                }`}
              >
                <LayoutGrid className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline text-xs font-bold uppercase tracking-wider whitespace-nowrap">
                  {activeNavLabel}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${navMenuOpen ? 'rotate-180' : ''}`} />
                {(newLeadCount + unreadChatCount) > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-[#C5A059] text-[#0A0A0A] text-[10px] font-black flex items-center justify-center ring-2 ring-[#111111] shadow">
                    {(newLeadCount + unreadChatCount) > 99 ? '99+' : (newLeadCount + unreadChatCount)}
                  </span>
                )}
              </button>

              {navMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40 bg-black/60 sm:hidden"
                    onClick={() => setNavMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    aria-label="Admin Modules"
                    className="fixed left-3 right-3 top-[68px] z-50 max-h-[75vh] overflow-y-auto sm:overflow-hidden sm:max-h-none sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72 bg-[#111111] border border-white/15 rounded-2xl shadow-2xl"
                  >
                  <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
                    <div className="flex items-center gap-2">
                      <ActiveNavIcon className="w-4 h-4 text-[#C5A059]" />
                      <h3 className="m-0 text-sm font-bold uppercase tracking-wider text-white">
                        Admin Modules
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNavMenuOpen(false)}
                      aria-label="Close navigation menu"
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg bg-white/5 text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="py-2 max-h-[72dvh] overflow-y-auto space-y-2">
                    {NAV_GROUPS.map((group) => (
                      <div key={group.label}>
                        <div className="px-4 py-1 text-[10px] font-bold uppercase tracking-widest text-[#9CA3AF]">
                          {group.label}
                        </div>
                        <div className="divide-y divide-white/5">
                          {group.items.map((item) => {
                            const Icon = item.icon;
                            const active = tab === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  goToTab(item.id);
                                  setNavMenuOpen(false);
                                }}
                                className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer min-h-[44px] ${
                                  active
                                    ? 'bg-[#C5A059]/15 text-[#C5A059] border-l-2 border-[#C5A059]'
                                    : 'text-[#CBD5E1] hover:text-white hover:bg-white/[0.04]'
                                }`}
                              >
                                <span className="flex items-center gap-3 min-w-0">
                                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                                    active
                                      ? 'bg-[#C5A059]/20 border-[#C5A059]/40 text-[#C5A059]'
                                      : 'bg-[#0A0A0A] border-white/10 text-[#C5A059]'
                                  }`}>
                                    <Icon size={15} />
                                  </span>
                                  <span className={`text-xs uppercase tracking-wider truncate ${active ? 'font-bold text-[#C5A059]' : 'font-semibold text-white'}`}>
                                    {item.label}
                                  </span>
                                </span>
                                {item.id === 'inbox' && (unreadChatCount + newLeadCount) > 0 && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#C5A059] text-[#0A0A0A]">
                                    {(unreadChatCount + newLeadCount) > 99 ? '99+' : (unreadChatCount + newLeadCount)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                </>
              )}
            </div>

            {/* Live Chat Messages Button + Popover / Mobile Sheet */}
            <AdminMessagesMenu
              open={messagesOpen}
              onOpenChange={(next) => {
                setMessagesOpen(next);
                if (next) {
                  setAlertsOpen(false);
                  setNavMenuOpen(false);
                  setSearchOpen(false);
                }
              }}
              onUnreadCountChange={setUnreadChatCount}
              onOpenThread={(convoId) => {
                setSelectedChatConvoId(convoId);
                goToTab('inbox', 'chat');
              }}
              onViewAllChats={() => {
                setSelectedChatConvoId(null);
                goToTab('inbox', 'chat');
              }}
            />

            {/* Admin Notifications Bell + Popover / Mobile Sheet */}
            <AdminNotificationsMenu
              open={alertsOpen}
              onOpenChange={(next) => {
                setAlertsOpen(next);
                if (next) {
                  setMessagesOpen(false);
                  setNavMenuOpen(false);
                  setSearchOpen(false);
                }
              }}
              pushEnabled={pushEnabled}
              onEnablePush={enableDispatchAlerts}
              onNewLeadCountChange={setNewLeadCount}
              onNavigateAlert={(item) => {
                if (item.kind === 'chat_message' || item.metadata?.conversation_id) {
                  setSelectedChatConvoId(item.metadata?.conversation_id || null);
                  goToTab('inbox', 'chat');
                } else if (item.work_order_id || item.kind === 'work_order_updated') {
                  goToTab('dispatch');
                } else if (item.customer_id) {
                  setFocusCustomerId(item.customer_id);
                  if (item.customer_query) setGlobalSearch(item.customer_query);
                  goToTab('crm');
                } else if (item.kind === 'lead_submitted') {
                  goToTab('inbox', item.metadata?.source === 'contact_submissions' ? 'contacts' : 'quotes');
                } else if (['subscription_paid', 'labor_pack_purchased', 'diagnostic_paid'].includes(item.kind)) {
                  goToTab('billing', item.metadata?.invoice_id ? 'invoices' : '');
                } else {
                  goToTab('live-ops');
                }
              }}
            />

            {/* View Density Toggle (Compact / Comfortable) */}
            <div
              className="hidden sm:inline-flex items-center rounded-full border border-[#262626] bg-[#141414] p-0.5 shrink-0"
              role="group"
              aria-label="View density"
            >
              <button
                type="button"
                onClick={() => setAdminDensity('compact')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                  viewDensity === 'compact'
                    ? 'bg-[#D4AF37] text-[#0A0A0A] font-bold'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                Compact
              </button>
              <button
                type="button"
                onClick={() => setAdminDensity('comfortable')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                  viewDensity === 'comfortable'
                    ? 'bg-[#D4AF37] text-[#0A0A0A] font-bold'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                Comfortable
              </button>
            </div>
            <Link
              to="/"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C5A059] hover:underline px-2"
            >
              <span>View Site</span>
              <ExternalLink size={13} />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="min-h-[44px] min-w-[44px] w-11 h-11 inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-red-950/50 border border-white/15 text-[#CBD5E1] hover:text-red-300 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="admin-main-scroll">
          <div className="admin-panel max-w-[1440px] mx-auto" style={{ minHeight: 'calc(100vh - 110px)', minWidth: 0 }}>
            {activePropertyId ? (
              <AdminPropertyProfileView
                propertyId={activePropertyId}
                onBack={() => goToTab('crm')}
                onOpenCustomer={(cust) => {
                  if (cust?.id) setFocusCustomerId(cust.id);
                  goToTab('crm');
                }}
              />
            ) : (
              <>
                {tab === 'live-ops' && <LiveOpsPanel adminProfile={adminProfile} onNavigate={goToTab} />}
                {tab === 'dashboard' && <DashboardPanel adminProfile={adminProfile} onNavigate={goToTab} />}
                {tab === 'analytics' && <SiteAnalyticsPanel />}
                {tab === 'inbox' && (
                  <InboxPanel
                    adminProfile={adminProfile}
                    subtab={subtab}
                    onSubtab={(s) => goToTab('inbox', s)}
                    unreadChatCount={unreadChatCount}
                    initialConvoId={selectedChatConvoId}
                    onClearInitialConvo={() => setSelectedChatConvoId(null)}
                  />
                )}
                {tab === 'crm' && (
                  <CustomersPanel
                    initialSearch={globalSearch}
                    currentAdmin={adminProfile}
                    focusCustomerId={focusCustomerId}
                    onClearFocusCustomer={() => setFocusCustomerId(null)}
                    onOpenPropertyProfile={(propId) => navigate(`/admin/properties/${encodeURIComponent(propId)}`)}
                  />
                )}
                {tab === 'records' && <PropertyRecordsPanel />}
                {tab === 'assets' && <AssetsPanel currentAdmin={adminProfile} />}
                {tab === 'dispatch' && <WorkOrdersPanel currentAdmin={adminProfile} />}
                {tab === 'billing' && (
                  <BillingPanel
                    subtab={subtab}
                    onSubtab={(s) => goToTab('billing', s)}
                    onOpenCustomer={(cust) => {
                      setGlobalSearch(cust.email || `${cust.first_name || ''} ${cust.last_name || ''}`.trim());
                      goToTab('crm');
                    }}
                  />
                )}
                {tab === 'team' && (
                  <TeamPanel
                    currentAdmin={adminProfile}
                    onSelfProfileUpdated={(updated) => setAdminProfile(updated)}
                  />
                )}
                {tab === 'content' && <ContentPanel subtab={subtab} onSubtab={(s) => goToTab('content', s)} />}
                {tab === 'settings' && <SettingsPanel />}
              </>
            )}
          </div>
        </div>
      </div>

      <WelcomeOnboardingModal
        open={(() => {
          if (!isAdminUser || !adminProfile || adminProfile.onboarding_completed_at !== null || staffOnboardingDismissed) {
            return false;
          }
          try {
            return localStorage.getItem(`nips_staff_onboarding_${session?.user?.id}`) !== '1';
          } catch {
            return true;
          }
        })()}
        variant="staff"
        firstName={adminProfile?.first_name || ''}
        role={adminProfile?.role || 'technician'}
        saving={savingStaffOnboarding}
        onComplete={handleCompleteStaffOnboarding}
      />
    </div>

  );
}

// Dashboard — compact analytics + chat side by side
function DashboardPanel({ adminProfile, onNavigate }) {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total: 0, today: 0, uniqueVisitors: 0, newLeads: 0 });
  const [recentLeads, setRecentLeads] = useState([]);

  useEffect(() => {
    async function fetchQuickStats() {
      setLoading(true);
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayIso = todayStart.toISOString();

      const [{ data: pageViews }, { data: sessions }, { data: leads }, { count: unreadContacts }] = await Promise.all([
        supabase.from('site_events').select('id, created_at').eq('event_type', 'page_view'),
        supabase.from('site_sessions').select('visitor_id, started_at'),
        supabase.from('name_your_price').select('*').order('created_at', { ascending: false }).limit(5),
        supabase.from('contact_submissions').select('id', { count: 'exact', head: true }).eq('read', false),
      ]);

      const todayViews = (pageViews || []).filter((v) => v.created_at >= todayIso).length;
      const uniqueVisitors = new Set((sessions || []).map((s) => s.visitor_id)).size;
      const newQuotes = (leads || []).filter((l) => l.status === 'new').length;
      const newLeads = newQuotes + (unreadContacts || 0);

      setStats({
        total: (pageViews || []).length,
        today: todayViews,
        uniqueVisitors,
        newLeads,
      });
      setRecentLeads(leads || []);
      setLoading(false);
    }
    fetchQuickStats();
  }, []);

  return (
    <div className="dashboard-layout" style={{ minWidth: 0 }}>
      {/* Left Column — Analytics Summary */}
      <div className="dashboard-left" style={{ minWidth: 0 }}>
        <div className="stats-grid stats-grid--compact">
          <div className="stat-card stat-card--mini">
            <p className="stat-number">{loading ? '—' : stats.total}</p>
            <p className="stat-label">Page Views</p>
          </div>
          <div className="stat-card stat-card--mini">
            <p className="stat-number">{loading ? '—' : stats.today}</p>
            <p className="stat-label">Today</p>
          </div>
          <div className="stat-card stat-card--mini">
            <p className="stat-number">{loading ? '—' : stats.uniqueVisitors}</p>
            <p className="stat-label">Visitors</p>
          </div>
          <div className="stat-card stat-card--mini">
            <p className="stat-number">{loading ? '—' : stats.newLeads}</p>
            <p className="stat-label">{stats.newLeads === 1 ? 'New Lead' : 'New Leads'}</p>
          </div>
        </div>

        <div className="dashboard-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <h3 style={{ margin: 0 }}>Recent Leads</h3>
            <button type="button" className="btn-sm" onClick={() => onNavigate?.('inbox', 'quotes')}>View All Quotes</button>
          </div>
          {loading ? (
            <p className="empty-state">Loading recent leads...</p>
          ) : recentLeads.length === 0 ? (
            <p className="empty-state">No leads yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="admin-table admin-table--compact">
                <thead><tr><th>Name</th><th>Price</th><th>Status</th><th>Date</th></tr></thead>
                <tbody>
                  {recentLeads.map((s) => (
                    <tr key={s.id} onClick={() => onNavigate?.('inbox', 'quotes')} style={{ cursor: 'pointer' }}>
                      <td>{s.customer_name}</td>
                      <td style={{ fontWeight: 600, color: 'var(--accent)' }}>${(s.offered_price / 100).toFixed(0)}</td>
                      <td><span className={`status-badge status-badge--${s.status}`}>{s.status}</span></td>
                      <td>{new Date(s.created_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Right Column — Live Chat */}
      <div className="dashboard-right" style={{ minWidth: 0, overflow: 'hidden' }}>
        <h3>Live Chat</h3>
        <ChatPanel adminProfile={adminProfile} />
      </div>
    </div>
  );
}

// Inbox Panel — Unified Communications (Chat + Contacts + Quotes)
function InboxPanel({ adminProfile, subtab, onSubtab, unreadChatCount = 0, initialConvoId = null, onClearInitialConvo }) {
  const inboxTab = ['chat', 'quotes', 'contacts'].includes(subtab) ? subtab : 'chat';

  return (
    <>
      <h2>Inbox</h2>
      <div className="admin-subtabs">
        {[
          { id: 'chat', label: 'Chat', badge: unreadChatCount },
          { id: 'quotes', label: 'Quotes' },
          { id: 'contacts', label: 'Contact Forms' },
        ].map((t) => (
          <button
            key={t.id}
            className={`admin-subtab${inboxTab === t.id ? ' admin-subtab--active' : ''}`}
            onClick={() => onSubtab?.(t.id)}
          >
            <span>{t.label}</span>
            {t.badge > 0 && (
              <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                {t.badge > 99 ? '99+' : t.badge}
              </span>
            )}
          </button>
        ))}
      </div>
      <div style={{ marginTop: '16px', minWidth: 0 }}>
        {inboxTab === 'chat' && (
          <ChatPanel
            adminProfile={adminProfile}
            initialConvoId={initialConvoId}
            onClearInitialConvo={onClearInitialConvo}
          />
        )}
        {inboxTab === 'quotes' && <QuotesPanel />}
        {inboxTab === 'contacts' && <ContactsPanel />}
      </div>
    </>
  );
}

// Billing Panel — Stripe Catalog Sync (Core, Advanced, Premier, Labor Packs) + Global AR
function BillingPanel({ subtab, onSubtab, onOpenCustomer }) {
  const billingTab = subtab === 'invoices' ? 'invoices' : 'subscriptions';
  const [customers, setCustomers] = useState([]);
  const [allCustomers, setAllCustomers] = useState([]);
  const [laborBlocks, setLaborBlocks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTier, setFilterTier] = useState('all');
  const [backfillingStripe, setBackfillingStripe] = useState(false);
  const [backfillSummary, setBackfillSummary] = useState('');
  const [showChargeModal, setShowChargeModal] = useState(false);

  async function fetchBilling() {
    setLoading(true);
    const [{ data: custData }, { data: allCustData }, { data: blockData }] = await Promise.all([
      supabase.from('customers').select('*').neq('subscription_tier', 'none').order('last_name'),
      supabase.from('customers').select('*').order('last_name'),
      supabase.from('labor_block_purchases').select('*, customers(first_name, last_name, email)').order('created_at', { ascending: false }),
    ]);
    setCustomers(custData || []);
    setAllCustomers(allCustData || []);
    setLaborBlocks(blockData || []);
    setLoading(false);
  }

  async function handleBackfillStripe() {
    setBackfillingStripe(true);
    setBackfillSummary('');
    try {
      const { data, error } = await supabase.functions.invoke('admin-billing-action', {
        body: { action: 'backfill_stripe_customers' },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const summary = `Matched ${data.matched || 0} existing, created ${data.created || 0} new Stripe customers (${data.total || 0} processed).`;
      setBackfillSummary(summary);
      toast.success(summary);
      fetchBilling();
    } catch (err) {
      toast.error(err.message || 'Stripe backfill failed.');
    } finally {
      setBackfillingStripe(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchBilling();
    });
    return () => { active = false; };
  }, []);

  async function deductHours(block, delta) {
    const nextUsed = Math.max(0, Math.min(block.total_hours, (block.used_hours || 0) + delta));
    await supabase.from('labor_block_purchases').update({ used_hours: nextUsed }).eq('id', block.id);
    fetchBilling();
  }

  const filtered = filterTier === 'all' ? customers : customers.filter((c) => normalizeTier(c.subscription_tier) === filterTier);
  const mrr = customers.reduce((sum, c) => sum + getTierMeta(c.subscription_tier).price, 0);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <h2 style={{ margin: 0 }}>Billing &amp; Accounts Receivable</h2>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="cta-button"
            onClick={() => setShowChargeModal(true)}
            style={{ padding: '7px 14px', fontSize: '0.78rem' }}
          >
            + Charge Client
          </button>
          <button
            type="button"
            className="btn-sm"
            disabled={backfillingStripe}
            onClick={handleBackfillStripe}
          >
            {backfillingStripe ? 'Syncing Stripe...' : 'Sync / Backfill Stripe Customers'}
          </button>
          <a
            href="https://dashboard.stripe.com"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}
          >
            <span>Open Stripe Dashboard</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </div>
      {backfillSummary && (
        <div style={{ marginBottom: '12px', padding: '10px 14px', borderRadius: '6px', background: 'rgba(16,185,129,0.1)', border: '1px solid #10b981', fontSize: '0.82rem', color: '#10b981', fontWeight: 600 }}>
          {backfillSummary}
        </div>
      )}
      {showChargeModal && (
        <ChargeClientModal
          customersList={allCustomers}
          onClose={() => setShowChargeModal(false)}
          onCompleted={fetchBilling}
        />
      )}

      <div className="admin-subtabs" style={{ marginBottom: '20px' }}>
        {[
          { id: 'subscriptions', label: 'Subscriptions & Labor Packs' },
          { id: 'invoices', label: 'Invoices & AR' },
        ].map((bt) => (
          <button
            key={bt.id}
            type="button"
            className={`admin-subtab${billingTab === bt.id ? ' admin-subtab--active' : ''}`}
            onClick={() => onSubtab?.(bt.id)}
          >
            {bt.label}
          </button>
        ))}
      </div>

      {billingTab === 'invoices' ? (
        <GlobalInvoicesTab />
      ) : (
        <>

      <div className="stats-grid stats-grid--compact" style={{ marginBottom: '20px' }}>
        <div className="stat-card stat-card--mini">
          <p className="stat-number">{loading ? '—' : `$${mrr.toLocaleString()}`}</p>
          <p className="stat-label">Monthly Revenue</p>
        </div>
        <div className="stat-card stat-card--mini">
          <p className="stat-number">{loading ? '—' : customers.filter((c) => normalizeTier(c.subscription_tier) === 'core').length}</p>
          <p className="stat-label">Core ($49)</p>
        </div>
        <div className="stat-card stat-card--mini">
          <p className="stat-number">{loading ? '—' : customers.filter((c) => normalizeTier(c.subscription_tier) === 'advanced').length}</p>
          <p className="stat-label">Advanced ($129)</p>
        </div>
        <div className="stat-card stat-card--mini">
          <p className="stat-number">{loading ? '—' : customers.filter((c) => normalizeTier(c.subscription_tier) === 'premier').length}</p>
          <p className="stat-label">Premier ($199)</p>
        </div>
      </div>

      <div className="customers-filters" style={{ marginBottom: '16px' }}>
        <select value={filterTier} onChange={(e) => setFilterTier(e.target.value)} className="customers-filter-select">
          <option value="all">All Tiers</option>
          <option value="core">Core ($49/mo · 0 hrs)</option>
          <option value="advanced">Advanced ($129/mo · 5 banked hrs)</option>
          <option value="premier">Premier ($199/mo · 8 banked hrs + 25% off)</option>
        </select>
      </div>

      {loading ? (
        <p className="empty-state">Loading billing records...</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">No active subscribers.</p>
      ) : (
        <div style={{ overflowX: 'auto', marginBottom: '32px' }}>
          <table className="admin-table">
            <thead><tr><th>Name</th><th>Tier</th><th>Monthly</th><th>Banked Hrs</th><th>Since</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {filtered.map((c) => {
                const meta = getTierMeta(c.subscription_tier);
                const sinceDate = c.subscription_start || c.created_at;
                const stripeUrl = c.stripe_customer_id
                  ? `https://dashboard.stripe.com/customers/${c.stripe_customer_id}`
                  : `https://dashboard.stripe.com/search?query=${encodeURIComponent(c.email || '')}`;
                return (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 600 }}>{c.first_name} {c.last_name}</td>
                    <td><span className="customer-badge" style={{ background: 'var(--accent)' }}>{meta.label}</span></td>
                    <td style={{ fontWeight: 600, color: 'var(--accent)' }}>${meta.price}</td>
                    <td>{meta.annualHours} hrs/yr</td>
                    <td>{sinceDate ? new Date(sinceDate).toLocaleDateString() : '—'}</td>
                    <td><span className="customer-badge" style={{ background: c.status === 'active' ? '#4caf50' : '#999' }}>{c.status}</span></td>
                    <td style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button type="button" className="btn-sm" onClick={() => onOpenCustomer?.(c)}>View in CRM</button>
                      <a href={stripeUrl} target="_blank" rel="noopener noreferrer" className="btn-sm" style={{ textDecoration: 'none' }}>
                        Stripe <ExternalLink size={11} />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h3 style={{ marginBottom: '12px' }}>Discounted Labor Packs (5-Hr $350 · 10-Hr $700 · 20-Hr $1,400)</h3>
      {loading ? (
        <p className="empty-state">Loading labor packs...</p>
      ) : laborBlocks.length === 0 ? (
        <p className="empty-state">No prepaid labor packs purchased yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="admin-table">
            <thead><tr><th>Customer</th><th>Pack</th><th>Remaining Hrs</th><th>Paid</th><th>Status</th><th>Adjust</th></tr></thead>
            <tbody>
              {laborBlocks.map((b) => {
                const remaining = Math.max(0, (b.total_hours || 0) - (b.used_hours || 0));
                return (
                  <tr key={b.id}>
                    <td style={{ fontWeight: 600 }}>{b.customers ? `${b.customers.first_name} ${b.customers.last_name}` : 'Customer'}</td>
                    <td>{b.block_name}</td>
                    <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{remaining} / {b.total_hours} hrs</td>
                    <td>${((b.amount_cents || 0) / 100).toFixed(0)}</td>
                    <td><span className="customer-badge" style={{ background: b.status === 'active' ? '#4caf50' : '#999' }}>{b.status}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button type="button" className="btn-sm" onClick={() => deductHours(b, 0.5)}>-0.5h</button>
                        <button type="button" className="btn-sm" onClick={() => deductHours(b, -0.5)}>+0.5h</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
        </>
      )}
    </>
  );
}

// Team Panel — Internal Operations & Role Management
function TeamPanel({ currentAdmin, onSelfProfileUpdated }) {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [addingStaff, setAddingStaff] = useState(false);
  const [inviteResult, setInviteResult] = useState(null);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [editingMember, setEditingMember] = useState(null);
  const [memberEditForm, setMemberEditForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    employee_id: '',
    role: 'technician',
    skills: '',
    availability: '',
  });
  const [savingMemberEdit, setSavingMemberEdit] = useState(false);
  const [actingUserId, setActingUserId] = useState(null);
  const [staffForm, setStaffForm] = useState({ first_name: '', last_name: '', email: '', phone: '', employee_id: '', role: 'technician' });

  const ADMIN_ROLES = new Set(['admin', 'owner', 'super_admin']);
  const isCallerAdmin = ADMIN_ROLES.has((currentAdmin?.role || '').toLowerCase()) && currentAdmin?.is_active !== false;

  useEffect(() => {
    fetchAdmins();
  }, []);

  async function fetchAdmins() {
    setLoading(true);
    const { data } = await supabase.from('admin_profiles').select('*').order('first_name');
    setAdmins(data || []);
    setLoading(false);
  }

  async function invokeManageTeam(body) {
    let { data: { session: activeSession } } = await supabase.auth.getSession();
    if (!activeSession?.access_token) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      activeSession = refreshed?.session || null;
    }
    const headers = activeSession?.access_token
      ? { Authorization: `Bearer ${activeSession.access_token}` }
      : undefined;

    const { data, error } = await supabase.functions.invoke('admin-manage-team', {
      body,
      headers,
    });

    if (error) {
      let detail = error.message || 'Edge Function error';
      try {
        const ctx = error.context;
        if (ctx) {
          const clone = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
          const parsed = typeof clone.json === 'function' ? await clone.json().catch(() => null) : null;
          if (parsed?.error || parsed?.message) {
            detail = parsed.error || parsed.message;
          } else if (typeof ctx.text === 'function') {
            const rawText = await ctx.text().catch(() => '');
            if (rawText) detail = rawText;
          }
        }
      } catch {
        // Fallback to error.message
      }
      throw new Error(detail);
    }

    if (data?.error) throw new Error(data.error);
    return data;
  }

  async function updateRole(member, nextRole) {
    if (!isCallerAdmin || !member?.user_id) return;
    setActingUserId(member.user_id);
    try {
      await invokeManageTeam({
        action: 'update_role',
        target_user_id: member.user_id,
        role: nextRole,
      });
      toast.success(`Updated ${member.first_name || member.email} role to ${nextRole}.`);
      fetchAdmins();
    } catch (err) {
      toast.error(err?.message || 'Could not update role.');
    } finally {
      setActingUserId(null);
    }
  }

  async function handleRevokeMember(member) {
    if (!isCallerAdmin || !member?.user_id) return;
    setActingUserId(member.user_id);
    try {
      await invokeManageTeam({
        action: 'revoke_member',
        target_user_id: member.user_id,
      });
      toast.success(`Revoked access for ${member.first_name || member.email}.`);
      setRevokeTarget(null);
      fetchAdmins();
    } catch (err) {
      toast.error(err?.message || 'Could not revoke access.');
    } finally {
      setActingUserId(null);
    }
  }

  async function handleRestoreMember(member) {
    if (!isCallerAdmin || !member?.user_id) return;
    setActingUserId(member.user_id);
    try {
      await invokeManageTeam({
        action: 'restore_member',
        target_user_id: member.user_id,
      });
      toast.success(`Restored access for ${member.first_name || member.email}.`);
      fetchAdmins();
    } catch (err) {
      toast.error(err?.message || 'Could not restore access.');
    } finally {
      setActingUserId(null);
    }
  }

  function openEditMember(member) {
    const fullName = `${member.first_name || ''} ${member.last_name || ''}`.trim();
    setEditingMember(member);
    setMemberEditForm({
      full_name: fullName,
      email: member.email || '',
      phone: member.phone || '',
      employee_id: member.employee_id || '',
      role: (member.role || 'technician').toLowerCase(),
      skills: member.skills || '',
      availability: member.availability || 'Mon–Fri 8am–5pm',
    });
  }

  async function handleSaveMemberEdit(e) {
    e.preventDefault();
    if (!editingMember?.user_id) return;
    if (!memberEditForm.full_name.trim() || !memberEditForm.email.trim()) {
      toast.error('Full Name and Email are required.');
      return;
    }
    setSavingMemberEdit(true);
    try {
      const data = await invokeManageTeam({
        action: 'update_member',
        target_user_id: editingMember.user_id,
        full_name: memberEditForm.full_name.trim(),
        email: memberEditForm.email.trim(),
        phone: memberEditForm.phone.trim() || null,
        employee_id: memberEditForm.employee_id.trim() || null,
        role: memberEditForm.role,
        skills: memberEditForm.skills.trim(),
        availability: memberEditForm.availability.trim(),
      });

      toast.success(`Updated profile for ${memberEditForm.full_name.trim()}.`);
      if (
        data?.member &&
        currentAdmin?.user_id &&
        editingMember.user_id === currentAdmin.user_id
      ) {
        onSelfProfileUpdated?.(data.member);
      }
      setEditingMember(null);
      fetchAdmins();
    } catch (err) {
      toast.error(err?.message || 'Could not update team member profile.');
    } finally {
      setSavingMemberEdit(false);
    }
  }

  const [editingTech, setEditingTech] = useState(null);
  const [techForm, setTechForm] = useState({ assigned_zones: [], skills: '', hourly_rate: '', availability: '' });

  function openTechConfig(a) {
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(`nips_tech_cfg_${a.id}`) || '{}');
    } catch {
      saved = {};
    }
    setEditingTech(a);
    setTechForm({
      assigned_zones: Array.isArray(a.assigned_zones) ? a.assigned_zones : (saved.assigned_zones || []),
      skills: a.skills || saved.skills || '',
      hourly_rate: a.hourly_rate ?? saved.hourly_rate ?? '',
      availability: a.availability || saved.availability || 'Mon–Fri 8am–5pm',
    });
  }

  function toggleTechZone(zoneName) {
    setTechForm((prev) => ({
      ...prev,
      assigned_zones: prev.assigned_zones.includes(zoneName)
        ? prev.assigned_zones.filter((z) => z !== zoneName)
        : [...prev.assigned_zones, zoneName],
    }));
  }

  async function saveTechConfig(e) {
    e.preventDefault();
    if (!editingTech) return;
    const payload = {
      assigned_zones: techForm.assigned_zones,
      skills: techForm.skills.trim(),
      hourly_rate: techForm.hourly_rate ? parseFloat(techForm.hourly_rate) : 0,
      availability: techForm.availability.trim(),
    };
    localStorage.setItem(`nips_tech_cfg_${editingTech.id}`, JSON.stringify(payload));
    const { error } = await supabase.from('admin_profiles').update(payload).eq('id', editingTech.id);
    if (error) {
      toast.info('Saved technician config locally (run PM/Settings SQL migration to persist in DB).');
    } else {
      toast.success('Technician configuration saved.');
    }
    setEditingTech(null);
    fetchAdmins();
  }

  async function handleAddStaff(e) {
    e.preventDefault();
    if (!staffForm.first_name.trim() || !staffForm.email.trim()) return;
    setAddingStaff(true);
    setInviteResult(null);
    try {
      const data = await invokeManageTeam({
        action: 'add_member',
        first_name: staffForm.first_name.trim(),
        last_name: staffForm.last_name.trim(),
        full_name: `${staffForm.first_name.trim()} ${staffForm.last_name.trim()}`.trim(),
        email: staffForm.email.trim(),
        phone: staffForm.phone.trim() || null,
        employee_id: staffForm.employee_id.trim() || null,
        role: staffForm.role,
      });

      const fullName = `${staffForm.first_name.trim()} ${staffForm.last_name.trim()}`.trim();
      const msg =
        data?.mode === 'existing_user'
          ? `Granted ${staffForm.role} staff access to existing account (${staffForm.email.trim()}).`
          : data?.mode === 'invite_link_fallback'
            ? `Team member added for ${fullName}. Share the setup link below to verify email and set password.`
            : `Team member added — welcome email sent to ${staffForm.email.trim()} to verify email and set password.`;

      setInviteResult({
        message: msg,
        inviteLink: data?.inviteLink || null,
      });
      toast.success(msg);
      setStaffForm({ first_name: '', last_name: '', email: '', phone: '', employee_id: '', role: 'technician' });
      setShowAdd(false);
      fetchAdmins();
    } catch (err) {
      toast.error(`Could not add team member: ${err.message || 'Unknown error'}`);
    } finally {
      setAddingStaff(false);
    }
  }

  async function handleResendInvite(member) {
    if (!isCallerAdmin || !member?.user_id) return;
    setActingUserId(member.user_id);
    setInviteResult(null);
    try {
      const data = await invokeManageTeam({
        action: 'resend_invite',
        target_user_id: member.user_id,
      });

      const msg =
        data?.mode === 'invite_link_fallback'
          ? `Generated a fresh setup link for ${member.email}. Copy and share it below.`
          : `Welcome email re-sent to ${member.email} to verify email and set password.`;

      setInviteResult({
        message: msg,
        inviteLink: data?.inviteLink || null,
      });
      toast.success(msg);
      fetchAdmins();
    } catch (err) {
      toast.error(`Could not resend invite: ${err.message || 'Unknown error'}`);
    } finally {
      setActingUserId(null);
    }
  }

  const adminCount = admins.filter(
    (x) => x.is_active !== false && ADMIN_ROLES.has((x.role || 'admin').toLowerCase())
  ).length;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
        <h2 style={{ margin: 0 }}>Team &amp; Operations</h2>
        {isCallerAdmin && (
          <button type="button" className="cta-button min-h-[44px]" style={{ padding: '8px 14px', fontSize: '0.78rem' }} onClick={() => setShowAdd(!showAdd)}>
            {showAdd ? 'Cancel' : '+ Add Team Member'}
          </button>
        )}
      </div>
      <p style={{ fontSize: '0.85rem', color: 'var(--text-sub)', marginBottom: '20px' }}>
        {isCallerAdmin
          ? 'Manage team members, roles, and instant access revocation. Your own active admin account is locked to prevent accidental lockout.'
          : 'View your staff profile. Only active Admins can add, edit, or revoke team members.'}
      </p>

      {inviteResult && (
        <div className="mb-5 p-4 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-100 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs sm:text-sm font-semibold">{inviteResult.message}</span>
            <button
              type="button"
              onClick={() => setInviteResult(null)}
              className="btn-sm min-h-[34px]"
            >
              Dismiss
            </button>
          </div>
          {inviteResult.inviteLink && (
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <input
                type="text"
                readOnly
                value={inviteResult.inviteLink}
                className="flex-1 min-w-[200px] min-h-[40px] bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-[#C5A059] font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(inviteResult.inviteLink);
                  toast.success('Staff invite link copied!');
                }}
                className="btn-sm min-h-[40px] flex items-center gap-1.5"
              >
                <Copy size={13} /> Copy Invite Link
              </button>
            </div>
          )}
        </div>
      )}

      {showAdd && (
        <form className="admin-form space-y-3" onSubmit={handleAddStaff} style={{ marginBottom: '24px', maxWidth: '680px', padding: '16px', background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px' }}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input placeholder="First Name *" value={staffForm.first_name} onChange={(e) => setStaffForm({ ...staffForm, first_name: e.target.value })} required />
            <input placeholder="Last Name" value={staffForm.last_name} onChange={(e) => setStaffForm({ ...staffForm, last_name: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="email" placeholder="Email *" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} required />
            <input type="tel" placeholder="Phone (optional)" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input placeholder="Employee ID (auto if blank)" value={staffForm.employee_id} onChange={(e) => setStaffForm({ ...staffForm, employee_id: e.target.value })} />
            <select value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })} className="text-base sm:text-sm min-h-[44px]">
              <option value="technician">Technician</option>
              <option value="worker">Worker</option>
              <option value="dispatcher">Dispatcher</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <button type="submit" disabled={addingStaff} className="cta-button min-h-[44px]" style={{ alignSelf: 'flex-start' }}>
            {addingStaff ? 'Sending Invite...' : 'Save Team Member'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="empty-state">Loading team directory...</p>
      ) : admins.length === 0 ? (
        <p className="empty-state">No team members found yet.</p>
      ) : (
        <>
        {/* MOBILE TEAM CARDS (< md) */}
        <div className="md:hidden space-y-3">
          {admins.map((a) => {
            const isSelf = (currentAdmin?.id && a.id === currentAdmin.id) || (currentAdmin?.user_id && a.user_id === currentAdmin.user_id);
            const isActive = a.is_active !== false;
            const isTargetAdmin = ADMIN_ROLES.has((a.role || 'admin').toLowerCase());
            const isLastAdmin = isActive && isTargetAdmin && adminCount <= 1;
            const locked = !isCallerAdmin || isSelf || isLastAdmin || actingUserId === a.user_id;
            const empDisplay = a.employee_id ? (a.employee_id.startsWith('EMP-') ? a.employee_id : `EMP-${a.employee_id}`) : '—';
            const roleLabel = (a.role || 'admin').toUpperCase();
            return (
              <div key={`m-team-${a.id}`} className="bg-[#111111] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-base text-white">{a.first_name} {a.last_name}</strong>
                      {isSelf && <span className="text-[11px] font-bold text-[#C5A059]">(You)</span>}
                    </div>
                    <p className="text-xs text-[#A0A0A0] truncate m-0 mt-0.5">{a.email}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      !isActive
                        ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                        : a.invite_status === 'pending'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    }`}>
                      {!isActive ? 'Revoked' : a.invite_status === 'pending' ? 'Invite Pending' : 'Active'}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#C5A059]/20 text-[#C5A059] border border-[#C5A059]/40">
                      {roleLabel}
                    </span>
                  </div>
                </div>
                <div className="text-xs text-[#9CA3AF] font-mono">{empDisplay}</div>
                {isCallerAdmin && (
                  <div className="space-y-2 pt-1">
                    <select
                      value={(a.role || 'admin').toLowerCase()}
                      disabled={locked}
                      onChange={(e) => updateRole(a, e.target.value)}
                      className="w-full min-h-[44px] bg-[#0A0A0A] border border-white/15 rounded-lg px-3 py-2 text-base text-white"
                    >
                      <option value="admin">Admin</option>
                      <option value="dispatcher">Dispatcher</option>
                      <option value="technician">Technician</option>
                      <option value="worker">Worker</option>
                    </select>
                    <div className="flex gap-2 flex-wrap">
                      <button type="button" className="btn-sm min-h-[44px] flex-1" onClick={() => openEditMember(a)}>Edit</button>
                      <button type="button" className="btn-sm min-h-[44px] flex-1" onClick={() => openTechConfig(a)}>Configure</button>
                      {isActive && a.invite_status === 'pending' && (
                        <button
                          type="button"
                          disabled={actingUserId === a.user_id}
                          onClick={() => handleResendInvite(a)}
                          className="btn-sm min-h-[44px] flex-1"
                          style={{ borderColor: '#C5A059', color: '#C5A059' }}
                        >
                          {actingUserId === a.user_id ? 'Sending...' : 'Resend Invite'}
                        </button>
                      )}
                      {!isSelf && !isLastAdmin && (
                        isActive ? (
                          <button
                            type="button"
                            disabled={actingUserId === a.user_id}
                            onClick={() => setRevokeTarget(a)}
                            className="btn-sm btn-sm--danger min-h-[44px] flex-1"
                          >
                            Revoke Access
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={actingUserId === a.user_id}
                            onClick={() => handleRestoreMember(a)}
                            className="btn-sm min-h-[44px] flex-1"
                            style={{ borderColor: '#10b981', color: '#10b981' }}
                          >
                            Restore Access
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* DESKTOP TEAM TABLE (>= md) */}
        <div className="hidden md:block" style={{ overflowX: 'auto' }}>
          <table className="admin-table">
            <thead><tr><th>Name</th><th>Employee ID</th><th>Email</th><th>Status</th><th>Role</th><th>Zones &amp; Skills</th><th>Rate / Availability</th><th>Actions</th></tr></thead>
            <tbody>
              {admins.map((a) => {
                const isSelf = (currentAdmin?.id && a.id === currentAdmin.id) || (currentAdmin?.user_id && a.user_id === currentAdmin.user_id);
                const isActive = a.is_active !== false;
                const isTargetAdmin = ADMIN_ROLES.has((a.role || 'admin').toLowerCase());
                const isLastAdmin = isActive && isTargetAdmin && adminCount <= 1;
                const locked = !isCallerAdmin || isSelf || isLastAdmin || actingUserId === a.user_id;
                const empDisplay = a.employee_id ? (a.employee_id.startsWith('EMP-') ? a.employee_id : `EMP-${a.employee_id}`) : '—';
                let localCfg;
                try { localCfg = JSON.parse(localStorage.getItem(`nips_tech_cfg_${a.id}`) || '{}'); } catch { localCfg = {}; }
                const zones = (Array.isArray(a.assigned_zones) && a.assigned_zones.length > 0) ? a.assigned_zones : (localCfg.assigned_zones || []);
                const skills = a.skills || localCfg.skills || '—';
                const rate = a.hourly_rate || localCfg.hourly_rate || 0;
                const avail = a.availability || localCfg.availability || 'Mon–Fri 8am–5pm';
                return (
                  <tr key={a.id} style={{ opacity: isActive ? 1 : 0.72 }}>
                    <td style={{ fontWeight: 600 }}>{a.first_name} {a.last_name} {isSelf && <span style={{ fontSize: '0.7rem', color: 'var(--admin-accent)' }}>(You)</span>}</td>
                    <td><code style={{ fontSize: '0.75rem', background: 'rgba(255,138,0,0.1)', padding: '2px 6px', borderRadius: '3px' }}>{empDisplay}</code></td>
                    <td>{a.email}</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        !isActive
                          ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                          : a.invite_status === 'pending'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      }`}>
                        {!isActive ? 'Revoked' : a.invite_status === 'pending' ? 'Invite Pending' : 'Active'}
                      </span>
                    </td>
                    <td>
                      {isCallerAdmin ? (
                        <select
                          value={(a.role || 'admin').toLowerCase()}
                          disabled={locked}
                          title={locked ? 'Active self-admin or last admin role is locked' : 'Change role'}
                          onChange={(e) => updateRole(a, e.target.value)}
                          style={{ padding: '4px 8px', background: '#111111', color: '#f8fafc', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.78rem', opacity: locked ? 0.65 : 1, cursor: locked ? 'not-allowed' : 'pointer' }}
                        >
                          <option value="admin">Admin</option>
                          <option value="dispatcher">Dispatcher</option>
                          <option value="technician">Technician</option>
                          <option value="worker">Worker</option>
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#C5A059]/20 text-[#C5A059] border border-[#C5A059]/40">
                          {a.role || 'admin'}
                        </span>
                      )}
                    </td>
                    <td style={{ fontSize: '0.76rem' }}>
                      <div>{zones.length > 0 ? zones.join(', ') : 'All Zones'}</div>
                      <div style={{ color: 'var(--admin-text-sub)' }}>{skills}</div>
                    </td>
                    <td style={{ fontSize: '0.76rem' }}>
                      <div>{rate ? `$${Number(rate).toFixed(2)}/hr` : '—'}</div>
                      <div style={{ color: 'var(--admin-text-sub)' }}>{avail}</div>
                    </td>
                    <td>
                      {isCallerAdmin ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button type="button" className="btn-sm min-h-[36px]" onClick={() => openEditMember(a)}>Edit</button>
                          <button type="button" className="btn-sm min-h-[36px]" onClick={() => openTechConfig(a)}>Configure</button>
                          {isActive && a.invite_status === 'pending' && (
                            <button
                              type="button"
                              disabled={actingUserId === a.user_id}
                              onClick={() => handleResendInvite(a)}
                              className="btn-sm min-h-[36px]"
                              style={{ borderColor: '#C5A059', color: '#C5A059' }}
                            >
                              {actingUserId === a.user_id ? 'Sending...' : 'Resend Invite'}
                            </button>
                          )}
                          {!isSelf && !isLastAdmin && (
                            isActive ? (
                              <button
                                type="button"
                                disabled={actingUserId === a.user_id}
                                onClick={() => setRevokeTarget(a)}
                                className="btn-sm btn-sm--danger"
                              >
                                Revoke Access
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={actingUserId === a.user_id}
                                onClick={() => handleRestoreMember(a)}
                                className="btn-sm"
                                style={{ borderColor: '#10b981', color: '#10b981' }}
                              >
                                Restore Access
                              </button>
                            )
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[#9CA3AF]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      {editingMember && (() => {
        const isEditingSelf = editingMember.user_id && currentAdmin?.user_id && editingMember.user_id === currentAdmin.user_id;
        const isSoleActiveAdmin =
          ADMIN_ROLES.has((editingMember.role || '').toLowerCase()) &&
          editingMember.is_active !== false &&
          adminCount <= 1;
        const roleLocked = isEditingSelf || isSoleActiveAdmin;
        return (
          <div className="fixed inset-0 z-[320] bg-black/80 flex items-end sm:items-center justify-center sm:p-5">
            <form
              onSubmit={handleSaveMemberEdit}
              className="bg-[#111111] border border-white/15 rounded-t-2xl sm:rounded-2xl w-full max-w-[580px] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
              style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
                <div>
                  <h3 className="text-base font-bold text-white">Edit Team Member</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Update profile details, contact info, and staff role.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !savingMemberEdit && setEditingMember(null)}
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-white/10"
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={memberEditForm.full_name}
                    onChange={(e) => setMemberEditForm((prev) => ({ ...prev, full_name: e.target.value }))}
                    placeholder="Jane Doe"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-white/15 text-base text-white placeholder-neutral-500 focus:outline-none focus:border-white/40"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">Email</label>
                    <input
                      type="email"
                      required
                      value={memberEditForm.email}
                      onChange={(e) => setMemberEditForm((prev) => ({ ...prev, email: e.target.value }))}
                      placeholder="name@company.com"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-white/15 text-base text-white placeholder-neutral-500 focus:outline-none focus:border-white/40"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">Phone</label>
                    <input
                      type="tel"
                      value={memberEditForm.phone}
                      onChange={(e) => setMemberEditForm((prev) => ({ ...prev, phone: e.target.value }))}
                      placeholder="(555) 123-4567"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-white/15 text-base text-white placeholder-neutral-500 focus:outline-none focus:border-white/40"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">Role</label>
                    <select
                      value={memberEditForm.role}
                      disabled={roleLocked}
                      onChange={(e) => setMemberEditForm((prev) => ({ ...prev, role: e.target.value }))}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-white/15 text-base text-white focus:outline-none focus:border-white/40 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="technician" className="bg-[#0A0A0A] text-white">Technician</option>
                      <option value="worker" className="bg-[#0A0A0A] text-white">Worker</option>
                      <option value="admin" className="bg-[#0A0A0A] text-white">Admin</option>
                    </select>
                    {roleLocked && (
                      <p className="text-[11px] text-amber-300/90 mt-1.5">
                        {isEditingSelf
                          ? 'Your own role is locked here to prevent accidental lockout.'
                          : 'Locked: at least one active admin must remain.'}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">Employee ID</label>
                    <input
                      type="text"
                      value={memberEditForm.employee_id}
                      onChange={(e) => setMemberEditForm((prev) => ({ ...prev, employee_id: e.target.value }))}
                      placeholder="EMP-001"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-white/15 text-base text-white placeholder-neutral-500 focus:outline-none focus:border-white/40"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">Availability</label>
                    <select
                      value={memberEditForm.availability}
                      onChange={(e) => setMemberEditForm((prev) => ({ ...prev, availability: e.target.value }))}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-white/15 text-base text-white focus:outline-none focus:border-white/40"
                    >
                      <option value="available" className="bg-[#0A0A0A] text-white">Available</option>
                      <option value="on_job" className="bg-[#0A0A0A] text-white">On Job</option>
                      <option value="off_duty" className="bg-[#0A0A0A] text-white">Off Duty</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                      Skills / Specialties <span className="text-neutral-500">(comma-separated)</span>
                    </label>
                    <input
                      type="text"
                      value={memberEditForm.skills}
                      onChange={(e) => setMemberEditForm((prev) => ({ ...prev, skills: e.target.value }))}
                      placeholder="HVAC, Plumbing, Electrical"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0A0A0A] border border-white/15 text-base text-white placeholder-neutral-500 focus:outline-none focus:border-white/40"
                    />
                  </div>
                </div>
              </div>

              <div className="px-5 pt-3 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 border-t border-white/10 shrink-0">
                <button
                  type="button"
                  disabled={savingMemberEdit}
                  onClick={() => setEditingMember(null)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-white disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMemberEdit}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {savingMemberEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {revokeTarget && (
        <div className="fixed inset-0 z-[320] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#111111] border border-red-500/50 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="m-0 text-lg font-bold text-white">Revoke Staff Access?</h3>
            <p className="text-xs sm:text-sm text-[#CBD5E1] m-0 leading-relaxed">
              This will immediately revoke <strong className="text-white">{revokeTarget.first_name} {revokeTarget.last_name}</strong> ({revokeTarget.email}) from accessing <code className="text-[#C5A059]">/admin</code> and sign out their active sessions. Historical work orders and records stay intact, and you can restore access anytime.
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={actingUserId === revokeTarget.user_id}
                onClick={() => handleRevokeMember(revokeTarget)}
                className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {actingUserId === revokeTarget.user_id ? 'Revoking...' : 'Confirm Revoke Access'}
              </button>
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="btn-sm min-h-[44px]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {editingTech && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <form onSubmit={saveTechConfig} className="admin-form" style={{ background: 'var(--admin-card)', border: '1px solid var(--admin-accent)', borderRadius: '8px', maxWidth: '540px', width: '100%', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>Technician Config — {editingTech.first_name} {editingTech.last_name}</h3>
              <button type="button" className="btn-sm" onClick={() => setEditingTech(null)}>Close</button>
            </div>
            <label>Assigned Service Zones</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
              {SERVICE_ZONES.map((z) => (
                <label key={z.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.78rem', padding: '4px 8px', background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', borderRadius: '4px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={techForm.assigned_zones.includes(z.name)} onChange={() => toggleTechZone(z.name)} style={{ width: '14px', height: '14px', margin: 0 }} />
                  <span>{z.name}</span>
                </label>
              ))}
            </div>
            <label>Skills / Trades</label>
            <input placeholder="e.g. Plumbing, Electrical, Drywall, Appliances" value={techForm.skills} onChange={(e) => setTechForm({ ...techForm, skills: e.target.value })} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label>Hourly Cost Rate ($/hr)</label>
                <input type="number" step="0.5" min="0" placeholder="35.00" value={techForm.hourly_rate} onChange={(e) => setTechForm({ ...techForm, hourly_rate: e.target.value })} />
              </div>
              <div>
                <label>Weekly Availability</label>
                <input placeholder="Mon–Fri 8am–5pm" value={techForm.availability} onChange={(e) => setTechForm({ ...techForm, availability: e.target.value })} />
              </div>
            </div>
            <button type="submit" className="cta-button" style={{ marginTop: '12px' }}>Save Technician Config</button>
          </form>
        </div>
      )}
    </>
  );
}

// Content Panel — Reviews & FAQ nested
function ContentPanel({ subtab, onSubtab }) {
  const contentTab = ['reviews', 'faq'].includes(subtab) ? subtab : 'reviews';

  return (
    <>
      <h2>Content Management</h2>
      <div className="admin-subtabs">
        {['reviews', 'faq'].map((t) => (
          <button key={t} className={`admin-subtab${contentTab === t ? ' admin-subtab--active' : ''}`} onClick={() => onSubtab?.(t)}>
            {t}
          </button>
        ))}
      </div>
      <div style={{ marginTop: '16px' }}>
        {contentTab === 'reviews' && <ReviewsPanel />}
        {contentTab === 'faq' && <FAQPanel />}
      </div>
    </>
  );
}

function formatPhone(raw) {
  if (!raw) return '—';
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 10) return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  return raw;
}

// Customers Panel — full CRUD for customers + properties + invoices + labor ledger
function CustomersPanel({ initialSearch = '', currentAdmin, focusCustomerId = null, onClearFocusCustomer, onOpenPropertyProfile }) {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [properties, setProperties] = useState([]);
  const [propertyTenants, setPropertyTenants] = useState([]);
  const [portalPropsByCrm, setPortalPropsByCrm] = useState([]);
  const [view, setView] = useState('list'); // list, detail, add, edit
  const [detailTab, setDetailTab] = useState('overview'); // overview, invoices, ledger
  const [selected, setSelected] = useState(null);
  const [filterRole, setFilterRole] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterNewOnly, setFilterNewOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [showPropertyForm, setShowPropertyForm] = useState(false);
  const [editingPropertyId, setEditingPropertyId] = useState(null);
  const [triggerRecordKey, setTriggerRecordKey] = useState(0);
  const [triggerInvoiceKey, setTriggerInvoiceKey] = useState(0);
  const [triggerCreditKey, setTriggerCreditKey] = useState(0);
  const [showChargeModal, setShowChargeModal] = useState(false);
  const [backfillingStripe, setBackfillingStripe] = useState(false);
  const [laborBalanceMap, setLaborBalanceMap] = useState({});
  const [openedAsNew, setOpenedAsNew] = useState(false);
  const [creditInitialAllotment, setCreditInitialAllotment] = useState(true);
  const [form, setForm] = useState({
    first_name: '', last_name: '', email: '', phone: '', secondary_phone: '',
    mailing_address: '', mailing_city: 'Rome', mailing_state: 'GA', mailing_zip: '',
    role: 'homeowner', status: 'lead', subscription_tier: 'none', notes: '',
    initial_property_address: '', initial_property_city: 'Rome', initial_property_state: 'GA',
    initial_property_zip: '', initial_property_zone: 'North Rome',
    is_grandfathered: false, custom_hourly_rate: '', grandfathered_until: '', grandfathered_note: '',
  });
  const [propertyForm, setPropertyForm] = useState({
    address_line_1: '', address_line_2: '', city: 'Rome', state: 'GA',
    zip_code: '', zone: 'North Rome', gate_code: '', square_footage: '',
    unit_count: '1', year_built: '', notes: '', status: 'active',
    property_type: 'single_family', unit_label: '', building_name: '',
    units_bulk_text: '', unit_rows: ['Unit 1', 'Unit 2'],
  });

  async function fetchCustomers() {
    setLoading(true);
    setLoadError('');
    try {
      const [custRes, ledgerRes] = await Promise.allSettled([
        supabase
          .from('customers')
          .select('*, properties!properties_owner_id_fkey(*)')
          .order('created_at', { ascending: false }),
        supabase
          .from('labor_hour_transactions')
          .select('customer_id, running_balance, created_at')
          .order('created_at', { ascending: false }),
      ]);

      if (ledgerRes.status === 'fulfilled' && !ledgerRes.value.error && ledgerRes.value.data) {
        const balMap = {};
        for (const tx of ledgerRes.value.data) {
          if (tx.customer_id && balMap[tx.customer_id] === undefined) {
            balMap[tx.customer_id] = Number(tx.running_balance || 0);
          }
        }
        setLaborBalanceMap(balMap);
      } else if (ledgerRes.status === 'fulfilled' && ledgerRes.value.error) {
        console.warn('fetchCustomers labor_hour_transactions warning:', ledgerRes.value.error);
      }

      if (custRes.status === 'fulfilled' && !custRes.value.error) {
        setCustomers(custRes.value.data || []);
      } else {
        const joinErr = custRes.status === 'fulfilled' ? custRes.value.error : custRes.reason;
        console.warn('Customers joined query failed, falling back to plain select(*):', joinErr);
        const { data: plain, error: plainError } = await supabase
          .from('customers')
          .select('*')
          .order('created_at', { ascending: false });
        if (plainError) {
          console.error('fetchCustomers failed:', plainError);
          setLoadError(plainError.message || 'Failed to load customers.');
          setCustomers([]);
        } else {
          setCustomers(plain || []);
        }
      }
    } catch (err) {
      console.error('fetchCustomers unexpected error:', err);
      setLoadError(err?.message || 'Unexpected error loading customers.');
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    if (initialSearch !== undefined) {
      Promise.resolve().then(() => {
        if (active) setSearchTerm(initialSearch);
      });
    }
    return () => { active = false; };
  }, [initialSearch]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchCustomers();
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!focusCustomerId || customers.length === 0) return;
    const match = customers.find((c) => c.id === focusCustomerId);
    if (match) {
      Promise.resolve().then(() => {
        openDetail(match);
        onClearFocusCustomer?.();
      });
    }
  }, [focusCustomerId, customers]);

  async function fetchProperties(customerId, customerObj = null) {
    const { data } = await supabase.from('properties').select('*').eq('owner_id', customerId).order('created_at', { ascending: false });
    const crmRows = data || [];
    setProperties(crmRows);

    // Load active tenants for this owner's properties (graceful if migration not yet applied)
    try {
      const cust = customerObj || customers.find((c) => c.id === customerId) || selected;
      const portalId = cust ? await resolvePortalProfileId(cust) : null;
      const [portalPropsRes, tenantRes] = await Promise.allSettled([
        portalId
          ? supabase.from('customer_properties').select('*').eq('customer_id', portalId)
          : Promise.resolve({ data: [] }),
        supabase
          .from('property_tenants')
          .select('*')
          .eq('is_active', true)
          .or(
            [
              `owner_id.eq.${customerId}`,
              portalId ? `customer_id.eq.${portalId}` : null,
            ]
              .filter(Boolean)
              .join(',')
          ),
      ]);
      setPortalPropsByCrm(
        portalPropsRes.status === 'fulfilled' && !portalPropsRes.value.error
          ? portalPropsRes.value.data || []
          : []
      );
      setPropertyTenants(
        tenantRes.status === 'fulfilled' && !tenantRes.value.error
          ? tenantRes.value.data || []
          : []
      );
    } catch {
      setPortalPropsByCrm([]);
      setPropertyTenants([]);
    }
  }

  async function handleAddCustomer(e) {
    e.preventDefault();
    if (!form.first_name.trim() || !form.last_name.trim()) {
      toast.error('Please fill out First Name and Last Name.');
      return;
    }
    const safeEmail = form.email.trim() || `pending-${crypto.randomUUID().slice(0, 8)}@no-email.local`;
    if (form.is_grandfathered) {
      const parsedRate = Number(form.custom_hourly_rate);
      if (form.custom_hourly_rate === '' || !Number.isFinite(parsedRate) || parsedRate < 0) {
        toast.error('Enter a valid Custom Hourly Rate ($/hr) of $0.00 or more.');
        return;
      }
    }
    const canonicalTier = normalizeTier(form.subscription_tier);
    const { data: inserted, error } = await supabase.from('customers').insert({
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      email: safeEmail,
      phone: form.phone || null,
      secondary_phone: form.secondary_phone || null,
      mailing_address: form.mailing_address || null,
      mailing_city: form.mailing_city || 'Rome',
      mailing_state: form.mailing_state || 'GA',
      mailing_zip: form.mailing_zip || null,
      role: form.role || 'homeowner',
      status: form.status || 'lead',
      subscription_tier: canonicalTier,
      notes: form.notes || null,
      is_grandfathered: Boolean(form.is_grandfathered),
      custom_hourly_rate:
        form.is_grandfathered && form.custom_hourly_rate !== ''
          ? Number(Number(form.custom_hourly_rate).toFixed(2))
          : null,
      grandfathered_until: form.is_grandfathered && form.grandfathered_until ? form.grandfathered_until : null,
      grandfathered_note:
        form.is_grandfathered && form.grandfathered_note?.trim()
          ? form.grandfathered_note.trim()
          : null,
    }).select().single();
    if (error) { toast.error('Error inserting customer: ' + error.message); return; }

    let activeCustomer = inserted;
    const initialHours = getTierMeta(canonicalTier).annualHours;
    if (creditInitialAllotment && initialHours > 0 && inserted?.id) {
      const planTitle = canonicalTier === 'premier' ? 'Premier' : 'Advanced';
      const { error: creditErr } = await supabase.rpc('admin_credit_labor_hours', {
        p_customer_id: inserted.id,
        p_hours: initialHours,
        p_reason: `Initial annual plan allotment (${planTitle})`,
        p_cost: 0,
      });
      if (creditErr) {
        toast.error(`Client created, but labor hour credit failed: ${creditErr.message}`);
      }
    }
    if (form.initial_property_address.trim() && inserted?.id) {
      const propPayload = {
        owner_id: inserted.id,
        customer_id: inserted.id,
        address_line_1: form.initial_property_address.trim(),
        city: form.initial_property_city.trim() || 'Rome',
        state: form.initial_property_state.trim() || 'GA',
        zip_code: form.initial_property_zip.trim() || '30161',
        zone: form.initial_property_zone || 'North Rome',
        status: 'active',
      };
      const { error: propErr } = await supabase.from('properties').insert(propPayload);
      if (!propErr) {
        await ensureZoneAccountNumber(inserted, propPayload.zone);
      }
      const { data: refreshed } = await supabase.from('customers').select('*').eq('id', inserted.id).maybeSingle();
      if (refreshed) activeCustomer = refreshed;
    }

    toast.success(`Client created (${activeCustomer?.account_number || 'Account assigned'})`);
    await fetchCustomers();
    resetForm();
    if (activeCustomer) {
      openDetail(activeCustomer);
    } else {
      setView('list');
    }
  }

  async function handleRegenerateClaimToken(customerRow) {
    if (!customerRow?.id || customerRow.auth_user_id) return;
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const nextToken = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('customers')
      .update({ claim_token: nextToken, claim_token_created_at: nowIso })
      .eq('id', customerRow.id);
    if (error) {
      toast.error(`Could not regenerate claim link: ${error.message}`);
      return;
    }
    const updated = { ...customerRow, claim_token: nextToken, claim_token_created_at: nowIso };
    setSelected(updated);
    setCustomers((prev) => prev.map((c) => (c.id === customerRow.id ? updated : c)));
    toast.success('Claim link regenerated!');
  }

  async function handleEditCustomer(e) {
    e.preventDefault();
    if (!form.first_name || !form.last_name || !form.email) {
      toast.error('Please fill out First Name, Last Name, and Email.');
      return;
    }
    if (form.is_grandfathered) {
      const parsedRate = Number(form.custom_hourly_rate);
      if (form.custom_hourly_rate === '' || !Number.isFinite(parsedRate) || parsedRate < 0) {
        toast.error('Enter a valid Custom Hourly Rate ($/hr) of $0.00 or more.');
        return;
      }
    }
    const { data: updated, error } = await supabase.from('customers').update({
      first_name: form.first_name,
      last_name: form.last_name,
      email: form.email,
      phone: form.phone || null,
      secondary_phone: form.secondary_phone || null,
      mailing_address: form.mailing_address || null,
      mailing_city: form.mailing_city || 'Rome',
      mailing_state: form.mailing_state || 'GA',
      mailing_zip: form.mailing_zip || null,
      role: form.role || 'homeowner',
      status: form.status || 'lead',
      subscription_tier: form.subscription_tier || 'none',
      notes: form.notes || null,
      is_grandfathered: Boolean(form.is_grandfathered),
      custom_hourly_rate:
        form.is_grandfathered && form.custom_hourly_rate !== ''
          ? Number(Number(form.custom_hourly_rate).toFixed(2))
          : null,
      grandfathered_until: form.is_grandfathered && form.grandfathered_until ? form.grandfathered_until : null,
      grandfathered_note:
        form.is_grandfathered && form.grandfathered_note?.trim()
          ? form.grandfathered_note.trim()
          : null,
    }).eq('id', selected.id).select().single();
    if (error) {
      toast.error('Error updating customer: ' + error.message);
      return;
    }
    toast.success('Client information updated.');
    fetchCustomers();
    setView('detail');
    setSelected(updated || { ...selected, ...form });
  }

  async function handleDeleteCustomer(id) {
    if (!confirm('Delete this customer and all their properties? This cannot be undone.')) return;
    await supabase.from('customers').delete().eq('id', id);
    fetchCustomers();
    setView('list');
    setSelected(null);
  }

  async function ensureZoneAccountNumber(customerRow, zoneName) {
    const cur = (customerRow?.account_number || '').trim();
    const needsUpgrade = !cur || cur.startsWith('1000-') || cur.startsWith('NIPS-ACCT-');
    if (!needsUpgrade) return cur;

    let nextAcct = null;
    const { data: rpcAcct, error: rpcErr } = await supabase.rpc('generate_zone_account_number', {
      p_zone: zoneName || null,
    });
    if (!rpcErr && rpcAcct) {
      nextAcct = rpcAcct;
    } else {
      const zonePrefix = getZoneId(zoneName);
      for (let i = 0; i < 10; i++) {
        const rand4 = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
        const candidate = `${zonePrefix}-${rand4}`;
        const { data: clash } = await supabase
          .from('customers')
          .select('id')
          .eq('account_number', candidate)
          .maybeSingle();
        if (!clash) {
          nextAcct = candidate;
          break;
        }
      }
    }

    if (nextAcct && nextAcct !== cur) {
      await supabase.from('customers').update({ account_number: nextAcct }).eq('id', customerRow.id);
      if (customerRow.auth_user_id) {
        await supabase.from('customer_profiles').update({ account_number: nextAcct }).eq('id', customerRow.auth_user_id);
      }
      return nextAcct;
    }
    return cur;
  }

  async function syncPortalProperty(customerRow, propPayload) {
    const portalId = await resolvePortalProfileId(customerRow);
    if (!portalId) return;

    const unitLabel = (propPayload.unit_label || '').trim();
    const buildingName = (propPayload.building_name || '').trim();
    const propType = propPayload.property_type === 'multi_unit' ? 'multi_unit' : 'single_family';

    const { data: existingPortal } = await supabase
      .from('customer_properties')
      .select('*')
      .eq('customer_id', portalId)
      .ilike('address_line1', propPayload.address_line_1.trim());

    const alreadySynced = (existingPortal || []).some(
      (cp) => (cp.unit_label || '').trim().toLowerCase() === unitLabel.toLowerCase()
    );

    if (!alreadySynced) {
      const label = buildingName && unitLabel
        ? `${buildingName} • ${unitLabel}`
        : unitLabel
          ? `${propPayload.zone ? `${propPayload.zone} ` : ''}${unitLabel}`
          : propPayload.zone
            ? `${propPayload.zone} Property`
            : 'Primary';

      await supabase.from('customer_properties').insert({
        customer_id: portalId,
        label,
        address_line1: propPayload.address_line_1.trim(),
        address_line2: propPayload.address_line_2?.trim() || null,
        city: propPayload.city.trim(),
        state: propPayload.state.trim() || 'GA',
        zip: propPayload.zip_code.trim(),
        area: propPayload.zone || null,
        notes: propPayload.notes?.trim() || null,
        property_type: propType,
        unit_label: unitLabel || null,
        building_name: buildingName || null,
      });
    }
  }

  function parseBulkUnitLabels(rawText) {
    return (rawText || '')
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function getMultiUnitCandidateLabels(formObj) {
    const fromRows = (formObj.unit_rows || []).map((s) => s.trim()).filter(Boolean);
    const fromBulk = parseBulkUnitLabels(formObj.units_bulk_text);
    const seen = new Set();
    const result = [];
    for (const label of [...fromRows, ...fromBulk]) {
      const key = label.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(label);
      }
    }
    return result;
  }

  async function handleSaveProperty(e) {
    e.preventDefault();
    if (!propertyForm.address_line_1 || !propertyForm.city || !propertyForm.state || !propertyForm.zip_code) {
      toast.error('Please fill out Address, City, State, and Zip Code.');
      return;
    }

    const isMultiUnit = propertyForm.property_type === 'multi_unit';
    const baseProp = {
      address_line_1: propertyForm.address_line_1.trim(),
      address_line_2: propertyForm.address_line_2?.trim() || null,
      city: propertyForm.city.trim(),
      state: propertyForm.state.trim() || 'GA',
      zip_code: propertyForm.zip_code.trim(),
      zone: propertyForm.zone || 'Unassigned / Other',
      gate_code: propertyForm.gate_code?.trim() || null,
      square_footage: propertyForm.square_footage ? parseInt(propertyForm.square_footage, 10) || null : null,
      unit_count: propertyForm.unit_count ? parseInt(propertyForm.unit_count, 10) || 1 : 1,
      year_built: propertyForm.year_built ? parseInt(propertyForm.year_built, 10) || null : null,
      notes: propertyForm.notes?.trim() || null,
      status: propertyForm.status || 'active',
      property_type: isMultiUnit ? 'multi_unit' : 'single_family',
      unit_label: isMultiUnit ? (propertyForm.unit_label?.trim() || null) : null,
      building_name: isMultiUnit ? (propertyForm.building_name?.trim() || null) : null,
    };

    if (editingPropertyId) {
      if (isMultiUnit && baseProp.unit_label) {
        const dup = properties.some(
          (p) =>
            p.id !== editingPropertyId &&
            (p.address_line_1 || '').trim().toLowerCase() === baseProp.address_line_1.toLowerCase() &&
            (p.unit_label || '').trim().toLowerCase() === baseProp.unit_label.toLowerCase()
        );
        if (dup) {
          toast.error(`Unit "${baseProp.unit_label}" already exists at ${baseProp.address_line_1}.`);
          return;
        }
      }
      const { error } = await supabase.from('properties').update(baseProp).eq('id', editingPropertyId);
      if (error) {
        toast.error(`Error updating property: ${error.message}`);
        return;
      }
      await fetchProperties(selected.id);
      await fetchCustomers();
      const { data: refreshed } = await supabase.from('customers').select('*').eq('id', selected.id).maybeSingle();
      if (refreshed) setSelected(refreshed);
      toast.success('Property updated.');
      setShowPropertyForm(false);
      setEditingPropertyId(null);
      resetPropertyForm();
      return;
    }

    if (isMultiUnit) {
      const unitLabels = getMultiUnitCandidateLabels(propertyForm);
      if (unitLabels.length === 0) {
        toast.error('Enter at least one unit label (e.g., Unit 101, Apt A).');
        return;
      }

      const existingUnitsAtAddress = new Set(
        properties
          .filter((p) => (p.address_line_1 || '').trim().toLowerCase() === baseProp.address_line_1.toLowerCase())
          .map((p) => (p.unit_label || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const duplicates = unitLabels.filter((u) => existingUnitsAtAddress.has(u.toLowerCase()));
      if (duplicates.length > 0) {
        toast.error(`Duplicate unit(s) already exist at ${baseProp.address_line_1}: ${duplicates.join(', ')}`);
        return;
      }

      const rowsToInsert = unitLabels.map((label) => ({
        ...baseProp,
        unit_label: label,
        unit_count: 1,
        owner_id: selected.id,
        customer_id: selected.id,
      }));

      const { error } = await supabase.from('properties').insert(rowsToInsert);
      if (error) {
        toast.error(`Error adding multi-unit properties: ${error.message}`);
        return;
      }

      for (const row of rowsToInsert) {
        await syncPortalProperty(selected, row);
      }
      const updatedAcct = await ensureZoneAccountNumber(selected, baseProp.zone);
      await fetchProperties(selected.id);
      await fetchCustomers();
      const { data: refreshed } = await supabase.from('customers').select('*').eq('id', selected.id).maybeSingle();
      if (refreshed) setSelected(refreshed);
      toast.success(`Added ${rowsToInsert.length} ${rowsToInsert.length === 1 ? 'unit' : 'units'} at ${baseProp.address_line_1}${updatedAcct ? ` (Account # ${updatedAcct})` : ''}.`);
      setShowPropertyForm(false);
      resetPropertyForm();
      return;
    }

    const { error } = await supabase.from('properties').insert({
      ...baseProp,
      owner_id: selected.id,
      customer_id: selected.id,
    });
    if (error) {
      toast.error(`Error adding property: ${error.message}`);
      return;
    }
    await syncPortalProperty(selected, baseProp);
    const updatedAcct = await ensureZoneAccountNumber(selected, baseProp.zone);
    await fetchProperties(selected.id);
    await fetchCustomers();
    const { data: refreshed } = await supabase.from('customers').select('*').eq('id', selected.id).maybeSingle();
    if (refreshed) setSelected(refreshed);
    toast.success(`Property added${updatedAcct ? ` (Account # ${updatedAcct})` : ''}.`);
    setShowPropertyForm(false);
    resetPropertyForm();
  }

  function openEditProperty(p) {
    setEditingPropertyId(p.id);
    setPropertyForm({
      address_line_1: p.address_line_1 || '',
      address_line_2: p.address_line_2 || '',
      city: p.city || 'Rome',
      state: p.state || 'GA',
      zip_code: p.zip_code || '',
      zone: p.zone || 'North Rome',
      gate_code: p.gate_code || '',
      square_footage: p.square_footage || '',
      unit_count: p.unit_count || '1',
      year_built: p.year_built || '',
      notes: p.notes || '',
      status: p.status || 'active',
      property_type: p.property_type === 'multi_unit' || p.unit_label ? 'multi_unit' : 'single_family',
      unit_label: p.unit_label || '',
      building_name: p.building_name || '',
      units_bulk_text: '',
      unit_rows: [],
    });
    setShowPropertyForm(true);
  }

  function openAddUnitToBuilding(p) {
    setEditingPropertyId(null);
    setPropertyForm({
      address_line_1: p.address_line_1 || '',
      address_line_2: p.address_line_2 || '',
      city: p.city || 'Rome',
      state: p.state || 'GA',
      zip_code: p.zip_code || '',
      zone: p.zone || 'North Rome',
      gate_code: p.gate_code || '',
      square_footage: '',
      unit_count: '1',
      year_built: '',
      notes: p.notes || '',
      status: 'active',
      property_type: 'multi_unit',
      unit_label: '',
      building_name: p.building_name || '',
      units_bulk_text: '',
      unit_rows: [''],
    });
    setShowPropertyForm(true);
  }

  async function handleDeleteProperty(propId) {
    if (!confirm('Delete this property?')) return;
    await supabase.from('properties').delete().eq('id', propId);
    fetchProperties(selected.id);
  }

  function resetForm() {
    setCreditInitialAllotment(true);
    setForm({
      first_name: '', last_name: '', email: '', phone: '', secondary_phone: '',
      mailing_address: '', mailing_city: 'Rome', mailing_state: 'GA', mailing_zip: '',
      role: 'homeowner', status: 'lead', subscription_tier: 'none', notes: '',
      initial_property_address: '', initial_property_city: 'Rome', initial_property_state: 'GA',
      initial_property_zip: '', initial_property_zone: 'North Rome',
      is_grandfathered: false, custom_hourly_rate: '', grandfathered_until: '', grandfathered_note: '',
    });
  }

  function resetPropertyForm() {
    setPropertyForm({
      address_line_1: '', address_line_2: '', city: 'Rome', state: 'GA',
      zip_code: '', zone: 'North Rome', gate_code: '', square_footage: '',
      unit_count: '1', year_built: '', notes: '', status: 'active',
      property_type: 'single_family', unit_label: '', building_name: '',
      units_bulk_text: '', unit_rows: ['Unit 1', 'Unit 2'],
    });
  }

  async function openDetail(customer) {
    setOpenedAsNew(!customer.admin_first_viewed_at);
    setSelected(customer);
    setDetailTab('overview');
    setView('detail');
    fetchProperties(customer.id, customer);

    if (!customer.admin_first_viewed_at) {
      const viewedAt = new Date().toISOString();
      const viewedBy = currentAdmin?.user_id || null;
      const { error } = await supabase
        .from('customers')
        .update({ admin_first_viewed_at: viewedAt, admin_first_viewed_by: viewedBy })
        .eq('id', customer.id)
        .is('admin_first_viewed_at', null);

      if (!error) {
        setCustomers((prev) =>
          prev.map((c) => (c.id === customer.id ? { ...c, admin_first_viewed_at: viewedAt, admin_first_viewed_by: viewedBy } : c))
        );
      }
    }
  }

  function openEdit(customer) {
    const canonicalTier = normalizeTier(customer.subscription_tier);
    setSelected(customer);
    setForm({
      ...customer,
      role: customer.role || 'homeowner',
      status: customer.status || 'lead',
      subscription_tier: canonicalTier,
      mailing_address: customer.mailing_address || '',
      mailing_city: customer.mailing_city || 'Rome',
      mailing_state: customer.mailing_state || 'GA',
      mailing_zip: customer.mailing_zip || '',
      is_grandfathered: Boolean(customer.is_grandfathered),
      custom_hourly_rate: customer.custom_hourly_rate != null ? String(customer.custom_hourly_rate) : '',
      grandfathered_until: customer.grandfathered_until ? String(customer.grandfathered_until).slice(0, 10) : '',
      grandfathered_note: customer.grandfathered_note || '',
    });
    setView('edit');
  }

  const roleColors = { homeowner: 'var(--accent)', landlord: '#4caf50', tenant: '#2196f3' };
  const statusColors = { lead: '#ff9800', active: '#4caf50', inactive: '#9e9e9e', past: '#f44336' };

  const newSignupsCount = customers.filter((c) => !c.admin_first_viewed_at).length;

  const filtered = customers
    .filter((c) => {
      if (filterNewOnly && c.admin_first_viewed_at) return false;
      if (filterRole !== 'all' && c.role !== filterRole) return false;
      if (filterStatus !== 'all' && c.status !== filterStatus) return false;
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        return (
          (c.first_name + ' ' + c.last_name).toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          (c.account_number || '').toLowerCase().includes(q) ||
          (Array.isArray(c.properties) && c.properties.some((p) =>
            (p.property_code || '').toLowerCase().includes(q) ||
            (p.address_line_1 || '').toLowerCase().includes(q)
          ))
        );
      }
      return true;
    })
    .sort((a, b) => {
      const aNew = !a.admin_first_viewed_at ? 1 : 0;
      const bNew = !b.admin_first_viewed_at ? 1 : 0;
      if (aNew !== bNew) return bNew - aNew;
      return new Date(b.created_at) - new Date(a.created_at);
    });

  return (
    <div style={{ position: 'relative', minHeight: '100%' }}>
      {/* MAIN LIST */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
        <div className="customers-header">
          <h2>Customers ({filtered.length})</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-sm"
              disabled={backfillingStripe}
              onClick={async () => {
                setBackfillingStripe(true);
                try {
                  const { data, error } = await supabase.functions.invoke('admin-billing-action', {
                    body: { action: 'backfill_stripe_customers' },
                  });
                  if (error) throw error;
                  if (data?.error) throw new Error(data.error);
                  toast.success(`Matched ${data.matched || 0} existing, created ${data.created || 0} new Stripe customers.`);
                  fetchCustomers();
                } catch (err) {
                  toast.error(err.message || 'Stripe backfill failed.');
                } finally {
                  setBackfillingStripe(false);
                }
              }}
            >
              {backfillingStripe ? 'Syncing Stripe...' : 'Sync / Backfill Stripe Customers'}
            </button>
            <button className="cta-button" style={{ padding: '8px 16px', fontSize: '0.8rem' }} onClick={() => { resetForm(); setView('add'); setSelected(null); }}>+ New Client</button>
          </div>
        </div>

        <div className="customers-filters">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name, email, account #, or property ID..."
            className="customers-search"
          />
          <select value={filterRole} onChange={(e) => setFilterRole(e.target.value)} className="customers-filter-select">
            <option value="all">All Roles</option>
            <option value="homeowner">Homeowners</option>
            <option value="landlord">Landlords</option>
            <option value="tenant">Tenants</option>
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="customers-filter-select">
            <option value="all">All Statuses</option>
            <option value="lead">Leads</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="past">Past</option>
          </select>
          <button
            type="button"
            onClick={() => setFilterNewOnly((v) => !v)}
            style={{
              padding: '7px 12px',
              borderRadius: '6px',
              border: filterNewOnly ? '1px solid #ff8a00' : '1px solid var(--admin-border)',
              background: filterNewOnly ? 'rgba(255,138,0,0.18)' : 'var(--admin-card)',
              color: filterNewOnly ? '#ff8a00' : 'var(--text-main)',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            New Signups ({newSignupsCount})
          </button>
        </div>

        {loadError && (
          <div
            role="alert"
            className="mb-4 p-4 rounded-xl bg-red-950/60 border border-red-500/50 text-red-200 flex items-center justify-between gap-3 flex-wrap"
          >
            <div className="text-xs sm:text-sm">
              <strong className="font-bold text-red-300">Error loading customers:</strong> {loadError}
            </div>
            <button
              type="button"
              onClick={fetchCustomers}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <p className="empty-state">Loading customers...</p>
        ) : filtered.length === 0 ? (
          <p className="empty-state">No customers found.</p>
        ) : (
          <>
          {/* MOBILE CRM CARDS (< md) */}
          <div className="md:hidden space-y-3">
            {filtered.map((c) => {
              const primaryZone = c.properties?.[0]?.zone || 'Unassigned';
              const bankedHrs = laborBalanceMap[c.id] ?? 0;
              return (
                <div
                  key={`m-cust-${c.id}`}
                  className="bg-[#111111] border border-white/10 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-base text-white truncate">{c.first_name} {c.last_name}</strong>
                        {!c.admin_first_viewed_at && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#ff8a00] text-black uppercase tracking-wider">
                            NEW
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#A0A0A0] truncate m-0 mt-0.5">{c.email}</p>
                    </div>
                    {c.account_number && (
                      <code className="text-[11px] px-2 py-0.5 rounded bg-[#ff8a00]/15 text-[#C5A059] font-bold shrink-0">
                        {c.account_number}
                      </code>
                    )}
                  </div>
                  {(() => {
                    const legacyRate = getEffectiveHourlyRate(c, STANDARD_HOURLY_RATE);
                    return legacyRate.isGrandfathered ? (
                      <div>
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-number">
                          Legacy Rate (${legacyRate.rate}/hr)
                        </span>
                      </div>
                    ) : null;
                  })()}

                  <div className="grid grid-cols-3 gap-2 text-xs bg-[#0A0A0A] border border-white/5 rounded-lg p-2.5">
                    <div>
                      <span className="text-[10px] uppercase text-[#A0A0A0] block">Zone</span>
                      <span className="text-white font-semibold truncate block">{primaryZone}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-[#A0A0A0] block">Plan</span>
                      <span className="text-white font-semibold truncate block">{getTierMeta(c.subscription_tier).label}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-[#A0A0A0] block">Banked</span>
                      <span className="text-[#C5A059] font-bold block">{bankedHrs} hrs</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {c.phone ? (
                      <a
                        href={`tel:${c.phone}`}
                        className="btn-sm min-h-[44px] flex items-center justify-center gap-1.5 no-underline"
                      >
                        <Phone size={14} /> Call
                      </a>
                    ) : (
                      <span className="btn-sm min-h-[44px] flex items-center justify-center opacity-40">No Phone</span>
                    )}
                    <button
                      type="button"
                      className="btn-sm min-h-[44px] flex items-center justify-center gap-1"
                      onClick={() => { setSelected(c); setShowChargeModal(true); }}
                    >
                      <CreditCard size={14} /> Charge
                    </button>
                    <button
                      type="button"
                      className="cta-button min-h-[44px] flex items-center justify-center text-xs"
                      style={{ padding: '8px 10px' }}
                      onClick={() => openDetail(c)}
                    >
                      Open
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* DESKTOP CRM TABLE (>= md) */}
          <div className="hidden md:block overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                {view === 'list' && <th>Role & Status</th>}
                {view === 'list' && <th>Subscription</th>}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} style={{ background: selected?.id === c.id ? 'var(--admin-accent-glow)' : 'transparent' }}>
                  <td>
                    <strong>{c.first_name} {c.last_name}</strong>
                    {!c.admin_first_viewed_at && (
                      <span
                        style={{
                          marginLeft: '8px',
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#ff8a00',
                          color: '#000',
                          letterSpacing: '0.05em',
                          textTransform: 'uppercase',
                          verticalAlign: 'middle',
                        }}
                      >
                        NEW
                      </span>
                    )}
                    {c.account_number && (
                      <code style={{ marginLeft: '8px', fontSize: '0.7rem', padding: '1px 6px', borderRadius: '3px', background: 'rgba(255,138,0,0.12)', color: 'var(--admin-accent)', whiteSpace: 'nowrap', display: 'inline-block' }}>
                        {c.account_number}
                      </code>
                    )}
                    {(() => {
                      const legacyRate = getEffectiveHourlyRate(c, STANDARD_HOURLY_RATE);
                      return legacyRate.isGrandfathered ? (
                        <span style={{ marginLeft: '6px', fontSize: '0.68rem', padding: '1px 6px', borderRadius: '3px', background: 'rgba(245,158,11,0.18)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.4)', fontWeight: 700, whiteSpace: 'nowrap', display: 'inline-block' }}>
                          Legacy Rate (${legacyRate.rate}/hr)
                        </span>
                      ) : null;
                    })()}
                    <br />
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-sub)' }}>{c.email}</span>
                  </td>
                  {view === 'list' && (
                    <td>
                      <span className="customer-badge" style={{ background: roleColors[c.role] }}>{c.role}</span>
                      <span className="customer-badge" style={{ background: statusColors[c.status] }}>{c.status}</span>
                    </td>
                  )}
                  {view === 'list' && (
                    <td>{getTierMeta(c.subscription_tier).label}</td>
                  )}
                  <td>
                    <button className="btn-sm" onClick={() => openDetail(c)}>View</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          </>
        )}
      </div>

      {/* MODAL POPUP (Bottom Sheet on Mobile) */}
      {view !== 'list' && (
        <div className="fixed inset-0 bg-black/80 z-[1000] flex items-end sm:items-center justify-center sm:p-5">
          <div className="bg-[#111111] border border-white/10 rounded-t-2xl sm:rounded-2xl w-full max-w-[920px] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
          <div className="overflow-y-auto p-4 sm:p-8 flex-1" style={{ paddingBottom: 'calc(24px + env(safe-area-inset-bottom))' }}>
          
          {(view === 'add' || view === 'edit') && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h2 style={{ margin: 0 }}>{view === 'add' ? '+ New Client' : `Edit: ${form.first_name} ${form.last_name}`}</h2>
                <button className="btn-sm" onClick={() => { setView(view === 'edit' ? 'detail' : 'list'); resetForm(); }}>Close</button>
              </div>
              <form className="admin-form" onSubmit={view === 'add' ? handleAddCustomer : handleEditCustomer} style={{ maxWidth: '100%' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label>First Name *</label>
                    <input type="text" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} required />
                  </div>
                  <div>
                    <label>Last Name *</label>
                    <input type="text" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} required />
                  </div>
                </div>
                <div>
                  <label>Email {view === 'edit' ? '*' : '(Optional — client can provide when claiming portal)'}</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required={view === 'edit'} placeholder="client@example.com" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label>Phone</label>
                    <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                  </div>
                  <div>
                    <label>Secondary Phone</label>
                    <input type="tel" value={form.secondary_phone} onChange={(e) => setForm({ ...form, secondary_phone: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label>Mailing Street Address (for #10 Window Mailers)</label>
                  <input type="text" placeholder="123 Broad St" value={form.mailing_address} onChange={(e) => setForm({ ...form, mailing_address: e.target.value })} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '12px' }}>
                  <div>
                    <label>Mailing City</label>
                    <input type="text" value={form.mailing_city} onChange={(e) => setForm({ ...form, mailing_city: e.target.value })} />
                  </div>
                  <div>
                    <label>State</label>
                    <input type="text" value={form.mailing_state} onChange={(e) => setForm({ ...form, mailing_state: e.target.value })} />
                  </div>
                  <div>
                    <label>ZIP</label>
                    <input type="text" value={form.mailing_zip} onChange={(e) => setForm({ ...form, mailing_zip: e.target.value })} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                  <div>
                    <label>Role *</label>
                    <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                      <option value="homeowner">Homeowner</option>
                      <option value="landlord">Landlord</option>
                      <option value="tenant">Tenant</option>
                    </select>
                  </div>
                  <div>
                    <label>Status</label>
                    <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                      <option value="lead">Lead</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                      <option value="past">Past</option>
                    </select>
                  </div>
                  <div>
                    <label>Subscription</label>
                    <select value={form.subscription_tier} onChange={(e) => setForm({ ...form, subscription_tier: e.target.value })}>
                      <option value="none">None</option>
                      <option value="core">Core ($49/mo)</option>
                      <option value="advanced">Advanced ($129/mo)</option>
                      <option value="premier">Premier ($199/mo)</option>
                    </select>
                  </div>
                </div>
                {view === 'add' && getTierMeta(form.subscription_tier).annualHours > 0 && (
                  <label className="flex items-start gap-2.5 bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={creditInitialAllotment}
                      onChange={(e) => setCreditInitialAllotment(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#C5A059] shrink-0"
                    />
                    <span className="text-xs text-white leading-snug">
                      <strong className="text-emerald-300">
                        Credit initial annual labor allotment (+{getTierMeta(form.subscription_tier).annualHours} hrs)
                      </strong>
                      <span className="block text-[11px] text-[#CBD5E1] mt-0.5">
                        Uncheck if you are about to send a Stripe Checkout link that credits hours upon payment.
                      </span>
                    </span>
                  </label>
                )}
                <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-3.5 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span>
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-300 block">
                        Grandfathered Rate
                      </span>
                      <span className="text-[11px] text-[#CBD5E1] block">
                        Lock in a custom hourly labor rate for this legacy client (tier % discounts do not stack).
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_grandfathered)}
                      onChange={(e) => setForm({ ...form, is_grandfathered: e.target.checked })}
                      className="w-4 h-4 accent-[#C5A059] shrink-0"
                    />
                  </label>
                  {form.is_grandfathered && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                      <div>
                        <label>Custom Hourly Rate ($/hr) *</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          inputMode="decimal"
                          placeholder="e.g., 75.00"
                          value={form.custom_hourly_rate}
                          onChange={(e) => setForm({ ...form, custom_hourly_rate: e.target.value })}
                          className="text-base"
                          required
                        />
                      </div>
                      <div>
                        <label>Valid Until (Optional)</label>
                        <input
                          type="date"
                          value={form.grandfathered_until}
                          onChange={(e) => setForm({ ...form, grandfathered_until: e.target.value })}
                          className="text-base"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label>Internal Note (Admin Only)</label>
                        <input
                          type="text"
                          placeholder="e.g., 2024 founding homeowner rate — never shown to client"
                          value={form.grandfathered_note}
                          onChange={(e) => setForm({ ...form, grandfathered_note: e.target.value })}
                          className="text-base"
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label>Internal Notes</label>
                  <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Admin-only notes about this customer..." />
                </div>
                {view === 'add' && (
                  <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-3.5 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#C5A059]">
                      Initial Service Property (Optional — auto-assigns ZONE_ID-RANDOM4 Account #)
                    </div>
                    <div>
                      <label>Property Street Address</label>
                      <input
                        type="text"
                        placeholder="e.g., 412 Broad St"
                        value={form.initial_property_address}
                        onChange={(e) => setForm({ ...form, initial_property_address: e.target.value })}
                      />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '10px' }}>
                      <div>
                        <label>City</label>
                        <input
                          type="text"
                          value={form.initial_property_city}
                          onChange={(e) => setForm({ ...form, initial_property_city: e.target.value })}
                        />
                      </div>
                      <div>
                        <label>State</label>
                        <input
                          type="text"
                          value={form.initial_property_state}
                          onChange={(e) => setForm({ ...form, initial_property_state: e.target.value })}
                        />
                      </div>
                      <div>
                        <label>ZIP</label>
                        <input
                          type="text"
                          value={form.initial_property_zip}
                          onChange={(e) => setForm({ ...form, initial_property_zip: e.target.value })}
                        />
                      </div>
                      <div>
                        <label>Service Zone</label>
                        <select
                          value={form.initial_property_zone}
                          onChange={(e) => setForm({ ...form, initial_property_zone: e.target.value })}
                        >
                          {SERVICE_ZONES.map((z) => (
                            <option key={z.id} value={z.name}>{z.name} ({z.id})</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
                <button type="submit" className="cta-button min-h-[44px]" style={{ alignSelf: 'flex-start', padding: '10px 20px', fontSize: '0.8rem' }}>
                  {view === 'add' ? 'Create Client & Open Profile' : 'Save Changes'}
                </button>
              </form>
            </>
          )}

          {view === 'detail' && selected && (
            <>
              {/* TOP STICKY BAR */}
              <div className="sticky top-0 z-20 -mx-4 sm:-mx-8 px-4 sm:px-8 py-3 bg-[#111111]/95 backdrop-blur border-b border-white/10 flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    className="btn-sm min-h-[44px] flex items-center gap-1.5 shrink-0"
                    onClick={() => { setView('list'); setSelected(null); }}
                  >
                    <ArrowLeft size={15} />
                    <span>Back</span>
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="m-0 text-base sm:text-xl truncate">{selected.first_name} {selected.last_name}</h2>
                      {openedAsNew && (
                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#ff8a00] text-black uppercase tracking-wider">
                          NEW
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {selected.account_number && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(selected.account_number);
                        toast.success(`Copied ${selected.account_number}`);
                      }}
                      title="Copy Account Number"
                      className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#ff8a00]/15 border border-[#C5A059] text-[#C5A059] text-xs font-bold cursor-pointer"
                    >
                      <code>{selected.account_number}</code>
                      <Copy size={12} />
                    </button>
                  )}
                  <button type="button" className="btn-sm min-h-[44px]" onClick={() => { setView('list'); setSelected(null); }}>
                    <X size={15} />
                  </button>
                </div>
              </div>

              {/* COMPACT FIELD-TECH SUMMARY CARD */}
              {(() => {
                const primaryProp = properties[0] || selected.properties?.[0];
                const fullPropAddress = primaryProp
                  ? `${primaryProp.address_line_1}, ${primaryProp.city || 'Rome'}, ${primaryProp.state || 'GA'} ${primaryProp.zip_code || ''}`.trim()
                  : '';
                const bankedHours = laborBalanceMap[selected.id] ?? 0;
                return (
                  <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-3.5 sm:p-4 mb-4 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex gap-2 flex-wrap">
                        <span className="customer-badge" style={{ background: roleColors[selected.role] }}>{selected.role}</span>
                        <span className="customer-badge" style={{ background: statusColors[selected.status] }}>{selected.status}</span>
                        <span className="customer-badge" style={{ background: 'var(--admin-accent)', color: '#111' }}>
                          {normalizeTier(selected.subscription_tier) === 'none' ? 'No Plan' : getTierMeta(selected.subscription_tier).label}
                        </span>
                        {(() => {
                          const legacyRate = getEffectiveHourlyRate(selected, STANDARD_HOURLY_RATE);
                          return legacyRate.isGrandfathered ? (
                            <span
                              className="customer-badge font-number"
                              style={{
                                background: 'rgba(245,158,11,0.2)',
                                color: '#fbbf24',
                                border: '1px solid rgba(245,158,11,0.5)',
                              }}
                            >
                              Legacy Rate (${legacyRate.rate}/hr)
                            </span>
                          ) : null;
                        })()}
                        <span
                          className="customer-badge"
                          style={{
                            background: selected.auth_user_id ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)',
                            color: selected.auth_user_id ? '#10b981' : '#f59e0b',
                            border: `1px solid ${selected.auth_user_id ? '#10b981' : '#f59e0b'}`,
                          }}
                        >
                          {selected.auth_user_id ? 'Portal Active' : 'Not Claimed'}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-[#C5A059] font-mono">
                        Banked Labor: {bankedHours} hrs
                      </span>
                    </div>

                    {!selected.auth_user_id && selected.claim_token && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        <button
                          type="button"
                          className="btn-sm min-h-[44px] flex items-center justify-center gap-1.5"
                          onClick={() => {
                            const url = `https://naileditpropertysolutions.com/claim/${selected.claim_token}`;
                            navigator.clipboard?.writeText(url);
                            toast.success('Claim link copied to clipboard!');
                          }}
                        >
                          <Copy size={13} /> Copy Claim Link
                        </button>
                        <button
                          type="button"
                          className="btn-sm min-h-[44px] flex items-center justify-center gap-1.5"
                          onClick={() => {
                            const url = `https://naileditpropertysolutions.com/claim/${selected.claim_token}`;
                            const sms = `Hi ${selected.first_name || 'there'}, your Nailed It Property Solutions client portal (Account #${selected.account_number || 'Pending'}) with your property records is ready. Set your password anytime here: ${url}`;
                            navigator.clipboard?.writeText(sms);
                            toast.success('SMS invite copied to clipboard!');
                          }}
                        >
                          <Copy size={13} /> Copy Text Invite
                        </button>
                        <button
                          type="button"
                          className="btn-sm min-h-[44px] flex items-center justify-center gap-1.5"
                          onClick={() => handleRegenerateClaimToken(selected)}
                        >
                          Regenerate Link
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selected.phone ? (
                        <a
                          href={`tel:${selected.phone}`}
                          className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg bg-[#161616] border border-white/10 text-white text-xs font-semibold no-underline"
                        >
                          <Phone size={14} className="text-[#C5A059] shrink-0" />
                          <span>Call {formatPhone(selected.phone)}</span>
                        </a>
                      ) : (
                        <div className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg bg-[#161616] border border-white/5 text-[#A0A0A0] text-xs">
                          <Phone size={14} className="shrink-0" />
                          <span>No phone on file</span>
                        </div>
                      )}

                      {fullPropAddress ? (
                        <a
                          href={`https://maps.google.com/?q=${encodeURIComponent(fullPropAddress)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg bg-[#161616] border border-white/10 text-white text-xs font-semibold no-underline truncate"
                        >
                          <MapPin size={14} className="text-[#C5A059] shrink-0" />
                          <span className="truncate">{fullPropAddress}</span>
                        </a>
                      ) : (
                        <div className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg bg-[#161616] border border-white/5 text-[#A0A0A0] text-xs">
                          <MapPin size={14} className="shrink-0" />
                          <span>No property added yet</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* 2x2 THUMB ACTION GRID ON MOBILE / SINGLE ROW ON DESKTOP */}
              <div className="grid grid-cols-2 md:flex md:flex-wrap gap-2 mb-4">
                <button
                  type="button"
                  className="cta-button min-h-[44px] text-xs"
                  style={{ padding: '8px 14px' }}
                  onClick={() => setShowChargeModal(true)}
                >
                  Charge Client
                </button>
                <button
                  type="button"
                  className="btn-sm min-h-[44px]"
                  onClick={() => {
                    setDetailTab('overview');
                    setEditingPropertyId(null);
                    resetPropertyForm();
                    setShowPropertyForm(true);
                  }}
                >
                  + Add Property
                </button>
                <button
                  type="button"
                  className="btn-sm min-h-[44px]"
                  onClick={() => {
                    setDetailTab('property_history');
                    setTriggerRecordKey((k) => k + 1);
                  }}
                >
                  + Add Record
                </button>
                <button
                  type="button"
                  className="btn-sm min-h-[44px]"
                  onClick={() => {
                    setDetailTab('invoices');
                    setTriggerInvoiceKey((k) => k + 1);
                  }}
                >
                  + Create Invoice
                </button>
                <button
                  type="button"
                  className="btn-sm min-h-[44px]"
                  onClick={() => {
                    setDetailTab('ledger');
                    setTriggerCreditKey((k) => k + 1);
                  }}
                >
                  + Credit Hours
                </button>
                {(selected.is_grandfathered || selected.custom_hourly_rate != null) && (
                  <button
                    type="button"
                    className="btn-sm min-h-[44px]"
                    style={{ borderColor: '#C5A059', color: '#C5A059' }}
                    onClick={() => setDetailTab('timesheets')}
                  >
                    Weekly Timesheet
                  </button>
                )}
                <button type="button" className="btn-sm min-h-[44px]" onClick={() => openEdit(selected)}>Edit</button>
                <button type="button" className="btn-sm btn-sm--danger min-h-[44px]" onClick={() => handleDeleteCustomer(selected.id)}>Delete</button>
              </div>

              {/* STICKY HORIZONTALLY SCROLLABLE SUBTAB STRIP */}
              <div className="admin-subtabs no-scrollbar no-print sticky top-[52px] z-10 bg-[#111111] py-1.5 -mx-3 sm:-mx-5 px-3 sm:px-5 flex flex-nowrap overflow-x-auto gap-1.5 border-b border-white/10 mb-4">
                {[
                  { id: 'overview', label: 'Overview & Properties' },
                  { id: 'property_history', label: 'History' },
                  { id: 'invoices', label: 'Invoices' },
                  { id: 'ledger', label: 'Labor Hours' },
                  { id: 'work_orders', label: 'Work Orders' },
                  ...((selected.is_grandfathered || selected.custom_hourly_rate != null)
                    ? [{ id: 'timesheets', label: 'Weekly Timesheets' }]
                    : []),
                ].map((dt) => (
                  <button
                    key={dt.id}
                    type="button"
                    className={`admin-subtab shrink-0 whitespace-nowrap${detailTab === dt.id ? ' admin-subtab--active' : ''}`}
                    onClick={() => setDetailTab(dt.id)}
                  >
                    {dt.label}
                  </button>
                ))}
              </div>

              {detailTab === 'property_history' && (
                <CustomerPropertyHistoryTab
                  customer={selected}
                  crmProperties={properties}
                  triggerAddKey={triggerRecordKey}
                  currentAdmin={currentAdmin}
                />
              )}

              {detailTab === 'work_orders' && (
                <CustomerWorkOrdersTab customer={selected} properties={properties} />
              )}

              {detailTab === 'invoices' && (
                <CustomerInvoicesTab
                  customer={selected}
                  properties={properties}
                  triggerCreateKey={triggerInvoiceKey}
                />
              )}

              {detailTab === 'ledger' && (
                <CustomerLaborLedgerTab
                  customer={selected}
                  properties={properties}
                  currentAdmin={currentAdmin}
                  triggerCreditKey={triggerCreditKey}
                />
              )}

              {detailTab === 'timesheets' && (selected.is_grandfathered || selected.custom_hourly_rate != null) && (
                <LegacyWeeklyTimesheet
                  customer={selected}
                  properties={properties}
                />
              )}

              {detailTab === 'overview' && (
              <div className="customer-detail-body">
                <div>
                  <div className="customer-detail-grid" style={{ marginBottom: '24px' }}>
                    <div className="detail-field"><span className="detail-label">Account #</span><code>{selected.account_number || '—'}</code></div>
                    <div className="detail-field"><span className="detail-label">Email</span><a href={`mailto:${selected.email}`}>{selected.email}</a></div>
                    <div className="detail-field"><span className="detail-label">Phone</span>{selected.phone ? <a href={`tel:${selected.phone}`}>{formatPhone(selected.phone)}</a> : '—'}</div>
                    <div className="detail-field"><span className="detail-label">Secondary</span>{selected.secondary_phone ? formatPhone(selected.secondary_phone) : '—'}</div>
                    <div className="detail-field"><span className="detail-label">Mailing Address</span>{selected.mailing_address ? `${selected.mailing_address}, ${selected.mailing_city || 'Rome'}, ${selected.mailing_state || 'GA'} ${selected.mailing_zip || ''}` : 'No mailing address on file'}</div>
                    <div className="detail-field"><span className="detail-label">Subscription</span>{getTierMeta(selected.subscription_tier).label}</div>
                    <div className="detail-field"><span className="detail-label">Customer Since</span>{new Date(selected.created_at).toLocaleDateString()}</div>
                  </div>
                  {selected.notes && (
                    <div className="detail-notes">
                      <span className="detail-label">Internal Notes</span>
                      <p>{selected.notes}</p>
                    </div>
                  )}
                </div>

                <div className="customer-properties">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <h3 style={{ margin: 0 }}>Properties ({properties.length})</h3>
                    {!showPropertyForm && <button className="btn-sm" onClick={() => { setEditingPropertyId(null); resetPropertyForm(); setShowPropertyForm(true); }}>+ Add Property</button>}
                  </div>

                  {showPropertyForm && (
                    <form className="admin-form space-y-3" onSubmit={handleSaveProperty} style={{ marginBottom: '24px', padding: '16px', background: 'var(--bg-primary)', borderRadius: '6px', border: '1px solid var(--border)' }}>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h4 style={{ margin: 0 }}>{editingPropertyId ? 'Edit Property' : 'New Property'}</h4>
                        {!editingPropertyId && (
                          <div className="inline-flex rounded-lg bg-[#0A0A0A] border border-white/15 p-1 gap-1" role="group" aria-label="Property Type">
                            <button
                              type="button"
                              onClick={() => setPropertyForm((prev) => ({ ...prev, property_type: 'single_family' }))}
                              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                                propertyForm.property_type !== 'multi_unit'
                                  ? 'bg-[#C5A059] text-[#0A0A0A]'
                                  : 'text-[#CBD5E1] hover:text-white'
                              }`}
                            >
                              Single-Family Home
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPropertyForm((prev) => ({
                                  ...prev,
                                  property_type: 'multi_unit',
                                  unit_rows: prev.unit_rows?.length ? prev.unit_rows : ['Unit 1', 'Unit 2'],
                                }))
                              }
                              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                                propertyForm.property_type === 'multi_unit'
                                  ? 'bg-[#C5A059] text-[#0A0A0A]'
                                  : 'text-[#CBD5E1] hover:text-white'
                              }`}
                            >
                              Multi-Unit / Apartments
                            </button>
                          </div>
                        )}
                      </div>

                      {propertyForm.property_type === 'multi_unit' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label>Building Name (Optional)</label>
                            <input
                              type="text"
                              placeholder="e.g., Maple Street Duplex"
                              value={propertyForm.building_name}
                              onChange={(e) => setPropertyForm({ ...propertyForm, building_name: e.target.value })}
                            />
                          </div>
                          {editingPropertyId && (
                            <div>
                              <label>Unit Label *</label>
                              <input
                                type="text"
                                placeholder="e.g., Unit 101, Apt A"
                                value={propertyForm.unit_label}
                                onChange={(e) => setPropertyForm({ ...propertyForm, unit_label: e.target.value })}
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label>{propertyForm.property_type === 'multi_unit' ? 'Building Street Address *' : 'Address Line 1 *'}</label>
                          <input type="text" value={propertyForm.address_line_1} onChange={(e) => setPropertyForm({ ...propertyForm, address_line_1: e.target.value })} />
                        </div>
                        <div>
                          <label>Address Line 2</label>
                          <input type="text" value={propertyForm.address_line_2} onChange={(e) => setPropertyForm({ ...propertyForm, address_line_2: e.target.value })} />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label>City *</label>
                          <input type="text" value={propertyForm.city} onChange={(e) => setPropertyForm({ ...propertyForm, city: e.target.value })} />
                        </div>
                        <div>
                          <label>State *</label>
                          <input type="text" value={propertyForm.state} onChange={(e) => setPropertyForm({ ...propertyForm, state: e.target.value })} />
                        </div>
                        <div>
                          <label>Zip Code *</label>
                          <input type="text" value={propertyForm.zip_code} onChange={(e) => setPropertyForm({ ...propertyForm, zip_code: e.target.value })} />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label>Zone</label>
                          <select value={propertyForm.zone} onChange={(e) => setPropertyForm({ ...propertyForm, zone: e.target.value })}>
                            {SERVICE_ZONES.map((z) => (
                              <option key={z.id} value={z.name}>{z.name} ({z.id})</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label>Gate Code / Access</label>
                          <input type="text" value={propertyForm.gate_code} onChange={(e) => setPropertyForm({ ...propertyForm, gate_code: e.target.value })} />
                        </div>
                      </div>
                      <div>
                        <label>Property Notes</label>
                        <textarea
                          rows={2}
                          placeholder="Access instructions, pets, shutoff valve location, or service notes..."
                          value={propertyForm.notes}
                          onChange={(e) => setPropertyForm({ ...propertyForm, notes: e.target.value })}
                        />
                      </div>

                      {!editingPropertyId && propertyForm.property_type === 'multi_unit' && (() => {
                        const previewUnits = getMultiUnitCandidateLabels(propertyForm);
                        const existingAtAddr = new Set(
                          properties
                            .filter((p) => (p.address_line_1 || '').trim().toLowerCase() === (propertyForm.address_line_1 || '').trim().toLowerCase())
                            .map((p) => (p.unit_label || '').trim().toLowerCase())
                            .filter(Boolean)
                        );
                        return (
                          <div className="p-3.5 rounded-xl bg-[#0A0A0A] border border-[#C5A059]/30 space-y-3">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="text-xs font-bold uppercase tracking-wider text-[#C5A059]">
                                Units to Create ({previewUnits.length})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPropertyForm((prev) => ({
                                    ...prev,
                                    unit_rows: [...(prev.unit_rows || []), `Unit ${(prev.unit_rows?.length || 0) + 1}`],
                                  }))
                                }
                                className="min-h-[36px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer"
                              >
                                + Add Unit
                              </button>
                            </div>

                            <div>
                              <label>Quick Paste / Type Units (comma-separated)</label>
                              <div className="flex gap-2 flex-col sm:flex-row">
                                <input
                                  type="text"
                                  placeholder="e.g., Apt A, Apt B, Apt C or 101, 102, 103, 104"
                                  value={propertyForm.units_bulk_text}
                                  onChange={(e) => setPropertyForm({ ...propertyForm, units_bulk_text: e.target.value })}
                                  className="flex-1"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const parsed = parseBulkUnitLabels(propertyForm.units_bulk_text);
                                    if (parsed.length === 0) return;
                                    setPropertyForm((prev) => ({
                                      ...prev,
                                      unit_rows: parsed,
                                      units_bulk_text: '',
                                    }));
                                  }}
                                  className="btn-sm min-h-[44px] shrink-0"
                                >
                                  Use List
                                </button>
                              </div>
                            </div>

                            {(propertyForm.unit_rows || []).length > 0 && (
                              <div className="space-y-2">
                                {(propertyForm.unit_rows || []).map((uVal, idx) => (
                                  <div key={idx} className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      placeholder={`Unit ${idx + 1} (e.g., Unit 101, Apt A)`}
                                      value={uVal}
                                      onChange={(e) => {
                                        const nextRows = [...(propertyForm.unit_rows || [])];
                                        nextRows[idx] = e.target.value;
                                        setPropertyForm({ ...propertyForm, unit_rows: nextRows });
                                      }}
                                      className="flex-1"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextRows = (propertyForm.unit_rows || []).filter((_, i) => i !== idx);
                                        setPropertyForm({ ...propertyForm, unit_rows: nextRows });
                                      }}
                                      className="btn-sm btn-sm--danger min-h-[44px] shrink-0"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            {previewUnits.length > 0 && (
                              <div className="pt-2 border-t border-white/10">
                                <div className="text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1.5 font-bold">
                                  Preview ({previewUnits.length} individual {previewUnits.length === 1 ? 'property' : 'properties'})
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {previewUnits.map((u) => {
                                    const isDup = existingAtAddr.has(u.toLowerCase());
                                    return (
                                      <span
                                        key={u}
                                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                                          isDup
                                            ? 'bg-red-950/60 border-red-500/50 text-red-300'
                                            : 'bg-[#111111] border-white/15 text-white'
                                        }`}
                                      >
                                        {propertyForm.address_line_1 ? `${propertyForm.address_line_1} • ` : ''}{u}{isDup ? ' (Duplicate)' : ''}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      <div className="flex gap-3 pt-2 flex-wrap">
                        <button type="submit" className="cta-button min-h-[44px]" style={{ padding: '8px 16px', fontSize: '0.8rem' }}>
                          {editingPropertyId
                            ? 'Update Property'
                            : propertyForm.property_type === 'multi_unit'
                              ? `Save ${getMultiUnitCandidateLabels(propertyForm).length || ''} Units`.trim()
                              : 'Save Property'}
                        </button>
                        <button type="button" className="btn-sm min-h-[44px]" onClick={() => { setShowPropertyForm(false); setEditingPropertyId(null); resetPropertyForm(); }}>Cancel</button>
                      </div>
                    </form>
                  )}

                  <div style={{ display: 'grid', gap: '12px' }}>
                    {properties.map((p) => {
                      const multi = isMultiUnitProperty(p);
                      const matchedPortalProp = portalPropsByCrm.find(
                        (cp) =>
                          (p.property_code && cp.property_code === p.property_code) ||
                          ((cp.address_line1 || '').trim().toLowerCase() === (p.address_line_1 || '').trim().toLowerCase() &&
                            (cp.unit_label || '').trim().toLowerCase() === (p.unit_label || '').trim().toLowerCase())
                      );
                      const displayCode = p.property_code || matchedPortalProp?.property_code || null;
                      const activeTenant = propertyTenants.find(
                        (t) =>
                          t.crm_property_id === p.id ||
                          (matchedPortalProp?.id && t.property_id === matchedPortalProp.id)
                      );
                      return (
                        <div key={p.id} style={{ background: 'var(--bg-primary)', padding: '16px', borderRadius: '6px', border: '1px solid var(--border)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                {displayCode && (
                                  <span className="font-mono text-[11px] font-bold tracking-wider px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/40">
                                    {displayCode}
                                  </span>
                                )}
                                <p style={{ margin: 0, fontWeight: 600 }}>{formatPropertyAddress(p)}</p>
                                {multi && (
                                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#C5A059]/20 text-[#C5A059] border border-[#C5A059]/40">
                                    Multi-Unit
                                  </span>
                                )}
                                {activeTenant && (
                                  <span
                                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                                      activeTenant.allow_direct_maintenance_contact
                                        ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/40'
                                        : 'bg-amber-950/50 text-amber-300 border-amber-500/40'
                                    }`}
                                  >
                                    Tenant: {activeTenant.full_name}
                                  </span>
                                )}
                              </div>
                              {p.building_name && (
                                <p style={{ margin: '0 0 2px 0', fontSize: '0.76rem', color: '#C5A059', fontWeight: 600 }}>{p.building_name}</p>
                              )}
                            </div>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn-sm"
                                onClick={() => onOpenPropertyProfile?.(p.id)}
                                style={{
                                  padding: '4px 10px',
                                  fontSize: '0.72rem',
                                  borderColor: 'rgba(212,175,55,0.45)',
                                  color: '#D4AF37',
                                  fontWeight: 700,
                                }}
                              >
                                View Profile →
                              </button>
                              {multi && (
                                <button
                                  type="button"
                                  className="btn-sm"
                                  onClick={() => openAddUnitToBuilding(p)}
                                  style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                                >
                                  + Add Unit
                                </button>
                              )}
                              <button type="button" className="btn-sm" onClick={() => openEditProperty(p)} style={{ padding: '4px 10px', fontSize: '0.72rem' }}>Edit</button>
                              <button type="button" className="btn-sm btn-sm--danger" onClick={() => handleDeleteProperty(p.id)} style={{ padding: '4px 8px', fontSize: '0.72rem' }}>Delete</button>
                            </div>
                          </div>
                          <p style={{ margin: '0 0 8px 0', fontSize: '0.8rem', color: 'var(--text-sub)' }}>{p.city}, {p.state} {p.zip_code}</p>
                          <div style={{ display: 'flex', gap: '12px', fontSize: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <span style={{ background: 'var(--bg-secondary)', padding: '2px 6px', borderRadius: '3px' }}>Zone: {p.zone}</span>
                            {p.gate_code && <span style={{ background: 'rgba(255,138,0,0.1)', color: 'var(--accent)', padding: '2px 6px', borderRadius: '3px' }}>Gate: {p.gate_code}</span>}
                            {activeTenant?.phone && (
                              <a
                                href={`tel:${String(activeTenant.phone).replace(/[^+\d]/g, '')}`}
                                className="text-emerald-300 hover:underline font-semibold"
                              >
                                Tenant Phone: {activeTenant.phone}
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {properties.length === 0 && !showPropertyForm && <p style={{ fontSize: '0.85rem', color: 'var(--text-sub)' }}>No properties added.</p>}
                  </div>
                </div>
              </div>
              )}
            </>
          )}

          </div>
          </div>
        </div>
      )}

      {showChargeModal && selected && (
        <ChargeClientModal
          customer={selected}
          onClose={() => setShowChargeModal(false)}
          onCompleted={async () => {
            await fetchCustomers();
            const { data: refreshed } = await supabase.from('customers').select('*').eq('id', selected.id).maybeSingle();
            if (refreshed) setSelected(refreshed);
          }}
        />
      )}
    </div>
  );
}


// Reviews Panel
function ReviewsPanel() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [newReview, setNewReview] = useState({ name: '', stars: 5, text: '', date: '' });

  useEffect(() => { fetchReviews(); }, []);

  async function fetchReviews() {
    setLoading(true);
    const { data } = await supabase.from('reviews').select('*').order('created_at', { ascending: false });
    setReviews(data || []);
    setLoading(false);
  }

  async function togglePublish(id, published) {
    await supabase.from('reviews').update({ published: !published }).eq('id', id);
    fetchReviews();
  }

  async function deleteReview(id) {
    if (confirm('Delete this review?')) {
      await supabase.from('reviews').delete().eq('id', id);
      fetchReviews();
    }
  }

  async function saveReview(e) {
    e.preventDefault();
    if (editingId) {
      await supabase.from('reviews').update(newReview).eq('id', editingId);
      setEditingId(null);
    } else {
      await supabase.from('reviews').insert({ ...newReview, published: false });
    }
    setNewReview({ name: '', stars: 5, text: '', date: '' });
    fetchReviews();
  }

  function startEdit(r) {
    setEditingId(r.id);
    setNewReview({ name: r.name || '', stars: r.stars || 5, text: r.text || '', date: r.date || '' });
  }

  return (
    <>
      <h2>{editingId ? 'Edit Review' : 'Add Review'}</h2>
      <form className="admin-form" onSubmit={saveReview}>
        <input placeholder="Name" value={newReview.name} onChange={(e) => setNewReview({ ...newReview, name: e.target.value })} required />
        <select value={newReview.stars} onChange={(e) => setNewReview({ ...newReview, stars: parseInt(e.target.value) })}>
          <option value={5}>5 Stars</option><option value={4}>4 Stars</option><option value={3}>3 Stars</option>
        </select>
        <textarea placeholder="Review text" value={newReview.text} onChange={(e) => setNewReview({ ...newReview, text: e.target.value })} required />
        <input placeholder="Date (e.g. June 2026)" value={newReview.date} onChange={(e) => setNewReview({ ...newReview, date: e.target.value })} />
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="submit" className="cta-button">{editingId ? 'Update Review' : 'Add Review'}</button>
          {editingId && (
            <button type="button" className="btn-sm" onClick={() => { setEditingId(null); setNewReview({ name: '', stars: 5, text: '', date: '' }); }}>Cancel</button>
          )}
        </div>
      </form>

      <h2>All Reviews ({reviews.length})</h2>
      {loading ? (
        <p className="empty-state">Loading reviews...</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="admin-table">
            <thead><tr><th>Name</th><th>Review Preview</th><th>Stars</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {reviews.map((r) => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600 }}>{r.name}</td>
                  <td style={{ maxWidth: '320px', fontSize: '0.82rem', color: 'var(--admin-text-sub)' }}>
                    {r.text ? `${r.text.slice(0, 90)}${r.text.length > 90 ? '…' : ''}` : '—'}
                  </td>
                  <td>{'★'.repeat(r.stars)}</td>
                  <td>{r.published ? 'Published' : 'Draft'}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button className="btn-sm" onClick={() => startEdit(r)}>Edit</button>
                      <button className="btn-sm" onClick={() => togglePublish(r.id, r.published)}>
                        {r.published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button className="btn-sm btn-sm--danger" onClick={() => deleteReview(r.id)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// FAQ Panel
function FAQPanel() {
  const [faqs, setFaqs] = useState([]);
  const [newFaq, setNewFaq] = useState({ question: '', answer: '' });

  useEffect(() => { fetchFaqs(); }, []);

  async function fetchFaqs() {
    const { data } = await supabase.from('faqs').select('*').order('sort_order');
    setFaqs(data || []);
  }

  async function togglePublish(id, published) {
    await supabase.from('faqs').update({ published: !published }).eq('id', id);
    fetchFaqs();
  }

  async function deleteFaq(id) {
    if (confirm('Delete this FAQ?')) {
      await supabase.from('faqs').delete().eq('id', id);
      fetchFaqs();
    }
  }

  async function addFaq(e) {
    e.preventDefault();
    await supabase.from('faqs').insert({ ...newFaq, sort_order: faqs.length + 1, published: true });
    setNewFaq({ question: '', answer: '' });
    fetchFaqs();
  }

  return (
    <>
      <h2>Add FAQ</h2>
      <form className="admin-form" onSubmit={addFaq}>
        <input placeholder="Question" value={newFaq.question} onChange={(e) => setNewFaq({ ...newFaq, question: e.target.value })} />
        <textarea placeholder="Answer" value={newFaq.answer} onChange={(e) => setNewFaq({ ...newFaq, answer: e.target.value })} />
        <button type="submit" className="cta-button" style={{ alignSelf: 'flex-start' }}>Add FAQ</button>
      </form>

      <h2>All FAQs ({faqs.length})</h2>
      <table className="admin-table">
        <thead><tr><th>Question</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {faqs.length === 0 ? (
            <tr>
              <td colSpan={3} style={{ textAlign: 'center', color: 'var(--admin-text-sub)', padding: '24px' }}>
                No FAQs added yet. Use the form above to publish your first FAQ.
              </td>
            </tr>
          ) : (
            faqs.map((f) => (
              <tr key={f.id}>
                <td>{f.question.substring(0, 60)}...</td>
                <td>{f.published ? '✅' : '⏸'}</td>
                <td>
                  <button className="btn-sm" onClick={() => togglePublish(f.id, f.published)}>
                    {f.published ? 'Hide' : 'Show'}
                  </button>
                  <button className="btn-sm btn-sm--danger" onClick={() => deleteFaq(f.id)}>Delete</button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </>
  );
}

// Contacts Panel
// Contacts Panel — Realtime Contact Form Submissions
function ContactsPanel() {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedContact, setSelectedContact] = useState(null);
  const [signedAttachments, setSignedAttachments] = useState([]);
  const [converting, setConverting] = useState(false);
  const [leadStatusMap, setLeadStatusMap] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nips_contact_lead_status') || '{}'); } catch { return {}; }
  });
  const [quickEstTarget, setQuickEstTarget] = useState(null);
  const [quickEstAmount, setQuickEstAmount] = useState('');
  const [quickEstNotes, setQuickEstNotes] = useState('');

  const LEAD_PILLS = ['new', 'contacted', 'quoted', 'won', 'lost'];
  const LEAD_COLORS = { new: '#ff8a00', contacted: '#2196f3', quoted: '#a855f7', won: '#10b981', lost: '#ef4444' };

  async function fetchContacts() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('contact_submissions')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching contact submissions:', error);
      } else {
        setContacts(data || []);
      }
    } finally {
      setLoading(false);
    }
  }

  function getContactStage(c) {
    return c.lead_status || leadStatusMap[c.id] || (c.read ? 'contacted' : 'new');
  }

  async function setContactStage(c, stage) {
    const nextMap = { ...leadStatusMap, [c.id]: stage };
    setLeadStatusMap(nextMap);
    localStorage.setItem('nips_contact_lead_status', JSON.stringify(nextMap));
    await supabase.from('contact_submissions').update({ lead_status: stage, read: stage !== 'new' }).eq('id', c.id);
    fetchContacts();
  }

  async function convertContactToCrmOnly(c) {
    setConverting(true);
    try {
      const parts = (c.name || '').trim().split(/\s+/);
      const firstName = parts[0] || 'Client';
      const lastName = parts.slice(1).join(' ') || 'Lead';
      const emailVal = c.email && c.email !== 'Not provided' ? c.email.trim() : `lead-${c.id.slice(0, 8)}@naileditpropertysolutions.com`;
      const { data: existing } = await supabase.from('customers').select('id').eq('email', emailVal).limit(1);
      if (existing && existing.length > 0) {
        toast.info('Customer already exists in CRM.');
      } else {
        const { error } = await supabase.from('customers').insert({
          first_name: firstName,
          last_name: lastName,
          email: emailVal,
          phone: c.phone || null,
          role: 'homeowner',
          status: 'lead',
          subscription_tier: 'none',
        });
        if (error) throw error;
        toast.success(`Added ${c.name} to CRM!`);
      }
      await setContactStage(c, 'contacted');
    } catch (err) {
      toast.error(err.message || 'Could not convert to CRM.');
    } finally {
      setConverting(false);
    }
  }

  function handleSendQuickEstimate(e) {
    e.preventDefault();
    if (!quickEstTarget) return;
    const diagUrl = `${window.location.origin}/checkout?tier=diagnostic`;
    const body = encodeURIComponent(
      `Hello ${quickEstTarget.name || 'Client'},\n\n` +
      `Thank you for reaching out to Nailed It Property Solutions.\n` +
      (quickEstAmount ? `Estimated Scope: $${quickEstAmount}\n` : '') +
      (quickEstNotes ? `Notes: ${quickEstNotes}\n\n` : '\n') +
      `To book your $100 Onsite Evaluation (credited 100% toward completed work), use this link:\n${diagUrl}\n\n` +
      `Best regards,\nNailed It Property Solutions\n(706) 237-8184`
    );
    navigator.clipboard?.writeText(diagUrl);
    if (quickEstTarget.email && quickEstTarget.email !== 'Not provided') {
      window.open(`mailto:${quickEstTarget.email}?subject=${encodeURIComponent('Your Estimate & Booking Link — Nailed It Property Solutions')}&body=${body}`, '_blank');
    }
    setContactStage(quickEstTarget, 'quoted');
    setQuickEstTarget(null);
    setQuickEstAmount('');
    setQuickEstNotes('');
    toast.success('Quick Estimate prepared & lead marked QUOTED.');
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchContacts();
    });

    const channel = supabase
      .channel('admin-contact-submissions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contact_submissions' }, () => {
        fetchContacts();
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    async function loadAttachments() {
      if (!selectedContact?.message) {
        setSignedAttachments([]);
        return;
      }
      const matches = selectedContact.message.match(/contact\/[A-Za-z0-9._-]+/g) || [];
      const uniquePaths = Array.from(new Set(matches));
      if (uniquePaths.length === 0) {
        setSignedAttachments([]);
        return;
      }
      const urlMap = await resolveSignedUrlsBatch(uniquePaths, 'nyp-attachments');
      const resolved = uniquePaths
        .map((p) => (urlMap[p] ? { path: p, url: urlMap[p] } : null))
        .filter(Boolean);
      setSignedAttachments(resolved);
    }
    loadAttachments();
  }, [selectedContact]);

  async function toggleRead(id, currentStatus) {
    await supabase.from('contact_submissions').update({ read: !currentStatus }).eq('id', id);
    fetchContacts();
    if (selectedContact?.id === id) {
      setSelectedContact({ ...selectedContact, read: !currentStatus });
    }
  }

  async function deleteContact(id) {
    if (!confirm('Delete this contact submission?')) return;
    await supabase.from('contact_submissions').delete().eq('id', id);
    if (selectedContact?.id === id) setSelectedContact(null);
    fetchContacts();
  }

  async function convertToWorkOrder(c) {
    setConverting(true);
    try {
      const parts = (c.name || 'Customer').trim().split(/\s+/);
      const firstName = parts[0] || 'Customer';
      const lastName = parts.slice(1).join(' ') || 'Lead';
      const emailVal = c.email && c.email !== 'Not provided' ? c.email : `${c.phone?.replace(/\D/g, '') || Date.now()}@lead.local`;

      let customerId = null;
      const { data: existing } = await supabase.from('customers').select('id').eq('email', emailVal).limit(1);
      if (existing && existing.length > 0) {
        customerId = existing[0].id;
      } else {
        const { data: created } = await supabase
          .from('customers')
          .insert({
            first_name: firstName,
            last_name: lastName,
            email: emailVal,
            phone: c.phone || null,
            role: 'homeowner',
            status: 'lead',
            subscription_tier: 'none',
          })
          .select('id')
          .single();
        customerId = created?.id || null;
      }

      await supabase.from('work_orders').insert({
        customer_id: customerId,
        title: `Estimate Request: ${c.name}`,
        description: c.message || c.interest || 'Contact form estimate request',
        priority: 'routine',
        source: 'phone_call',
        assigned_technician: 'Charles',
      });

      if (!c.read) {
        await supabase.from('contact_submissions').update({ read: true }).eq('id', c.id);
      }
      alert('Converted to Customer + Work Order in Dispatch!');
      fetchContacts();
    } finally {
      setConverting(false);
    }
  }

  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
        <h2 style={{ margin: 0 }}>Contact Submissions ({contacts.length})</h2>
        <button className="btn-sm" onClick={fetchContacts}>Refresh</button>
      </div>

      {loading ? (
        <p className="empty-state">Loading contact requests...</p>
      ) : contacts.length === 0 ? (
        <p className="empty-state">No contact submissions found. When visitors fill out the contact form, submissions will appear here in real time.</p>
      ) : (
        <div style={{ overflowX: 'auto', width: '100%' }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Name</th>
                <th>Contact</th>
                <th>Interest</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => {
                const stage = getContactStage(c);
                return (
                <tr key={c.id} style={{ background: stage === 'new' ? 'rgba(255, 138, 0, 0.05)' : 'transparent' }}>
                  <td>
                    <select
                      value={stage}
                      onChange={(e) => setContactStage(c, e.target.value)}
                      style={{ fontSize: '0.7rem', padding: '3px 6px', borderRadius: '4px', background: LEAD_COLORS[stage] || '#555', color: '#fff', fontWeight: 700, border: 'none', textTransform: 'uppercase', cursor: 'pointer' }}
                    >
                      {LEAD_PILLS.map((p) => (
                        <option key={p} value={p} style={{ background: '#1a1a1d', color: '#fff' }}>{p.toUpperCase()}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ fontWeight: c.read ? 'normal' : 'bold' }}>{c.name}</td>
                  <td>
                    {c.email && c.email !== 'Not provided' && <div style={{ fontSize: '0.8rem', wordBreak: 'break-all' }}>{c.email}</div>}
                    {c.phone && <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-sub)', whiteSpace: 'nowrap' }}>{formatPhone(c.phone)}</div>}
                  </td>
                  <td><span className="customer-badge">{c.interest || 'General'}</span></td>
                  <td>{new Date(c.created_at).toLocaleDateString()}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        className="btn-sm"
                        onClick={() => setSelectedContact(selectedContact?.id === c.id ? null : c)}
                        style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                      >
                        {selectedContact?.id === c.id ? 'Hide' : 'View'}
                      </button>
                      <button
                        className="btn-sm"
                        onClick={() => toggleRead(c.id, c.read)}
                        style={{ fontSize: '0.75rem', padding: '4px 8px', opacity: 0.85 }}
                      >
                        {c.read ? 'Mark Unread' : 'Mark Read'}
                      </button>
                      <button
                        className="btn-sm btn-sm--danger"
                        onClick={() => deleteContact(c.id)}
                        style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                        aria-label="Delete submission"
                      >
                        <Trash2 size={12} />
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

      {selectedContact && (
        <div style={{ marginTop: '20px', padding: '20px', background: 'var(--admin-panel)', border: '1px solid var(--admin-accent)', borderRadius: '6px', minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
            <h3 style={{ margin: 0, color: 'var(--admin-accent)' }}>Message from {selectedContact.name}</h3>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-sm"
                disabled={converting}
                onClick={() => convertContactToCrmOnly(selectedContact)}
                style={{ padding: '6px 12px', fontSize: '0.75rem' }}
              >
                Convert to CRM Client
              </button>
              <button
                type="button"
                className="btn-sm"
                onClick={() => setQuickEstTarget(selectedContact)}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderColor: '#a855f7', color: '#e9d5ff' }}
              >
                Send Quick Estimate
              </button>
              <button
                type="button"
                className="cta-button"
                disabled={converting}
                onClick={() => convertToWorkOrder(selectedContact)}
                style={{ padding: '6px 12px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <UserPlus size={13} />
                <span>{converting ? 'Converting...' : 'Convert to Work Order'}</span>
              </button>
              <button
                className="btn-sm"
                onClick={() => setSelectedContact(null)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <X size={14} />
                <span>Close</span>
              </button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '16px', fontSize: '0.85rem' }}>
            <div><strong>Email:</strong> {selectedContact.email && selectedContact.email !== 'Not provided' ? <a href={`mailto:${selectedContact.email}`} style={{ color: 'var(--admin-accent)' }}>{selectedContact.email}</a> : 'Not provided'}</div>
            <div><strong>Phone:</strong> {selectedContact.phone ? <a href={`tel:${selectedContact.phone}`} style={{ color: 'var(--admin-accent)' }}>{formatPhone(selectedContact.phone)}</a> : 'Not provided'}</div>
            <div><strong>Interest:</strong> {selectedContact.interest || 'General'}</div>
            <div><strong>Received:</strong> {new Date(selectedContact.created_at).toLocaleString()}</div>
          </div>
          <div>
            <strong>Message Details:</strong>
            <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: 'var(--admin-bg)', padding: '12px', borderRadius: '4px', border: '1px solid var(--admin-border)', fontSize: '0.85rem', color: 'var(--admin-text)', marginTop: '6px' }}>
              {selectedContact.message || 'No message content provided.'}
            </pre>
          </div>
          {signedAttachments.length > 0 && (
            <div style={{ marginTop: '16px' }}>
              <strong>Attached Photos / Videos ({signedAttachments.length}):</strong>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '8px' }}>
                {signedAttachments.map((att) => {
                  const isVideo = /\.(mp4|mov|webm|quicktime)$/i.test(att.path);
                  return isVideo ? (
                    <video key={att.path} src={att.url} controls style={{ maxWidth: '280px', maxHeight: '180px', borderRadius: '4px', border: '1px solid var(--admin-border)' }} />
                  ) : (
                    <a key={att.path} href={att.url} target="_blank" rel="noopener noreferrer" title="Open full size">
                      <img src={att.url} alt="Contact attachment" style={{ maxWidth: '180px', maxHeight: '140px', borderRadius: '4px', border: '1px solid var(--admin-border)', objectFit: 'cover' }} />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {quickEstTarget && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <form onSubmit={handleSendQuickEstimate} className="admin-form" style={{ background: 'var(--admin-card)', border: '1px solid var(--admin-accent)', borderRadius: '8px', maxWidth: '460px', width: '100%', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>Send Quick Estimate — {quickEstTarget.name}</h3>
              <button type="button" className="btn-sm" onClick={() => setQuickEstTarget(null)}>Close</button>
            </div>
            <label>Estimated Scope Price ($ optional)</label>
            <input type="number" step="1" placeholder="e.g. 275" value={quickEstAmount} onChange={(e) => setQuickEstAmount(e.target.value)} />
            <label>Scope Notes</label>
            <textarea rows={3} placeholder="Brief scope summary..." value={quickEstNotes} onChange={(e) => setQuickEstNotes(e.target.value)} />
            <button type="submit" className="cta-button">Send Estimate &amp; $100 Diagnostic Link</button>
          </form>
        </div>
      )}
    </div>
  );
}

// Settings Panel
function SettingsPanel() {
  const [promo, setPromo] = useState({ enabled: false, text: '' });
  const [biz, setBiz] = useState({
    business_address: '1600 Shorter Ave Ste H, Rome, GA 30165',
    business_hours: 'Mon–Fri 7:00 a.m.–7:00 p.m., Sat–Sun 12:00 p.m.–5:00 p.m.',
    default_tax_rate: '0.07',
    invoice_prefix: 'NIPS-INV',
    invoice_terms: 'Due upon receipt. 90-Day Workmanship Guarantee.',
    sms_template: 'Hi {{first_name}}, Nailed It Property Solutions is en route for {{task}}.',
    email_template: 'Hello {{first_name}}, your service record and invoice are ready in your Client Portal.',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('site_settings').select('*').eq('key', 'promo_banner').maybeSingle(),
      supabase.from('business_settings').select('*').eq('id', 'default').maybeSingle(),
      supabase.from('site_settings').select('*').eq('key', 'business_config').maybeSingle(),
    ])
      .then(([{ data: promoRes }, { data: bizRes }, { data: fallbackBiz }]) => {
        if (promoRes?.value) setPromo(promoRes.value);
        const cfg = bizRes || fallbackBiz?.value;
        if (cfg) {
          setBiz((prev) => ({
            business_address: cfg.business_address || prev.business_address,
            business_hours: cfg.business_hours || prev.business_hours,
            default_tax_rate: String(cfg.default_tax_rate ?? prev.default_tax_rate),
            invoice_prefix: cfg.invoice_prefix || prev.invoice_prefix,
            invoice_terms: cfg.invoice_terms || prev.invoice_terms,
            sms_template: cfg.sms_template || prev.sms_template,
            email_template: cfg.email_template || prev.email_template,
          }));
        }
      })
      .finally(() => setIsLoading(false));
  }, []);

  async function savePromo() {
    const bizPayload = {
      id: 'default',
      business_address: biz.business_address.trim() || '1600 Shorter Ave Ste H, Rome, GA 30165',
      business_hours: biz.business_hours,
      default_tax_rate: parseFloat(biz.default_tax_rate) || 0.07,
      invoice_prefix: biz.invoice_prefix.trim() || 'NIPS-INV',
      invoice_terms: biz.invoice_terms,
      sms_template: biz.sms_template,
      email_template: biz.email_template,
      updated_at: new Date().toISOString(),
    };
    await Promise.all([
      supabase.from('site_settings').upsert({ key: 'promo_banner', value: promo, updated_at: new Date().toISOString() }),
      supabase.from('site_settings').upsert({ key: 'business_config', value: bizPayload, updated_at: new Date().toISOString() }),
      supabase.from('business_settings').upsert(bizPayload),
    ]);
    setSavedMsg('Settings saved!');
    toast.success('Site & business settings saved.');
    setTimeout(() => setSavedMsg(''), 3000);
  }

  return (
    <>
      <h2>Site &amp; Operations Settings</h2>
      {isLoading ? (
        <p className="empty-state" style={{ maxWidth: '720px' }}>Loading site settings...</p>
      ) : (
      <div className="admin-form" style={{ maxWidth: '720px' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', cursor: 'pointer', marginBottom: '8px' }}>
          <input
            type="checkbox"
            checked={promo.enabled}
            onChange={(e) => setPromo({ ...promo, enabled: e.target.checked })}
            style={{ width: '16px', height: '16px', margin: 0, cursor: 'pointer' }}
          />
          <span>Promo Banner Enabled</span>
        </label>
        <label>Banner Text</label>
        <textarea value={promo.text} onChange={(e) => setPromo({ ...promo, text: e.target.value })} placeholder="Enter announcement banner text..." />

        <h3 style={{ marginTop: '16px', marginBottom: '4px' }}>Business &amp; Billing Configuration</h3>
        <label>Business Address (Used on Printed Invoices, Dossiers &amp; Statements)</label>
        <input
          value={biz.business_address}
          onChange={(e) => setBiz({ ...biz, business_address: e.target.value })}
          placeholder="1600 Shorter Ave Ste H, Rome, GA 30165"
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          <div>
            <label>Business Hours</label>
            <input value={biz.business_hours} onChange={(e) => setBiz({ ...biz, business_hours: e.target.value })} />
          </div>
          <div>
            <label>Default Materials Sales Tax Rate (GA/Floyd)</label>
            <input type="number" step="0.001" min="0" value={biz.default_tax_rate} onChange={(e) => setBiz({ ...biz, default_tax_rate: e.target.value })} />
          </div>
          <div>
            <label>Invoice Prefix</label>
            <input value={biz.invoice_prefix} onChange={(e) => setBiz({ ...biz, invoice_prefix: e.target.value })} />
          </div>
        </div>

        <label>Default Invoice Terms</label>
        <input value={biz.invoice_terms} onChange={(e) => setBiz({ ...biz, invoice_terms: e.target.value })} />

        <label>SMS Notification Template</label>
        <textarea rows={2} value={biz.sms_template} onChange={(e) => setBiz({ ...biz, sms_template: e.target.value })} />

        <label>Email Notification Template</label>
        <textarea rows={2} value={biz.email_template} onChange={(e) => setBiz({ ...biz, email_template: e.target.value })} />

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '8px' }}>
          <button className="cta-button" onClick={savePromo}>Save All Settings</button>
          {savedMsg && <span style={{ color: '#4caf50', fontSize: '0.85rem', fontWeight: 600 }}>{savedMsg}</span>}
        </div>
      </div>
      )}

      <div style={{ marginTop: '32px', padding: '20px', background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', maxWidth: '640px' }}>
        <h3 style={{ margin: '0 0 12px 0' }}>Active Business Configuration</h3>
        <div style={{ display: 'grid', gap: '8px', fontSize: '0.85rem', color: 'var(--admin-text-sub)' }}>
          <div><strong style={{ color: 'var(--admin-text)' }}>Business Address:</strong> {biz.business_address}</div>
          <div><strong style={{ color: 'var(--admin-text)' }}>Service Area:</strong> Rome &amp; Floyd County, GA</div>
          <div><strong style={{ color: 'var(--admin-text)' }}>Dispatch Phone:</strong> (706) 237-8184</div>
          <div><strong style={{ color: 'var(--admin-text)' }}>Public Email:</strong> info@naileditpropertysolutions.com</div>
          <div><strong style={{ color: 'var(--admin-text)' }}>Business Hours:</strong> Mon–Fri 7:00 a.m.–7:00 p.m. · Sat–Sun 12:00 p.m.–5:00 p.m.</div>
          <div><strong style={{ color: 'var(--admin-text)' }}>Stripe Tiers:</strong> Core ($49/mo), Advanced ($129/mo), Premier ($199/mo), Labor Packs ($350–$1,400), Diagnostic ($100)</div>
        </div>
      </div>
    </>
  );
}

// Chat Panel
function ChatPanel({ adminProfile, initialConvoId = null, onClearInitialConvo }) {
  const [conversations, setConversations] = useState([]);
  const [loadingConvos, setLoadingConvos] = useState(true);
  const [activeConvo, setActiveConvo] = useState(null);
  const activeConvoRef = useRef(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [chatError, setChatError] = useState('');
  const [reply, setReply] = useState('');
  
  // Customer Lookup State
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  useEffect(() => {
    activeConvoRef.current = activeConvo;
  }, [activeConvo]);

  useEffect(() => {
    fetchConversations();

    const channelName = `admin-chat-${Math.random().toString(36).slice(2, 9)}`;
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_conversations' }, () => {
        fetchConversations();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, (payload) => {
        if (activeConvoRef.current && payload.new && payload.new.conversation_id === activeConvoRef.current) {
          setMessages((prev) => {
            if (prev.some(m => m.id === payload.new.id)) return prev;
            return [...prev, payload.new];
          });
        }
        fetchConversations();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    if (!initialConvoId) return;
    Promise.resolve().then(() => {
      openConvo(initialConvoId);
      onClearInitialConvo?.();
    });
  }, [initialConvoId]);

  async function fetchConversations() {
    const { data, error } = await supabase
      .from('chat_conversations')
      .select('*')
      .order('updated_at', { ascending: false });
    if (error) {
      setChatError(error.message);
      setLoadingConvos(false);
      return;
    }
    const sorted = [...(data || [])].sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      return new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at);
    });
    setConversations(sorted);
    setLoadingConvos(false);
  }

  async function openConvo(id) {
    setActiveConvo(id);
    setChatError('');
    setLoadingMessages(true);
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', id)
      .order('created_at');
    if (error) {
      setChatError(`Could not load messages: ${error.message}`);
      setMessages([]);
    } else {
      const rows = data || [];
      setMessages(rows);
      const latestIso = rows[rows.length - 1]?.created_at || new Date().toISOString();
      markAdminChatSeen(id, latestIso);
    }
    setLoadingMessages(false);
    
    const convo = conversations.find(c => c.id === id);
    if (convo && convo.visitor_email) {
      setLookupEmail(convo.visitor_email);
      handleLookup(convo.visitor_email);
    } else {
      setLookupEmail('');
      setLookupResult(null);
    }
  }

  async function sendReply(e) {
    e.preventDefault();
    if (!reply.trim() || !activeConvo) return;

    const agentName = adminProfile?.first_name || 'Charles';
    const messageContent = `[Agent ${agentName}]: ${reply.trim()}`;

    const { error } = await supabase.from('chat_messages').insert({
      conversation_id: activeConvo,
      sender: 'admin',
      message: messageContent,
    });
    if (error) {
      setChatError(`Failed to send reply: ${error.message}`);
      return;
    }

    await supabase.from('chat_conversations').update({ updated_at: new Date().toISOString() }).eq('id', activeConvo);
    markAdminChatSeen(activeConvo, new Date().toISOString());
    setReply('');
  }

  async function toggleConvoStatus(id, currentStatus) {
    const nextStatus = currentStatus === 'closed' ? 'active' : 'closed';
    await supabase.from('chat_conversations').update({ status: nextStatus }).eq('id', id);
    fetchConversations();
  }

  const activeConversationObj = conversations.find((c) => c.id === activeConvo);

  async function handleLookup(emailOverride) {
    const emailToSearch = typeof emailOverride === 'string' ? emailOverride : lookupEmail;
    if (!emailToSearch.trim()) return;
    setLookupLoading(true);
    const { data } = await supabase.from('customers').select('*').ilike('email', `%${emailToSearch.trim()}%`).limit(1);
    if (data && data.length > 0) {
      setLookupResult(data[0]);
    } else {
      setLookupResult({ notFound: true });
    }
    setLookupLoading(false);
  }

  return (
    <div style={{ display: 'flex', gap: '16px', minHeight: '400px', minWidth: 0, flexWrap: 'wrap' }}>
      <div style={{ width: '200px', flex: '0 1 200px', borderRight: '1px solid var(--admin-border)', paddingRight: '12px' }}>
        <h3 style={{ marginBottom: '12px' }}>Conversations</h3>
        {chatError && !activeConvo && <p style={{ color: '#f44336', fontSize: '0.78rem', marginBottom: '8px' }}>{chatError}</p>}
        {loadingConvos ? (
          <p style={{ fontSize: '0.8rem', color: 'var(--admin-text-sub)' }}>Loading conversations...</p>
        ) : conversations.length === 0 ? (
          <p style={{ fontSize: '0.8rem' }}>No conversations yet.</p>
        ) : null}
        {conversations.map((c) => (
          <button
            key={c.id}
            onClick={() => openConvo(c.id)}
            style={{
              display: 'block',
              width: '100%',
              textAlign: 'left',
              padding: '10px 12px',
              marginBottom: '6px',
              background: activeConvo === c.id ? 'var(--admin-accent-glow)' : 'var(--admin-panel)',
              border: `1px solid ${activeConvo === c.id ? 'var(--admin-accent)' : 'var(--admin-border)'}`,
              borderRadius: '2px',
              cursor: 'pointer',
              color: 'var(--admin-text)',
              fontSize: '0.8rem',
            }}
          >
            <strong>{c.visitor_name || 'Visitor'}</strong>
            <br />
            <span style={{ fontSize: '0.7rem', color: 'var(--admin-text-sub)' }}>
              {c.status === 'closed' ? 'Closed' : 'Active'}
            </span>
          </button>
        ))}
      </div>
      <div style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
        {!activeConvo ? (
          <p style={{ fontSize: '0.85rem', color: 'var(--admin-text-sub)' }}>Select a conversation to view messages.</p>
        ) : (
          <>
            <div style={{ flex: '2 1 260px', minWidth: '240px', display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0 }}>Messages</h3>
                <button
                  className={`btn-sm ${activeConversationObj?.status === 'closed' ? '' : 'btn-sm--danger'}`}
                  onClick={() => toggleConvoStatus(activeConvo, activeConversationObj?.status)}
                >
                  {activeConversationObj?.status === 'closed' ? 'Reopen Chat' : 'Close Chat'}
                </button>
              </div>
              {chatError && <p style={{ color: '#f44336', fontSize: '0.8rem', marginBottom: '8px' }}>{chatError}</p>}
              <div style={{ flex: 1, minHeight: '220px', maxHeight: '300px', overflowY: 'auto', marginBottom: '12px', padding: '10px', background: 'var(--admin-panel)', borderRadius: '2px', border: '1px solid var(--admin-border)' }}>
                {loadingMessages ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--admin-text-sub)' }}>Loading messages...</p>
                ) : messages.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--admin-text-sub)', lineHeight: 1.5 }}>
                    <p style={{ margin: '0 0 6px 0' }}>No messages in this conversation yet.</p>
                    {activeConversationObj && (
                      <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>
                        Started {new Date(activeConversationObj.created_at).toLocaleString()} &middot; Status: {activeConversationObj.status || 'active'}
                        {activeConversationObj.visitor_email ? ` · ${activeConversationObj.visitor_email}` : ''}
                      </div>
                    )}
                  </div>
                ) : messages.map((m) => {
                  let displayMsg = m.message;
                  let agentLabel = null;
                  if (m.sender === 'admin') {
                    const match = displayMsg.match(/^\[Agent (.*?)\]: (.*)$/);
                    if (match) {
                      agentLabel = match[1];
                      displayMsg = match[2];
                    }
                  }
                  
                  return (
                    <div key={m.id} style={{ marginBottom: '8px', textAlign: m.sender === 'admin' ? 'right' : 'left' }}>
                      <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: m.sender === 'admin' ? 'flex-end' : 'flex-start' }}>
                        {agentLabel && <span style={{ fontSize: '0.65rem', color: 'var(--admin-accent)', fontWeight: 'bold', marginBottom: '2px' }}>{agentLabel}</span>}
                        <span style={{
                          display: 'inline-block',
                          padding: '8px 12px',
                          borderRadius: '4px',
                          fontSize: '0.85rem',
                          background: m.sender === 'admin' ? 'var(--admin-accent)' : 'var(--admin-bg)',
                          color: m.sender === 'admin' ? '#1A1A1D' : 'var(--admin-text)',
                          border: m.sender === 'visitor' ? '1px solid var(--admin-border)' : 'none',
                        }}>
                          {displayMsg}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <form onSubmit={sendReply} style={{ display: 'flex', gap: '8px', minWidth: 0, flexWrap: 'wrap' }}>
                <input
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Type a reply..."
                  style={{ flex: '1 1 180px', minWidth: '180px', width: '100%', padding: '10px 12px', border: '1px solid var(--admin-border)', borderRadius: '2px', background: 'var(--admin-panel)', color: 'var(--admin-text)', fontSize: '0.85rem' }}
                />
                <button type="submit" className="cta-button" style={{ padding: '10px 14px', fontSize: '0.8rem', flexShrink: 0 }}>Send</button>
              </form>
            </div>

            <div style={{ flex: '1 1 220px', minWidth: '220px', borderLeft: '1px solid var(--admin-border)', paddingLeft: '14px', overflow: 'hidden' }}>
              <h3 style={{ marginBottom: '12px' }}>Customer Lookup</h3>
              <form onSubmit={(e) => { e.preventDefault(); handleLookup(); }} style={{ display: 'flex', gap: '6px', marginBottom: '16px', minWidth: 0, width: '100%', flexWrap: 'wrap' }}>
                <input
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value)}
                  placeholder="Email..."
                  style={{ flex: '1 1 140px', minWidth: '140px', width: '100%', padding: '6px 8px', border: '1px solid var(--admin-border)', borderRadius: '2px', background: 'var(--admin-panel)', color: 'var(--admin-text)', fontSize: '0.8rem' }}
                />
                <button type="submit" className="cta-button" style={{ padding: '6px 10px', fontSize: '0.7rem', flexShrink: 0 }}>Search</button>
              </form>

              {lookupLoading && <p style={{ fontSize: '0.8rem', color: 'var(--admin-text-sub)' }}>Searching...</p>}
              {lookupResult && !lookupLoading && (
                lookupResult.notFound ? (
                  <p style={{ fontSize: '0.8rem', color: 'var(--admin-accent)' }}>No customer found.</p>
                ) : (
                  <div style={{ background: 'var(--admin-panel)', padding: '12px', borderRadius: '4px', border: '1px solid var(--admin-border)' }}>
                    <p style={{ margin: '0 0 8px 0', fontSize: '0.9rem', fontWeight: 'bold', color: 'var(--admin-text)' }}>
                      {lookupResult.first_name} {lookupResult.last_name}
                    </p>
                    <p style={{ margin: '0 0 4px 0', fontSize: '0.8rem', color: 'var(--admin-text-sub)' }}>
                      {lookupResult.email}
                    </p>
                    <p style={{ margin: '0 0 8px 0', fontSize: '0.8rem', color: 'var(--admin-text-sub)' }}>
                      {lookupResult.phone}
                    </p>
                    <div style={{ display: 'inline-block', padding: '2px 6px', background: 'var(--admin-accent-glow)', border: '1px solid var(--admin-accent)', borderRadius: '2px', fontSize: '0.7rem', color: 'var(--admin-accent)', textTransform: 'uppercase' }}>
                      {normalizeTier(lookupResult.subscription_tier) === 'none' ? 'No Plan' : getTierMeta(lookupResult.subscription_tier).shortLabel}
                    </div>
                  </div>
                )
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function QuotesPanel() {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [counterPrice, setCounterPrice] = useState('');
  const [converting, setConverting] = useState(false);
  const [quoteSignedUrls, setQuoteSignedUrls] = useState({});

  useEffect(() => {
    let active = true;
    if (!selected) {
      Promise.resolve().then(() => {
        if (active) setQuoteSignedUrls({});
      });
      return () => { active = false; };
    }
    const sub = submissions.find((item) => item.id === selected);
    const paths = Array.isArray(sub?.attachments) ? sub.attachments.filter(Boolean) : [];
    if (paths.length === 0) {
      Promise.resolve().then(() => {
        if (active) setQuoteSignedUrls({});
      });
      return () => { active = false; };
    }
    resolveSignedUrlsBatch(paths, 'nyp-attachments').then((map) => {
      if (!active) return;
      setQuoteSignedUrls(map);
    });
    return () => { active = false; };
  }, [selected, submissions]);

  useEffect(() => { 
    fetchSubmissions(); 
    const channel = supabase.channel('nyp-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'name_your_price' }, () => {
        fetchSubmissions();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  async function fetchSubmissions() {
    setLoading(true);
    setLoadError('');
    try {
      const { data, error } = await supabase
        .from('name_your_price')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) {
        setLoadError(error.message);
      } else {
        setSubmissions(data || []);
      }
    } catch (err) {
      setLoadError(err?.message || 'Error loading quotes');
    } finally {
      setLoading(false);
    }
  }

  async function deleteQuote(id) {
    if (!confirm('Delete this quote submission?')) return;
    await supabase.from('name_your_price').delete().eq('id', id);
    if (selected === id) setSelected(null);
    fetchSubmissions();
  }

  async function convertQuoteToWorkOrder(s) {
    setConverting(true);
    try {
      const parts = (s.customer_name || 'Customer').trim().split(/\s+/);
      const firstName = parts[0] || 'Customer';
      const lastName = parts.slice(1).join(' ') || 'Lead';
      const emailVal = s.customer_email || `${(s.customer_phone || String(Date.now())).replace(/\D/g, '')}@lead.local`;

      let customerId = null;
      const { data: existing } = await supabase.from('customers').select('id').eq('email', emailVal).limit(1);
      if (existing && existing.length > 0) {
        customerId = existing[0].id;
      } else {
        const { data: created } = await supabase
          .from('customers')
          .insert({
            first_name: firstName,
            last_name: lastName,
            email: emailVal,
            phone: s.customer_phone || null,
            role: 'homeowner',
            status: 'lead',
            subscription_tier: 'none',
          })
          .select('id')
          .single();
        customerId = created?.id || null;
      }

      await supabase.from('work_orders').insert({
        customer_id: customerId,
        title: `Budget Quote ($${(s.offered_price / 100).toFixed(0)}): ${s.customer_name}`,
        description: s.description || 'Name Your Price quote conversion',
        priority: 'routine',
        source: 'admin_created',
        assigned_technician: 'Charles',
        estimated_cost: s.offered_price || null,
      });

      await supabase.from('name_your_price').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', s.id);
      alert('Converted to Customer + Work Order in Dispatch!');
      fetchSubmissions();
    } finally {
      setConverting(false);
    }
  }

  async function updateStatus(id, status) {
    const updates = { status, updated_at: new Date().toISOString() };
    if (status === 'countered' && counterPrice) {
      updates.counter_price = parseInt(counterPrice) * 100;
    }
    if (adminNotes.trim()) {
      updates.admin_notes = adminNotes.trim();
    }
    await supabase.from('name_your_price').update(updates).eq('id', id);
    fetchSubmissions();
    setSelected(null);
    setAdminNotes('');
    setCounterPrice('');
  }

  async function markViewed(id) {
    await supabase.from('name_your_price').update({ status: 'viewed', updated_at: new Date().toISOString() }).eq('id', id);
    fetchSubmissions();
  }

  function getSignedAttachmentUrl(path) {
    return quoteSignedUrls[path] || '';
  }

  const statusColors = {
    new: '#ff8a00',
    viewed: '#2196f3',
    contacted: '#2196f3',
    quoted: '#a855f7',
    accepted: '#10b981',
    won: '#10b981',
    countered: '#ff9800',
    declined: '#f44336',
    lost: '#f44336',
  };

  async function convertQuoteToCrmOnly(s) {
    setConverting(true);
    try {
      const parts = (s.customer_name || '').trim().split(/\s+/);
      const firstName = parts[0] || 'Client';
      const lastName = parts.slice(1).join(' ') || 'Lead';
      const emailVal = s.customer_email || `quote-${Date.now()}@naileditpropertysolutions.com`;
      const { data: existing } = await supabase.from('customers').select('id').eq('email', emailVal).limit(1);
      if (existing && existing.length > 0) {
        toast.info('Customer already exists in CRM.');
      } else {
        const { error } = await supabase.from('customers').insert({
          first_name: firstName,
          last_name: lastName,
          email: emailVal,
          phone: s.customer_phone || null,
          role: 'homeowner',
          status: 'lead',
          subscription_tier: 'none',
        });
        if (error) throw error;
        toast.success(`Added ${s.customer_name} to CRM!`);
      }
    } catch (err) {
      toast.error(err.message || 'Could not convert to CRM.');
    } finally {
      setConverting(false);
    }
  }

  function sendQuoteEstimateEmail(s) {
    const diagUrl = `${window.location.origin}/checkout?tier=diagnostic`;
    const price = counterPrice ? `$${counterPrice}` : `$${((s.offered_price || 0) / 100).toFixed(0)}`;
    const body = encodeURIComponent(
      `Hello ${s.customer_name},\n\n` +
      `We reviewed your Budget Estimator request (${price}).\n` +
      (adminNotes ? `Notes: ${adminNotes}\n\n` : '\n') +
      `Book your $100 Onsite Evaluation (100% credited toward completed work) here:\n${diagUrl}\n\n` +
      `Nailed It Property Solutions · (706) 237-8184`
    );
    navigator.clipboard?.writeText(diagUrl);
    if (s.customer_email) {
      window.open(`mailto:${s.customer_email}?subject=${encodeURIComponent('Quick Estimate & Booking Link — Nailed It Property Solutions')}&body=${body}`, '_blank');
    }
    updateStatus(s.id, 'quoted');
    toast.success('Quick Estimate email opened & status marked QUOTED.');
  }

  if (selected) {
    const s = submissions.find((sub) => sub.id === selected);
    if (!s) return null;

    return (
      <>
        <button className="btn-sm" onClick={() => setSelected(null)} style={{ marginBottom: '16px' }}>&larr; Back to List</button>
        <div style={{ border: '1px solid var(--border)', borderRadius: '4px', padding: '24px', background: 'var(--bg-primary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 style={{ margin: 0 }}>{s.customer_name}</h2>
            <span style={{ background: statusColors[s.status] || 'var(--border)', color: '#fff', padding: '4px 10px', borderRadius: '3px', fontSize: '0.75rem', fontWeight: 600 }}>{s.status.toUpperCase()}</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '20px', fontSize: '0.85rem' }}>
            <p><strong>Phone:</strong> {s.customer_phone || '—'}</p>
            <p><strong>Email:</strong> {s.customer_email || '—'}</p>
            <p><strong>Offered Price:</strong> <span style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--accent)' }}>${(s.offered_price / 100).toFixed(0)}</span></p>
            <p><strong>Materials:</strong> {s.materials_supplied_by === 'customer' ? 'Customer supplies' : s.materials_supplied_by === 'nailedit' ? 'Nailed It supplies' : 'Not sure yet'}</p>
            <p><strong>Submitted:</strong> {new Date(s.created_at).toLocaleString()}</p>
          </div>

          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ fontSize: '0.9rem', marginBottom: '8px' }}>Description</h3>
            <p style={{ background: 'var(--bg-secondary)', padding: '16px', borderRadius: '4px', fontSize: '0.9rem', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{s.description}</p>
          </div>

          {s.attachments && s.attachments.length > 0 && (
            <div style={{ marginBottom: '20px' }}>
              <h3 style={{ fontSize: '0.9rem', marginBottom: '8px' }}>Attachments ({s.attachments.length})</h3>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                {s.attachments.map((path, i) => {
                  const url = getSignedAttachmentUrl(path);
                  if (!url) return null;
                  const isVideo = /\.(mp4|mov|webm)$/i.test(path);
                  return isVideo ? (
                    <video key={i} src={url} controls style={{ maxWidth: '300px', maxHeight: '200px', borderRadius: '4px', border: '1px solid var(--border)' }} />
                  ) : (
                    <a key={i} href={url} target="_blank" rel="noopener noreferrer">
                      <img src={url} alt={`Attachment ${i + 1}`} style={{ maxWidth: '200px', maxHeight: '150px', borderRadius: '4px', border: '1px solid var(--border)', objectFit: 'cover' }} />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '20px' }}>
            <h3 style={{ fontSize: '0.9rem', marginBottom: '12px' }}>Actions</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <textarea
                placeholder="Admin notes (optional)"
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                style={{ padding: '10px', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--bg-secondary)', color: 'var(--text)', fontSize: '0.85rem', minHeight: '60px', resize: 'vertical' }}
              />
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <label style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>Counter offer: $</label>
                <input
                  type="number"
                  placeholder="Amount"
                  value={counterPrice}
                  onChange={(e) => setCounterPrice(e.target.value)}
                  style={{ width: '100px', padding: '8px', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--bg-secondary)', color: 'var(--text)', fontSize: '0.85rem' }}
                />
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button className="cta-button" style={{ padding: '10px 16px', fontSize: '0.8rem' }} onClick={() => updateStatus(s.id, 'won')}>Mark Won</button>
                <button className="cta-button" style={{ padding: '10px 16px', fontSize: '0.8rem', background: '#a855f7' }} onClick={() => sendQuoteEstimateEmail(s)}>Send Quick Estimate</button>
                <button className="cta-button" style={{ padding: '10px 16px', fontSize: '0.8rem', background: '#ff9800' }} onClick={() => updateStatus(s.id, 'countered')}>Send Counter</button>
                <button className="btn-sm" disabled={converting} onClick={() => convertQuoteToCrmOnly(s)}>Convert to CRM Client</button>
                <button className="cta-button" style={{ padding: '10px 16px', fontSize: '0.8rem', background: '#2563eb' }} disabled={converting} onClick={() => convertQuoteToWorkOrder(s)}>
                  {converting ? 'Converting...' : 'Convert to Work Order'}
                </button>
                <button className="btn-sm btn-sm--danger" onClick={() => updateStatus(s.id, 'lost')}>Mark Lost</button>
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }

  const newCount = submissions.filter((s) => s.status === 'new').length;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
        <h2 style={{ margin: 0 }}>Name Your Price Submissions {newCount > 0 && <span style={{ background: 'var(--accent)', color: '#1a1a1d', padding: '2px 8px', borderRadius: '10px', fontSize: '0.8rem', marginLeft: '8px' }}>{newCount} new</span>}</h2>
        <button className="btn-sm" onClick={fetchSubmissions}>Refresh</button>
      </div>
      {loadError && <p style={{ color: '#f44336', fontSize: '0.85rem', marginBottom: '12px' }}>Error loading quotes: {loadError}</p>}
      {loading ? (
        <p className="empty-state">Loading quote submissions...</p>
      ) : submissions.length === 0 ? (
        <p style={{ fontSize: '0.85rem', color: 'var(--text-sub)' }}>No submissions yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="admin-table">
            <thead><tr><th>Name</th><th>Price</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
            <tbody>
              {submissions.map((s) => (
                <tr key={s.id}>
                  <td>{s.customer_name}</td>
                  <td style={{ fontWeight: 600, color: 'var(--accent)' }}>${(s.offered_price / 100).toFixed(0)}</td>
                  <td>
                    <select
                      value={s.status || 'new'}
                      onChange={(e) => updateStatus(s.id, e.target.value)}
                      style={{ background: statusColors[s.status] || '#555', color: '#fff', padding: '3px 8px', borderRadius: '3px', fontSize: '0.7rem', border: 'none', fontWeight: 700, textTransform: 'uppercase', cursor: 'pointer' }}
                    >
                      {['new', 'contacted', 'quoted', 'won', 'lost', 'viewed', 'countered', 'accepted', 'declined'].map((st) => (
                        <option key={st} value={st} style={{ background: '#1a1a1d', color: '#fff' }}>{st.toUpperCase()}</option>
                      ))}
                    </select>
                  </td>
                  <td>{new Date(s.created_at).toLocaleDateString()}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button className="btn-sm" onClick={() => { setSelected(s.id); if (s.status === 'new') markViewed(s.id); }}>View</button>
                      <button className="btn-sm btn-sm--danger" onClick={() => deleteQuote(s.id)} aria-label="Delete quote"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default Admin;

