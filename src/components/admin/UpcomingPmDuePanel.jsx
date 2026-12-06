import { useState, useEffect, useCallback } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { getEasternDateISO } from '../../utils/date';
import { normalizeTier } from '../../utils/tier';

const TIER_INTERVAL_MONTHS = {
  core: 6,
  essential: 6,
  advanced: 3,
  premier: 1,
  proactive: 1,
};

function getSeasonalChecklist() {
  const m = new Date().getMonth(); // 0-11
  if (m >= 2 && m <= 4) {
    return [
      { id: 'pm1', text: 'AC Condenser Inspection & Coil Wash', done: false },
      { id: 'pm2', text: 'Gutter & Downspout Debris Clearing', done: false },
      { id: 'pm3', text: 'Exterior Hose Bibs Pressure Test', done: false },
    ];
  }
  if (m >= 5 && m <= 7) {
    return [
      { id: 'pm1', text: 'Attic Ventilation & Insulation Check', done: false },
      { id: 'pm2', text: 'Deck & Porch Wood Rot Assessment', done: false },
      { id: 'pm3', text: 'Smoke & CO Detector Battery Refresh', done: false },
    ];
  }
  if (m >= 8 && m <= 10) {
    return [
      { id: 'pm1', text: 'Furnace & Heating Multi-Point Tune-Up', done: false },
      { id: 'pm2', text: 'Exterior Hose Spigot Winterization', done: false },
      { id: 'pm3', text: 'Water Heater Sediment Flush', done: false },
    ];
  }
  return [
    { id: 'pm1', text: 'Main Water Shutoff Valve Verification', done: false },
    { id: 'pm2', text: 'Dryer Exhaust Vent Deep Clean', done: false },
    { id: 'pm3', text: 'Door Sweep & Draft Mitigation Check', done: false },
  ];
}

