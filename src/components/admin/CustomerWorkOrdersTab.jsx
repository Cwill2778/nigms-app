import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { formatPropertyAddress, formatPropertyOption } from '../../utils/propertyLabel';

const STATUS_COLORS = {
  pending: '#ff8a00',
  scheduled: '#2196f3',
  in_progress: '#9c27b0',
  completed: '#4caf50',
  cancelled: '#999',
  on_hold: '#ff9800',
};

export function CustomerWorkOrdersTab({ customer, properties = [] }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    property_id: properties[0]?.id || '',
    title: '',
    description: '',
    priority: 'routine',
    scheduled_date: '',
    estimated_hours: '',
  });

  const customerId = customer?.id;
  const fetchOrders = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('work_orders')
      .select('*, properties(*)')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });
    if (error) {
      toast.error(error.message);
    } else {
      setOrders(data || []);
    }
    setLoading(false);
  }, [customerId]);

  useEffect(() => {
    let active = true;
    if (!customerId) return;
    supabase
      .from('work_orders')
      .select('*, properties(*)')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) toast.error(error.message);
        else setOrders(data || []);
        setLoading(false);
      });
    return () => { active = false; };
  }, [customerId]);

  async function handleCreateOrder(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSubmitting(true);
    const { error } = await supabase.from('work_orders').insert({
      customer_id: customer.id,
      property_id: form.property_id || null,
      title: form.title.trim(),
      description: form.description.trim(),
      priority: form.priority,
      source: 'admin_created',
      status: form.scheduled_date ? 'scheduled' : 'pending',
      scheduled_date: form.scheduled_date || null,
      estimated_hours: form.estimated_hours ? parseFloat(form.estimated_hours) : null,
    });
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Work order created.');
      setShowAdd(false);
      setForm({ property_id: properties[0]?.id || '', title: '', description: '', priority: 'routine', scheduled_date: '', estimated_hours: '' });
      fetchOrders();
    }
    setSubmitting(false);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <Wrench size={16} /> Work Orders ({orders.length})
        </h3>
        <button type="button" className="btn-sm" onClick={() => setShowAdd(!showAdd)} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <Plus size={13} /> {showAdd ? 'Cancel' : '+ New Work Order'}
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleCreateOrder} className="admin-form" style={{ background: 'var(--bg-primary)', padding: '16px', borderRadius: '6px', border: '1px solid var(--border)', maxWidth: '100%' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <div>
              <label>Task Title *</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required placeholder="e.g., Replace kitchen faucet" />
            </div>
            <div>
              <label>Property</label>
              <select value={form.property_id} onChange={(e) => setForm({ ...form, property_id: e.target.value })}>
                <option value="">No specific property</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{formatPropertyOption(p, true)}</option>
                ))}
              </select>
            </div>
            <div>
              <label>Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="routine">Routine</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
                <option value="emergency">Emergency</option>
              </select>
            </div>
            <div>
              <label>Scheduled Date</label>
              <input type="date" value={form.scheduled_date} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} />
            </div>
            <div>
              <label>Est. Hours</label>
              <input type="number" step="0.5" min="0" value={form.estimated_hours} onChange={(e) => setForm({ ...form, estimated_hours: e.target.value })} placeholder="1.5" />
            </div>
          </div>
          <div style={{ marginTop: '10px' }}>
            <label>Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Scope of work..." />
          </div>
          <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="cta-button" disabled={submitting} style={{ padding: '8px 16px', fontSize: '0.8rem' }}>
              {submitting ? 'Creating...' : 'Create Work Order'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="empty-state">Loading work orders...</p>
      ) : orders.length === 0 ? (
        <p className="empty-state">No work orders recorded for this client yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Created</th>
                <th>Task</th>
                <th>Property</th>
                <th>Tech</th>
                <th>Est / Actual Hrs</th>
                <th>Scheduled</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((wo) => (
                <tr key={wo.id}>
                  <td>{new Date(wo.created_at).toLocaleDateString()}</td>
                  <td style={{ fontWeight: 600 }}>{wo.title}</td>
                  <td>
                    {wo.properties?.property_code && (
                      <div style={{ marginBottom: '2px' }}>
                        <Link
                          to={`/admin/properties/${encodeURIComponent(wo.properties.id || wo.property_id)}`}
                          className="font-mono text-[11px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/35 hover:bg-[#D4AF37]/25 no-underline"
                        >
                          {wo.properties.property_code}
                        </Link>
                      </div>
                    )}
                    <span>{formatPropertyAddress(wo.properties) || '—'}</span>
                  </td>
                  <td>{wo.assigned_technician || 'Unassigned'}</td>
                  <td>{wo.estimated_hours ?? '—'} / {wo.actual_hours ?? '—'}</td>
                  <td>{wo.scheduled_date || 'Unscheduled'}</td>
                  <td>
                    <span className="customer-badge" style={{ background: STATUS_COLORS[wo.status] || '#555' }}>
                      {wo.status?.replace('_', ' ').toUpperCase()}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
