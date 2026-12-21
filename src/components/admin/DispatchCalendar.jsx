import { useState } from 'react';
import { ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';
import { getEasternDateISO } from '../../utils/date';
import { formatHours } from '../../utils/adminDisplay';

const TIME_SLOTS = [
  '07:00', '08:00', '09:00', '10:00', '11:00', '12:00',
  '13:00', '14:00', '15:00', '16:00', '17:00', '18:00',
];

function startOfWeek(d) {
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  copy.setDate(copy.getDate() + diff);
  copy.setHours(12, 0, 0, 0);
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
  const [anchorDate, setAnchorDate] = useState(() => new Date(`${getEasternDateISO()}T12:00:00`));

  const todayIso = getEasternDateISO();
  const anchorIso = getEasternDateISO(anchorDate);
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
  const overdueCarryover = orders
    .filter((wo) => {
      if (!wo.scheduled_date) return false;
      const schedIso = String(wo.scheduled_date).slice(0, 10);
      if (schedIso >= todayIso) return false;
      return !['completed', 'cancelled'].includes(wo.status);
    })
    .sort((a, b) => {
      if (a.status === 'in_progress' && b.status !== 'in_progress') return -1;
      if (a.status !== 'in_progress' && b.status === 'in_progress') return 1;
      return String(a.scheduled_date).localeCompare(String(b.scheduled_date));
    });

  function renderOrderCard(wo, { showDate = false } = {}) {
    const isInProgressOverdue =
      wo.status === 'in_progress' && Boolean(wo.scheduled_date) && String(wo.scheduled_date).slice(0, 10) < todayIso;
    return (
      <div
        key={wo.id}
        onClick={() => onSelectOrder(wo)}
        style={{
          background: 'var(--admin-bg)',
          border: `1px solid ${isInProgressOverdue ? 'rgba(239,68,68,0.6)' : 'var(--admin-border)'}`,
          borderLeft: `4px solid ${isInProgressOverdue ? '#dc2626' : priorityColors[wo.priority] || 'var(--admin-accent)'}`,
          borderRadius: '5px',
          padding: '8px 10px',
          cursor: 'pointer',
          fontSize: '0.76rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
          <strong style={{ color: 'var(--admin-text)', fontSize: '0.8rem' }}>{wo.title}</strong>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            {isInProgressOverdue && (
              <span style={{ fontSize: '0.6rem', padding: '1px 5px', borderRadius: '3px', background: '#dc2626', border: '1px solid #f59e0b', color: '#fff', fontWeight: 800, whiteSpace: 'nowrap' }}>
                OVERDUE
              </span>
            )}
            <span style={{ fontSize: '0.62rem', padding: '1px 5px', borderRadius: '3px', background: statusColors[wo.status] || '#555', color: '#fff', fontWeight: 700, whiteSpace: 'nowrap' }}>
              {wo.status?.replace('_', ' ').toUpperCase()}
            </span>
          </div>
        </div>
        <div style={{ color: 'var(--admin-text-sub)', fontSize: '0.72rem' }}>
          {showDate && wo.scheduled_date ? `Due ${wo.scheduled_date} · ` : ''}
          {wo.scheduled_time ? `${wo.scheduled_time.slice(0, 5)} · ` : ''}
          {wo.assigned_technician || 'Unassigned'}
          {wo.estimated_hours ? ` · ${formatHours(wo.estimated_hours)}` : ''}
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

      {/* Overdue / Carryover Tray (past-due active jobs always stay visible) */}
      {overdueCarryover.length > 0 && (
        <div
          style={{
            background: 'rgba(127, 29, 29, 0.22)',
            border: '1px solid rgba(239, 68, 68, 0.5)',
            borderRadius: '6px',
            padding: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <h4 style={{ margin: 0, fontSize: '0.85rem', color: '#fca5a5', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={14} color="#f59e0b" />
              <span>Overdue / Carryover ({overdueCarryover.length})</span>
            </h4>
            <span style={{ fontSize: '0.72rem', color: '#fed7aa' }}>
              Active jobs scheduled before today — click any card to reschedule or update status.
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '8px' }}>
            {overdueCarryover.map((wo) => renderOrderCard(wo, { showDate: true }))}
          </div>
        </div>
      )}

      {/* Week Grid */}
      {calMode === 'week' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
          {weekDays.map((day) => {
            const iso = getEasternDateISO(day);
            const isToday = iso === todayIso;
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
                  items.map((wo) => renderOrderCard(wo))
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
                  {slotItems.map((wo) => renderOrderCard(wo))}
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
                {dayOrders.filter((wo) => !wo.scheduled_time).map((wo) => renderOrderCard(wo))}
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
            {unscheduled.map((wo) => renderOrderCard(wo))}
          </div>
        </div>
      )}
    </div>
  );
}