export function UpcomingPmDuePanel({ onScheduled }) {
  const [dueItems, setDueItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [schedulingId, setSchedulingId] = useState(null);

  const loadDueItems = useCallback(async () => {
    setLoading(true);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + 14);
    const cutoffIso = getEasternDateISO(cutoff);

    const [{ data: subCusts }, { data: propsData }, { data: assetsData }, { data: schedData }] = await Promise.all([
      supabase.from('customers').select('id, first_name, last_name, subscription_tier, subscription_start, created_at').neq('subscription_tier', 'none'),
      supabase.from('properties').select('id, owner_id, address_line_1, zone'),
      supabase.from('assets').select('id, property_id, name, category, maintenance_interval_months, next_service_due, properties(owner_id, address_line_1, zone, customers:owner_id(id, first_name, last_name))'),
      supabase.from('maintenance_schedules').select('*').eq('status', 'active'),
    ]);

    const items = [];
    const propByOwner = {};
    (propsData || []).forEach((p) => {
      if (!propByOwner[p.owner_id]) propByOwner[p.owner_id] = p;
    });
    const schedByCustomer = {};
    (schedData || []).forEach((s) => {
      if (s.customer_id) schedByCustomer[s.customer_id] = s;
    });

    (subCusts || []).forEach((c) => {
      const tierKey = normalizeTier(c.subscription_tier);
      const interval = TIER_INTERVAL_MONTHS[tierKey];
      if (!interval) return;
      const existingSched = schedByCustomer[c.id];
      let nextDueStr = existingSched?.next_due_date;
      if (!nextDueStr) {
        const base = new Date(c.subscription_start || c.created_at || Date.now());
        const now = new Date();
        while (base < now) {
          base.setMonth(base.getMonth() + interval);
        }
        nextDueStr = getEasternDateISO(base);
      }
      if (nextDueStr <= cutoffIso) {
        const prop = propByOwner[c.id];
        items.push({
          key: `sub-${c.id}`,
          kind: 'Subscription PM',
          customerId: c.id,
          customerName: `${c.first_name} ${c.last_name}`,
          propertyId: prop?.id || null,
          address: prop?.address_line_1 || 'No property linked',
          zone: prop?.zone || '',
          assetId: null,
          title: `${tierKey.toUpperCase()} Seasonal PM Visit`,
          dueDate: nextDueStr,
          intervalMonths: interval,
          scheduleId: existingSched?.id || null,
        });
      }
    });

    (assetsData || []).forEach((a) => {
      if (!a.next_service_due || a.next_service_due > cutoffIso) return;
      const cust = a.properties?.customers;
      items.push({
        key: `asset-${a.id}`,
        kind: 'Asset PM',
        customerId: cust?.id || a.properties?.owner_id || null,
        customerName: cust ? `${cust.first_name} ${cust.last_name}` : 'Client',
        propertyId: a.property_id,
        address: a.properties?.address_line_1 || 'Property',
        zone: a.properties?.zone || '',
        assetId: a.id,
        title: `PM Service: ${a.name} (${a.category})`,
        dueDate: a.next_service_due,
        intervalMonths: a.maintenance_interval_months || 6,
        scheduleId: null,
      });
    });

    items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    setDueItems(items);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadDueItems();
    });
    return () => { active = false; };
  }, [loadDueItems]);

  async function handleScheduleWorkOrder(item) {
    if (!item.customerId) {
      toast.error('Cannot schedule: no customer linked.');
      return;
    }
    setSchedulingId(item.key);
    try {
      const checklist = getSeasonalChecklist();
      const { error } = await supabase.from('work_orders').insert({
        customer_id: item.customerId,
        property_id: item.propertyId || null,
        asset_id: item.assetId || null,
        title: item.title,
        description: `Automated Preventative Maintenance (${item.kind}) due ${item.dueDate}.`,
        priority: 'routine',
        source: 'preventative_schedule',
        status: 'scheduled',
        scheduled_date: item.dueDate,
        checklist,
      });
      if (error) throw error;

      // Advance next due date
      const next = new Date(`${item.dueDate}T12:00:00`);
      next.setMonth(next.getMonth() + item.intervalMonths);
      const nextIso = getEasternDateISO(next);

      if (item.assetId) {
        await supabase.from('assets').update({ next_service_due: nextIso }).eq('id', item.assetId);
      } else if (item.scheduleId) {
        await supabase.from('maintenance_schedules').update({ last_completed_date: item.dueDate, next_due_date: nextIso }).eq('id', item.scheduleId);
      } else {
        await supabase.from('maintenance_schedules').insert({
          customer_id: item.customerId,
          property_id: item.propertyId,
          plan_tier: item.title,
          interval_months: item.intervalMonths,
          last_completed_date: item.dueDate,
          next_due_date: nextIso,
          seasonal_checklist: checklist,
        });
      }

      toast.success(`Scheduled PM Work Order for ${item.customerName}`);
      loadDueItems();
      onScheduled?.();
    } catch (err) {
      toast.error(err.message || 'Could not schedule PM work order.');
    } finally {
      setSchedulingId(null);
    }
  }

  return (
    <div style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '8px', padding: '16px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
        <h3 style={{ margin: 0, fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--admin-accent)' }}>
          <CalendarClock size={16} />
          <span>UPCOMING PM DUE (Next 14 Days · {dueItems.length})</span>
        </h3>
      </div>

      {loading ? (
        <p style={{ fontSize: '0.8rem', color: 'var(--admin-text-sub)', margin: 0 }}>Checking PM schedules...</p>
      ) : dueItems.length === 0 ? (
        <p style={{ fontSize: '0.8rem', color: 'var(--admin-text-sub)', margin: 0 }}>No preventative maintenance visits due within 14 days.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '10px' }}>
          {dueItems.map((item) => (
            <div key={item.key} style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--admin-accent)', fontWeight: 700, marginBottom: '4px' }}>
                  <span>{item.kind}</span>
                  <span>Due: {item.dueDate}</span>
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--admin-text)' }}>{item.title}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--admin-text-sub)', marginTop: '2px' }}>
                  {item.customerName} · {item.address} {item.zone ? `(${item.zone})` : ''}
                </div>
              </div>
              <button
                type="button"
                className="btn-sm"
                disabled={schedulingId === item.key}
                onClick={() => handleScheduleWorkOrder(item)}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px', width: '100%' }}
              >
                <Plus size={12} />
                <span>{schedulingId === item.key ? 'Scheduling...' : 'Schedule Work Order'}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
