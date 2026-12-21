import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Home,
  Wrench,
  ScrollText,
  Zap,
  KeyRound,
  CreditCard,
  Phone,
  Settings,
  LogOut,
  Mail,
  Siren,
  Hammer,
  HardHat,
  Pencil,
  Trash2,
  Plus,
  Lock,
  LayoutGrid,
  ChevronDown,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import usePageMeta from '../hooks/usePageMeta';
import { toast } from 'sonner';
import { SITE_CONFIG } from '../config/site';
import logo from '../assets/logo.png';
import { SkeletonCard, SkeletonText } from '../components/LoadingSkeleton';
import { validateStrongPassword, PASSWORD_POLICY_HINT } from '../utils/passwordPolicy';
import { WelcomeOnboardingModal } from '../components/WelcomeOnboardingModal';
import { MaintenanceTracker } from '../components/dashboard/MaintenanceTracker';
import { MaintenanceVault } from '../components/dashboard/MaintenanceVault';
import { SubscriptionManager } from '../components/dashboard/SubscriptionManager';
import { PropertyAssetRegistry } from '../components/dashboard/PropertyAssetRegistry';
import { NotificationsPanel } from '../components/dashboard/NotificationsPanel';
import { BillingLedger } from '../components/dashboard/BillingLedger';
import { RequestRepairModal } from '../components/dashboard/RequestRepairModal';
import { PropertyProfileView } from '../components/dashboard/PropertyProfileView';
import ChatBubble from '../components/ChatBubble';
import PwaInstallControl from '../components/PwaInstallControl';
import {
  formatPropertyAddress,
  formatPropertyCityStateZip,
  formatPropertyOption,
  isMultiUnitProperty,
} from '../utils/propertyLabel';
import {
  computeCanonicalLaborSummary,
  fetchCanonicalLaborLedger,
  formatMonthlyAmount,
  formatPhoneNumber,
  mergeCanonicalSubscriptions,
  resolveCanonicalPortalCustomer,
  resolvePropertyOccupancy,
  sortPropertiesAsc,
} from '../utils/clientPortalSync';
import { signOutAndClearPortalState } from '../utils/authSession';

