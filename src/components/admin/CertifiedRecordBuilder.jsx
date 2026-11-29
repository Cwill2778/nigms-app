import { useState, useEffect, useCallback, useRef } from 'react';
import { Printer, Save, CheckCircle2, FileCheck2, Lock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { SITE_CONFIG } from '../../config/site';

function formatMoney(cents) {
  const val = (cents || 0) / 100;
  return val.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function generateRecordId() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `NIPS-REC-${ymd}-${rand}`;
}

export function CertifiedRecordBuilder({
  selectedCustomerId,
  selectedPropertyId, // '' means All Properties on Account
  onRecordSaved,
}) {
  const [loading, setLoading] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [inspectorSummary, setInspectorSummary] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotMsg, setSnapshotMsg] = useState('');
  const [recordId] = useState(() => generateRecordId());
  const printAreaRef = useRef(null);

  const [sections, setSections] = useState({
    accountSummary: true,
    billingSummary: true,
    assetsRegistry: true,
    serviceHistory: true,
    servicePhotos: true,
    privateAccessNotes: false, // DEFAULT UNCHECKED for privacy
  });

  const [bundle, setBundle] = useState({
    profile: null,
    crmCustomer: null,
    subscriptions: [],
    laborBlocks: [],
    invoices: [],
    properties: [],
    assets: [],
    equipment: [],
    workOrders: [],
    records: [],
    photos: [],
  });

  const loadRecordData = useCallback(async () => {
    if (!selectedCustomerId) return;
    setLoading(true);
    setSnapshotMsg('');

    try {
      // 1. Portal profile + billing + portal properties
      const [
        { data: profile },
        { data: subs },
        { data: blocks },
        { data: invoices },
        { data: portalProps },
      ] = await Promise.all([
        supabase.from('customer_profiles').select('*').eq('id', selectedCustomerId).maybeSingle(),
        supabase.from('customer_subscriptions').select('*, subscription_tiers(*)').eq('customer_id', selectedCustomerId).order('created_at', { ascending: false }),
        supabase.from('labor_block_purchases').select('*').eq('customer_id', selectedCustomerId).order('created_at', { ascending: false }),
        supabase.from('billing_invoices').select('*').eq('customer_id', selectedCustomerId).order('billed_at', { ascending: false }),
        supabase.from('customer_properties').select('*').eq('customer_id', selectedCustomerId).order('created_at', { ascending: true }),
      ]);

      // 2. Match CRM customer by email (if available) for CRM properties, assets, and work_orders
      let crmCustomer = null;
      if (profile?.email) {
        const { data: crmMatch } = await supabase.from('customers').select('*').ilike('email', profile.email).maybeSingle();
        crmCustomer = crmMatch || null;
      }

      let crmProps = [];
      let crmAssets = [];
      let crmOrders = [];
      if (crmCustomer?.id) {
        const [{ data: pData }, { data: aData }, { data: woData }] = await Promise.all([
          supabase.from('properties').select('*').eq('owner_id', crmCustomer.id),
          supabase.from('assets').select('*, properties!inner(owner_id, address_line_1)').eq('properties.owner_id', crmCustomer.id),
          supabase.from('work_orders').select('*, properties(address_line_1, zone)').eq('customer_id', crmCustomer.id).eq('status', 'completed').order('created_at', { ascending: true }),
        ]);
        crmProps = pData || [];
        crmAssets = aData || [];
        crmOrders = woData || [];
      }

      // 3. Portal property_records & property_equipment
      const targetPropIds = selectedPropertyId
        ? [selectedPropertyId]
        : (portalProps || []).map((p) => p.id);

      let portalRecords = [];
      let portalEquipment = [];
      if (targetPropIds.length > 0) {
        const [{ data: recData }, { data: eqData }] = await Promise.all([
          supabase.from('property_records').select('*, customer_properties(address_line1, city)').in('property_id', targetPropIds).order('service_date', { ascending: true }),
          supabase.from('property_equipment').select('*').in('property_id', targetPropIds).order('equipment_type', { ascending: true }),
        ]);
        portalRecords = recData || [];
        portalEquipment = eqData || [];
      }

      // 4. Resolve any before/after photo paths from records/work_orders
      const rawPaths = [];
      [...portalRecords, ...crmOrders].forEach((entry) => {
        if (Array.isArray(entry.photos)) rawPaths.push(...entry.photos);
        if (Array.isArray(entry.attachments)) rawPaths.push(...entry.attachments);
        if (typeof entry.photo_url === 'string' && entry.photo_url) rawPaths.push(entry.photo_url);
      });
      const storagePaths = Array.from(new Set(rawPaths.filter((p) => typeof p === 'string' && !p.startsWith('http'))));
      const directUrls = rawPaths.filter((p) => typeof p === 'string' && p.startsWith('http')).map((url) => ({ path: url, url }));

      let signedPhotos = [...directUrls];
      if (storagePaths.length > 0) {
        const { data: signed } = await supabase.storage.from('nyp-attachments').createSignedUrls(storagePaths, 3600);
        storagePaths.forEach((p, idx) => {
          const url = signed?.[idx]?.signedUrl || supabase.storage.from('nyp-attachments').getPublicUrl(p)?.data?.publicUrl;
          if (url) signedPhotos.push({ path: p, url });
        });
      }

      const combinedProps = selectedPropertyId
        ? (portalProps || []).filter((p) => p.id === selectedPropertyId)
        : [...(portalProps || []), ...crmProps];

      setBundle({
        profile,
        crmCustomer,
        subscriptions: subs || [],
        laborBlocks: blocks || [],
        invoices: invoices || [],
        properties: combinedProps,
        assets: crmAssets,
        equipment: portalEquipment,
        workOrders: crmOrders,
        records: portalRecords,
        photos: signedPhotos,
      });
    } finally {
      setLoading(false);
    }
  }, [selectedCustomerId, selectedPropertyId]);

  useEffect(() => {
    loadRecordData();
  }, [loadRecordData]);

  // Date range filter helper
  const inDateRange = (dateStr) => {
    if (!dateStr) return true;
    const d = dateStr.slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const filteredInvoices = bundle.invoices.filter((inv) => inDateRange(inv.billed_at));
  const filteredRecords = bundle.records.filter((r) => inDateRange(r.service_date));
  const filteredWorkOrders = bundle.workOrders.filter((w) => inDateRange(w.scheduled_date || w.created_at));

  const totalPaidCents = filteredInvoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + (i.amount_cents || 0), 0)
    + bundle.laborBlocks.reduce((sum, b) => sum + (b.amount_cents || 0), 0);

  const activeSub = bundle.subscriptions.find((s) => s.status === 'active') || bundle.subscriptions[0];
  const remainingLaborPackHours = bundle.laborBlocks
    .filter((b) => b.status === 'active')
    .reduce((sum, b) => sum + Math.max(0, (b.total_hours || 0) - (b.used_hours || 0)), 0);

  async function handlePrintPdf() {
    // Wait for any images inside the printable document to finish loading before printing
    if (printAreaRef.current) {
      const imgs = Array.from(printAreaRef.current.querySelectorAll('img'));
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise((resolve) => {
                img.onload = resolve;
                img.onerror = resolve;
              })
        )
      );
    }
    window.print();
  }

  async function handleSaveSnapshot() {
    const targetPropId = selectedPropertyId || bundle.properties[0]?.id;
    if (!targetPropId) {
      setSnapshotMsg('Select a property with a portal record first to save a Vault snapshot.');
      return;
    }
    setSavingSnapshot(true);
    setSnapshotMsg('');
    const { error } = await supabase.from('property_records').insert({
      property_id: targetPropId,
      service_type: 'Certified Dossier',
      service_date: new Date().toISOString().split('T')[0],
      description: `Official Certified Property Record (${recordId}) generated. ${filteredRecords.length + filteredWorkOrders.length} verified service ${filteredRecords.length + filteredWorkOrders.length === 1 ? 'entry' : 'entries'}.${inspectorSummary ? ` Inspector Note: ${inspectorSummary}` : ''}`,
      performed_by: 'Nailed It Property Solutions',
      verified: true,
    });
    if (error) {
      setSnapshotMsg(`Could not save snapshot: ${error.message}`);
    } else {
      setSnapshotMsg('Snapshot saved to Client Vault!');
      onRecordSaved?.();
    }
    setSavingSnapshot(false);
  }

  if (!selectedCustomerId) {
    return (
      <div style={{ padding: '24px', border: '1px solid var(--admin-border)', borderRadius: '6px', background: 'var(--admin-panel)' }}>
        <p className="empty-state" style={{ margin: 0 }}>
          Select a customer above to build, preview, and print their official Certified Property Record.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ height: '90px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)' }} />
        <div style={{ height: '320px', borderRadius: '6px', background: 'rgba(255,255,255,0.05)' }} />
      </div>
    );
  }

  const displayName =
    [bundle.profile?.first_name, bundle.profile?.last_name].filter(Boolean).join(' ') ||
    [bundle.crmCustomer?.first_name, bundle.crmCustomer?.last_name].filter(Boolean).join(' ') ||
    bundle.profile?.email ||
    'Valued Client';

  const planLabel = activeSub?.subscription_tiers?.name || activeSub?.tier_id || bundle.crmCustomer?.subscription_tier || 'None';
  const bankedHours = activeSub?.subscription_tiers?.monthly_hours ?? (planLabel.toLowerCase().includes('premier') ? 8 : planLabel.toLowerCase().includes('advanced') ? 5 : 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
      {/* Builder Controls (Hidden when printing) */}
      <div className="no-print" style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <FileCheck2 size={18} color="var(--admin-accent)" />
            <span>Certified Record Builder</span>
          </h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn-sm" onClick={handleSaveSnapshot} disabled={savingSnapshot} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Save size={14} />
              <span>{savingSnapshot ? 'Saving...' : 'Save Snapshot to Client Vault'}</span>
            </button>
            <button type="button" className="cta-button" onClick={handlePrintPdf} style={{ padding: '8px 16px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Printer size={14} />
              <span>Print / Save as PDF</span>
            </button>
          </div>
        </div>

        {snapshotMsg && (
          <div style={{ fontSize: '0.82rem', color: snapshotMsg.includes('Could not') ? '#f87171' : '#10b981', fontWeight: 600 }}>
            {snapshotMsg}
          </div>
        )}

        {/* Date Range */}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>From Date (Optional)</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={{ padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>To Date (Optional)</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={{ padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          {(dateFrom || dateTo) && (
            <button type="button" className="btn-sm" onClick={() => { setDateFrom(''); setDateTo(''); }}>Clear Dates</button>
          )}
        </div>

        {/* Section & Privacy Checklist */}
        <div>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', color: 'var(--admin-text-sub)', marginBottom: '8px' }}>
            Section &amp; Privacy Checklist
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '8px' }}>
            {[
              { key: 'accountSummary', label: 'Account Creation & Membership Summary' },
              { key: 'billingSummary', label: 'Billing & Payment Summary' },
              { key: 'assetsRegistry', label: 'Registered Property Assets & Warranties' },
              { key: 'serviceHistory', label: 'Verified Service & Work Order History' },
              { key: 'servicePhotos', label: 'Before / After Service Photos' },
              { key: 'privateAccessNotes', label: 'Include Private Access / Gate Codes & Admin Notes', privateFlag: true },
            ].map((item) => (
              <label key={item.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer', color: item.privateFlag ? '#fbbf24' : 'var(--admin-text)' }}>
                <input
                  type="checkbox"
                  checked={sections[item.key]}
                  onChange={(e) => setSections({ ...sections, [item.key]: e.target.checked })}
                  style={{ margin: 0, width: '15px', height: '15px' }}
                />
                {item.privateFlag && <Lock size={12} />}
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Official Certification / Inspector Summary */}
        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>
            Official Certification / Inspector Summary (Optional)
          </label>
          <textarea
            rows={2}
            value={inspectorSummary}
            onChange={(e) => setInspectorSummary(e.target.value)}
            placeholder="Add a custom closing note for the homeowner, buyer, or realtor..."
            style={{ width: '100%', padding: '8px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.84rem' }}
          />
        </div>
      </div>

      {/* PRINTABLE OFFICIAL DOCUMENT PREVIEW */}
      <div
        ref={printAreaRef}
        className="certified-record-sheet"
        style={{
          background: '#FFFFFF',
          color: '#111827',
          padding: '36px 40px',
          borderRadius: '6px',
          border: '1px solid #D1D5DB',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          lineHeight: 1.5,
        }}
      >
        {/* Letterhead */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #111827', paddingBottom: '16px', marginBottom: '22px', gap: '16px', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.4px', color: '#9A742E' }}>
              Official Certified Property Record
            </div>
            <h1 style={{ margin: '4px 0 4px 0', fontSize: '22px', fontWeight: 800, color: '#111827' }}>
              Nailed It Property Solutions
            </h1>
            <div style={{ fontSize: '12px', color: '#4B5563' }}>
              Rome &amp; Floyd County, GA &middot; {SITE_CONFIG.phoneDisplay} &middot; naileditpropertysolutions.com
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: '12px', color: '#374151' }}>
            <div><strong>Record ID:</strong> <code>{recordId}</code></div>
            <div><strong>Generated:</strong> {new Date().toLocaleDateString()}</div>
            <div><strong>Scope:</strong> {selectedPropertyId ? 'Single Property' : 'All Properties on Account'}</div>
          </div>
        </div>

        {/* 1. Account Overview */}
        {sections.accountSummary && (
          <div className="record-section" style={{ marginBottom: '22px', breakInside: 'avoid' }}>
            <h2 style={{ fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', borderBottom: '1px solid #E5E7EB', paddingBottom: '6px', margin: '0 0 10px 0', color: '#111827' }}>
              Account Creation &amp; Membership Summary
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px', fontSize: '12.5px' }}>
              <div><strong>Client Name:</strong> {displayName}</div>
              <div><strong>Email:</strong> {bundle.profile?.email || bundle.crmCustomer?.email || '—'}</div>
              <div><strong>Phone:</strong> {bundle.profile?.phone || bundle.crmCustomer?.phone || '—'}</div>
              <div><strong>Account Role:</strong> {bundle.crmCustomer?.role || bundle.profile?.role || 'Homeowner'}</div>
              <div><strong>Customer Since:</strong> {bundle.profile?.created_at ? new Date(bundle.profile.created_at).toLocaleDateString() : '—'}</div>
              <div><strong>Active Plan:</strong> {planLabel}</div>
              <div><strong>Monthly Banked Hours:</strong> {bankedHours} hrs/mo</div>
              <div><strong>Labor Pack Hrs Remaining:</strong> {remainingLaborPackHours} hrs</div>
            </div>
          </div>
        )}

        {/* 2. Billing Summary */}
        {sections.billingSummary && (
          <div className="record-section" style={{ marginBottom: '22px' }}>
            <h2 style={{ fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', borderBottom: '1px solid #E5E7EB', paddingBottom: '6px', margin: '0 0 10px 0', color: '#111827' }}>
              Billing &amp; Payment Summary
            </h2>
            <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', fontSize: '12.5px', marginBottom: '10px' }}>
              <div><strong>Total Paid to Date:</strong> {formatMoney(totalPaidCents)}</div>
              <div><strong>Subscription Status:</strong> {activeSub?.status || 'N/A'}</div>
              <div><strong>Billing Start Date:</strong> {activeSub?.current_period_start ? new Date(activeSub.current_period_start).toLocaleDateString() : '—'}</div>
            </div>
            {filteredInvoices.length === 0 && bundle.laborBlocks.length === 0 ? (
              <p style={{ fontSize: '12px', color: '#6B7280', margin: 0 }}>No paid invoices or labor packs recorded in this period.</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #111827', textAlign: 'left' }}>
                    <th style={{ padding: '6px 8px 6px 0' }}>Date</th>
                    <th style={{ padding: '6px 8px 6px 0' }}>Description</th>
                    <th style={{ padding: '6px 8px 6px 0' }}>Status</th>
                    <th style={{ padding: '6px 0', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} style={{ borderBottom: '1px solid #E5E7EB', breakInside: 'avoid' }}>
                      <td style={{ padding: '6px 8px 6px 0' }}>{inv.billed_at ? new Date(inv.billed_at).toLocaleDateString() : '—'}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{inv.description || inv.invoice_number}</td>
                      <td style={{ padding: '6px 8px 6px 0', textTransform: 'uppercase' }}>{inv.status}</td>
                      <td style={{ padding: '6px 0', textAlign: 'right', fontWeight: 600 }}>{formatMoney(inv.amount_cents)}</td>
                    </tr>
                  ))}
                  {bundle.laborBlocks.map((b) => (
                    <tr key={b.id} style={{ borderBottom: '1px solid #E5E7EB', breakInside: 'avoid' }}>
                      <td style={{ padding: '6px 8px 6px 0' }}>{b.created_at ? new Date(b.created_at).toLocaleDateString() : '—'}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{b.block_name} ({b.total_hours - (b.used_hours || 0)}/{b.total_hours} hrs left)</td>
                      <td style={{ padding: '6px 8px 6px 0', textTransform: 'uppercase' }}>{b.status}</td>
                      <td style={{ padding: '6px 0', textAlign: 'right', fontWeight: 600 }}>{formatMoney(b.amount_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 3. Property & Asset Registry */}
        {sections.assetsRegistry && (
          <div className="record-section" style={{ marginBottom: '22px' }}>
            <h2 style={{ fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', borderBottom: '1px solid #E5E7EB', paddingBottom: '6px', margin: '0 0 10px 0', color: '#111827' }}>
              Registered Properties, Assets &amp; Warranties
            </h2>
            {bundle.properties.length > 0 && (
              <div style={{ marginBottom: '10px', fontSize: '12.5px' }}>
                {bundle.properties.map((p) => (
                  <div key={p.id} style={{ marginBottom: '4px', breakInside: 'avoid' }}>
                    <strong>Property:</strong> {p.address_line1 || p.address_line_1}, {p.city}, {p.state || 'GA'} {p.zip_code || ''}
                    {p.zone ? ` · Zone: ${p.zone}` : ''}
                    {sections.privateAccessNotes && p.gate_code ? ` · Gate Code: ${p.gate_code}` : ''}
                  </div>
                ))}
              </div>
            )}
            {bundle.assets.length === 0 && bundle.equipment.length === 0 ? (
              <p style={{ fontSize: '12px', color: '#6B7280', margin: 0 }}>No registered property equipment or assets on file.</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #111827', textAlign: 'left' }}>
                    <th style={{ padding: '6px 8px 6px 0' }}>System / Asset</th>
                    <th style={{ padding: '6px 8px 6px 0' }}>Model / Serial</th>
                    <th style={{ padding: '6px 8px 6px 0' }}>Installed</th>
                    <th style={{ padding: '6px 8px 6px 0' }}>Warranty Exp.</th>
                    <th style={{ padding: '6px 0' }}>Condition</th>
                  </tr>
                </thead>
                <tbody>
                  {bundle.assets.map((a) => (
                    <tr key={a.id} style={{ borderBottom: '1px solid #E5E7EB', breakInside: 'avoid' }}>
                      <td style={{ padding: '6px 8px 6px 0', fontWeight: 600 }}>{a.name} ({a.category})</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{[a.model, a.serial_number].filter(Boolean).join(' / ') || '—'}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{a.install_date ? new Date(a.install_date).toLocaleDateString() : '—'}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{a.warranty_expiry ? new Date(a.warranty_expiry).toLocaleDateString() : '—'}</td>
                      <td style={{ padding: '6px 0', textTransform: 'capitalize' }}>{a.condition || '—'}</td>
                    </tr>
                  ))}
                  {bundle.equipment.map((eq) => (
                    <tr key={eq.id} style={{ borderBottom: '1px solid #E5E7EB', breakInside: 'avoid' }}>
                      <td style={{ padding: '6px 8px 6px 0', fontWeight: 600 }}>{eq.equipment_type}{eq.brand ? ` (${eq.brand})` : ''}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{[eq.model_number, eq.serial_number].filter(Boolean).join(' / ') || '—'}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{eq.install_date ? new Date(eq.install_date).toLocaleDateString() : '—'}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{eq.warranty_expiration ? new Date(eq.warranty_expiration).toLocaleDateString() : '—'}</td>
                      <td style={{ padding: '6px 0' }}>Verified</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 4. Verified Service History */}
        {sections.serviceHistory && (
          <div className="record-section" style={{ marginBottom: '22px' }}>
            <h2 style={{ fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', borderBottom: '1px solid #E5E7EB', paddingBottom: '6px', margin: '0 0 10px 0', color: '#111827' }}>
              Verified Service &amp; Work Order History
            </h2>
            {filteredRecords.length === 0 && filteredWorkOrders.length === 0 ? (
              <p style={{ fontSize: '12px', color: '#6B7280', margin: 0 }}>No completed service records found in this date range.</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #111827', textAlign: 'left' }}>
                    <th style={{ padding: '6px 8px 6px 0' }}>Date</th>
                    <th style={{ padding: '6px 8px 6px 0' }}>Type / Task</th>
                    <th style={{ padding: '6px 8px 6px 0' }}>Scope / Work Performed</th>
                    <th style={{ padding: '6px 8px 6px 0' }}>Technician</th>
                    <th style={{ padding: '6px 0', textAlign: 'right' }}>Guarantee</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((r) => (
                    <tr key={r.id} style={{ borderBottom: '1px solid #E5E7EB', breakInside: 'avoid' }}>
                      <td style={{ padding: '6px 8px 6px 0', whiteSpace: 'nowrap' }}>{new Date(r.service_date).toLocaleDateString()}</td>
                      <td style={{ padding: '6px 8px 6px 0', fontWeight: 600 }}>{r.service_type}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{r.description}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{r.performed_by || 'Charles'}</td>
                      <td style={{ padding: '6px 0', textAlign: 'right', whiteSpace: 'nowrap' }}>90-Day Guarantee</td>
                    </tr>
                  ))}
                  {filteredWorkOrders.map((wo) => (
                    <tr key={wo.id} style={{ borderBottom: '1px solid #E5E7EB', breakInside: 'avoid' }}>
                      <td style={{ padding: '6px 8px 6px 0', whiteSpace: 'nowrap' }}>{new Date(wo.scheduled_date || wo.created_at).toLocaleDateString()}</td>
                      <td style={{ padding: '6px 8px 6px 0', fontWeight: 600 }}>{wo.title}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{wo.description}</td>
                      <td style={{ padding: '6px 8px 6px 0' }}>{wo.assigned_technician || 'Charles'}</td>
                      <td style={{ padding: '6px 0', textAlign: 'right', whiteSpace: 'nowrap' }}>90-Day Guarantee</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Private Admin Notes (Only when explicitly checked) */}
        {sections.privateAccessNotes && bundle.crmCustomer?.notes && (
          <div className="record-section" style={{ marginBottom: '22px', padding: '10px 12px', background: '#FEF3C7', border: '1px solid #F59E0B', borderRadius: '4px', fontSize: '12px', breakInside: 'avoid' }}>
            <strong>Internal Admin Notes (Private):</strong> {bundle.crmCustomer.notes}
          </div>
        )}

        {/* 5. Service Photos */}
        {sections.servicePhotos && bundle.photos.length > 0 && (
          <div className="record-section" style={{ marginBottom: '22px', breakInside: 'avoid' }}>
            <h2 style={{ fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px', borderBottom: '1px solid #E5E7EB', paddingBottom: '6px', margin: '0 0 10px 0', color: '#111827' }}>
              Verified Service Documentation Photos
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px' }}>
              {bundle.photos.map((p) => (
                <img
                  key={p.path}
                  src={p.url}
                  alt="Service documentation"
                  style={{ width: '100%', height: '120px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #D1D5DB' }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Inspector Summary */}
        {inspectorSummary.trim() && (
          <div className="record-section" style={{ marginBottom: '22px', padding: '12px', background: '#F9FAFB', borderLeft: '3px solid #111827', fontSize: '12.5px', breakInside: 'avoid' }}>
            <strong>Official Certification / Inspector Summary:</strong>
            <div style={{ marginTop: '4px', whiteSpace: 'pre-wrap' }}>{inspectorSummary}</div>
          </div>
        )}

        {/* Footer */}
        <div style={{ borderTop: '2px solid #111827', paddingTop: '12px', marginTop: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px', color: '#4B5563', flexWrap: 'wrap', gap: '10px', breakInside: 'avoid' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <CheckCircle2 size={14} color="#059669" />
            <span>Certified by Nailed It Property Solutions &middot; {SITE_CONFIG.workmanshipGuarantee}</span>
          </div>
          <div>Verify at naileditpropertysolutions.com &middot; {SITE_CONFIG.phoneDisplay}</div>
        </div>
      </div>
    </div>
  );
}
