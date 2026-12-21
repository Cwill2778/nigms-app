import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Clock, CalendarDays, Check, CheckCircle2, PhoneCall, Wrench } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { toast } from 'sonner';
import { SITE_CONFIG } from '../../config/site';
import { formatPropertyOption } from '../../utils/propertyLabel';
import {
  formatMonthlyAmount,
  getCurrentCalendarSeason,
  resolveCanonicalPortalCustomer,
} from '../../utils/clientPortalSync';

const BASE_EMERGENCY_DISPATCH_FEE = 150;

const TIERS_DATA = [
  {
    id: 'core',
    name: 'Core Tier',
    price: 49,
    description: 'Bi-annual preventative safety audit and verified property log for baseline peace of mind.',
    hours: 0,
    response: '48 Hours',
    inspections: '2x / year (Bi-Annual)',
    repairDiscount: '5%',
    dispatchFee: `$${BASE_EMERGENCY_DISPATCH_FEE} standard after-hours fee`,
    features: [
      '2 Comprehensive Safety & Baseline Audits per year',
      'Smoke & CO detector + exterior moisture inspection',
      'Verified digital property log in The Vault',
      '5% off quoted out-of-scope repairs'
    ]
  },
  {
    id: 'advanced',
    name: 'Advanced Tier',
    price: 129,
    popular: true,
    description: 'Quarterly seasonal care with 5 included annual maintenance labor hours and priority dispatch.',
    hours: 5,
    response: '24 Hours Priority',
    inspections: '4x / year (Quarterly)',
    repairDiscount: '12%',
    dispatchFee: `50% off ($75 vs. $${BASE_EMERGENCY_DISPATCH_FEE} base)`,
    features: [
      '4 Seasonal Turnover visits per year',
      '5 hours of included annual routine labor',
      'Seasonal gutter clearing & water heater flush',
      'Priority 24-hour service response',
      '12% off quoted repairs & improvements'
    ]
  },
  {
    id: 'premier',
    name: 'Premier Tier',
    price: 199,
    description: 'Monthly white-glove preventative care, 8 included annual labor hours, and 25% off extra repairs.',
    hours: 8,
    response: '4 Hours Emergency',
    inspections: '12x / year (Monthly)',
    repairDiscount: '25%',
    dispatchFee: `100% waived ($0 vs. $${BASE_EMERGENCY_DISPATCH_FEE} base)`,
    features: [
      'Monthly on-site preventative tune-ups',
      '8 hours of included annual labor',
      'Appliance efficiency & dryer vent clearing',
      `100% waived $${BASE_EMERGENCY_DISPATCH_FEE} emergency dispatch fee`,
      '25% off additional quoted repairs'
    ]
  }
];

const LABOR_BLOCKS = [
  {
    id: 'labor_5',
    name: '5-Hour Punch-List Block',
    hours: 5,
    price: 350,
    standardPrice: 400,
    rateComparison: '$70/hr vs. $80/hr standard · Save $50',
    desc: 'Ideal for seasonal tune-ups and small repair punch lists.',
  },
  {
    id: 'labor_10',
    name: '10-Hour Property Block',
    hours: 10,
    price: 700,
    standardPrice: 800,
    rateComparison: '$70/hr vs. $80/hr standard · Save $100',
    desc: 'Best for multi-room repairs or rental turnovers.',
  },
  {
    id: 'labor_20',
    name: '20-Hour Portfolio Block',
    hours: 20,
    price: 1400,
    standardPrice: 1600,
    rateComparison: '$70/hr vs. $80/hr standard · Save $200',
    desc: 'Built for landlords and investors across multiple properties.',
  },
];

