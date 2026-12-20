import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Plus, Upload, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { resolveSignedUrl } from '../../lib/storageUrls';
import { getEasternDateISO } from '../../utils/date';
import { resolvePortalProfileId } from '../../utils/portalSync';
import { formatPropertyAddress, formatPropertyOption } from '../../utils/propertyLabel';
import { sanitizeAndWatermarkImage } from '../../utils/imageSanitizer';
import { resolveUploadContentType } from '../../utils/photoAttachments';

const SERVICE_CATEGORIES = [
  'Routine Maintenance',
  'Seasonal Check',
  'Repair',
  'Inspection',
  'Installation',
  'Emergency Stabilization',
  'Preventive Care',
];

export function CustomerPropertyHistoryTab({ customer, crmProperties = [], triggerAddKey = 0, currentAdmin = null }) {
  const [portalCustomerId, setPortalCustomerId] = useState(null);
  const [portalProperties, setPortalProperties] = useState([]);
  const [records, setRecords] = useState([]);
  const [signedUrls, setSignedUrls] = useState({});
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [files, setFiles] = useState([]);
  const [form, setForm] = useState({
    property_id: '',
    service_date: getEasternDateISO(),
    service_type: 'Routine Maintenance',
    description: '',
    cost: '',
    performed_by: 'Nailed It Property Solutions',
  });

  const customerId = customer?.id;

  const loadHistory = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    try {
      const resolvedPortalId = await resolvePortalProfileId(customer);
      setPortalCustomerId(resolvedPortalId);

      if (!resolvedPortalId) {
        setPortalProperties([]);
        setRecords([]);
        setLoading(false);
        return;
      }

      const { data: cpRows } = await supabase
        .from('customer_properties')
        .select('*')
        .eq('customer_id', resolvedPortalId)
        .order('created_at', { ascending: false });

      const props = cpRows || [];
      setPortalProperties(props);

      if (props.length > 0) {
        setForm((prev) => ({
          ...prev,
          property_id: prev.property_id && props.some((p) => p.id === prev.property_id)
            ? prev.property_id
            : props[0].id,
        }));
        const propIds = props.map((p) => p.id);
        const { data: recRows, error: recErr } = await supabase
          .from('property_records')
          .select('*, customer_properties(*), record_attachments(*)')
          .in('property_id', propIds)
          .order('service_date', { ascending: false });

        if (recErr) throw recErr;
        const rows = recRows || [];
        setRecords(rows);

        const paths = Array.from(
          new Set(rows.flatMap((r) => (r.record_attachments || []).map((a) => a.file_path).filter(Boolean)))
        );
        if (paths.length > 0) {
          const entries = await Promise.all(
            paths.map(async (p) => [p, await resolveSignedUrl(p, 'property-records', 3600)])
          );
          setSignedUrls(Object.fromEntries(entries));
        } else {
          setSignedUrls({});
        }
      } else {
        setRecords([]);
        setSignedUrls({});
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load property history.');
    } finally {
      setLoading(false);
    }
  }, [customerId, customer]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadHistory();
    });
    return () => { active = false; };
  }, [loadHistory]);

  useEffect(() => {
    if (triggerAddKey > 0) {
      Promise.resolve().then(() => setShowModal(true));
    }
  }, [triggerAddKey]);

  async function ensurePortalPropertyForCrm(crmPropId) {
    if (!portalCustomerId) return null;
    const existingPortal = portalProperties.find((p) => p.id === crmPropId);
    if (existingPortal) return existingPortal.id;

    const crmProp = crmProperties.find((p) => p.id === crmPropId);
    if (!crmProp) return null;

    const crmUnit = (crmProp.unit_label || '').trim().toLowerCase();
    const matchByAddr = portalProperties.find(
      (p) =>
        (p.address_line1 || '').trim().toLowerCase() === (crmProp.address_line_1 || '').trim().toLowerCase() &&
        (p.unit_label || '').trim().toLowerCase() === crmUnit
    );
    if (matchByAddr) return matchByAddr.id;

    const unitLabel = (crmProp.unit_label || '').trim();
    const buildingName = (crmProp.building_name || '').trim();
    const { data: inserted, error } = await supabase
      .from('customer_properties')
      .insert({
        customer_id: portalCustomerId,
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
      .select()
      .single();

    if (error) throw error;
    return inserted.id;
  }

  async function handleSaveRecord(e) {
    e.preventDefault();
    if (!portalCustomerId) {
      toast.error('Client has no linked portal profile yet.');
      return;
    }
    if (!form.property_id) {
      toast.error('Select a property first.');
      return;
    }
    if (!form.description.trim()) {
      toast.error('Please enter detailed work notes.');
      return;
    }

    setSaving(true);
    try {
      const targetPropertyId = await ensurePortalPropertyForCrm(form.property_id);
      if (!targetPropertyId) {
        throw new Error('Could not resolve target property for Vault record.');
      }

      const costCents = form.cost !== '' && !Number.isNaN(Number(form.cost))
        ? Math.round(Number(form.cost) * 100)
        : null;

      const { data: insertedRec, error: recErr } = await supabase
        .from('property_records')
        .insert({
          property_id: targetPropertyId,
          service_date: form.service_date || getEasternDateISO(),
          service_type: form.service_type,
          description: form.description.trim(),
          cost: costCents,
          performed_by: form.performed_by.trim() || 'Nailed It Property Solutions',
          verified: true,
        })
        .select()
        .single();

      if (recErr) throw recErr;

      if (files.length > 0) {
        for (const file of files) {
          const sanitizedFile = await sanitizeAndWatermarkImage(file, {
            mode: 'admin_proof_of_work',
            employeeId: currentAdmin?.employee_id || 'STAFF',
          });
          const safeName = sanitizedFile.name.replace(/[^A-Za-z0-9._-]/g, '_');
          const storagePath = `${portalCustomerId}/${insertedRec.id}/${Date.now()}-${safeName}`;
          const contentType = resolveUploadContentType(sanitizedFile);
          const { error: uploadErr } = await supabase.storage
            .from('property-records')
            .upload(storagePath, sanitizedFile, { contentType, upsert: false });

          if (uploadErr) {
            toast.error(`File upload failed (${file.name}): ${uploadErr.message}`);
            continue;
          }

          await supabase.from('record_attachments').insert({
            record_id: insertedRec.id,
            file_path: storagePath,
            file_type: contentType,
            label: sanitizedFile.name,
          });
        }
      }

      toast.success('Property history record added to Vault & Certified Dossier.');
      setShowModal(false);
      setFiles([]);
      setForm((prev) => ({
        ...prev,
        service_date: getEasternDateISO(),
        service_type: 'Routine Maintenance',
        description: '',
        cost: '',
      }));
      await loadHistory();
    } catch (err) {
      toast.error(err.message || 'Could not save property record.');
    } finally {
      setSaving(false);
    }
  }

  // Merge portalProperties and unlinked crmProperties for the dropdown
  const selectableProperties = [
    ...portalProperties.map((p) => ({
      id: p.id,
      label: formatPropertyOption(p, true),
    })),
    ...crmProperties
      .filter((cp) => !portalProperties.some(
        (pp) =>
          (pp.address_line1 || '').trim().toLowerCase() === (cp.address_line_1 || '').trim().toLowerCase() &&
          (pp.unit_label || '').trim().toLowerCase() === (cp.unit_label || '').trim().toLowerCase()
      ))
      .map((cp) => ({
        id: cp.id,
        label: `${formatPropertyOption(cp, true)} (CRM)`,
      })),
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={18} color="var(--admin-accent)" />
            Property History Vault ({records.length})
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text-sub)' }}>
            Verified service logs &amp; attachments sync immediately to the client&apos;s /dashboard Vault and Certified Dossiers.
          </p>
        </div>
        <button
          type="button"
          className="cta-button"
          style={{ padding: '8px 14px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          disabled={!portalCustomerId || selectableProperties.length === 0}
          onClick={() => {
            if (!form.property_id && selectableProperties[0]) {
              setForm((prev) => ({ ...prev, property_id: selectableProperties[0].id }));
            }
            setShowModal(true);
          }}
        >
          <Plus size={14} /> Add Property Record
        </button>
      </div>

      {!portalCustomerId && !loading && (
        <div style={{ padding: '14px', borderRadius: '6px', background: 'rgba(255,138,0,0.08)', border: '1px solid rgba(255,138,0,0.3)', fontSize: '0.82rem', marginBottom: '16px' }}>
          This client does not have a registered portal account (<code>customer_profiles</code>) yet. Once they sign up, their Vault records will link automatically.
        </div>
      )}

      {portalCustomerId && selectableProperties.length === 0 && !loading && (
        <div style={{ padding: '14px', borderRadius: '6px', background: 'var(--bg-primary)', border: '1px solid var(--border)', fontSize: '0.82rem', marginBottom: '16px' }}>
          Add a property under <strong>Overview &amp; Properties</strong> first before logging a property history record.
        </div>
      )}

      {loading ? (
        <p className="empty-state">Loading property history...</p>
      ) : records.length === 0 ? (
        <p className="empty-state">No property history records yet.</p>
      ) : (
        <div style={{ display: 'grid', gap: '12px' }}>
          {records.map((rec) => (
            <div key={rec.id} style={{ background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: '8px', padding: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--admin-accent)', letterSpacing: '0.05em' }}>
                    {rec.service_type}
                  </span>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-sub)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    {rec.customer_properties?.property_code && (
                      <Link
                        to={`/admin/properties/${encodeURIComponent(rec.property_id)}`}
                        className="font-mono text-[11px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/35 hover:bg-[#D4AF37]/25 no-underline"
                      >
                        {rec.customer_properties.property_code}
                      </Link>
                    )}
                    <span>
                      {rec.service_date} • {formatPropertyAddress(rec.customer_properties) || 'Property'}
                      {rec.cost ? ` • $${(rec.cost / 100).toFixed(2)}` : ''}
                    </span>
                  </div>
                </div>
                <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(16,185,129,0.12)', color: '#10b981', fontWeight: 700 }}>
                  Vault Verified
                </span>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: '0.86rem', whiteSpace: 'pre-wrap' }}>{rec.description}</p>
              {Array.isArray(rec.record_attachments) && rec.record_attachments.length > 0 && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                  {rec.record_attachments.map((att) => {
                    const url = signedUrls[att.file_path];
                    return (
                      <a
                        key={att.id}
                        href={url || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => { if (!url) e.preventDefault(); }}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 10px', borderRadius: '4px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', fontSize: '0.74rem', color: 'var(--text-main)', textDecoration: 'none' }}
                      >
                        <FileText size={12} />
                        {att.label || 'Attachment'}
                        <ExternalLink size={11} />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/80 z-[1100] flex items-end sm:items-center justify-center sm:p-5">
          <div className="bg-[#111111] border border-white/10 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-[580px] max-h-[90dvh] overflow-y-auto" style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0 }}>+ Add Property Record</h3>
              <button type="button" className="btn-sm" onClick={() => setShowModal(false)}><X size={14} /></button>
            </div>
            <form className="admin-form" onSubmit={handleSaveRecord} style={{ maxWidth: '100%' }}>
              <div>
                <label>Property *</label>
                <select
                  value={form.property_id}
                  onChange={(e) => setForm({ ...form, property_id: e.target.value })}
                  required
                >
                  <option value="">Select property...</option>
                  {selectableProperties.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label>Service Date *</label>
                  <input
                    type="date"
                    value={form.service_date}
                    onChange={(e) => setForm({ ...form, service_date: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label>Category / Title *</label>
                  <select
                    value={form.service_type}
                    onChange={(e) => setForm({ ...form, service_type: e.target.value })}
                  >
                    {SERVICE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label>Cost ($ optional)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: e.target.value })}
                  />
                </div>
                <div>
                  <label>Performed By</label>
                  <input
                    type="text"
                    value={form.performed_by}
                    onChange={(e) => setForm({ ...form, performed_by: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label>Detailed Work Notes *</label>
                <textarea
                  rows={4}
                  placeholder="Describe work completed, materials used, and findings..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Upload size={14} /> Photos / PDFs (Private Vault Bucket)
                </label>
                <input
                  type="file"
                  multiple
                  accept="image/*,.pdf"
                  onChange={(e) => setFiles(Array.from(e.target.files || []))}
                />
                {files.length > 0 && (
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-sub)', marginTop: '4px' }}>
                    {files.length} file(s) selected: {files.map((f) => f.name).join(', ')}
                  </p>
                )}
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                <button type="submit" className="cta-button" disabled={saving} style={{ padding: '9px 18px', fontSize: '0.82rem' }}>
                  {saving ? 'Saving...' : 'Save to Property Vault'}
                </button>
                <button type="button" className="btn-sm" onClick={() => setShowModal(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
