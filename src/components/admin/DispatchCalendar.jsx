import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const TIME_SLOTS = [
  '07:00', '08:00', '09:00', '10:00', '11:00', '12:00',
  '13:00', '14:00', '15:00', '16:00', '17:00', '18:00',
];

function toISODate(d) {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

function startOfWeek(d) {
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  copy.setDate(copy.getDate() + diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function formatSlotHour(slot) {
  const hr = parseInt(slot.split(':')[0], 10);
  if (hr === 12) return '12:00 PM';
  return hr > 12 ? `${hr - 12}:00 PM` : `${hr}:00 AM`;
}

export function DispatchCalendar({
  orders = [],
  onSelectOrder,
  statusColors = {},
  priorityColors = {},
}) {
  const [calMode, setCalMode] = useState('week'); // 'day' | 'week'
  const [anchorDate, setAnchorDate] = useState(() => new Date());

  const anchorIso = toISODate(anchorDate);
  const weekStart = startOfWeek(anchorDate);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  function shiftDate(dir) {
    const next = new Date(anchorDate);
    next.setDate(next.getDate() + (calMode === 'week' ? dir * 7 : dir));
    setAnchorDate(next);
  }

  const unscheduled = orders.filter((wo) => !wo.scheduled_date);

  function renderOrderCard(wo) {
    return (
      <div
        key={wo.id}
        onClick={() => onSelectOrder(wo)}
        style={{
          background: 'var(--admin-bg)',
          border: '1px solid var(--admin-border)',
          borderLeft: `4px solid ${priorityColors[wo.priority] || 'var(--admin-accent)'}`,
          borderRadius: '5px',
          padding: '8px 10px',
          cursor: 'pointer',
          fontSize: '0.76rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
          <strong style={{ color: 'var(--admin-text)', fontSize: '0.8rem' }}>{wo.title}</strong>
          <span style={{ fontSize: '0.62rem', padding: '1px 5px', borderRadius: '3px', background: statusColors[wo.status] || '#555', color: '#fff', fontWeight: 700, whiteSpace: 'nowrap' }}>
            {wo.status?.replace('_', ' ').toUpperCase()}
          </span>
        </div>
        <div style={{ color: 'var(--admin-text-sub)', fontSize: '0.72rem' }}>
          {wo.scheduled_time ? `${wo.scheduled_time.slice(0, 5)} · ` : ''}
          {wo.assigned_technician || 'Unassigned'}
          {wo.properties?.zone ? ` · ${wo.properties.zone}` : ''}
        </div>
        <div style={{ color: 'var(--admin-text-sub)', fontSize: '0.7rem', marginTop: '2px' }}>
          {wo.customers ? `${wo.customers.first_name} ${wo.customers.last_name}` : ''}
          {wo.properties?.address_line_1 ? ` — ${wo.properties.address_line_1}` : ''}
        </div>
      </div>
    );
  }

  const dayOrders = orders
    .filter((wo) => wo.scheduled_date === anchorIso)
    .sort((a, b) => (a.scheduled_time || '99:99').localeCompare(b.scheduled_time || '99:99'));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Calendar Toolbar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button type="button" className="btn-sm" onClick={() => shiftDate(-1)} aria-label="Previous">
            <ChevronLeft size={14} />
          </button>
          <button type="button" className="btn-sm" onClick={() => setAnchorDate(new Date())}>
            Today
          </button>
          <button type="button" className="btn-sm" onClick={() => shiftDate(1)} aria-label="Next">
            <ChevronRight size={14} />
          </button>
          <strong style={{ marginLeft: '6px', fontSize: '0.92rem' }}>
            {calMode === 'week'
              ? `${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
              : anchorDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}
          </strong>
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            className={calMode === 'day' ? 'cta-button' : 'btn-sm'}
            style={{ padding: '5px 12px', fontSize: '0.75rem' }}
            onClick={() => setCalMode('day')}
          >
            Day
          </button>
          <button
            type="button"
            className={calMode === 'week' ? 'cta-button' : 'btn-sm'}
            style={{ padding: '5px 12px', fontSize: '0.75rem' }}
            onClick={() => setCalMode('week')}
          >
            Week
          </button>
        </div>
      </div>

      {/* Week Grid */}
      {calMode === 'week' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
          {weekDays.map((day) => {
            const iso = toISODate(day);
            const isToday = iso === toISODate(new Date());
            const items = orders
              .filter((wo) => wo.scheduled_date === iso)
              .sort((a, b) => (a.scheduled_time || '99:99').localeCompare(b.scheduled_time || '99:99'));
            return (
              <div
                key={iso}
                style={{
                  background: 'var(--admin-panel)',
                  border: `1px solid ${isToday ? 'var(--admin-accent)' : 'var(--admin-border)'}`,
                  borderRadius: '6px',
                  padding: '10px',
                  minHeight: '220px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ borderBottom: '1px solid var(--admin-border)', paddingBottom: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.78rem', color: isToday ? 'var(--admin-accent)' : 'var(--admin-text)' }}>
                    {day.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' })}
                  </span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--admin-text-sub)' }}>{items.length}</span>
                </div>
                {items.length === 0 ? (
                  <p style={{ fontSize: '0.72rem', color: 'var(--admin-text-sub)', margin: 0 }}>No jobs</p>
                ) : (
                  items.map(renderOrderCard)
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Day Time-Slot View */
        <div style={{ border: '1px solid var(--admin-border)', borderRadius: '6px', overflow: 'hidden' }}>
          {TIME_SLOTS.map((slot) => {
            const slotHour = slot.slice(0, 2);
            const slotItems = dayOrders.filter((wo) => (wo.scheduled_time || '').startsWith(slotHour));
            return (
              <div key={slot} style={{ display: 'flex', borderBottom: '1px solid var(--admin-border)', background: 'var(--admin-panel)' }}>
                <div style={{ width: '90px', flexShrink: 0, padding: '10px', fontSize: '0.74rem', color: 'var(--admin-text-sub)', borderRight: '1px solid var(--admin-border)', fontWeight: 600 }}>
                  {formatSlotHour(slot)}
                </div>
                <div style={{ flex: 1, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px', minHeight: '42px' }}>
                  {slotItems.map(renderOrderCard)}
                </div>
              </div>
            );
          })}
          {dayOrders.filter((wo) => !wo.scheduled_time).length > 0 && (
            <div style={{ display: 'flex', background: 'var(--admin-panel)' }}>
              <div style={{ width: '90px', flexShrink: 0, padding: '10px', fontSize: '0.74rem', color: 'var(--admin-text-sub)', borderRight: '1px solid var(--admin-border)', fontWeight: 600 }}>
                Anytime
              </div>
              <div style={{ flex: 1, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {dayOrders.filter((wo) => !wo.scheduled_time).map(renderOrderCard)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Unscheduled Queue */}
      {unscheduled.length > 0 && (
        <div style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '14px' }}>
          <h4 style={{ margin: '0 0 10px 0', fontSize: '0.85rem', color: 'var(--admin-text-sub)' }}>
            Unscheduled Queue ({unscheduled.length})
          </h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '8px' }}>
            {unscheduled.map(renderOrderCard)}
          </div>
        </div>
      )}
    </div>
  );
}