const SEASONAL_CHECKLIST = {
  spring: {
    title: 'Spring Turnover Checklist',
    description: 'Post-winter thaw diagnostics, AC preparation, and moisture intrusion defenses.',
    items: [
      { id: 'sp1', label: 'AC Condenser Inspection & Coil Wash', details: 'Check refrigerant lines, clean outdoor fins, verify thermostat cycling.' },
      { id: 'sp2', label: 'Gutter & Downspout Debris Clearing', details: 'Flush downspouts, verify minimum 6ft diversion away from foundation.' },
      { id: 'sp3', label: 'Exterior Hose Bibs & Spigots Pressure Test', details: 'Check for interior pipe freeze fissures from winter frost.' },
      { id: 'sp4', label: 'Roof Shingle & Flashing Inspection', details: 'Visual audit for wind lift, moss, or cracked valley flashing.' },
      { id: 'sp5', label: 'Window & Door Weatherstrip Seal Audit', details: 'Inspect perimeter caulking to maintain cooling efficiency.' }
    ]
  },
  summer: {
    title: 'Summer Shield Checklist',
    description: 'Heat resistance, attic ventilation, exterior woodwork preservation, and plumbing stability.',
    items: [
      { id: 'su1', label: 'Attic Ventilation & Insulation Check', details: 'Ensure soffit baffles are unobstructed and temperature exhaust functions.' },
      { id: 'su2', label: 'Deck & Porch Wood Rot & Seal Assessment', details: 'Inspect joists, ledger boards, and test stain water-beading.' },
      { id: 'su3', label: 'Ceiling Fan Direction Optimization', details: 'Verify counter-clockwise rotation for downdraft airflow.' },
      { id: 'su4', label: 'Irrigation & Drainage Grading Check', details: 'Ensure summer storms divert cleanly away from crawlspace and basement.' },
      { id: 'su5', label: 'Smoke & CO Detector Battery Refresh', details: 'Depress test buttons, vacuum sensor dust, verify expiration stamps.' }
    ]
  },
  fall: {
    title: 'Fall Weatherization Checklist',
    description: 'Heating readiness, freeze prevention, draft sealing, and chimney/flue safety.',
    items: [
      { id: 'fa1', label: 'Furnace & Heating System Multi-Point Tune-Up', details: 'Igniter check, burner inspection, blower wheel cleaning, filter swap.' },
      { id: 'fa2', label: 'Exterior Hose Spigot Winterization', details: 'Shut off interior isolation valves and drain residual pipe water.' },
      { id: 'fa3', label: 'Water Heater Sediment Flush', details: 'Drain tank sediment to restore heating element efficiency and tank life.' },
      { id: 'fa4', label: 'Chimney Flue & Fireplace Damper Inspection', details: 'Inspect damper seal, creosote levels, and exterior spark arrestor.' },
      { id: 'fa5', label: 'Crawlspace Vent Closure & Pipe Insulation', details: 'Ensure foundation vents are closed and exposed supply lines wrapped.' }
    ]
  },
  winter: {
    title: 'Winter Freeze Defense Checklist',
    description: 'Extreme freeze monitoring, emergency shutoff tagging, and indoor air health.',
    items: [
      { id: 'wi1', label: 'Main Water Shutoff Valve Verification', details: 'Exercise shutoff valve to ensure smooth closure during pipe emergency.' },
      { id: 'wi2', label: 'Attic Frost & Moisture Condensation Audit', details: 'Check underside of roof sheathing for warm-air bypass condensation.' },
      { id: 'wi3', label: 'Door Sweep & Threshold Draft Mitigation', details: 'Adjust exterior door sills to eliminate heat loss and insect entry.' },
      { id: 'wi4', label: 'Dryer Exhaust Vent Deep Clean', details: 'Clear lint buildup through exterior exhaust hood to prevent fire hazards.' },
      { id: 'wi5', label: 'Emergency Backup Heat & Generator Readiness', details: 'Test emergency breakers and verify portable power accessibility.' }
    ]
  }
};