const TABS = [
  { id: 'welcome', label: 'Welcome Hub', Icon: Home },
  { id: 'tracker', label: 'Command Center', Icon: Wrench },
  { id: 'vault', label: 'The Vault', Icon: ScrollText },
  { id: 'subscription', label: 'Subscriptions', Icon: Zap },
  { id: 'properties', label: 'Properties & Assets', Icon: KeyRound },
  { id: 'billing', label: 'Billing & Receipts', Icon: CreditCard },
  { id: 'support', label: 'Customer Service', Icon: Phone },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

function Dashboard() {
  usePageMeta('My Account | Nailed It Property Solutions', 'Manage your properties, subscriptions, and active maintenance operations.');

  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const propertyRouteMatch = location.pathname.match(/^\/dashboard\/properties\/([^/]+)\/?$/i);
  const activePropertyProfileId = propertyRouteMatch ? decodeURIComponent(propertyRouteMatch[1]) : null;
  const paramTab = searchParams.get('tab');
  const tab = activePropertyProfileId
    ? 'properties'
    : paramTab && TABS.some((t) => t.id === paramTab)
      ? paramTab
      : 'welcome';

  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [crmCustomer, setCrmCustomer] = useState(null);
  const [properties, setProperties] = useState([]);
  const [propertyTenants, setPropertyTenants] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [serviceRequests, setServiceRequests] = useState([]);
  const [laborBlocks, setLaborBlocks] = useState([]);
  const [laborLedger, setLaborLedger] = useState([]);
  const [pendingInvoices, setPendingInvoices] = useState([]);
  const [hasLegacyRate, setHasLegacyRate] = useState(false);
  const [globalPropertyId, setGlobalPropertyId] = useState('all');
  const [requestModalPropertyId, setRequestModalPropertyId] = useState(null);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [savingOnboarding, setSavingOnboarding] = useState(false);
  const accountMenuRef = useRef(null);
  const navMenuRef = useRef(null);

  useEffect(() => {
    if (!accountMenuOpen && !navMenuOpen) return undefined;
    function handleOutsideClick(e) {
      if (accountMenuOpen && accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
      if (navMenuOpen && navMenuRef.current && !navMenuRef.current.contains(e.target)) {
        setNavMenuOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
        setNavMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen, navMenuOpen]);

  function handleSelectTab(nextTab) {
    if (activePropertyProfileId) {
      navigate(`/dashboard?tab=${encodeURIComponent(nextTab)}`);
      return;
    }
    setSearchParams({ tab: nextTab }, { replace: true });
  }

  useEffect(() => {
    let active = true;
    const getLoginRedirectUrl = () => {
      const currentTarget = `${window.location.pathname || '/dashboard'}${window.location.search || ''}`;
      const safeTarget = currentTarget.startsWith('/dashboard') ? currentTarget : '/dashboard';
      return `/login?redirect=${encodeURIComponent(safeTarget)}`;
    };

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!active) return;
        setSession(session);
        if (!session) {
          setLoading(false);
          navigate(getLoginRedirectUrl(), { replace: true });
          return;
        }
        loadData(session.user.id, session);
      })
      .catch((err) => {
        console.error('Error checking auth session:', err);
        if (active) {
          setLoading(false);
          navigate(getLoginRedirectUrl(), { replace: true });
        }
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setSession(session);
      if (!session) {
        setLoading(false);
        navigate(getLoginRedirectUrl(), { replace: true });
      } else {
        loadData(session.user.id, session);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [navigate]);

  async function loadData(userId, currentSession) {
    const activeSession = currentSession || session;
    setLoading(true);
    try {
      const pendingToken =
        localStorage.getItem('nips_pending_claim_token') ||
        activeSession?.user?.user_metadata?.claim_token ||
        '';
      if (pendingToken) {
        try {
          await supabase.rpc('finalize_client_claim', { p_token: pendingToken });
        } catch (claimErr) {
          console.warn('Claim finalization skipped:', claimErr);
        }
        localStorage.removeItem('nips_pending_claim_token');
      }

      const userEmail = (activeSession?.user?.email || '').trim();
      const canonicalCrmCustomer = await resolveCanonicalPortalCustomer(userId, userEmail);
      const ownCrmCustomerId = canonicalCrmCustomer?.id || null;
      const customerIdOrFilter =
        ownCrmCustomerId && ownCrmCustomerId !== userId
          ? `customer_id.eq.${userId},customer_id.eq.${ownCrmCustomerId}`
          : null;

      const [profileRes, propsRes, subsRes, nypsRes, blocksRes, legacyRateRes] = await Promise.allSettled([
        supabase.from('customer_profiles').select('*').eq('id', userId).maybeSingle(),
        supabase.from('customer_properties').select('*').order('created_at', { ascending: true }),
        customerIdOrFilter
          ? supabase.from('customer_subscriptions').select('*, subscription_tiers(*)').or(customerIdOrFilter)
          : supabase.from('customer_subscriptions').select('*, subscription_tiers(*)').eq('customer_id', userId),
        userEmail
          ? supabase.from('name_your_price').select('*').ilike('customer_email', userEmail).order('created_at', { ascending: false })
          : Promise.resolve({ data: [] }),
        customerIdOrFilter
          ? supabase.from('labor_block_purchases').select('*').or(customerIdOrFilter).eq('status', 'active')
          : supabase.from('labor_block_purchases').select('*').eq('customer_id', userId).eq('status', 'active'),
        supabase.rpc('get_my_legacy_rate_status'),
      ]);

      const settledData = (res) => (res?.status === 'fulfilled' ? res.value?.data ?? null : null);
      const ownProps = sortPropertiesAsc(settledData(propsRes) ?? []);
      const ownPropIds = ownProps.map((p) => p.id).filter(Boolean);

      const woOrClauses = [`customer_id.eq.${userId}`];
      if (ownCrmCustomerId && ownCrmCustomerId !== userId) {
        woOrClauses.push(`customer_id.eq.${ownCrmCustomerId}`);
      }
      if (ownPropIds.length > 0) {
        woOrClauses.push(`property_id.in.(${ownPropIds.join(',')})`);
      }

      const [tenantsRes, invRes, ledgerRows, woRes] = await Promise.allSettled([
        ownPropIds.length > 0
          ? supabase
              .from('property_tenants')
              .select('id, property_id, full_name, phone, occupancy_status, allow_direct_maintenance_contact, is_active')
              .eq('is_active', true)
              .in('property_id', ownPropIds)
          : Promise.resolve({ data: [] }),
        ownCrmCustomerId
          ? supabase
              .from('invoices')
              .select('id, invoice_number, total_due, status, issue_date, payment_url, notes')
              .eq('customer_id', ownCrmCustomerId)
              .in('status', ['draft', 'sent'])
              .order('created_at', { ascending: false })
          : supabase
              .from('invoices')
              .select('id, invoice_number, total_due, status, issue_date, payment_url, notes')
              .eq('customer_id', userId)
              .in('status', ['draft', 'sent'])
              .order('created_at', { ascending: false }),
        fetchCanonicalLaborLedger(userId, ownCrmCustomerId, 50),
        supabase
          .from('work_orders')
          .select(
            'id, title, description, status, priority, property_id, scheduled_date, arrival_window, created_at, completed_at, quote_scope, quote_exclusions, quote_total_cents, quote_approved_at, quote_signer_name, quote_signature_data, quote_approval_status'
          )
          .or(woOrClauses.join(','))
          .order('created_at', { ascending: false })
          .limit(40),
      ]);

      let userProfile = settledData(profileRes);

      if (!userProfile && activeSession?.user) {
        try {
          const meta = activeSession.user.user_metadata || {};
          const { data: createdProfile, error: createErr } = await supabase
            .from('customer_profiles')
            .upsert({
              id: userId,
              email: activeSession.user.email,
              first_name: meta.first_name || canonicalCrmCustomer?.first_name || '',
              last_name: meta.last_name || canonicalCrmCustomer?.last_name || '',
              phone: canonicalCrmCustomer?.phone || null,
              account_number: canonicalCrmCustomer?.account_number || null,
              role: 'client'
            }, { onConflict: 'id' })
            .select()
            .maybeSingle();

          if (!createErr && createdProfile) {
            userProfile = createdProfile;
          }
        } catch (profileErr) {
          console.warn('Unable to upsert customer_profiles fallback:', profileErr);
        }
      }

      if (userProfile && canonicalCrmCustomer) {
        userProfile = {
          ...userProfile,
          account_number: userProfile.account_number || canonicalCrmCustomer.account_number || null,
          stripe_customer_id: userProfile.stripe_customer_id || canonicalCrmCustomer.stripe_customer_id || null,
          first_name: userProfile.first_name || canonicalCrmCustomer.first_name || '',
          last_name: userProfile.last_name || canonicalCrmCustomer.last_name || '',
          phone: userProfile.phone || canonicalCrmCustomer.phone || '',
        };
      }

      const mergedSubs = mergeCanonicalSubscriptions(settledData(subsRes) ?? [], canonicalCrmCustomer);

      setCrmCustomer(canonicalCrmCustomer);
      setProfile(userProfile);
      setProperties(ownProps);
      setPropertyTenants(settledData(tenantsRes) ?? []);
      setSubscriptions(mergedSubs);
      setSubmissions(settledData(nypsRes) ?? []);
      setServiceRequests(settledData(woRes) ?? []);
      setLaborBlocks(settledData(blocksRes) ?? []);
      setLaborLedger(
        ledgerRows?.status === 'fulfilled' && Array.isArray(ledgerRows.value)
          ? ledgerRows.value
          : []
      );
      setPendingInvoices(settledData(invRes) ?? []);
      setHasLegacyRate(Boolean(settledData(legacyRateRes) || canonicalCrmCustomer?.is_grandfathered));
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    await signOutAndClearPortalState();
    navigate('/');
  }

  async function handleCompleteClientOnboarding() {
    const nowIso = new Date().toISOString();
    setSavingOnboarding(true);
    setOnboardingDismissed(true);
    setProfile((prev) => (prev ? { ...prev, onboarding_completed_at: nowIso } : prev));
    try {
      if (session?.user?.id) {
        localStorage.setItem(`nips_client_onboarding_${session.user.id}`, '1');
      }
    } catch {
      // Ignore storage errors
    }
    try {
      await supabase.rpc('complete_client_onboarding');
    } catch (err) {
      console.warn('complete_client_onboarding warning:', err);
    } finally {
      setSavingOnboarding(false);
    }
  }

  if (loading) {
    return (
      <div className="w-full bg-[#0A0A0A] min-h-screen py-12">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 space-y-4">
          <div className="bg-[#111111] border border-white/10 p-8 rounded-2xl">
            <SkeletonText lines={3} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return null;
  }

  const pendingApprovalsCount =
    submissions.filter((s) => s.status === 'countered').length +
    serviceRequests.filter((r) => r.quote_approval_status === 'sent').length;

  const clientFullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
  const clientInitials = clientFullName
    ? clientFullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
    : (session.user.email?.[0] || 'C').toUpperCase();

  function handleNotificationNav(item) {
    setNotificationsOpen(false);
    if (item.type === 'chat_message' || item.target_tab === 'support') {
      handleSelectTab('support');
      setNavMenuOpen(false);
      setAccountMenuOpen(false);
      setChatOpen(true);
      return;
    }
    if (item.type === 'vault_record' || item.target_tab === 'vault') {
      handleSelectTab('vault');
      return;
    }
    if (item.type === 'invoice_due' || item.type === 'labor_hours' || item.target_tab === 'billing') {
      handleSelectTab('billing');
      return;
    }
    if (item.type === 'work_order_update' || item.target_tab === 'request') {
      handleSelectTab('tracker');
      return;
    }
    const mapped = item.target_tab === 'home' ? 'welcome' : (item.target_tab || 'welcome');
    handleSelectTab(mapped);
  }

  const activeTabObj = TABS.find((t) => t.id === tab) || TABS[0];
  const ActiveTabIcon = activeTabObj.Icon;

  return (
    <div className="w-full bg-[#0A0A0A] min-h-screen overflow-x-hidden">
      {/* FACEBOOK-STYLE STANDALONE PORTAL TOP APP BAR */}
      <header className="sticky top-0 z-40 h-14 sm:h-16 bg-[#111111]/95 backdrop-blur-md border-b border-white/10 shadow-lg print:hidden">
        <div className="max-w-[1440px] mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-2">
          {/* Left: Logo + Client Portal + Account Pill */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <Link to="/" className="shrink-0 flex items-center gap-2 group" aria-label="Nailed It Property Solutions Home">
              <img src={logo} alt="Nailed It Property Solutions" className="h-8 sm:h-9 w-auto" />
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <span className="sm:hidden text-xs font-heading font-bold uppercase tracking-wider text-white shrink-0">
                Portal
              </span>
              <span className="hidden sm:inline text-base font-heading font-bold uppercase tracking-wider text-white whitespace-nowrap shrink-0">
                Client Portal
              </span>
              {profile?.account_number && (
                <span className="text-[10px] sm:text-xs font-mono font-bold text-brand-gold bg-brand-gold/10 border border-brand-gold/30 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                  {profile.account_number}
                </span>
              )}
            </div>
          </div>

          {/* Right: Header Tab Menu + Notifications Bell + Account Avatar/Menu */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <PwaInstallControl variant="dashboard-topbar" />
            <div ref={navMenuRef} className="relative md:hidden print:hidden">
              <button
                type="button"
                onClick={() => {
                  const next = !navMenuOpen;
                  setNavMenuOpen(next);
                  if (next) {
                    setNotificationsOpen(false);
                    setAccountMenuOpen(false);
                    setChatOpen(false);
                  }
                }}
                aria-expanded={navMenuOpen}
                aria-haspopup="menu"
                aria-label="Portal navigation menu"
                className={`relative min-h-[44px] h-11 px-3 sm:px-3.5 inline-flex items-center justify-center gap-2 rounded-full border transition-colors cursor-pointer ${
                  navMenuOpen
                    ? 'bg-brand-gold/20 border-brand-gold/50 text-brand-gold'
                    : 'bg-white/10 hover:bg-white/15 border-white/15 text-white hover:text-brand-gold'
                }`}
              >
                <LayoutGrid className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline text-xs font-heading font-bold uppercase tracking-wider whitespace-nowrap">
                  {activeTabObj.label}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${navMenuOpen ? 'rotate-180' : ''}`} />
                {pendingApprovalsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-brand-gold text-[#0A0A0A] text-[10px] font-black font-number flex items-center justify-center ring-2 ring-[#111111] shadow">
                    {pendingApprovalsCount > 99 ? '99+' : pendingApprovalsCount}
                  </span>
                )}
              </button>

              {navMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40 bg-black/60 sm:hidden print:hidden"
                    onClick={() => setNavMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    aria-label="Client Portal Sections"
                    className="fixed left-3 right-3 top-[68px] z-50 max-h-[75vh] overflow-y-auto sm:overflow-hidden sm:max-h-none sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72 bg-[#111111] border border-white/15 rounded-2xl shadow-2xl print:hidden"
                  >
                  <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
                    <div className="flex items-center gap-2">
                      <ActiveTabIcon className="w-4 h-4 text-brand-gold" />
                      <h3 className="m-0 text-sm font-heading font-bold uppercase tracking-wider text-white">
                        Portal Sections
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNavMenuOpen(false)}
                      aria-label="Close portal menu"
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg bg-white/5 text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="py-1.5 max-h-[70dvh] overflow-y-auto divide-y divide-white/5">
                    {TABS.map((t) => {
                      const isActive = tab === t.id;
                      const TabIcon = t.Icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            handleSelectTab(t.id);
                            setNavMenuOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer min-h-[48px] ${
                            isActive
                              ? 'bg-brand-gold/15 text-brand-gold border-l-2 border-brand-gold'
                              : 'text-[#CBD5E1] hover:text-white hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                              isActive
                                ? 'bg-brand-gold/20 border-brand-gold/40 text-brand-gold'
                                : 'bg-[#0A0A0A] border-white/10 text-brand-gold'
                            }`}>
                              <TabIcon className="w-4 h-4" />
                            </span>
                            <span className={`text-xs font-heading uppercase tracking-wider truncate ${isActive ? 'font-bold text-brand-gold' : 'font-semibold text-white'}`}>
                              {t.label}
                            </span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {t.id === 'tracker' && pendingApprovalsCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black font-number bg-brand-gold text-[#0A0A0A]">
                                {pendingApprovalsCount}
                              </span>
                            )}
                            {t.id === 'properties' && properties.length > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/10 text-white/80">
                                {properties.length}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <PwaInstallControl variant="dashboard-menu" onAfterAction={() => setNavMenuOpen(false)} />
                </div>
                </>
              )}
            </div>

            <ChatBubble
              variant="topbar"
              open={chatOpen}
              accountNumber={profile?.account_number || ''}
              onOpenChange={(next) => {
                setChatOpen(next);
                if (next) {
                  setNavMenuOpen(false);
                  setNotificationsOpen(false);
                  setAccountMenuOpen(false);
                }
              }}
            />

            <NotificationsPanel
              userId={session.user.id}
              userEmail={session.user.email || ''}
              crmCustomerId={crmCustomer?.id || null}
              open={notificationsOpen}
              onOpenChange={(next) => {
                setNotificationsOpen(next);
                if (next) {
                  setNavMenuOpen(false);
                  setAccountMenuOpen(false);
                  setChatOpen(false);
                }
              }}
              onNavigateNotification={handleNotificationNav}
            />

            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !accountMenuOpen;
                  setAccountMenuOpen(next);
                  if (next) {
                    setNavMenuOpen(false);
                    setNotificationsOpen(false);
                    setChatOpen(false);
                  }
                }}
                aria-label="Account menu"
                aria-expanded={accountMenuOpen}
                className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-full bg-brand-gold/20 hover:bg-brand-gold/30 border border-brand-gold/50 text-brand-gold font-heading font-bold text-sm flex items-center justify-center transition-colors cursor-pointer"
              >
                {clientInitials}
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-24px)] bg-[#111111] border border-white/15 rounded-2xl shadow-2xl z-50 overflow-hidden">
                  <div className="p-4 border-b border-white/10 bg-[#0A0A0A]/60 space-y-1">
                    <p className="text-sm font-bold text-white m-0 truncate">
                      {clientFullName || 'Client Account'}
                    </p>
                    <p className="text-xs text-[#CBD5E1] m-0 truncate">{session.user.email}</p>
                    {profile?.account_number && (
                      <p className="text-[11px] font-mono text-brand-gold m-0 pt-0.5">
                        Account #{profile.account_number}
                      </p>
                    )}
                  </div>
                  <div className="p-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectTab('settings');
                        setAccountMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-bold uppercase tracking-wider text-[#CBD5E1] hover:text-white hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-brand-gold" />
                      <span>Account Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        handleLogout();
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-bold uppercase tracking-wider text-red-300 hover:text-red-200 hover:bg-red-950/40 flex items-center gap-2.5 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 pt-3 sm:pt-4 pb-24 md:pb-8 space-y-4">
        {/* COMPACT SINGLE-ROW SCROLLABLE SECTION PILL BAR */}
        <nav
          aria-label="Client Portal Quick Sections"
          className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 py-1.5 print:hidden"
        >
          {TABS.map((t) => {
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectTab(t.id)}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-full cursor-pointer shrink-0 border ${
                  isActive
                    ? 'transition-none bg-[#D4AF37] text-[#0A0A0A] border-[#D4AF37] font-bold'
                    : 'transition-colors bg-[#141414] text-[#CBD5E1] border-[#262626] hover:text-white hover:border-[#D4AF37]/45'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* TOP WELCOME BAR */}
        <div className={`bg-[#111111] border border-white/10 rounded-2xl shadow-xl ${
          tab === 'welcome' ? 'p-4 md:p-5' : 'p-3 sm:p-4'
        }`}>
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 lg:gap-6">
            <div className={`w-full lg:w-auto min-w-0 ${tab === 'welcome' ? '' : 'hidden md:block'}`}>
              <div className="flex flex-wrap items-center gap-3 mb-1">
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider bg-brand-gold/20 text-brand-gold border border-brand-gold/40">
                  {profile?.role === 'staff' || profile?.role === 'admin' ? 'Staff Portal' : 'Customer Command Portal'}
                </span>
                {profile?.account_number && (
                  <span className="text-xs text-[#CBD5E1] font-mono">
                    Account: <strong className="text-white">{profile.account_number}</strong>
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-3xl md:text-4xl text-white font-heading font-bold uppercase tracking-wider leading-tight break-words">
                Welcome back{profile?.first_name ? `, ${profile.first_name}` : ''}
              </h1>
              <p className="text-[#CBD5E1] text-xs sm:text-sm mt-1 truncate">{session.user.email}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto">
              {properties.length > 0 && (
                <select
                  value={globalPropertyId}
                  onChange={(e) => setGlobalPropertyId(e.target.value)}
                  aria-label="Filter dashboard by property"
                  className="bg-[#0A0A0A] border border-brand-gold/40 text-white text-xs font-semibold rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-gold min-w-0 flex-1 sm:flex-none"
                >
                  <option value="all">All Properties ({properties.length})</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {formatPropertyOption(p)}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setShowRequestModal(true)}
                className="bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-3.5 sm:px-5 py-2.5 rounded-lg transition-all text-xs shadow-md cursor-pointer inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="sm:hidden">Request</span>
                <span className="hidden sm:inline">Request Repair</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('support')}
                className="bg-[#1a1a1a] hover:bg-[#0A0A0A] border border-white/15 text-white hover:text-brand-gold font-heading font-bold uppercase tracking-wider px-3.5 sm:px-4 py-2.5 rounded-lg transition-colors text-xs cursor-pointer inline-flex items-center gap-1.5 shrink-0"
              >
                <Phone className="w-3.5 h-3.5 text-brand-gold" />
                <span>Support</span>
              </button>
            </div>
          </div>
        </div>

        {/* ACTIVE TAB CONTENT CONTAINER */}
        <div className="bg-[#111111] border border-white/10 p-4 md:p-5 rounded-2xl shadow-xl min-h-[500px] pb-24">
          {activePropertyProfileId ? (
            <PropertyProfileView
              propertyId={activePropertyProfileId}
              properties={properties}
              userId={session.user.id}
              profile={profile}
              onRequestRepairForProperty={(pid) => {
                setRequestModalPropertyId(pid);
                setShowRequestModal(true);
              }}
              onRefreshDashboard={() => loadData(session.user.id, session)}
            />
          ) : (
            <>
          {tab === 'tracker' && (
            <MaintenanceTracker
              submissions={submissions}
              serviceRequests={
                globalPropertyId && globalPropertyId !== 'all'
                  ? serviceRequests.filter((r) => r.property_id === globalPropertyId)
                  : serviceRequests
              }
              properties={properties}
              onRefresh={() => loadData(session.user.id, session)}
              onRequestRepair={() => setShowRequestModal(true)}
            />
          )}

          {tab === 'vault' && (
            <MaintenanceVault
              properties={properties}
              userProfile={profile}
              globalPropertyId={globalPropertyId}
            />
          )}

          {tab === 'subscription' && (
            <SubscriptionManager
              subscriptions={subscriptions}
              properties={properties}
              laborBlocks={laborBlocks}
              laborLedger={laborLedger}
              userId={session.user.id}
              userEmail={session.user.email || ''}
              crmCustomer={crmCustomer}
              globalPropertyId={globalPropertyId}
            />
          )}

          {tab === 'properties' && (
            <div className="space-y-12">
              <PropertiesTab
                properties={properties}
                propertyTenants={propertyTenants}
                userId={session.user.id}
                session={session}
                profile={profile}
                onRefresh={() => loadData(session.user.id, session)}
              />
              <div className="pt-8 border-t border-white/10">
                <PropertyAssetRegistry
                  properties={properties}
                  globalPropertyId={globalPropertyId}
                />
              </div>
            </div>
          )}

          {tab === 'billing' && (
            <BillingLedger
              subscriptions={subscriptions}
              profile={profile}
              userEmail={session.user.email}
              userId={session.user.id}
              crmCustomer={crmCustomer}
              hasLegacyRate={hasLegacyRate}
            />
          )}

          {tab === 'welcome' && (
            <WelcomeTab
              profile={profile}
              properties={properties}
              subscriptions={subscriptions}
              submissions={submissions}
              serviceRequests={serviceRequests}
              pendingInvoices={pendingInvoices}
              laborBlocks={laborBlocks}
              laborLedger={laborLedger}
              onSelectTab={handleSelectTab}
              onRequestRepair={() => setShowRequestModal(true)}
              onOpenMessages={() => {
                setNavMenuOpen(false);
                setNotificationsOpen(false);
                setAccountMenuOpen(false);
                setChatOpen(true);
              }}
              onLogout={handleLogout}
            />
          )}

          {tab === 'support' && (
            <SupportTab
              onLogout={handleLogout}
              userEmail={session.user.email}
              profile={profile}
            />
          )}

          {tab === 'settings' && (
            <SettingsTab
              profile={profile}
              userEmail={session.user.email}
              userId={session.user.id}
              onRefresh={() => loadData(session.user.id, session)}
            />
          )}
            </>
          )}
        </div>

        {/* UTILITY FOOTER */}
        <div className="mt-8 pt-6 border-t border-white/10 flex flex-col sm:flex-row justify-between items-center text-xs text-[#9CA3AF] font-mono">
          <span>{SITE_CONFIG.legalName} &bull; Floyd County &bull; Rome, GA</span>
          <div className="flex items-center gap-4 mt-3 sm:mt-0">
            <Link to="/privacy" className="hover:text-brand-gold transition-colors">Privacy Policy</Link>
            <span>&bull;</span>
            <Link to="/terms" className="hover:text-brand-gold transition-colors">Terms of Service</Link>
          </div>
        </div>
      </div>

      <RequestRepairModal
        key={requestModalPropertyId || globalPropertyId || 'default'}
        open={showRequestModal}
        onClose={() => {
          setShowRequestModal(false);
          setRequestModalPropertyId(null);
        }}
        properties={properties}
        userId={session.user.id}
        customerAccountNumber={profile?.account_number || ''}
        customerEmail={profile?.email || session.user.email || ''}
        customerPhone={profile?.phone || ''}
        defaultPropertyId={requestModalPropertyId || globalPropertyId}
        onCreated={() => loadData(session.user.id, session)}
      />

      <WelcomeOnboardingModal
        open={(() => {
          if (!session?.user?.id || !profile || profile.onboarding_completed_at !== null || onboardingDismissed) {
            return false;
          }
          try {
            return localStorage.getItem(`nips_client_onboarding_${session.user.id}`) !== '1';
          } catch {
            return true;
          }
        })()}
        variant="client"
        firstName={profile?.first_name || session?.user?.user_metadata?.first_name || ''}
        accountNumber={profile?.account_number || ''}
        saving={savingOnboarding}
        onComplete={handleCompleteClientOnboarding}
      />

      {/* MOBILE 4-TAB BOTTOM BAR (< md) — portaled to body to escape page-fade-in transform */}
      {typeof document !== 'undefined' &&
        createPortal(
          <nav
            className="md:hidden fixed bottom-0 left-0 right-0 z-50 nips-mobile-bottom-nav bg-[#111111]/95 backdrop-blur border-t border-white/15 grid grid-cols-4 px-1 pt-1.5 pb-[env(safe-area-inset-bottom)] print:hidden"
            aria-label="Client Portal Navigation"
          >
            {[
              { id: 'welcome', label: 'Home', Icon: Home },
              { id: 'vault', label: 'Vault', Icon: Lock },
              { id: 'billing', label: 'Billing', Icon: CreditCard },
            ].map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectTab(id)}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold uppercase tracking-wider cursor-pointer ${
                    active ? 'text-brand-gold' : 'text-[#CBD5E1]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowRequestModal(true)}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-gold cursor-pointer"
            >
              <Plus className="w-5 h-5" />
              <span>Request</span>
            </button>
          </nav>,
          document.body
        )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// WELCOME DASHBOARD TAB
// ----------------------------------------------------------------------------
function WelcomeTab({
  properties,
  subscriptions,
  submissions,
  serviceRequests = [],
  pendingInvoices = [],
  laborBlocks = [],
  laborLedger = [],
  onSelectTab,
  onRequestRepair,
  onOpenMessages,
}) {
  const [payingId, setPayingId] = useState(null);

  async function handlePayInvoice(inv) {
    if (inv.payment_url) {
      window.location.assign(inv.payment_url);
      return;
    }
    setPayingId(inv.id);
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout-session', {
        body: { invoiceId: inv.id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (data?.url) window.location.assign(data.url);
    } catch (err) {
      toast.error(err.message || 'Unable to start payment.');
    } finally {
      setPayingId(null);
    }
  }
  const activeSubscriptions = subscriptions.filter((s) => s.status === 'active');
  const primarySub = activeSubscriptions[0];
  const pendingQuoteRequests = submissions.filter((s) => s.status === 'new' || s.status === 'viewed');
  const openServiceRequests = serviceRequests.filter(
    (r) => !['completed', 'cancelled', 'declined'].includes(String(r.status || '').toLowerCase())
  );
  const totalOpenRequests = pendingQuoteRequests.length + openServiceRequests.length;
  const laborSummary = computeCanonicalLaborSummary({
    laborLedger,
    laborBlocks,
    includedTierHours: primarySub?.subscription_tiers?.included_labor_hours || 0,
  });
  const bankedLaborHours = laborSummary.availableHours;
  const totalBalanceDue = pendingInvoices.reduce((sum, inv) => sum + Number(inv.total_due || 0), 0);
  const sentQuotes = serviceRequests.filter((r) => r.quote_approval_status === 'sent');
  const pendingApprovalsCount =
    submissions.filter((s) => s.status === 'countered').length + sentQuotes.length;
  const formattedPlanRate = formatMonthlyAmount(primarySub?.subscription_tiers?.price_cents || 0);

  return (
    <div className="space-y-4 pb-20 md:pb-0">
      {/* 0. ONE-TAP ESTIMATE APPROVAL BANNER */}
      {sentQuotes.length > 0 && (
        <div className="bg-[#D4AF37]/15 border-2 border-[#D4AF37] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
          <div className="space-y-1">
            <span className="text-[11px] font-black uppercase tracking-widest text-[#D4AF37] block">
              Action Required &bull; Digital Sign-Off
            </span>
            <h3 className="text-lg sm:text-xl font-heading font-bold uppercase tracking-wider text-white m-0">
              {sentQuotes.length} {sentQuotes.length === 1 ? 'Estimate Ready' : 'Estimates Ready'} for Your Approval
            </h3>
            <p className="text-xs sm:text-sm text-[#CBD5E1] m-0">
              {sentQuotes[0]?.title || 'Bundled flat-rate service estimate'}
              {sentQuotes[0]?.quote_total_cents != null
                ? ` — ${(Number(sentQuotes[0].quote_total_cents) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })} flat-rate`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('tracker')}
            className="min-h-[44px] w-full sm:w-auto shrink-0 bg-[#D4AF37] hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-5 py-3 rounded-xl shadow-md cursor-pointer"
          >
            Review &amp; Approve Estimate &rarr;
          </button>
        </div>
      )}

      {/* 1. HIGH-CONTRAST BALANCE DUE — PAY NOW BANNER */}
      {pendingInvoices.length > 0 && (
        <div className="bg-amber-950/35 border-2 border-amber-400/70 rounded-2xl p-4 sm:p-5 space-y-3 shadow-lg">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <span className="text-[11px] font-black uppercase tracking-widest text-amber-300 block">
                Balance Due — Action Needed
              </span>
              <h3 className="text-lg sm:text-xl font-heading font-bold text-white">
                ${totalBalanceDue.toFixed(2)} ({pendingInvoices.length} {pendingInvoices.length === 1 ? 'Invoice' : 'Invoices'})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('billing')}
              className="text-xs font-bold uppercase tracking-wider text-brand-gold hover:underline cursor-pointer min-h-[44px]"
            >
              View Billing &rarr;
            </button>
          </div>
          <div className="divide-y divide-white/10">
            {pendingInvoices.map((inv) => (
              <div key={inv.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-mono font-bold text-brand-gold">{inv.invoice_number}</span>
                  <p className="text-sm text-white font-medium">{inv.notes || 'Service Charge / Invoice'}</p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <span className="text-base font-number font-bold text-white">${Number(inv.total_due || 0).toFixed(2)}</span>
                  <button
                    type="button"
                    disabled={payingId === inv.id}
                    onClick={() => handlePayInvoice(inv)}
                    className="min-h-[44px] w-full sm:w-auto bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase text-xs tracking-wider px-5 py-2.5 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {payingId === inv.id ? 'Opening...' : 'Pay Now'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. COMPACT 2-COLUMN GRID: ACTIVE PLAN & BANKED LABOR HOURS */}
      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        <button
          type="button"
          onClick={() => onSelectTab('subscription')}
          className="bg-[#0A0A0A] border border-white/15 hover:border-brand-gold/50 rounded-xl p-4 text-left cursor-pointer transition-all min-h-[88px]"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#CBD5E1] block">Active Maintenance Plan</span>
          <p className="text-base sm:text-xl font-heading font-bold text-brand-gold mt-1 truncate">
            {primarySub ? primarySub.subscription_tiers?.name || 'Active Plan' : 'Pay-As-You-Go'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('subscription')}
          className="bg-[#0A0A0A] border border-white/15 hover:border-brand-gold/50 rounded-xl p-4 text-left cursor-pointer transition-all min-h-[88px]"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#CBD5E1] block">Banked Labor Hours</span>
          <p className="text-base sm:text-xl font-number font-bold text-white mt-1">
            {bankedLaborHours.toFixed(2)} hrs
          </p>
        </button>
      </div>

      {/* 3. THUMB-FRIENDLY QUICK ACTIONS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
        <button
          type="button"
          onClick={onRequestRepair}
          className="min-h-[44px] bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-3 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Request Service</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('vault')}
          className="min-h-[44px] bg-[#161616] border border-white/15 text-white hover:text-brand-gold font-heading font-bold uppercase tracking-wider px-3 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Lock className="w-4 h-4 text-brand-gold shrink-0" />
          <span>The Vault</span>
        </button>
        <button
          type="button"
          onClick={onOpenMessages}
          className="min-h-[44px] bg-[#161616] border border-white/15 text-white hover:text-brand-gold font-heading font-bold uppercase tracking-wider px-3 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Mail className="w-4 h-4 text-brand-gold shrink-0" />
          <span>Message Team</span>
        </button>
        <a
          href={SITE_CONFIG.phoneHref}
          className="min-h-[44px] bg-[#161616] border border-white/15 text-white hover:text-brand-gold font-heading font-bold uppercase tracking-wider px-3 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 no-underline"
        >
          <Phone className="w-4 h-4 text-brand-gold shrink-0" />
          <span>Call</span>
        </a>
      </div>

      {/* RECENT ACTIVITY & STATS PILLARS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onSelectTab('properties')}
          className="bg-[#0A0A0A] border border-white/10 hover:border-brand-gold/50 rounded-xl p-4 text-center cursor-pointer transition-all hover:-translate-y-0.5 group"
        >
          <Home className="w-5 h-5 text-brand-gold mx-auto mb-1.5" />
          <p className="text-2xl sm:text-3xl text-brand-gold font-number font-bold mb-0.5">{properties.length}</p>
          <p className="text-[#CBD5E1] group-hover:text-white font-bold uppercase tracking-wider text-[11px] transition-colors">
            Properties Portfolio
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('subscription')}
          className="bg-[#0A0A0A] border border-white/10 hover:border-brand-gold/50 rounded-xl p-4 text-center cursor-pointer transition-all hover:-translate-y-0.5 group"
        >
          <Zap className="w-5 h-5 text-brand-gold mx-auto mb-1.5" />
          <p className="text-2xl sm:text-3xl text-brand-gold font-number font-bold mb-0.5">{activeSubscriptions.length}</p>
          <p className="text-[#CBD5E1] group-hover:text-white font-bold uppercase tracking-wider text-[11px] transition-colors">
            {primarySub ? primarySub.subscription_tiers?.name || 'Active Plan' : 'Active Plans'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('tracker')}
          className="bg-[#0A0A0A] border border-white/10 hover:border-brand-gold/50 rounded-xl p-4 text-center cursor-pointer transition-all hover:-translate-y-0.5 group"
        >
          <Wrench className="w-5 h-5 text-brand-gold mx-auto mb-1.5" />
          <p className="text-2xl sm:text-3xl text-brand-gold font-number font-bold mb-0.5">
            {totalOpenRequests}
          </p>
          <p className="text-[#CBD5E1] group-hover:text-white font-bold uppercase tracking-wider text-[11px] transition-colors">
            Open Requests
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('support')}
          className="bg-[#0A0A0A] border border-white/10 hover:border-brand-gold/50 rounded-xl p-4 text-center cursor-pointer transition-all hover:-translate-y-0.5 group"
        >
          <Phone className="w-5 h-5 text-brand-gold mx-auto mb-1.5" />
          <p className="text-xl sm:text-2xl text-brand-gold font-number font-bold mb-0.5">Mon–Sun</p>
          <p className="text-[#CBD5E1] group-hover:text-white font-bold uppercase tracking-wider text-[11px] transition-colors">
            Direct Concierge
          </p>
        </button>
      </div>

      {/* QUICK LAUNCHPAD */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white flex items-center gap-2">
                <Wrench className="w-5 h-5 text-brand-gold" />
                <span>Command Center Dispatch</span>
              </h3>
              {pendingApprovalsCount > 0 && (
                <span className="bg-brand-gold text-[#0A0A0A] text-[10px] font-black px-2 py-0.5 rounded-full uppercase font-number">
                  {pendingApprovalsCount} Approval Needed
                </span>
              )}
            </div>
            <p className="text-xs text-[#CBD5E1] leading-relaxed mb-6">
              Track live work orders and approve or request revisions on quotes digitally.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('tracker')}
            className="w-full bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs py-3 rounded-lg hover:opacity-90 transition-all cursor-pointer shadow-md"
          >
            Launch Command Center &rarr;
          </button>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white mb-2 flex items-center gap-2">
              <ScrollText className="w-5 h-5 text-brand-gold" />
              <span>The Vault</span>
            </h3>
            <p className="text-xs text-[#CBD5E1] leading-relaxed mb-6">
              Certified service records, verification photos, and one-click Certified Property Dossier export for resale or insurance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('vault')}
            className="w-full bg-[#161616] hover:bg-white/10 border border-white/15 text-white font-heading font-bold uppercase tracking-wider text-xs py-3 rounded-lg transition-all cursor-pointer"
          >
            Open The Vault &rarr;
          </button>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white mb-2 flex items-center gap-2">
              <Zap className="w-5 h-5 text-brand-gold" />
              <span>Subscriptions &amp; Labor Blocks</span>
            </h3>
            <p className="text-xs text-[#CBD5E1] leading-relaxed mb-6">
              Manage your Core, Advanced, or Premier plan, discounted labor blocks, and 4-season weatherization checklists.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('subscription')}
            className="w-full bg-[#161616] hover:bg-white/10 border border-white/15 text-white font-heading font-bold uppercase tracking-wider text-xs py-3 rounded-lg transition-all cursor-pointer"
          >
            Manage Plan &amp; Checklist &rarr;
          </button>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white mb-2 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-brand-gold" />
              <span>Properties &amp; Equipment Catalog</span>
            </h3>
            <p className="text-xs text-[#CBD5E1] leading-relaxed mb-6">
              Add or edit residential/rental addresses, register HVAC, water heaters, and appliances, and track warranties.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('properties')}
            className="w-full bg-[#161616] hover:bg-white/10 border border-white/15 text-white font-heading font-bold uppercase tracking-wider text-xs py-3 rounded-lg transition-all cursor-pointer"
          >
            View Portfolio &amp; Assets &rarr;
          </button>
        </div>

        <div className="md:col-span-2 bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white flex items-center gap-2 m-0">
                <CreditCard className="w-5 h-5 text-brand-gold" />
                <span>Billing &amp; Receipts</span>
              </h3>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                  totalBalanceDue > 0
                    ? 'bg-amber-950/50 text-amber-300 border-amber-500/40'
                    : 'bg-white/10 text-[#CBD5E1] border-white/15'
                }`}
              >
                {totalBalanceDue > 0
                  ? `$${totalBalanceDue.toFixed(2)} Due (${pendingInvoices.length})`
                  : primarySub
                    ? `${primarySub.subscription_tiers?.name || 'Active Plan'} · ${formattedPlanRate}`
                    : `Pay-As-You-Go · ${formattedPlanRate}`}
              </span>
            </div>
            <p className="text-xs text-[#CBD5E1] leading-relaxed max-w-2xl m-0">
              Review paid invoices, offline check or CashApp receipts, $100 diagnostic credits, and download annual expense statements for tax or HOA records.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('billing')}
            className="w-full md:w-auto shrink-0 bg-[#161616] hover:bg-white/10 border border-white/15 text-white font-heading font-bold uppercase tracking-wider text-xs px-5 py-3 rounded-lg transition-all cursor-pointer"
          >
            Open Billing &amp; Receipts &rarr;
          </button>
        </div>
      </div>

      {/* DIRECT DISPATCH CARD */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-6 md:p-8 shadow-xl">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold flex-shrink-0">
              <HardHat className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <h3 className="text-xl font-heading font-bold uppercase tracking-wider text-white">
                  Customer Service &amp; Direct Dispatch
                </h3>
                <span className="text-[10px] px-2 py-0.5 bg-green-950/60 text-green-400 border border-green-800/40 rounded-full font-mono uppercase">
                  Available
                </span>
              </div>
              <p className="text-xs text-[#CBD5E1] max-w-xl leading-relaxed">
                Need to modify an appointment, ask Charles about an upcoming estimate, or report an urgent property repair?
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mt-3 text-xs font-number">
                <span className="text-[#CBD5E1]">
                  Direct Dispatch: <strong className="text-white whitespace-nowrap">{SITE_CONFIG.phoneDisplay}</strong>
                </span>
                <span className="text-[#CBD5E1] break-words">
                  Email: <strong className="text-white break-all text-xs sm:text-sm">{SITE_CONFIG.email}</strong>
                </span>
                <span className="text-[#CBD5E1]">
                  Hours:{' '}
                  <strong className="text-brand-gold">
                    <span className="whitespace-nowrap">Mon–Fri 7:00&nbsp;a.m.–7:00&nbsp;p.m.</span>,{' '}
                    <span className="whitespace-nowrap">Sat–Sun 12:00&nbsp;p.m.–5:00&nbsp;p.m.</span>
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full lg:w-[360px] shrink-0">
            <a
              href={SITE_CONFIG.phoneHref}
              className="w-full min-h-[42px] inline-flex items-center justify-center text-center bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-4 py-2.5 rounded-lg transition-all shadow-md no-underline"
            >
              Call Charles
            </a>
            <button
              type="button"
              onClick={() => onSelectTab('support')}
              className="w-full min-h-[42px] inline-flex items-center justify-center text-center bg-[#161616] hover:bg-white/10 border border-white/15 text-white font-heading font-bold uppercase tracking-wider text-xs px-4 py-2.5 rounded-lg transition-all cursor-pointer"
            >
              Full Service Desk &rarr;
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// DEDICATED CUSTOMER SERVICE TAB
// ----------------------------------------------------------------------------
function SupportTab({ userEmail, profile }) {
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingThread, setLoadingThread] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadThread() {
      if (!userEmail) {
        if (active) setLoadingThread(false);
        return;
      }
      try {
        const { data: conv } = await supabase
          .from('chat_conversations')
          .select('id')
          .ilike('visitor_email', userEmail)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (conv?.id) {
          if (active) setConversationId(conv.id);
          const { data: msgs } = await supabase
            .from('chat_messages')
            .select('*')
            .eq('conversation_id', conv.id)
            .order('created_at', { ascending: true });
          if (active) setMessages(msgs ?? []);
        }
      } catch (err) {
        console.warn('Error loading support thread:', err);
        if (active) setMessages([]);
      } finally {
        if (active) setLoadingThread(false);
      }
    }
    loadThread();
    const intervalId = setInterval(loadThread, 5000);
    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [userEmail]);

  async function handleSendThreadMessage(e) {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || !userEmail) return;
    setSending(true);
    try {
      let convId = conversationId;
      if (!convId) {
        const displayName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || userEmail;
        const { data: newConv, error: convErr } = await supabase
          .from('chat_conversations')
          .insert({
            visitor_name: displayName,
            visitor_email: userEmail,
            status: 'active',
            updated_at: new Date().toISOString(),
          })
          .select('id')
          .single();
        if (convErr) throw convErr;
        convId = newConv.id;
        setConversationId(convId);
      }

      const fullMessage = trimmed;
      const { data: inserted, error: msgErr } = await supabase
        .from('chat_messages')
        .insert({
          conversation_id: convId,
          sender: 'visitor',
          message: fullMessage,
        })
        .select('*')
        .single();
      if (msgErr) throw msgErr;

      await supabase
        .from('chat_conversations')
        .update({ updated_at: new Date().toISOString(), status: 'active' })
        .eq('id', convId);

      setMessages((prev) => [...prev, inserted]);
      setReplyText('');
      toast.success('Message sent to our dispatch desk.');
    } catch (err) {
      toast.error(err.message || 'Unable to send support message.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-white/10 pb-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider flex items-center gap-3">
            <span>Customer Service &amp; Concierge Desk</span>
            <span className="text-xs px-2.5 py-0.5 bg-green-950/40 text-green-400 border border-green-800/40 rounded-full font-mono uppercase tracking-widest">
              Live Support
            </span>
          </h2>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Direct access to {SITE_CONFIG.ownerName} and our Rome, GA field operations team.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-4">
              <Phone className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-heading font-bold uppercase text-white mb-1">Direct Phone</h3>
            <p className="text-xs text-[#CBD5E1] mb-4">
              Speak directly with field dispatch or request an on-site consultation.
            </p>
            <p className="text-xl font-number font-bold text-brand-gold mb-1 whitespace-nowrap">{SITE_CONFIG.phoneDisplay}</p>
            <p className="text-xs text-[#CBD5E1] font-number leading-relaxed">
              <span className="whitespace-nowrap">Mon–Fri 7:00&nbsp;a.m.–7:00&nbsp;p.m.</span>,{' '}
              <span className="whitespace-nowrap">Sat–Sun 12:00&nbsp;p.m.–5:00&nbsp;p.m.</span>
            </p>
            <p className="text-[11px] text-[#9CA3AF] mt-1.5 leading-snug">
              One number for everything: standard hours ring our Rome dispatch desk; after hours, calls route straight to our on-call 24/7 emergency line.
            </p>
          </div>
          <a
            href={SITE_CONFIG.phoneHref}
            className="mt-6 w-full text-center bg-brand-gold text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider text-xs py-3 rounded-lg transition-all block shadow-md"
          >
            Call Dispatch Now
          </a>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <div className="w-12 h-12 rounded-lg bg-brand-gold/10 border border-brand-gold/30 flex items-center justify-center text-brand-gold mb-4">
              <Mail className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-heading font-bold uppercase text-white mb-1">Email Support</h3>
            <p className="text-xs text-[#CBD5E1] mb-4">
              Send photos, project specs, or billing inquiries.
            </p>
            <p className="text-sm font-bold text-white mb-1 break-all">{SITE_CONFIG.email}</p>
            <p className="text-xs text-[#CBD5E1]">Avg response: Under 2 hours</p>
          </div>
          <a
            href={`mailto:${SITE_CONFIG.email}?subject=Nailed%20It%20Client%20Portal%20Inquiry`}
            className="mt-6 w-full text-center bg-[#161616] hover:bg-white/10 border border-white/15 text-white font-heading font-bold uppercase tracking-wider text-xs py-3 rounded-lg transition-all block"
          >
            Email Support
          </a>
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-6 rounded-xl flex flex-col justify-between">
          <div>
            <div className="w-12 h-12 rounded-lg bg-red-950/40 border border-red-800/40 flex items-center justify-center text-red-400 mb-4">
              <Siren className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-heading font-bold uppercase text-white mb-1">Emergency Dispatch</h3>
            <p className="text-xs text-[#CBD5E1] mb-3 leading-relaxed">
              Immediate priority service for urgent leaks, pipe freezes, storm tarping, and door/lock securing. Calling{' '}
              <span className="text-white font-semibold whitespace-nowrap">{SITE_CONFIG.phoneDisplay}</span> after hours routes straight to our 24/7 on-call line.
            </p>
            <p className="text-xs text-red-400 font-bold uppercase tracking-wider mb-1">
              $150 Base After-Hours Dispatch Fee
            </p>
            <p className="text-xs text-[#CBD5E1] leading-snug">
              Advanced members: <strong className="text-white">50% off ($75)</strong> &bull; Premier members: <strong className="text-brand-gold">100% waived ($0)</strong>
            </p>
          </div>
          <a
            href={SITE_CONFIG.phoneHref}
            className="mt-6 w-full text-center bg-red-600 hover:bg-red-500 text-white font-heading font-bold uppercase tracking-wider text-xs py-3 rounded-lg transition-all block shadow-md"
          >
            Emergency 24/7 Call
          </a>
        </div>
      </div>

      <div className="bg-[#0A0A0A] border border-white/10 p-6 md:p-8 rounded-xl flex flex-col md:flex-row items-center gap-6">
        <div className="w-16 h-16 rounded-full border-2 border-brand-gold p-1 flex items-center justify-center text-brand-gold flex-shrink-0">
          <Hammer className="w-7 h-7" />
        </div>
        <div className="flex-1 text-center md:text-left">
          <h4 className="text-white font-heading font-bold uppercase tracking-wider text-base mb-1">
            The Nailed It Standard of Service
          </h4>
          <p className="text-xs text-[#CBD5E1] leading-relaxed">
            Every home repair and maintenance visit is personally overseen by {SITE_CONFIG.ownerName} ({SITE_CONFIG.ownerTitle}) and backed by our {SITE_CONFIG.workmanshipGuarantee}.
          </p>
        </div>
        <a
          href={SITE_CONFIG.phoneHref}
          className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-5 py-3 rounded-lg hover:opacity-90 transition-all shadow-md whitespace-nowrap inline-flex items-center gap-1.5"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Call Field Dispatch</span>
        </a>
      </div>

      {/* IN-PORTAL THREADED MESSAGING */}
      <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white">
              In-Portal Dispatch Thread
            </h3>
            <p className="text-xs text-[#CBD5E1]">
              Send a message directly to our Rome dispatch desk and review past replies.
            </p>
          </div>
        </div>

        <div className="bg-[#111111] border border-white/10 rounded-lg p-4 max-h-72 overflow-y-auto space-y-3">
          {loadingThread ? (
            <p className="text-xs text-[#CBD5E1]">Loading message thread...</p>
          ) : messages.length === 0 ? (
            <p className="text-xs text-[#CBD5E1]">
              No messages yet. Start a thread below to ask about scheduling, estimates, or active work orders.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded-lg text-xs max-w-[85%] ${
                  m.sender === 'visitor'
                    ? 'ml-auto bg-brand-gold/15 border border-brand-gold/30 text-white'
                    : 'mr-auto bg-[#161616] border border-white/10 text-[#e2e8f0]'
                }`}
              >
                <div className="flex justify-between gap-4 text-[10px] text-[#9CA3AF] mb-1 font-mono uppercase">
                  <span>{m.sender === 'visitor' ? 'You' : 'Nailed It Dispatch'}</span>
                  <span>{new Date(m.created_at).toLocaleString()}</span>
                </div>
                <p className="leading-relaxed whitespace-pre-wrap">{m.message}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSendThreadMessage} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Write a message to dispatch..."
            className="flex-1 bg-[#111111] border border-white/15 rounded-lg px-4 py-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
          />
          <button
            type="submit"
            disabled={sending || !replyText.trim()}
            className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-6 py-2.5 rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {sending ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// PROPERTIES TAB (ADD, EDIT & DELETE)
// ----------------------------------------------------------------------------
function PropertiesTab({ properties, propertyTenants = [], userId, session, profile, onRefresh }) {
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [editingProperty, setEditingProperty] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ label: '', address_line1: '', city: 'Rome', state: 'GA', zip: '', area: '', property_type: 'residential', occupancy_status: 'occupied' });
  const [extraForm, setExtraForm] = useState({ tenant_contact: '', gate_code: '', pet_notes: '', year_built_sqft: '', water_shutoff: '', gas_shutoff: '', breaker_panel: '' });
  const [propertyMetaMap, setPropertyMetaMap] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`nips_property_meta_${userId}`) || '{}');
    } catch {
      return {};
    }
  });

  function openAdd() {
    setEditingProperty(null);
    setForm({ label: '', address_line1: '', city: 'Rome', state: 'GA', zip: '', area: '', property_type: 'residential', occupancy_status: 'occupied' });
    setExtraForm({ tenant_contact: '', gate_code: '', pet_notes: '', year_built_sqft: '', water_shutoff: '', gas_shutoff: '', breaker_panel: '' });
    setShowForm(true);
  }

  function openEdit(prop) {
    setEditingProperty(prop);
    const savedExtra = propertyMetaMap[prop.id] || {};
    const activeTenant = propertyTenants.find((t) => t.property_id === prop.id && t.is_active !== false) || null;
    const resolvedOcc = resolvePropertyOccupancy(prop, activeTenant, savedExtra);
    setForm({
      label: prop.label || '',
      address_line1: prop.address_line1 || '',
      city: prop.city || 'Rome',
      state: prop.state || 'GA',
      zip: prop.zip || '',
      area: prop.area || '',
      property_type: prop.property_type || 'residential',
      occupancy_status: prop.occupancy_status || savedExtra.occupancy_status || resolvedOcc.key,
    });
    setExtraForm({
      tenant_contact: savedExtra.tenant_contact || '',
      gate_code: savedExtra.gate_code || '',
      pet_notes: savedExtra.pet_notes || '',
      year_built_sqft: savedExtra.year_built_sqft || '',
      water_shutoff: savedExtra.water_shutoff || '',
      gas_shutoff: savedExtra.gas_shutoff || '',
      breaker_panel: savedExtra.breaker_panel || '',
    });
    setShowForm(true);
  }

  async function saveProperty(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (!profile) {
        const meta = session?.user?.user_metadata || {};
        await supabase.from('customer_profiles').upsert({
          id: userId,
          email: session?.user?.email || '',
          first_name: meta.first_name || '',
          last_name: meta.last_name || '',
          role: 'client'
        }, { onConflict: 'id' });
      }

      const { occupancy_status, ...baseFormPayload } = form;
      const fullPayload = { ...baseFormPayload, occupancy_status: occupancy_status || null };

      let savedId = editingProperty?.id;
      if (editingProperty) {
        let { error } = await supabase
          .from('customer_properties')
          .update(fullPayload)
          .eq('id', editingProperty.id)
          .eq('customer_id', userId);
        if (error && error.message?.toLowerCase().includes('occupancy_status')) {
          const retry = await supabase
            .from('customer_properties')
            .update(baseFormPayload)
            .eq('id', editingProperty.id)
            .eq('customer_id', userId);
          error = retry.error;
        }
        if (error) throw error;
        toast.success('Property updated!');
      } else {
        let { data: insertedProp, error } = await supabase
          .from('customer_properties')
          .insert({ ...fullPayload, customer_id: userId })
          .select('id')
          .single();
        if (error && error.message?.toLowerCase().includes('occupancy_status')) {
          const retry = await supabase
            .from('customer_properties')
            .insert({ ...baseFormPayload, customer_id: userId })
            .select('id')
            .single();
          insertedProp = retry.data;
          error = retry.error;
        }
        if (error) throw error;
        savedId = insertedProp?.id;
        toast.success('Property registered successfully!');
      }

      if (savedId) {
        const nextMeta = {
          ...propertyMetaMap,
          [savedId]: { ...extraForm, occupancy_status: occupancy_status || 'occupied' },
        };
        setPropertyMetaMap(nextMeta);
        localStorage.setItem(`nips_property_meta_${userId}`, JSON.stringify(nextMeta));
      }

      setShowForm(false);
      setEditingProperty(null);
      onRefresh();
    } catch (err) {
      toast.error(err.message || 'Failed to save property.');
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteProperty(id) {
    if (confirm('Remove this property from your account? Associated maintenance history will be detached.')) {
      const { error } = await supabase.from('customer_properties').delete().eq('id', id);
      if (error) {
        toast.error(error.message || 'Failed to remove property.');
      } else {
        toast.success('Property removed.');
        onRefresh();
      }
    }
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider">
            Properties Portfolio
          </h2>
          <p className="text-xs text-[#CBD5E1] mt-1">
            Registered residential and rental addresses managed under your account.
          </p>
        </div>
        <button
          type="button"
          className="border border-brand-gold text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-4 py-2 rounded-lg transition-colors text-xs cursor-pointer inline-flex items-center gap-1.5"
          onClick={() => (showForm ? setShowForm(false) : openAdd())}
        >
          {showForm ? 'Cancel' : <><Plus className="w-3.5 h-3.5" /><span>Add Property</span></>}
        </button>
      </div>

      {showForm && (
        <form className="bg-[#0A0A0A] p-6 md:p-8 rounded-xl border border-white/15 mb-8 space-y-4" onSubmit={saveProperty}>
          <h3 className="text-lg text-white font-heading font-bold uppercase tracking-wider">
            {editingProperty ? 'Edit Property Address' : 'New Property Address'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Label</label>
              <input className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold" placeholder="e.g. Primary Residence, Rental #2" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} required />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Property Type</label>
              <select
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold"
                value={form.property_type}
                onChange={(e) => {
                  const nextType = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    property_type: nextType,
                    occupancy_status:
                      nextType === 'residential' && !editingProperty
                        ? 'occupied'
                        : prev.occupancy_status,
                  }));
                }}
              >
                <option value="residential">Primary Residence</option>
                <option value="rental">Rental / Investment Unit</option>
                <option value="commercial">Light Commercial</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Occupancy Status</label>
              <select
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold"
                value={form.occupancy_status || 'occupied'}
                onChange={(e) => setForm({ ...form, occupancy_status: e.target.value })}
              >
                <option value="occupied">Occupied</option>
                <option value="owner_occupied">Owner-Occupied</option>
                <option value="tenant_occupied">Tenant-Occupied</option>
                <option value="turnover">Turnover / Make-Ready</option>
                <option value="vacant">Vacant</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Street Address</label>
              <input className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold" placeholder="123 Broad St" value={form.address_line1} onChange={(e) => setForm({ ...form, address_line1: e.target.value })} required />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">City</label>
              <input className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold" placeholder="Rome" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">State</label>
                <input className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold" placeholder="GA" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">ZIP</label>
                <input className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white font-number focus:outline-none focus:border-brand-gold" placeholder="30161" value={form.zip} onChange={(e) => setForm({ ...form, zip: e.target.value })} required />
              </div>
            </div>
          </div>
          <div className="pt-2 border-t border-white/10 space-y-3">
            <p className="text-xs font-bold text-brand-gold uppercase tracking-wider">
              Access, Tenant &amp; Utility Shutoff Notes (Optional)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                placeholder="Tenant Contact (Name & Phone)"
                value={extraForm.tenant_contact}
                onChange={(e) => setExtraForm({ ...extraForm, tenant_contact: e.target.value })}
              />
              <input
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                placeholder="Lockbox / Gate Code"
                value={extraForm.gate_code}
                onChange={(e) => setExtraForm({ ...extraForm, gate_code: e.target.value })}
              />
              <input
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                placeholder="Pet Notes (e.g., Dog in backyard)"
                value={extraForm.pet_notes}
                onChange={(e) => setExtraForm({ ...extraForm, pet_notes: e.target.value })}
              />
              <input
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                placeholder="Year Built / Sq Ft (e.g., 1998 • 2,400 sq ft)"
                value={extraForm.year_built_sqft}
                onChange={(e) => setExtraForm({ ...extraForm, year_built_sqft: e.target.value })}
              />
              <input
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                placeholder="Water Shutoff Location"
                value={extraForm.water_shutoff}
                onChange={(e) => setExtraForm({ ...extraForm, water_shutoff: e.target.value })}
              />
              <input
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                placeholder="Gas Shutoff & Breaker Panel Location"
                value={extraForm.breaker_panel}
                onChange={(e) => setExtraForm({ ...extraForm, breaker_panel: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={submitting} className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-6 py-2.5 rounded-lg transition-colors text-xs disabled:opacity-50 cursor-pointer">
              {submitting ? 'Saving...' : editingProperty ? 'Update Property' : 'Save Property'}
            </button>
          </div>
        </form>
      )}

      {properties.length === 0 && !showForm ? (
        <div className="bg-[#0A0A0A] border border-white/10 rounded-xl p-12 text-center">
          <p className="text-[#CBD5E1] text-sm mb-4">No properties added yet. Add one to start tracking equipment specs and maintenance logs.</p>
          <button type="button" className="bg-brand-gold text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-5 py-2.5 rounded-lg transition-colors text-xs cursor-pointer inline-flex items-center gap-1.5" onClick={openAdd}>
            <Plus className="w-4 h-4" />
            <span>Add Property</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {properties.map((p) => {
            const activeTenant = propertyTenants.find((t) => t.property_id === p.id && t.is_active !== false) || null;
            const occupancy = resolvePropertyOccupancy(p, activeTenant, propertyMetaMap[p.id]);
            return (
              <div
                key={p.id}
                role="link"
                tabIndex={0}
                onClick={() => navigate(`/dashboard/properties/${p.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/dashboard/properties/${p.id}`);
                  }
                }}
                className="bg-[#0A0A0A] border border-white/10 rounded-xl p-5 shadow-md hover:border-[#D4AF37]/60 transition-colors flex flex-col justify-between cursor-pointer group"
              >
                <div>
                  <div className="flex justify-between items-start gap-2 mb-3 border-b border-white/10 pb-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base sm:text-lg text-white font-heading font-bold uppercase tracking-wider group-hover:text-[#D4AF37] transition-colors m-0">
                          {p.label}
                        </h4>
                        {p.property_code && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/60 text-[#D4AF37] font-mono text-[11px] font-bold tracking-wider">
                            {p.property_code}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeTenant ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                            Tenant on File{activeTenant.full_name ? `: ${activeTenant.full_name}` : ''}
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                              occupancy.tone === 'emerald'
                                ? 'bg-emerald-950/60 border-emerald-700/50 text-emerald-300'
                                : occupancy.tone === 'amber'
                                  ? 'bg-amber-950/60 border-amber-700/50 text-amber-300'
                                  : 'bg-white/5 border-white/15 text-[#9CA3AF]'
                            }`}
                          >
                            {occupancy.label}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#161616] border border-white/15 text-[#CBD5E1] hover:text-brand-gold hover:border-brand-gold/50 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                        onClick={() => openEdit(p)}
                        title="Edit property"
                        aria-label="Edit property"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-950/25 border border-red-800/40 text-red-400 hover:text-red-300 hover:bg-red-950/45 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                        onClick={() => deleteProperty(p.id)}
                        title="Delete property"
                        aria-label="Delete property"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <p className="text-white font-bold text-sm m-0">{formatPropertyAddress(p)}</p>
                    {isMultiUnitProperty(p) && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-brand-gold/20 text-brand-gold border border-brand-gold/40">
                        Multi-Unit
                      </span>
                    )}
                  </div>
                  <p className="text-[#CBD5E1] text-xs mb-3 font-number">{formatPropertyCityStateZip(p)}</p>
                  {propertyMetaMap[p.id] && Object.values(propertyMetaMap[p.id]).some(Boolean) && (
                    <div className="text-[11px] text-[#CBD5E1] space-y-1 mb-3 bg-[#111111] p-2.5 rounded border border-white/10">
                      {propertyMetaMap[p.id].tenant_contact && <p><strong className="text-white">Tenant:</strong> {propertyMetaMap[p.id].tenant_contact}</p>}
                      {propertyMetaMap[p.id].gate_code && <p><strong className="text-white">Access/Gate:</strong> {propertyMetaMap[p.id].gate_code}</p>}
                      {propertyMetaMap[p.id].pet_notes && <p><strong className="text-white">Pets:</strong> {propertyMetaMap[p.id].pet_notes}</p>}
                      {propertyMetaMap[p.id].year_built_sqft && <p><strong className="text-white">Specs:</strong> {propertyMetaMap[p.id].year_built_sqft}</p>}
                      {propertyMetaMap[p.id].water_shutoff && <p><strong className="text-white">Water Shutoff:</strong> {propertyMetaMap[p.id].water_shutoff}</p>}
                      {propertyMetaMap[p.id].breaker_panel && <p><strong className="text-white">Gas / Breaker:</strong> {propertyMetaMap[p.id].breaker_panel}</p>}
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10 flex-wrap">
                  <div className="flex gap-1.5 flex-wrap">
                    {p.area && <span className="bg-[#161616] text-[#CBD5E1] px-2.5 py-0.5 rounded text-[11px] font-mono">{p.area}</span>}
                    <span className="bg-[#161616] text-brand-gold px-2.5 py-0.5 rounded text-[11px] font-mono uppercase">{p.property_type || 'Residential'}</span>
                  </div>
                  <Link
                    to={`/dashboard/properties/${p.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="text-xs font-heading font-bold uppercase tracking-wider text-[#D4AF37] hover:text-white transition-colors"
                  >
                    View Property Profile &rarr;
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// SETTINGS TAB (PROFILE + CHANGE PASSWORD)
// ----------------------------------------------------------------------------
function SettingsTab({ profile, userEmail, userId, onRefresh }) {
  const [form, setForm] = useState({
    first_name: profile?.first_name || '',
    last_name: profile?.last_name || '',
    phone: formatPhoneNumber(profile?.phone || ''),
  });
  const [saved, setSaved] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [newEmail, setNewEmail] = useState(userEmail || '');
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [authorizedContact, setAuthorizedContact] = useState(() => localStorage.getItem(`nips_authorized_contact_${userId}`) || '');
  const [signingOutAll, setSigningOutAll] = useState(false);
  const emailSectionRef = useRef(null);
  const emailInputRef = useRef(null);
  const [prefs, setPrefs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nips_notify_prefs') || '{"sms":true,"email":true}');
    } catch {
      return { sms: false, email: true };
    }
  });
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  function togglePref(key) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    localStorage.setItem('nips_notify_prefs', JSON.stringify(next));
    toast.success('Notification preference updated.');
  }

  function saveAuthorizedContact(e) {
    e.preventDefault();
    localStorage.setItem(`nips_authorized_contact_${userId}`, authorizedContact.trim());
    toast.success('Authorized contact saved.');
  }

  async function handleUpdateEmail(e) {
    e.preventDefault();
    const trimmed = newEmail.trim();
    if (!trimmed || trimmed === userEmail) return;
    setUpdatingEmail(true);
    try {
      const { error } = await supabase.auth.updateUser({ email: trimmed });
      if (error) throw error;
      toast.success('Verification email sent to your new address.');
    } catch (err) {
      toast.error(err.message || 'Unable to update email.');
    } finally {
      setUpdatingEmail(false);
    }
  }

  async function handleSignOutAll() {
    setSigningOutAll(true);
    try {
      const { error } = await signOutAndClearPortalState({ scope: 'global' });
      if (error) throw error;
      toast.success('Signed out of all active sessions.');
    } catch (err) {
      toast.error(err.message || 'Unable to sign out all sessions.');
      setSigningOutAll(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setForm({
        first_name: profile?.first_name || '',
        last_name: profile?.last_name || '',
        phone: formatPhoneNumber(profile?.phone || ''),
      });
    });
    return () => { active = false; };
  }, [profile]);

  async function saveProfile(e) {
    e.preventDefault();
    const { error } = await supabase.from('customer_profiles').upsert({
      id: userId,
      email: profile?.email || userEmail || '',
      first_name: form.first_name,
      last_name: form.last_name,
      phone: form.phone,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' });
    if (error) {
      toast.error(error.message || 'Failed to update profile.');
    } else {
      toast.success('Account settings saved!');
      setSaved(true);
      onRefresh();
      setTimeout(() => setSaved(false), 3000);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    if (!currentPassword) {
      toast.error('Please enter your current password.');
      return;
    }
    const pwError = validateStrongPassword(newPassword);
    if (pwError) {
      toast.error(pwError);
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setUpdatingPassword(true);
    try {
      const emailToVerify = profile?.email || userEmail;
      if (emailToVerify) {
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: emailToVerify,
          password: currentPassword,
        });
        if (verifyErr) {
          throw new Error('Current password is incorrect.');
        }
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success('Password updated successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error(err.message || 'Unable to update password.');
    } finally {
      setUpdatingPassword(false);
    }
  }

  const primarySettingsBtnClass =
    'min-h-[44px] bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider px-5 py-2.5 rounded-lg transition-opacity text-xs shadow-md cursor-pointer disabled:opacity-50';

  function jumpToEmailChange() {
    emailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      emailInputRef.current?.focus({ preventScroll: true });
    }, 250);
  }

  return (
    <div className="space-y-8">
      <h2 className="text-2xl text-white font-heading font-bold uppercase tracking-wider border-b border-white/10 pb-4">
        Account Settings &amp; Security
      </h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-[#0A0A0A] p-6 md:p-8 rounded-xl border border-white/10 space-y-6">
          <form className="space-y-5" onSubmit={saveProfile}>
            <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-brand-gold">Contact Profile</h3>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Account Email</label>
              <input
                className="w-full bg-[#161616] border border-white/10 rounded-lg p-2.5 text-sm text-[#9CA3AF] cursor-not-allowed"
                value={profile?.email || userEmail || ''}
                disabled
              />
              <p className="text-[11px] text-[#9CA3AF] mt-1.5 m-0">
                To change your login email, use the{' '}
                <button
                  type="button"
                  onClick={jumpToEmailChange}
                  className="text-brand-gold hover:underline font-semibold cursor-pointer"
                >
                  Account Email &amp; Sessions
                </button>{' '}
                section below.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">First Name</label>
                <input className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Last Name</label>
                <input className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white focus:outline-none focus:border-brand-gold" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Phone Number</label>
              <input
                className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white font-number placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
                type="tel"
                inputMode="tel"
                placeholder="(706) 000-0000"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: formatPhoneNumber(e.target.value) })}
              />
            </div>
            <button type="submit" className={primarySettingsBtnClass}>
              {saved ? 'Saved!' : 'Save Changes'}
            </button>
          </form>

          <form onSubmit={saveAuthorizedContact} className="pt-5 border-t border-white/10 space-y-3">
            <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider">
              Authorized Contact / Co-Owner (Optional)
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={authorizedContact}
                onChange={(e) => setAuthorizedContact(e.target.value)}
                placeholder="Spouse, Property Manager, or Co-Owner name & phone"
                className="flex-1 min-h-[44px] bg-[#111111] border border-white/15 rounded-lg px-3 py-2 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
              />
              <button
                type="submit"
                className={`w-full sm:w-auto shrink-0 ${primarySettingsBtnClass}`}
              >
                Save Contact
              </button>
            </div>
            <p className="text-[11px] text-[#9CA3AF] m-0 leading-snug">
              By adding a contact here, you confirm they are authorized to grant property access and approve maintenance work on your behalf.
            </p>
          </form>
        </div>

        <form className="bg-[#0A0A0A] p-6 md:p-8 rounded-xl border border-white/10 space-y-5" onSubmit={handleChangePassword}>
          <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-brand-gold flex items-center gap-2">
            <Lock className="w-4 h-4" />
            <span>Change Password</span>
          </h3>
          <div>
            <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Current Password</label>
            <input
              type="password"
              required
              placeholder="Enter current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">New Password</label>
            <input
              type="password"
              minLength={10}
              required
              placeholder="Enter a new password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
            />
            <p className="mt-1.5 text-[11px] text-[#9CA3AF] leading-snug m-0">
              {PASSWORD_POLICY_HINT}
            </p>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider mb-1">Confirm New Password</label>
            <input
              type="password"
              minLength={10}
              required
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full bg-[#111111] border border-white/15 rounded-lg p-2.5 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-brand-gold"
            />
          </div>
          <button
            type="submit"
            disabled={updatingPassword}
            className={primarySettingsBtnClass}
          >
            {updatingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>

      {/* NOTIFICATION PREFERENCES, EMAIL CHANGE & SESSIONS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-[#0A0A0A] p-6 md:p-8 rounded-xl border border-white/10 space-y-5">
          <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-brand-gold">
            Notification Preferences
          </h3>
          <div className="space-y-3 text-sm">
            <div className="p-3 rounded-lg bg-[#111111] border border-white/10 space-y-1.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-white">SMS Dispatch &amp; Arrival Alerts</span>
                <input
                  type="checkbox"
                  checked={!!prefs.sms}
                  onChange={() => togglePref('sms')}
                  className="accent-brand-gold w-4 h-4"
                />
              </label>
              <p className="text-[11px] text-[#9CA3AF] m-0">
                Message &amp; data rates may apply. Reply STOP to opt out.
              </p>
            </div>
            <label className="flex items-center justify-between p-3 rounded-lg bg-[#111111] border border-white/10 cursor-pointer">
              <span className="text-white">Email Estimates, Invoices &amp; Vault Receipts</span>
              <input
                type="checkbox"
                checked={!!prefs.email}
                onChange={() => togglePref('email')}
                className="accent-brand-gold w-4 h-4"
              />
            </label>
          </div>
        </div>

        <div ref={emailSectionRef} id="account-email-section" className="bg-[#0A0A0A] p-6 md:p-8 rounded-xl border border-white/10 space-y-6">
          <form onSubmit={handleUpdateEmail} className="space-y-3">
            <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-brand-gold">
              Account Email &amp; Sessions
            </h3>
            <label className="block text-xs font-bold text-[#CBD5E1] uppercase tracking-wider">
              Change Login Email
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                ref={emailInputRef}
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
                className="flex-1 min-h-[44px] bg-[#111111] border border-white/15 rounded-lg px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-brand-gold"
              />
              <button
                type="submit"
                disabled={updatingEmail || !newEmail.trim() || newEmail.trim() === userEmail}
                className={`w-full sm:w-auto shrink-0 ${primarySettingsBtnClass}`}
              >
                {updatingEmail ? 'Sending...' : 'Update Email'}
              </button>
            </div>
          </form>

          <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-white uppercase tracking-wider">Active Sessions</p>
              <p className="text-xs text-[#CBD5E1]">Sign out from all browsers and devices.</p>
            </div>
            <button
              type="button"
              onClick={handleSignOutAll}
              disabled={signingOutAll}
              className="border border-red-500/50 text-red-400 hover:bg-red-950/40 font-heading font-bold uppercase tracking-wider px-4 py-2 rounded-lg text-xs cursor-pointer disabled:opacity-50"
            >
              {signingOutAll ? 'Signing Out...' : 'Sign Out Everywhere'}
            </button>
          </div>

          <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#CBD5E1] uppercase tracking-wider">Account &amp; Data Deletion</p>
              <p className="text-[11px] text-[#9CA3AF]">Request permanent removal of your portal account and personal data.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="text-xs font-bold text-red-400 hover:text-red-300 underline cursor-pointer text-left sm:text-right"
            >
              Request Account &amp; Data Deletion
            </button>
          </div>
        </div>
      </div>

      {showDeleteModal && (
        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowDeleteModal(false)}>
          <div className="bg-[#111111] border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-heading font-bold uppercase tracking-wider text-white">
              Request Account &amp; Data Deletion
            </h3>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">
              To protect your property records and prevent accidental loss of active subscriptions or Vault history, account deletions are verified by our support team. Click below to open a pre-filled deletion request to{' '}
              <span className="text-brand-gold font-semibold">{SITE_CONFIG.email}</span>.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <a
                href={`mailto:${SITE_CONFIG.email}?subject=${encodeURIComponent(`Account & Data Deletion Request (${profile?.account_number || userEmail || 'Client Portal'})`)}&body=${encodeURIComponent(`Please permanently delete my Client Portal account and personal data.\n\nName: ${[profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || 'N/A'}\nEmail: ${profile?.email || userEmail || 'N/A'}\nAccount #: ${profile?.account_number || 'N/A'}\n`)}`}
                onClick={() => setShowDeleteModal(false)}
                className="min-h-[44px] flex-1 bg-red-600 hover:bg-red-500 text-white font-heading font-bold uppercase tracking-wider text-xs px-4 py-2.5 rounded-lg inline-flex items-center justify-center no-underline"
              >
                Email Deletion Request
              </a>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="min-h-[44px] px-4 py-2.5 rounded-lg border border-white/15 text-[#CBD5E1] hover:text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;
