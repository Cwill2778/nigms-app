import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Plus, Search, FileCheck2, ExternalLink, Trash2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { CertifiedRecordBuilder } from './CertifiedRecordBuilder';
import { resolvePortalProfileId } from '../../utils/portalSync';
import { formatPropertyAddress, formatPropertyOption } from '../../utils/propertyLabel';
import { getEasternDateISO, formatDateSafe, parseDateSafe } from '../../utils/date';
import { formatDisplayEmail } from '../../utils/adminDisplay';
import { STANDARD_HOURLY_RATE } from '../../utils/pricing';

export function PropertyRecordsPanel() {
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [properties, setProperties] = useState([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState('');

  const [mode, setMode] = useState('logs'); // 'logs' | 'builder'
  const [activeTab, setActiveTab] = useState('logs');
  const [records, setRecords] = useState([]);
  const [recentFeed, setRecentFeed] = useState([]);
  const [feedSearch, setFeedSearch] = useState('');
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [equipment, setEquipment] = useState([]);
  const [invoiceTotalMap, setInvoiceTotalMap] = useState({});
  const [timesheetById, setTimesheetById] = useState({});
  const [deleteConfirm, setDeleteConfirm] = useState(null); // { type: 'record' | 'equipment', item }
  const [deleting, setDeleting] = useState(false);

  const [showLogForm, setShowLogForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [viewingRecord, setViewingRecord] = useState(null);
  const [logForm, setLogForm] = useState({
    service_type: 'Routine Maintenance',
    service_date: getEasternDateISO(),
    description: '',
    cost: '',
    performed_by: 'Nailed It Property Solutions',
  });

  function formatPerformedBy(name) {
    if (!name) return 'Nailed It Property Solutions';
    return name.replace(/Nailed It Property Services/gi, 'Nailed It Property Solutions');
  }

  const [showEqForm, setShowEqForm] = useState(false);
  const [eqForm, setEqForm] = useState({
    equipment_type: 'HVAC',
    brand: '',
    model_number: '',
    serial_number: '',
    install_date: '',
    warranty_expiration: '',
    notes: '',
  });

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      fetchCustomers();
      fetchRecentFeed();
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (selectedCustomerId) {
      Promise.resolve().then(() => {
        if (!active) return;
        fetchProperties(selectedCustomerId);
        setSelectedPropertyId('');
        setRecords([]);
        setEquipment([]);
      });
    }
    return () => { active = false; };
  }, [selectedCustomerId]);

  useEffect(() => {
    let active = true;
    if (selectedPropertyId) {
      Promise.resolve().then(() => {
        if (!active) return;
        fetchRecords(selectedPropertyId);
        fetchEquipment(selectedPropertyId);
      });
    }
    return () => { active = false; };
  }, [selectedPropertyId]);

  async function fetchCustomers() {
    const { data } = await supabase
      .from('customers')
      .select('id, auth_user_id, first_name, last_name, email, account_number')
      .order('last_name');
    setCustomers(data || []);
  }

  async function fetchCostLookups(rows) {
    const invIds = Array.from(new Set((rows || []).map((r) => r.source_invoice_id).filter(Boolean)));
    const tsIds = Array.from(
      new Set(
        (rows || [])
          .map((r) => (r.source_timesheet_key ? String(r.source_timesheet_key).split(':')[0] : null))
          .filter(Boolean)
      )
    );
    const [invRes, tsRes] = await Promise.allSettled([
      invIds.length > 0
        ? supabase.from('invoices').select('id, invoice_number, total_due').in('id', invIds)
        : Promise.resolve({ data: [] }),
      tsIds.length > 0
        ? supabase.from('legacy_timesheets').select('id, hourly_rate, entries').in('id', tsIds)
        : Promise.resolve({ data: [] }),
    ]);
    if (invRes.status === 'fulfilled' && !invRes.value.error && invRes.value.data?.length) {
      setInvoiceTotalMap((prev) => {
        const next = { ...prev };
        for (const inv of invRes.value.data) {
          next[inv.id] = {
            totalCents: Math.round((Number(inv.total_due) || 0) * 100),
            invoiceNumber: inv.invoice_number,
          };
        }
        return next;
      });
    }
    if (tsRes.status === 'fulfilled' && !tsRes.value.error && tsRes.value.data?.length) {
      setTimesheetById((prev) => {
        const next = { ...prev };
        for (const ts of tsRes.value.data) {
          next[ts.id] = ts;
        }
        return next;
      });
    }
  }

  function resolveRecordCost(r) {
    if (!r) return null;
    if (r.cost !== null && r.cost !== undefined && Number(r.cost) > 0) {
      return { cents: Number(r.cost), note: null };
    }
    if (r.source_invoice_id && invoiceTotalMap[r.source_invoice_id]?.totalCents > 0) {
      const linked = invoiceTotalMap[r.source_invoice_id];
      return { cents: linked.totalCents, note: linked.invoiceNumber ? `Inv ${linked.invoiceNumber}` : 'Invoice' };
    }
    if (r.source_timesheet_key) {
      const [tsId, idxStr] = String(r.source_timesheet_key).split(':');
      const ts = timesheetById[tsId];
      const idx = parseInt(idxStr, 10);
      const entry = Array.isArray(ts?.entries) ? ts.entries[idx] : null;
      const hrs = Number(entry?.hrs);
      const rate = Number(ts?.hourly_rate);
      if (Number.isFinite(hrs) && hrs > 0 && Number.isFinite(rate) && rate > 0) {
        return { cents: Math.round(hrs * rate * 100), note: `${hrs}h × $${rate}/hr` };
      }
    }
    // Fallback: parse logged hours from description "(2.50 hrs)" if available
    const hrsMatch = String(r.description || '').match(/\((\d+(?:\.\d+)?)\s*hrs?\)/i);
    if (hrsMatch) {
      const parsedHrs = Number(hrsMatch[1]);
      if (Number.isFinite(parsedHrs) && parsedHrs > 0) {
        return { cents: Math.round(parsedHrs * STANDARD_HOURLY_RATE * 100), note: `${parsedHrs}h est.` };
      }
    }
    return null;
  }

  async function fetchRecentFeed() {
    setLoadingFeed(true);
    const { data } = await supabase
      .from('property_records')
      .select('*, customer_properties(*)')
      .order('service_date', { ascending: false })
      .limit(30);
    const rows = data || [];
    setRecentFeed(rows);
    setLoadingFeed(false);
    fetchCostLookups(rows);
  }

  async function fetchProperties(customerId) {
    const cust = customers.find((c) => c.id === customerId);
    let portalId = customerId;
    if (cust?.email) {
      const { data: prof } = await supabase
        .from('customer_profiles')
        .select('id')
        .ilike('email', cust.email)
        .maybeSingle();
      if (prof?.id) portalId = prof.id;
    }
    const [{ data: portalProps }, { data: crmProps }] = await Promise.all([
      supabase.from('customer_properties').select('*').eq('customer_id', portalId),
      supabase.from('properties').select('*').eq('owner_id', customerId),
    ]);
    const combined = [...(portalProps || [])];
    for (const cp of crmProps || []) {
      const addr = cp.address_line_1 || '';
      const unit = (cp.unit_label || '').trim().toLowerCase();
      if (
        !combined.some(
          (p) =>
            (p.address_line1 || '').toLowerCase() === addr.toLowerCase() &&
            (p.unit_label || '').trim().toLowerCase() === unit
        )
      ) {
        combined.push({
          ...cp,
          address_line1: addr,
        });
      }
    }
    setProperties(combined);
  }

  async function fetchRecords(propertyId) {
    const { data } = await supabase.from('property_records').select('*').eq('property_id', propertyId).order('service_date', { ascending: false });
    const rows = data || [];
    setRecords(rows);
    fetchCostLookups(rows);
  }

  async function fetchEquipment(propertyId) {
    const { data } = await supabase.from('property_equipment').select('*').eq('property_id', propertyId).order('equipment_type');
    setEquipment(data || []);
  }

  async function ensurePortalPropertyId(rawPropId) {
    if (!rawPropId) return null;
    const { data: existingPortal } = await supabase
      .from('customer_properties')
      .select('id')
      .eq('id', rawPropId)
      .maybeSingle();
    if (existingPortal?.id) return existingPortal.id;

    const cust = customers.find((c) => c.id === selectedCustomerId);
    const portalId = await resolvePortalProfileId(cust);
    if (!portalId) {
      alert('This client does not have a linked portal account (customer_profiles) yet. Vault records require a registered client account.');
      return null;
    }

    const { data: crmProp } = await supabase
      .from('properties')
      .select('*')
      .eq('id', rawPropId)
      .maybeSingle();
    if (!crmProp) {
      alert('Could not resolve property for Vault record.');
      return null;
    }

    const crmUnit = (crmProp.unit_label || '').trim().toLowerCase();
    const { data: addrMatches } = await supabase
      .from('customer_properties')
      .select('*')
      .eq('customer_id', portalId)
      .ilike('address_line1', (crmProp.address_line_1 || '').trim());
    const addrMatch = (addrMatches || []).find(
      (cp) => (cp.unit_label || '').trim().toLowerCase() === crmUnit
    );
    if (addrMatch?.id) return addrMatch.id;

    const unitLabel = (crmProp.unit_label || '').trim();
    const buildingName = (crmProp.building_name || '').trim();
    const { data: createdPortalProp, error: createErr } = await supabase
      .from('customer_properties')
      .insert({
        customer_id: portalId,
        label: buildingName && unitLabel
          ? `${buildingName} • ${unitLabel}`
          : unitLabel
            ? `${crmProp.zone ? `${crmProp.zone} ` : ''}${unitLabel}`
            : crmProp.zone
              ? `${crmProp.zone} Property`
              : 'Primary',
        address_line1: crmProp.address_line_1,
        address_line2: crmProp.address_line_2 || null,
        city: crmProp.city || 'Rome',
        state: crmProp.state || 'GA',
        zip: crmProp.zip_code || '30161',
        area: crmProp.zone || null,
        notes: crmProp.notes || null,
        property_type: crmProp.property_type === 'multi_unit' ? 'multi_unit' : 'single_family',
        unit_label: unitLabel || null,
        building_name: buildingName || null,
      })
      .select('id')
      .single();

    if (createErr || !createdPortalProp?.id) {
      alert('Error linking portal property: ' + (createErr?.message || 'Unknown error'));
      return null;
    }
    return createdPortalProp.id;
  }

  async function handleAddLog(e) {
    e.preventDefault();
    const targetPropId = editingRecord ? editingRecord.property_id : await ensurePortalPropertyId(selectedPropertyId);
    if (!editingRecord && !targetPropId) return;

    const costInCents = logForm.cost ? Math.round(parseFloat(logForm.cost) * 100) : null;
    const payload = {
      service_type: logForm.service_type,
      service_date: logForm.service_date,
      description: logForm.description,
      cost: costInCents,
      performed_by: formatPerformedBy(logForm.performed_by),
      verified: true,
    };

    const { error } = editingRecord
      ? await supabase.from('property_records').update(payload).eq('id', editingRecord.id)
      : await supabase.from('property_records').insert({ ...payload, property_id: targetPropId });

    if (error) {
      alert('Error saving record: ' + error.message);
    } else {
      setShowLogForm(false);
      setEditingRecord(null);
      setLogForm({
        service_type: 'Routine Maintenance',
        service_date: getEasternDateISO(),
        description: '',
        cost: '',
        performed_by: 'Nailed It Property Solutions',
      });
      if (targetPropId && targetPropId !== selectedPropertyId) {
        setSelectedPropertyId(targetPropId);
        await fetchProperties(selectedCustomerId);
      }
      if (targetPropId) fetchRecords(targetPropId);
      fetchRecentFeed();
    }
  }

  function startEditRecord(r) {
    setEditingRecord(r);
    setLogForm({
      service_type: r.service_type || 'Routine Maintenance',
      service_date: (r.service_date || '').split('T')[0] || getEasternDateISO(),
      description: r.description || '',
      cost: r.cost ? (r.cost / 100).toFixed(2) : '',
      performed_by: formatPerformedBy(r.performed_by),
    });
    setMode('logs');
    setActiveTab('logs');
    setShowLogForm(true);
    if (r.property_id && r.property_id !== selectedPropertyId) {
      setSelectedPropertyId(r.property_id);
    }
  }

  async function handleAddEq(e) {
    e.preventDefault();
    const targetPropId = await ensurePortalPropertyId(selectedPropertyId);
    if (!targetPropId) return;
    const { error } = await supabase.from('property_equipment').insert({
      property_id: targetPropId,
      ...eqForm,
      install_date: eqForm.install_date || null,
      warranty_expiration: eqForm.warranty_expiration || null,
    });
    if (error) {
      alert('Error saving equipment: ' + error.message);
    } else {
      setShowEqForm(false);
      setEqForm({ ...eqForm, brand: '', model_number: '', serial_number: '', notes: '' });
      if (targetPropId !== selectedPropertyId) {
        setSelectedPropertyId(targetPropId);
        await fetchProperties(selectedCustomerId);
      }
      fetchEquipment(targetPropId);
    }
  }

  async function confirmDeleteItem() {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      if (deleteConfirm.type === 'record') {
        const { error } = await supabase.from('property_records').delete().eq('id', deleteConfirm.item.id);
        if (error) throw error;
        toast.success('Service record deleted.');
        if (selectedPropertyId) fetchRecords(selectedPropertyId);
        fetchRecentFeed();
      } else {
        const { error } = await supabase.from('property_equipment').delete().eq('id', deleteConfirm.item.id);
        if (error) throw error;
        toast.success('Equipment deleted.');
        if (selectedPropertyId) fetchEquipment(selectedPropertyId);
      }
      setDeleteConfirm(null);
    } catch (err) {
      toast.error(err?.message || 'Could not delete item.');
    } finally {
      setDeleting(false);
    }
  }

  const filteredFeed = recentFeed.filter((item) => {
    if (!feedSearch.trim()) return true;
    const q = feedSearch.toLowerCase();
    return (
      (item.description || '').toLowerCase().includes(q) ||
      (item.service_type || '').toLowerCase().includes(q) ||
      (item.performed_by || '').toLowerCase().includes(q) ||
      (item.customer_properties?.address_line1 || '').toLowerCase().includes(q) ||
      (item.customer_properties?.property_code || '').toLowerCase().includes(q)
    );
  });

  return (
    <>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <h2 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
          <ShieldCheck size={22} color="var(--admin-accent)" />
          <span>Property Records (Verified Upkeep)</span>
        </h2>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className={mode === 'logs' ? 'cta-button' : 'btn-sm'}
            style={{ padding: '8px 14px', fontSize: '0.8rem' }}
            onClick={() => setMode('logs')}
          >
            Service Logs
          </button>
          <button
            type="button"
            className={mode === 'builder' ? 'cta-button' : 'btn-sm'}
            style={{ padding: '8px 14px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            onClick={() => setMode('builder')}
          >
            <FileCheck2 size={14} />
            <span>Build Official Record</span>
          </button>
          {selectedPropertyId && (
            <>
              <Link
                to={`/admin/properties/${encodeURIComponent(selectedPropertyId)}`}
                className="btn-sm no-underline"
                style={{ padding: '8px 14px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px', borderColor: 'rgba(212,175,55,0.45)', color: '#D4AF37', fontWeight: 700 }}
              >
                <ExternalLink size={13} />
                <span>Property Profile</span>
              </Link>
              <button
                className="btn-sm"
                style={{ padding: '8px 14px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                onClick={() => { setMode('logs'); setActiveTab('logs'); setShowLogForm(true); }}
              >
                <Plus size={14} />
                <span>Log Service</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="no-print" style={{ display: 'flex', gap: '16px', marginBottom: '24px', background: 'var(--bg-primary)', padding: '16px', borderRadius: '4px', border: '1px solid var(--border)', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '220px' }}>
          <label>Select Customer</label>
          <select value={selectedCustomerId} onChange={(e) => setSelectedCustomerId(e.target.value)} style={{ width: '100%', padding: '8px', background: 'var(--admin-bg)', color: 'var(--text)', border: '1px solid var(--border)' }}>
            <option value="">-- All Customers (Recent Feed) --</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name} ({formatDisplayEmail(c.email)})</option>)}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: '220px' }}>
          <label>Select Property</label>
          <select value={selectedPropertyId} onChange={(e) => setSelectedPropertyId(e.target.value)} disabled={!selectedCustomerId} style={{ width: '100%', padding: '8px', background: 'var(--admin-bg)', color: 'var(--text)', border: '1px solid var(--border)' }}>
            <option value="">{mode === 'builder' ? '-- All Properties on Account --' : '-- Choose Property --'}</option>
            {properties.map((p) => <option key={p.id} value={p.id}>{formatPropertyOption(p, true)}</option>)}
          </select>
        </div>
      </div>

      {mode === 'builder' ? (
        <CertifiedRecordBuilder
          selectedCustomerId={selectedCustomerId}
          selectedPropertyId={selectedPropertyId}
          onRecordSaved={() => {
            if (selectedPropertyId) fetchRecords(selectedPropertyId);
            fetchRecentFeed();
          }}
        />
      ) : (
        <>
      {!selectedPropertyId && (
        <div style={{ border: '1px solid var(--border)', borderRadius: '4px', padding: '20px', background: 'var(--bg-primary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
            <h3 style={{ margin: 0 }}>Recent Verified Service Feed</h3>
            <div style={{ position: 'relative', minWidth: '240px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--admin-text-sub)' }} />
              <input
                type="text"
                value={feedSearch}
                onChange={(e) => setFeedSearch(e.target.value)}
                placeholder="Search logs, Property ID, address, tech..."
                style={{ width: '100%', padding: '7px 10px 7px 30px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }}
              />
            </div>
          </div>

          {loadingFeed ? (
            <p className="empty-state">Loading recent Vault records...</p>
          ) : filteredFeed.length === 0 ? (
            <p className="empty-state">No service logs found. Select a customer and property above to add a record.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="admin-table">
                <thead><tr><th>Date</th><th>Property</th><th>Type</th><th>Description</th><th>Performed By</th><th>Cost</th><th>Actions</th></tr></thead>
                <tbody>
                  {filteredFeed.map((r) => {
                    const resolvedCost = resolveRecordCost(r);
                    return (
                    <tr key={r.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDateSafe(r.service_date)}</td>
                      <td>
                        {r.customer_properties?.property_code && (
                          <div style={{ marginBottom: '2px' }}>
                            <Link
                              to={`/admin/properties/${encodeURIComponent(r.property_id)}`}
                              className="inline-block font-mono text-[11px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/35 hover:bg-[#D4AF37]/25 no-underline whitespace-nowrap"
                            >
                              {r.customer_properties.property_code}
                            </Link>
                          </div>
                        )}
                        <span>{formatPropertyAddress(r.customer_properties) || '—'}</span>
                      </td>
                      <td><span style={{ padding: '2px 8px', background: 'var(--admin-panel)', borderRadius: '10px', fontSize: '0.75rem', color: 'var(--accent)', whiteSpace: 'nowrap' }}>{r.service_type}</span></td>
                      <td>{r.description}</td>
                      <td>{formatPerformedBy(r.performed_by)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {resolvedCost ? (
                          <div>
                            <span style={{ fontWeight: 600, color: '#10b981' }}>${(resolvedCost.cents / 100).toFixed(2)}</span>
                            {resolvedCost.note && (
                              <div style={{ fontSize: '0.68rem', color: 'var(--admin-text-sub)' }}>{resolvedCost.note}</div>
                            )}
                          </div>
                        ) : '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                          <button type="button" className="btn-sm" onClick={() => setViewingRecord(r)}>View</button>
                          <button type="button" className="btn-sm" onClick={() => startEditRecord(r)}>Edit</button>
                          <span style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.12)', margin: '0 2px' }} aria-hidden="true" />
                          <button type="button" className="btn-sm btn-sm--danger" onClick={() => setDeleteConfirm({ type: 'record', item: r })} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Trash2 size={12} /> Delete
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
        </div>
      )}

      {selectedPropertyId && (
        <div style={{ border: '1px solid var(--border)', borderRadius: '4px', padding: '24px', background: 'var(--bg-primary)' }}>
          <div className="admin-subtabs" style={{ marginBottom: '16px' }}>
            <button className={activeTab === 'logs' ? 'admin-subtab admin-subtab--active' : 'admin-subtab'} onClick={() => setActiveTab('logs')}>Service Logs</button>
            <button className={activeTab === 'equipment' ? 'admin-subtab admin-subtab--active' : 'admin-subtab'} onClick={() => setActiveTab('equipment')}>Equipment &amp; Warranties</button>
          </div>

          {activeTab === 'logs' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
                <h3>Maintenance &amp; Repair Logs</h3>
                <button className="btn-sm" onClick={() => setShowLogForm(!showLogForm)}>+ Add Record</button>
              </div>

              {showLogForm && (
                <form onSubmit={handleAddLog} style={{ background: 'var(--admin-bg)', padding: '16px', borderRadius: '4px', marginBottom: '24px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <label>Service Type</label>
                      <select value={logForm.service_type} onChange={(e) => setLogForm({ ...logForm, service_type: e.target.value })} style={{ width: '100%', padding: '8px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)' }}>
                        <option value="Routine Maintenance">Routine Maintenance</option>
                        <option value="Repair">Repair</option>
                        <option value="Inspection">Inspection</option>
                        <option value="Emergency">Emergency</option>
                      </select>
                    </div>
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <label>Date</label>
                      <input type="date" value={logForm.service_date} onChange={(e) => setLogForm({ ...logForm, service_date: e.target.value })} required style={{ width: '100%', padding: '8px' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: '140px' }}>
                      <label>Cost ($)</label>
                      <input type="number" step="0.01" value={logForm.cost} onChange={(e) => setLogForm({ ...logForm, cost: e.target.value })} placeholder="Optional" style={{ width: '100%', padding: '8px' }} />
                    </div>
                  </div>
                  <div>
                    <label>Description of Work</label>
                    <textarea value={logForm.description} onChange={(e) => setLogForm({ ...logForm, description: e.target.value })} required style={{ width: '100%', padding: '8px', minHeight: '80px' }} placeholder="What was done?"></textarea>
                  </div>
                  <div>
                    <label>Performed By</label>
                    <input type="text" value={logForm.performed_by} onChange={(e) => setLogForm({ ...logForm, performed_by: e.target.value })} style={{ width: '100%', padding: '8px' }} />
                  </div>
                  <div>
                    <button type="submit" className="cta-button" style={{ padding: '8px 16px' }}>Save Record</button>
                    <button type="button" className="btn-sm" onClick={() => setShowLogForm(false)} style={{ marginLeft: '12px' }}>Cancel</button>
                  </div>
                </form>
              )}

              {records.length === 0 ? <p style={{ color: 'var(--text-sub)' }}>No service logs found.</p> : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="admin-table">
                    <thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Performed By</th><th>Cost</th><th>Actions</th></tr></thead>
                    <tbody>
                      {records.map((r) => {
                        const resolvedCost = resolveRecordCost(r);
                        return (
                        <tr key={r.id}>
                          <td style={{ whiteSpace: 'nowrap' }}>{formatDateSafe(r.service_date)}</td>
                          <td><span style={{ padding: '2px 8px', background: 'var(--admin-panel)', borderRadius: '10px', fontSize: '0.75rem', color: 'var(--accent)', whiteSpace: 'nowrap' }}>{r.service_type}</span></td>
                          <td>{r.description}</td>
                          <td>{formatPerformedBy(r.performed_by)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {resolvedCost ? (
                              <div>
                                <span style={{ fontWeight: 600, color: '#10b981' }}>${(resolvedCost.cents / 100).toFixed(2)}</span>
                                {resolvedCost.note && (
                                  <div style={{ fontSize: '0.68rem', color: 'var(--admin-text-sub)' }}>{resolvedCost.note}</div>
                                )}
                              </div>
                            ) : '—'}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                              <button type="button" className="btn-sm" onClick={() => setViewingRecord(r)}>View</button>
                              <button type="button" className="btn-sm" onClick={() => startEditRecord(r)}>Edit</button>
                              <span style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.12)', margin: '0 2px' }} aria-hidden="true" />
                              <button type="button" className="btn-sm btn-sm--danger" onClick={() => setDeleteConfirm({ type: 'record', item: r })} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <Trash2 size={12} /> Delete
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
            </div>
          )}

          {activeTab === 'equipment' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
                <h3>Equipment &amp; Systems</h3>
                <button className="btn-sm" onClick={() => setShowEqForm(!showEqForm)}>+ Add Equipment</button>
              </div>

              {showEqForm && (
                <form onSubmit={handleAddEq} style={{ background: 'var(--admin-bg)', padding: '16px', borderRadius: '4px', marginBottom: '24px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <label>Type</label>
                      <input type="text" value={eqForm.equipment_type} onChange={(e) => setEqForm({ ...eqForm, equipment_type: e.target.value })} required style={{ width: '100%', padding: '8px' }} placeholder="HVAC, Roof, etc." />
                    </div>
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <label>Brand</label>
                      <input type="text" value={eqForm.brand} onChange={(e) => setEqForm({ ...eqForm, brand: e.target.value })} style={{ width: '100%', padding: '8px' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <label>Model Number</label>
                      <input type="text" value={eqForm.model_number} onChange={(e) => setEqForm({ ...eqForm, model_number: e.target.value })} style={{ width: '100%', padding: '8px' }} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <label>Serial Number</label>
                      <input type="text" value={eqForm.serial_number} onChange={(e) => setEqForm({ ...eqForm, serial_number: e.target.value })} style={{ width: '100%', padding: '8px' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <label>Install Date</label>
                      <input type="date" value={eqForm.install_date} onChange={(e) => setEqForm({ ...eqForm, install_date: e.target.value })} style={{ width: '100%', padding: '8px' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: '160px' }}>
                      <label>Warranty Exp</label>
                      <input type="date" value={eqForm.warranty_expiration} onChange={(e) => setEqForm({ ...eqForm, warranty_expiration: e.target.value })} style={{ width: '100%', padding: '8px' }} />
                    </div>
                  </div>
                  <div>
                    <label>Notes</label>
                    <textarea value={eqForm.notes} onChange={(e) => setEqForm({ ...eqForm, notes: e.target.value })} style={{ width: '100%', padding: '8px' }}></textarea>
                  </div>
                  <div>
                    <button type="submit" className="cta-button" style={{ padding: '8px 16px' }}>Save Equipment</button>
                    <button type="button" className="btn-sm" onClick={() => setShowEqForm(false)} style={{ marginLeft: '12px' }}>Cancel</button>
                  </div>
                </form>
              )}

              {equipment.length === 0 ? <p style={{ color: 'var(--text-sub)' }}>No equipment logged.</p> : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
                  {equipment.map((e) => (
                    <div key={e.id} style={{ background: 'var(--admin-bg)', padding: '16px', borderRadius: '4px', border: '1px solid var(--border)', position: 'relative' }}>
                      <button type="button" className="btn-sm btn-sm--danger" onClick={() => setDeleteConfirm({ type: 'equipment', item: e })} style={{ position: 'absolute', top: '8px', right: '8px', padding: '2px 8px', fontSize: '0.7rem' }}>Delete</button>
                      <h4 style={{ margin: '0 0 8px 0', color: 'var(--accent)' }}>{e.equipment_type}</h4>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text)' }}>
                        {e.brand && <p style={{ margin: '4px 0' }}><strong>Brand:</strong> {e.brand}</p>}
                        {e.model_number && <p style={{ margin: '4px 0' }}><strong>Model:</strong> {e.model_number}</p>}
                        {e.serial_number && <p style={{ margin: '4px 0' }}><strong>Serial:</strong> {e.serial_number}</p>}
                        {e.install_date && <p style={{ margin: '4px 0' }}><strong>Installed:</strong> {formatDateSafe(e.install_date)}</p>}
                        {e.warranty_expiration && <p style={{ margin: '4px 0', color: (parseDateSafe(e.warranty_expiration) || new Date(0)) > new Date() ? '#4caf50' : '#f44336' }}><strong>Warranty:</strong> {formatDateSafe(e.warranty_expiration)}</p>}
                        {e.notes && <p style={{ margin: '8px 0 0 0', padding: '8px', background: 'rgba(0,0,0,0.2)', borderRadius: '2px' }}>{e.notes}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
        </>
      )}
      {viewingRecord && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 250, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '8px', maxWidth: '520px', width: '100%', padding: '24px', color: 'var(--admin-text)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--admin-border)', paddingBottom: '10px' }}>
              <h3 style={{ margin: 0 }}>Service Record Details</h3>
              <button type="button" className="btn-sm" onClick={() => setViewingRecord(null)}>Close</button>
            </div>
            <div style={{ display: 'grid', gap: '10px', fontSize: '0.88rem' }}>
              <div><strong>Date:</strong> {formatDateSafe(viewingRecord.service_date)}</div>
              <div><strong>Type:</strong> {viewingRecord.service_type}</div>
              <div><strong>Performed By:</strong> {formatPerformedBy(viewingRecord.performed_by)}</div>
              <div><strong>Cost:</strong> {(() => { const rc = resolveRecordCost(viewingRecord); return rc ? `$${(rc.cents / 100).toFixed(2)}${rc.note ? ` (${rc.note})` : ''}` : 'Included / N/A'; })()}</div>
              <div>
                <strong>Description:</strong>
                <p style={{ margin: '6px 0 0 0', padding: '10px', background: 'var(--admin-bg)', borderRadius: '4px', lineHeight: 1.5 }}>{viewingRecord.description}</p>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginTop: '18px', paddingTop: '12px', borderTop: '1px solid var(--admin-border)' }}>
              <button type="button" className="btn-sm btn-sm--danger" onClick={() => { const r = viewingRecord; setViewingRecord(null); setDeleteConfirm({ type: 'record', item: r }); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Trash2 size={12} /> Delete Record
              </button>
              <button type="button" className="btn-sm" onClick={() => { const r = viewingRecord; setViewingRecord(null); startEditRecord(r); }}>Edit Record</button>
            </div>
          </div>
        </div>
      )}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[320] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#111111] border border-red-500/40 rounded-2xl max-w-[440px] w-full p-5 sm:p-6 text-white shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 className="m-0 text-base font-bold text-white">
                  {deleteConfirm.type === 'record' ? 'Delete Verified Service Record?' : 'Delete Equipment Entry?'}
                </h3>
                <p className="m-0 mt-1 text-xs text-neutral-300 leading-relaxed">
                  {deleteConfirm.type === 'record'
                    ? `This will permanently remove the ${deleteConfirm.item.service_type || 'service'} log from ${formatDateSafe(deleteConfirm.item.service_date)} from both Admin Records and the client's Vault.`
                    : `This will permanently remove ${deleteConfirm.item.equipment_type || 'this equipment'} from the property's equipment list.`}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button type="button" className="btn-sm" disabled={deleting} onClick={() => setDeleteConfirm(null)}>
                Cancel
              </button>
              <button type="button" className="btn-sm btn-sm--danger" disabled={deleting} onClick={confirmDeleteItem}>
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
