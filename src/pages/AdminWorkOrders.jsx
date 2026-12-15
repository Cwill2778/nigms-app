import { useState, useEffect } from 'react';
import { Calendar, List, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { SERVICE_ZONES } from '../config/serviceZones';
import { DispatchCalendar } from '../components/admin/DispatchCalendar';
import { WorkOrderFieldSheet } from '../components/admin/WorkOrderFieldSheet';
import { UpcomingPmDuePanel } from '../components/admin/UpcomingPmDuePanel';
import { formatPropertyAddress } from '../utils/propertyLabel';
import { maskCompletedAccessNotes } from '../utils/accessMasking';

const STATUS_COLORS = { pending: '#ff8a00', scheduled: '#2196f3', in_progress: '#9c27b0', completed: '#4caf50', cancelled: '#999', on_hold: '#ff9800' };
const PRIORITY_COLORS = { routine: '#4caf50', important: '#2196f3', urgent: '#ff9800', emergency: '#f44336' };
const STATUSES = ['pending', 'scheduled', 'in_progress', 'completed', 'cancelled', 'on_hold'];
const PRIORITIES = ['routine', 'important', 'urgent', 'emergency'];

export function WorkOrdersPanel({ currentAdmin = null }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState([]);
  const [properties, setProperties] = useState([]);
  const [technicians, setTechnicians] = useState(['Charles']);
  const [view, setView] = useState('list');
  const [layoutMode, setLayoutMode] = useState('list'); // list | schedule
  const [selected, setSelected] = useState(null);
  const [detailTitle, setDetailTitle] = useState('');
  const [detailDescription, setDetailDescription] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');
  const [filterZone, setFilterZone] = useState('all');
  const [form, setForm] = useState({
    customer_id: '', property_id: '', asset_id: '', title: '', description: '',
    priority: 'routine', source: 'admin_created', assigned_technician: 'Charles',
    materials_needed: '', estimated_hours: '', estimated_cost: '',
    scheduled_date: '', scheduled_time: '',
  });

  useEffect(() => {
    fetchOrders();
    fetchCustomers();
    fetchTechnicians();
  }, []);

  async function fetchOrders() {
    setLoading(true);
    const { data } = await supabase
      .from('work_orders')
      .select('*, customers(first_name, last_name), properties(*)')
      .order('created_at', { ascending: false });
    setOrders(data || []);
    setLoading(false);
  }

  async function fetchCustomers() {
    const { data } = await supabase.from('customers').select('id, first_name, last_name').order('last_name');
    setCustomers(data || []);
  }

  async function fetchTechnicians() {
    const { data } = await supabase.from('admin_profiles').select('first_name, last_name').order('first_name');
    if (data && data.length > 0) {
      const names = data.map((t) => `${t.first_name}${t.last_name ? ' ' + t.last_name : ''}`);
      if (!names.some((n) => n.toLowerCase().includes('charles'))) {
        names.unshift('Charles');
      }
      setTechnicians(names);
    }
  }

  async function fetchProperties(customerId) {
    const { data } = await supabase.from('properties').select('*').eq('owner_id', customerId);
    setProperties(data || []);
  }

  async function handleAdd(e) {
    e.preventDefault();
    await supabase.from('work_orders').insert({
      ...form,
      estimated_hours: form.estimated_hours ? parseFloat(form.estimated_hours) : null,
      estimated_cost: form.estimated_cost ? Math.round(parseFloat(form.estimated_cost) * 100) : null,
      scheduled_date: form.scheduled_date || null,
      scheduled_time: form.scheduled_time || null,
      asset_id: form.asset_id || null,
    });
    fetchOrders();
    setView('list');
    setForm({
      customer_id: '', property_id: '', asset_id: '', title: '', description: '',
      priority: 'routine', source: 'admin_created', assigned_technician: technicians[0] || 'Charles',
      materials_needed: '', estimated_hours: '', estimated_cost: '',
      scheduled_date: '', scheduled_time: '',
    });
  }

  async function updateField(id, updates) {
    const nextUpdates = { ...updates };
    if (String(nextUpdates.status || '').toLowerCase() === 'completed') {
      const targetOrder = (selected?.id === id ? selected : orders.find((o) => o.id === id));
      if (targetOrder?.description) {
        nextUpdates.description = maskCompletedAccessNotes(targetOrder.description, 'completed');
      }
      if (targetOrder?.technician_notes) {
        nextUpdates.technician_notes = maskCompletedAccessNotes(targetOrder.technician_notes, 'completed');
      }
    }
    await supabase.from('work_orders').update(nextUpdates).eq('id', id);
    fetchOrders();
    if (selected && selected.id === id) {
      setSelected((prev) => ({ ...prev, ...nextUpdates }));
      if (nextUpdates.description !== undefined) {
        setDetailDescription(nextUpdates.description);
      }
    }
  }

  async function handleDelete(id) {
    if (!confirm('Delete this work order? This cannot be undone.')) return;
    await supabase.from('work_orders').delete().eq('id', id);
    fetchOrders();
    if (selected?.id === id) {
      setSelected(null);
      setView('list');
    }
  }

  function openDetail(wo) {
    setSelected(wo);
    setDetailTitle(wo.title || '');
    setDetailDescription(maskCompletedAccessNotes(wo.description || '', wo.status));
    setView('detail');
  }

  async function saveTitleAndDescription(e) {
    e.preventDefault();
    if (!selected || !detailTitle.trim()) return;
    setSavingDetails(true);
    await updateField(selected.id, {
      title: detailTitle.trim(),
      description: detailDescription.trim(),
    });
    setSavingDetails(false);
  }

  const zones = Array.from(new Set([...SERVICE_ZONES.map((z) => z.name), ...orders.map((o) => o.properties?.zone).filter(Boolean)]));

  const filtered = orders.filter((o) => {
    if (filterStatus !== 'all' && o.status !== filterStatus) return false;
    if (filterPriority !== 'all' && o.priority !== filterPriority) return false;
    if (filterZone !== 'all' && o.properties?.zone !== filterZone) return false;
    return true;
  });

  return (
    <div style={{ position: 'relative', minHeight: '100%' }}>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
          <h2 style={{ margin: 0 }}>Work Orders ({filtered.length})</h2>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              className={layoutMode === 'list' ? 'cta-button' : 'btn-sm'}
              style={{ padding: '7px 12px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              onClick={() => setLayoutMode('list')}
            >
              <List size={14} /> List
            </button>
            <button
              type="button"
              className={layoutMode === 'schedule' ? 'cta-button' : 'btn-sm'}
              style={{ padding: '7px 12px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              onClick={() => setLayoutMode('schedule')}
            >
              <Calendar size={14} /> Schedule
            </button>
            <button className="cta-button" style={{ padding: '8px 16px', fontSize: '0.8rem' }} onClick={() => { setView('add'); setSelected(null); }}>+ New Order</button>
          </div>
        </div>

        <UpcomingPmDuePanel onScheduled={fetchOrders} />

        <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={{ padding: '8px', borderRadius: '4px', border: '1px solid var(--admin-border)', background: 'var(--admin-panel)', color: 'var(--admin-text)' }}>
            <option value="all">All Statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
          </select>
          <select value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)} style={{ padding: '8px', borderRadius: '4px', border: '1px solid var(--admin-border)', background: 'var(--admin-panel)', color: 'var(--admin-text)' }}>
            <option value="all">All Priorities</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={filterZone} onChange={(e) => setFilterZone(e.target.value)} style={{ padding: '8px', borderRadius: '4px', border: '1px solid var(--admin-border)', background: 'var(--admin-panel)', color: 'var(--admin-text)' }}>
            <option value="all">All Zones</option>
            {zones.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </div>

        {loading ? (
          <p className="empty-state">Loading work orders...</p>
        ) : layoutMode === 'schedule' ? (
          <DispatchCalendar
            orders={filtered}
            onSelectOrder={openDetail}
            statusColors={STATUS_COLORS}
            priorityColors={PRIORITY_COLORS}
          />
        ) : filtered.length === 0 ? (
          <p className="empty-state">No work orders found.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {filtered.map((wo) => (
              <div key={wo.id} onClick={() => openDetail(wo)} style={{ background: selected?.id === wo.id ? 'var(--admin-accent-glow)' : 'var(--admin-panel)', padding: '16px', borderRadius: '6px', border: `1px solid ${selected?.id === wo.id ? 'var(--admin-accent)' : 'var(--admin-border)'}`, borderLeft: `4px solid ${PRIORITY_COLORS[wo.priority] || 'var(--admin-border)'}`, cursor: 'pointer' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', gap: '8px' }}>
                  <h4 style={{ margin: 0, fontSize: '1rem', color: 'var(--admin-text)' }}>{wo.title}</h4>
                  <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '3px', background: STATUS_COLORS[wo.status] || '#555', color: '#fff', fontWeight: 'bold', whiteSpace: 'nowrap' }}>{wo.status.toUpperCase().replace('_', ' ')}</span>
                </div>
                <p style={{ margin: '0 0 8px 0', fontSize: '0.8rem', color: 'var(--admin-text-sub)' }}>
                  {wo.properties ? formatPropertyAddress(wo.properties) : 'No Property'} {wo.properties?.zone ? `(${wo.properties.zone})` : ''} | {wo.customers?.first_name} {wo.customers?.last_name}
                </p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ color: 'var(--admin-accent)' }}>
                    {wo.assigned_technician ? `Tech: ${wo.assigned_technician}` : 'Unassigned'}
                    {wo.estimated_hours ? ` · ${wo.estimated_hours} hrs` : ''}
                  </span>
                  <span>{wo.scheduled_date ? `Scheduled: ${wo.scheduled_date}` : new Date(wo.created_at).toLocaleDateString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MODAL POPUP (Bottom Sheet on Mobile) */}
      {view !== 'list' && (
        <div className="fixed inset-0 bg-black/80 z-[1000] flex items-end sm:items-center justify-center sm:p-5">
          <div className="bg-[#111111] border border-white/10 rounded-t-2xl sm:rounded-2xl p-5 sm:p-8 w-full max-w-[900px] max-h-[90dvh] overflow-y-auto shadow-2xl" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>

            {view === 'add' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                  <h2 style={{ margin: 0 }}>Create Work Order</h2>
                  <button className="btn-sm" onClick={() => setView('list')}>Close</button>
                </div>
                <form className="admin-form" onSubmit={handleAdd} style={{ maxWidth: '100%' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                    <div>
                      <label>Customer *</label>
                      <select value={form.customer_id} onChange={(e) => { setForm({ ...form, customer_id: e.target.value, property_id: '', asset_id: '' }); fetchProperties(e.target.value); }} required>
                        <option value="">Select Customer...</option>
                        {customers.map((c) => <option key={c.id} value={c.id}>{c.last_name}, {c.first_name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label>Property *</label>
                      <select value={form.property_id} onChange={(e) => setForm({ ...form, property_id: e.target.value, asset_id: '' })} required disabled={!form.customer_id}>
                        <option value="">Select Property...</option>
                        {properties.map((p) => <option key={p.id} value={p.id}>{formatPropertyAddress(p)} ({p.zone})</option>)}
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginTop: '16px' }}>
                    <div>
                      <label>Task Title *</label>
                      <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required placeholder="e.g. Replace HVAC Filter" />
                    </div>
                    <div>
                      <label>Priority</label>
                      <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                        {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </div>
                    <div>
                      <label>Assigned Tech</label>
                      <select value={form.assigned_technician} onChange={(e) => setForm({ ...form, assigned_technician: e.target.value })}>
                        {technicians.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label>Est. Hours</label>
                      <input type="number" step="0.5" min="0" value={form.estimated_hours} onChange={(e) => setForm({ ...form, estimated_hours: e.target.value })} placeholder="e.g. 1.5" />
                    </div>
                  </div>
                  <div style={{ marginTop: '16px' }}>
                    <label>Description *</label>
                    <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required rows={4} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginTop: '16px' }}>
                    <div>
                      <label>Scheduled Date</label>
                      <input type="date" value={form.scheduled_date} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} />
                    </div>
                    <div>
                      <label>Scheduled Time</label>
                      <input type="time" value={form.scheduled_time} onChange={(e) => setForm({ ...form, scheduled_time: e.target.value })} />
                    </div>
                  </div>
                  <button type="submit" className="cta-button" style={{ marginTop: '24px' }}>Create Work Order</button>
                </form>
              </>
            )}

            {view === 'detail' && selected && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', borderBottom: '1px solid var(--admin-border)', paddingBottom: '16px', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 280px' }}>
                    <input
                      type="text"
                      value={detailTitle}
                      onChange={(e) => setDetailTitle(e.target.value)}
                      onBlur={() => {
                        if (detailTitle.trim() && detailTitle.trim() !== selected.title) {
                          updateField(selected.id, { title: detailTitle.trim() });
                        }
                      }}
                      aria-label="Work order title"
                      style={{ width: '100%', fontSize: '1.25rem', fontWeight: 700, padding: '6px 10px', marginBottom: '8px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px' }}
                    />
                    <div style={{ display: 'flex', gap: '12px', fontSize: '0.8rem', flexWrap: 'wrap' }}>
                      <span style={{ color: PRIORITY_COLORS[selected.priority] }}>{selected.priority.toUpperCase()}</span>
                      <span>{selected.properties ? formatPropertyAddress(selected.properties) : 'No Property'}</span>
                      <span>{selected.customers?.first_name} {selected.customers?.last_name}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <select value={selected.status} onChange={(e) => updateField(selected.id, { status: e.target.value })} style={{ padding: '6px 12px', background: STATUS_COLORS[selected.status] || '#555', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 'bold' }}>
                      {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toUpperCase()}</option>)}
                    </select>
                    <button className="btn-sm btn-sm--danger" onClick={() => handleDelete(selected.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <Trash2 size={13} /> Delete
                    </button>
                    <button className="btn-sm" onClick={() => setView('list')}>Close</button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '24px' }}>
                  <div>
                    <h3 style={{ fontSize: '1rem', marginBottom: '12px', borderBottom: '1px solid var(--admin-border)', paddingBottom: '8px' }}>Details</h3>
                    <form onSubmit={saveTitleAndDescription} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <textarea
                        value={detailDescription}
                        onChange={(e) => setDetailDescription(e.target.value)}
                        rows={4}
                        placeholder="Work order description..."
                        style={{ width: '100%', padding: '12px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.9rem', lineHeight: 1.5 }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button type="submit" className="btn-sm" disabled={savingDetails || !detailTitle.trim()}>
                          {savingDetails ? 'Saving...' : 'Save Title & Description'}
                        </button>
                      </div>
                    </form>

                    <h3 style={{ fontSize: '1rem', marginTop: '24px', marginBottom: '12px', borderBottom: '1px solid var(--admin-border)', paddingBottom: '8px' }}>Technician Notes</h3>
                    <textarea
                      defaultValue={selected.technician_notes || ''}
                      onBlur={(e) => updateField(selected.id, { technician_notes: e.target.value })}
                      placeholder="Add private notes or updates here. (Saves automatically on click away)"
                      style={{ width: '100%', height: '100px', padding: '12px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px' }}
                    />
                  </div>
                  <div style={{ background: 'var(--admin-bg)', padding: '16px', borderRadius: '4px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.85rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.9rem', color: 'var(--admin-text-sub)' }}>Assignment &amp; Schedule</h4>
                    <div>
                      <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.75rem', color: 'var(--admin-text-sub)' }}>Assigned Tech</label>
                      <select
                        value={selected.assigned_technician || ''}
                        onChange={(e) => updateField(selected.id, { assigned_technician: e.target.value })}
                        style={{ width: '100%', padding: '7px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px' }}
                      >
                        <option value="">Unassigned</option>
                        {selected.assigned_technician && !technicians.includes(selected.assigned_technician) && (
                          <option value={selected.assigned_technician}>{selected.assigned_technician}</option>
                        )}
                        {technicians.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div>
                        <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.75rem', color: 'var(--admin-text-sub)' }}>Est. Hours</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          defaultValue={selected.estimated_hours ?? ''}
                          onBlur={(e) => updateField(selected.id, { estimated_hours: e.target.value ? parseFloat(e.target.value) : null })}
                          placeholder="e.g. 1.5"
                          style={{ width: '100%', padding: '7px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.75rem', color: 'var(--admin-text-sub)' }}>Actual Hours</label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          defaultValue={selected.actual_hours ?? ''}
                          onBlur={(e) => updateField(selected.id, { actual_hours: e.target.value ? parseFloat(e.target.value) : null })}
                          placeholder="e.g. 2.0"
                          style={{ width: '100%', padding: '7px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px' }}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div>
                        <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.75rem', color: 'var(--admin-text-sub)' }}>Scheduled Date</label>
                        <input
                          type="date"
                          value={selected.scheduled_date || ''}
                          onChange={(e) => updateField(selected.id, { scheduled_date: e.target.value || null })}
                          style={{ width: '100%', padding: '7px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.75rem', color: 'var(--admin-text-sub)' }}>Scheduled Time</label>
                        <input
                          type="time"
                          value={selected.scheduled_time || ''}
                          onChange={(e) => updateField(selected.id, { scheduled_time: e.target.value || null })}
                          style={{ width: '100%', padding: '7px', background: 'var(--admin-panel)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px' }}
                        />
                      </div>
                    </div>
                    <div><strong>Source:</strong> {selected.source?.replace('_', ' ')}</div>
                    <div><strong>Created:</strong> {new Date(selected.created_at).toLocaleString()}</div>
                  </div>
                </div>
                <WorkOrderFieldSheet order={selected} onUpdateField={updateField} currentAdmin={currentAdmin} />
              </>
            )}

          </div>
        </div>
      )}
    </div>
  );
}