export function SubscriptionManager({
  subscriptions = [],
  properties = [],
  laborBlocks = [],
  userId,
  userEmail = '',
  crmCustomer: initialCrmCustomer = null,
  globalPropertyId = 'all',
}) {
  const [activeSeason, setActiveSeason] = useState(() => getCurrentCalendarSeason());
  const [completedItems, setCompletedItems] = useState({});
  const [checkingOutId, setCheckingOutId] = useState(null);
  const [laborLedger, setLaborLedger] = useState([]);
  const [loadingLedger, setLoadingLedger] = useState(true);
  const [mountNow] = useState(() => Date.now());

  // Unified property filter synced with the top Dashboard property selector
  const activeChecklistProperty =
    (globalPropertyId && globalPropertyId !== 'all'
      ? properties.find((p) => p.id === globalPropertyId)
      : properties[0]) || null;
  const selectedPropertyId = activeChecklistProperty?.id || '';

  useEffect(() => {
    let active = true;
    async function loadLaborLedger() {
      if (!userId) {
        if (active) setLoadingLedger(false);
        return;
      }
      try {
        let lookupEmail = (userEmail || '').trim();
        if (!lookupEmail && !initialCrmCustomer?.id) {
          const { data: { session: s } } = await supabase.auth.getSession();
          lookupEmail = (s?.user?.email || '').trim();
        }
        const canonicalCustomer = initialCrmCustomer?.id
          ? initialCrmCustomer
          : await resolveCanonicalPortalCustomer(userId, lookupEmail);
        const ownCrmCustomerId = canonicalCustomer?.id || null;

        let query = supabase
          .from('labor_hour_transactions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(25);

        if (ownCrmCustomerId && ownCrmCustomerId !== userId) {
          query = query.or(`customer_id.eq.${ownCrmCustomerId},customer_id.eq.${userId}`);
        } else if (ownCrmCustomerId) {
          query = query.eq('customer_id', ownCrmCustomerId);
        } else {
          query = query.eq('customer_id', userId);
        }

        const { data } = await query;
        if (active) setLaborLedger(data ?? []);
      } catch (err) {
        console.warn('Error loading labor ledger:', err);
        if (active) setLaborLedger([]);
      } finally {
        if (active) setLoadingLedger(false);
      }
    }
    loadLaborLedger();
    return () => { active = false; };
  }, [userId, userEmail, initialCrmCustomer]);

  useEffect(() => {
    let active = true;
    if (!selectedPropertyId) return () => { active = false; };
    async function loadChecklist() {
      try {
        const { data } = await supabase
          .from('property_seasonal_checklists')
          .select('item_id, completed')
          .eq('property_id', selectedPropertyId)
          .eq('season', activeSeason);
        if (!active) return;
        const map = {};
        (data ?? []).forEach((row) => {
          map[row.item_id] = row.completed;
        });
        setCompletedItems(map);
      } catch (err) {
        console.warn('Error loading seasonal checklist:', err);
        if (active) setCompletedItems({});
      }
    }
    loadChecklist();
    return () => { active = false; };
  }, [selectedPropertyId, activeSeason]);

  async function handleToggleCheck(itemId) {
    if (!selectedPropertyId) {
      toast.info('Add a property under Properties & Assets to track checklists per home.');
      return;
    }
    const nextVal = !completedItems[itemId];
    setCompletedItems((prev) => ({ ...prev, [itemId]: nextVal }));

    const { error } = await supabase
      .from('property_seasonal_checklists')
      .upsert(
        {
          customer_id: userId,
          property_id: selectedPropertyId,
          season: activeSeason,
          item_id: itemId,
          completed: nextVal,
          completed_at: nextVal ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'property_id,season,item_id' }
      );

    if (error) {
      toast.error('Could not save checklist item.');
      setCompletedItems((prev) => ({ ...prev, [itemId]: !nextVal }));
    }
  }

  const activeSub = subscriptions.find((s) => s.status === 'active');
  const currentTierId = activeSub?.tier_id || null;
  const currentTierObj = TIERS_DATA.find((t) => t.id === currentTierId);

  const totalIncludedHours = currentTierObj?.hours || 0;
  const totalBlockHours = laborBlocks.reduce((sum, b) => sum + Math.max(0, Number(b.total_hours) - Number(b.used_hours || 0)), 0);

  // Decouple subscription included hours from separately purchased labor-block usage
  const ledgerBalance = laborLedger.length > 0 ? Number(laborLedger[0].running_balance ?? 0) : null;
  const remainingIncludedRaw =
    totalIncludedHours > 0
      ? ledgerBalance !== null
        ? Math.min(totalIncludedHours, Math.max(0, ledgerBalance - totalBlockHours))
        : totalIncludedHours
      : 0;
  const usedHoursRaw = totalIncludedHours > 0 ? Math.max(0, totalIncludedHours - remainingIncludedRaw) : 0;
  const usedHours = usedHoursRaw.toFixed(1);
  const remainingHours = remainingIncludedRaw.toFixed(1);
  const usagePercentage = totalIncludedHours > 0 ? Math.round((usedHoursRaw / totalIncludedHours) * 100) : 0;

  const daysRemaining = activeSub?.current_period_end
    ? Math.max(0, Math.ceil((new Date(activeSub.current_period_end) - mountNow) / (1000 * 60 * 60 * 24)))
    : null;

  async function handleCheckout(planId) {
    setCheckingOutId(planId);
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout-session', {
        body: {
          planId,
          propertyId: selectedPropertyId || properties[0]?.id || '',
          successUrl: `${window.location.origin}/dashboard?tab=subscription&checkout=success`,
          cancelUrl: `${window.location.origin}/dashboard?tab=subscription`,
        },
      });
      if (error) throw error;
      if (data?.error) {
        toast.info(data.error);
        return;
      }
      if (data?.url) {
        window.location.assign(data.url);
      }
    } catch (err) {
      toast.info(err?.message || 'Stripe Checkout is not configured in this environment yet. Contact (706) 237-8184 to enroll.');
    } finally {
      setCheckingOutId(null);
    }
  }

  return (
    <div className="space-y-10">
      {/* SECTION 1: ACTIVE TIER & LABOR HOURS TRACKER */}
      <div className="bg-gradient-to-br from-[#161616] to-[#0d0d0d] border border-white/10 rounded-2xl p-6 md:p-8 shadow-xl">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 border-b border-white/10 pb-6">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-gold text-[#0A0A0A] font-heading">
                {activeSub ? 'Current Plan' : 'No Active Subscription'}
              </span>
              {activeSub && (
                <span className="text-xs text-green-400 font-mono flex items-center gap-1.5 font-bold">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                  Active Membership
                </span>
              )}
            </div>
            <h2 className="text-3xl text-white font-heading font-bold uppercase tracking-wider">
              {currentTierObj ? currentTierObj.name : 'Pay-As-You-Go Account'}
            </h2>
            <p className="text-[#CBD5E1] text-sm mt-1 max-w-xl">
              {currentTierObj
                ? currentTierObj.description
                : 'Select a monthly maintenance tier or pre-purchase a discounted labor block below.'}
            </p>
          </div>

          <div className="text-left md:text-right">
            <p className="text-xs text-[#CBD5E1] uppercase tracking-wider font-bold">Monthly Rate</p>
            <p className="text-4xl font-number font-bold text-brand-gold">
              {formatMonthlyAmount((currentTierObj ? currentTierObj.price : 0) * 100)}
            </p>
            <p className="text-xs text-[#9CA3AF] mt-1">
              {laborLedger.length > 0 && Number(laborLedger[0].running_balance ?? 0) > 0
                ? `${Number(laborLedger[0].running_balance).toFixed(2)} banked labor hrs available`
                : totalBlockHours > 0
                  ? `${totalBlockHours.toFixed(1)} pre-purchased labor hrs available`
                  : currentTierObj
                    ? 'Month-to-month · Cancel anytime with 30-day notice'
                    : 'No monthly commitment — pay only for services you book'}
            </p>
          </div>
        </div>

        {/* LABOR HOURS USAGE BAR */}
        <div className="mt-6 pt-2">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-3">
            <div>
              <h3 className="text-sm uppercase tracking-wider font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-brand-gold" />
                <span>Included Routine Maintenance Labor</span>
              </h3>
              <p className="text-xs text-[#CBD5E1]">
                {totalIncludedHours > 0
                  ? 'Hours allocated toward preventative tasks, hardware tune-ups, and micro-repairs.'
                  : 'Upgrade to Advanced (5 annual hrs) or Premier (8 annual hrs) to unlock annual included craftsman hours.'}
              </p>
            </div>
            <div className="text-right font-number">
              <span className="text-sm font-bold text-white">
                {totalIncludedHours > 0 ? `${usedHours} of ${totalIncludedHours} hrs used` : '0 hrs included'}
              </span>
              {totalIncludedHours > 0 && (
                <span className="text-xs text-brand-gold block">
                  {remainingHours} hrs remaining this cycle
                </span>
              )}
            </div>
          </div>

          <div className="w-full bg-[#0A0A0A] h-3.5 rounded-full overflow-hidden border border-white/10 p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                usagePercentage > 85 ? 'bg-amber-500' : 'bg-brand-gold'
              }`}
              style={{ width: `${totalIncludedHours > 0 ? Math.min(usagePercentage, 100) : 0}%` }}
            ></div>
          </div>

          <div className="flex justify-between items-center text-[11px] text-[#CBD5E1] mt-2 font-number">
            <span>{daysRemaining !== null ? `Cycle resets in ${daysRemaining} days` : 'No active billing cycle'}</span>
            <span>Annual included hours reset each year</span>
          </div>
        </div>
      </div>

      {/* SECTION 2: SUBSCRIPTION TIERS */}
      <div className="space-y-6">
        <div className="space-y-2">
          <h3 className="text-2xl text-white font-heading font-bold uppercase tracking-wider">
            Membership Tier Comparison
          </h3>
          <p className="text-sm text-[#CBD5E1]">
            Enroll or switch tiers securely via Stripe Checkout. All plans are <strong className="text-white">month-to-month</strong> with <strong className="text-white">30-day notice cancellation</strong> and no long-term lock-in.
          </p>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-xs text-[#CBD5E1] bg-[#0A0A0A] border border-white/10 rounded-xl px-4 py-3">
            <span className="inline-flex items-start gap-2">
              <PhoneCall className="w-3.5 h-3.5 text-brand-gold shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">24/7 Emergency Dispatch (${BASE_EMERGENCY_DISPATCH_FEE} base fee):</strong>{' '}
                Call <a href={SITE_CONFIG.phoneHref} className="text-brand-gold font-semibold no-underline hover:underline whitespace-nowrap">{SITE_CONFIG.phone}</a> anytime &mdash; during business hours calls connect to our Rome dispatch desk, and after hours calls route directly to our on-call 24/7 emergency line. Advanced members save 50% ($75); Premier members pay $0.
              </span>
            </span>
          </div>
          <p className="text-xs text-[#9CA3AF]">
            <strong className="text-[#CBD5E1]">Multi-property coverage:</strong> Each monthly membership covers 1 primary property. Additional properties can be added on a multi-property plan, or use Discounted Labor Blocks across every property on your account.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {TIERS_DATA.map((tier) => {
            const isCurrent = tier.id === currentTierId;
            return (
              <div
                key={tier.id}
                className={`bg-[#111111] rounded-xl p-6 flex flex-col justify-between transition-all relative ${
                  tier.popular
                    ? 'border-2 border-brand-gold shadow-[0_10px_30px_rgba(197,160,89,0.15)]'
                    : 'border border-white/10 hover:border-white/25'
                }`}
              >
                {tier.popular && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-brand-gold text-[#0A0A0A] text-xs font-heading font-bold uppercase px-4 py-1 rounded-full shadow-md">
                    Most Popular
                  </div>
                )}

                <div>
                  <div className="flex justify-between items-start mb-3">
                    <h4 className="text-xl font-heading font-bold uppercase tracking-wider text-white">
                      {tier.name}
                    </h4>
                    <span className="text-2xl font-bold text-brand-gold font-number">
                      ${tier.price}
                      <span className="text-xs text-[#CBD5E1] font-normal">/mo</span>
                    </span>
                  </div>

                  <p className="text-xs text-[#CBD5E1] mb-6 min-h-[36px]">{tier.description}</p>

                  <div className="space-y-3 border-t border-b border-white/10 py-4 mb-6 text-xs text-[#CBD5E1] font-number">
                    <div className="flex justify-between">
                      <span>Included Labor:</span>
                      <strong className="text-white">{tier.hours} hrs / year</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Response Window:</span>
                      <strong className="text-white">{tier.response}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Seasonal Visits:</span>
                      <strong className="text-white">{tier.inspections}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Repair Discount:</span>
                      <strong className="text-brand-gold">{tier.repairDiscount} OFF</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Emergency Dispatch:</span>
                      <strong className="text-white">{tier.dispatchFee}</strong>
                    </div>
                  </div>

                  <ul className="space-y-2 mb-6">
                    {tier.features.map((feat, i) => (
                      <li key={i} className="text-xs text-[#e2e8f0] flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent || checkingOutId === tier.id}
                  onClick={() => handleCheckout(tier.id)}
                  className={`w-full py-3 rounded-lg font-heading font-bold uppercase tracking-wider text-xs transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-white/10 text-white/60 cursor-not-allowed border border-white/10'
                      : tier.popular
                      ? 'bg-brand-gold hover:opacity-90 text-[#0A0A0A] shadow-lg'
                      : 'bg-[#1a1a1a] hover:bg-white/10 text-white border border-white/15 hover:border-brand-gold'
                  }`}
                >
                  {isCurrent ? 'Current Membership' : checkingOutId === tier.id ? 'Connecting to Stripe...' : `Select ${tier.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 2B: DISCOUNTED LABOR BLOCKS */}
      <div className="space-y-6">
        <div>
          <h3 className="text-2xl text-white font-heading font-bold uppercase tracking-wider flex items-center gap-2">
            <Wrench className="w-5 h-5 text-brand-gold" />
            <span>Discounted Labor Blocks</span>
          </h3>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Pre-purchase discounted labor hours valid for 12 months across any property in your account.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {LABOR_BLOCKS.map((block) => (
            <div key={block.id} className="bg-[#0A0A0A] border border-white/10 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <h4 className="text-lg font-heading font-bold uppercase tracking-wider text-white mb-1">{block.name}</h4>
                <div className="mb-3 pb-3 border-b border-white/10 font-number">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-2xl font-bold text-brand-gold">${block.price.toLocaleString()}</span>
                    <span className="text-xs text-[#94A3B8] line-through">${block.standardPrice.toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-emerald-300 font-semibold mt-1">{block.rateComparison}</p>
                </div>
                <p className="text-xs text-[#CBD5E1] mb-5">{block.desc}</p>
              </div>
              <button
                type="button"
                disabled={checkingOutId === block.id}
                onClick={() => handleCheckout(block.id)}
                className="w-full border border-brand-gold text-brand-gold hover:bg-brand-gold hover:text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs py-2.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {checkingOutId === block.id ? 'Connecting...' : `Purchase ${block.hours}-Hr Block`}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 3: 4-SEASON PREVENTATIVE MAINTENANCE CHECKLIST (SUPABASE-BACKED) */}
      <div className="bg-[#111111] border border-white/10 rounded-2xl p-6 md:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-2xl text-white font-heading font-bold uppercase tracking-wider flex items-center gap-2">
              <CalendarDays className="w-6 h-6 text-brand-gold" />
              <span>4-Season Preventative Care Checklist</span>
            </h3>
            <p className="text-xs text-[#CBD5E1] mt-1">
              {activeChecklistProperty
                ? `Tracking for ${formatPropertyOption(activeChecklistProperty)}${properties.length > 1 ? ' · Use the top property filter to switch properties.' : ''}`
                : 'Synced per property to your account across devices.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex bg-[#0A0A0A] p-1 rounded-lg border border-white/10">
              {['spring', 'summer', 'fall', 'winter'].map((season) => (
                <button
                  key={season}
                  type="button"
                  onClick={() => setActiveSeason(season)}
                  className={`px-3 py-1.5 rounded-md text-xs font-heading font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    activeSeason === season
                      ? 'bg-brand-gold text-[#0A0A0A]'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {season}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-4">
            <h4 className="text-lg font-bold text-white">{SEASONAL_CHECKLIST[activeSeason].title}</h4>
            <p className="text-xs text-[#CBD5E1]">{SEASONAL_CHECKLIST[activeSeason].description}</p>
          </div>

          <div className="space-y-3">
            {SEASONAL_CHECKLIST[activeSeason].items.map((item) => {
              const isChecked = Boolean(completedItems[item.id]);
              return (
                <div
                  key={item.id}
                  onClick={() => handleToggleCheck(item.id)}
                  className={`p-4 rounded-xl border transition-all cursor-pointer flex items-start gap-4 select-none ${
                    isChecked
                      ? 'bg-green-950/20 border-green-800/40'
                      : 'bg-[#0A0A0A] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="mt-0.5">
                    <div
                      className={`w-5 h-5 rounded flex items-center justify-center border transition-all ${
                        isChecked
                          ? 'bg-green-500 border-green-400 text-black'
                          : 'border-white/30 bg-[#161616]'
                      }`}
                    >
                      {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>

                  <div className="flex-1">
                    <div className="flex justify-between items-baseline gap-2">
                      <h5
                        className={`text-sm font-bold transition-colors ${
                          isChecked ? 'line-through text-white/50' : 'text-white'
                        }`}
                      >
                        {item.label}
                      </h5>
                      <span className="text-[11px] font-mono text-[#CBD5E1]">
                        {isChecked ? 'Completed & Verified' : 'Pending Turnover'}
                      </span>
                    </div>
                    <p className="text-xs text-[#CBD5E1] mt-1">{item.details}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 pt-4 border-t border-white/10 flex flex-col sm:flex-row justify-between items-center gap-4">
            <span className="text-xs text-[#CBD5E1]">
              Need immediate assistance with one of these items?
            </span>
            <Link
              to="/name-your-price"
              className="bg-brand-gold/10 hover:bg-brand-gold hover:text-[#0A0A0A] text-brand-gold border border-brand-gold/30 text-xs font-heading font-bold uppercase tracking-wider px-4 py-2 rounded-lg transition-all"
            >
              Try Budget Estimator
            </Link>
          </div>
        </div>
      </div>

      {/* SECTION 4: SKILLED LABOR HOURS LEDGER */}
      <div className="bg-[#111111] border border-white/10 rounded-2xl p-6 md:p-8 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-xl text-white font-heading font-bold uppercase tracking-wider flex items-center gap-2">
              <Clock className="w-5 h-5 text-brand-gold" />
              <span>Skilled Labor Hours Ledger</span>
            </h3>
            <p className="text-xs text-[#CBD5E1] mt-1">
              Complete log of your credited and used skilled labor hours.
            </p>
          </div>
          {laborLedger.length > 0 && (
            <span className="text-xs font-number font-bold text-brand-gold bg-brand-gold/10 border border-brand-gold/30 px-3 py-1 rounded-full">
              Current Balance: {Number(laborLedger[0].running_balance ?? 0).toFixed(2)} hrs
            </span>
          )}
        </div>

        {loadingLedger ? (
          <p className="text-xs text-[#CBD5E1] py-4">Loading labor ledger...</p>
        ) : laborLedger.length === 0 ? (
          <p className="text-xs text-[#CBD5E1] py-4">
            No labor hour transactions recorded yet. Credits from memberships, labor blocks, or admin adjustments will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0A0A0A] text-[#CBD5E1] uppercase tracking-wider border-b border-white/10">
                <tr>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Hours</th>
                  <th className="py-2.5 px-4 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {laborLedger.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-number text-[#CBD5E1] whitespace-nowrap">
                      {new Date(entry.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 uppercase font-bold text-white whitespace-nowrap">
                      {entry.transaction_type?.replace(/_/g, ' ') || 'Adjustment'}
                    </td>
                    <td className="py-3 px-4 text-[#e2e8f0]">
                      {entry.description || 'Skilled labor transaction'}
                    </td>
                    <td className={`py-3 px-4 text-right font-number font-bold whitespace-nowrap ${
                      Number(entry.hours_delta) >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}>
                      {Number(entry.hours_delta) >= 0 ? '+' : ''}{Number(entry.hours_delta).toFixed(2)} hrs
                    </td>
                    <td className="py-3 px-4 text-right font-number font-bold text-white whitespace-nowrap">
                      {Number(entry.running_balance ?? 0).toFixed(2)} hrs
                    </td>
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
