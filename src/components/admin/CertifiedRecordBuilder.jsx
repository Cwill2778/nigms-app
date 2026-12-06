import { useState, useEffect, useCallback, useRef } from 'react';
import { Printer, Save, CheckCircle2, FileCheck2, Lock, Eye } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { resolveSignedUrl } from '../../lib/storageUrls';
import { SITE_CONFIG } from '../../config/site';
import { getEasternDateISO } from '../../utils/date';
import { PrintPortal } from '../print/PrintPortal';
import { triggerPortalPrint } from '../../utils/print';
import { useBusinessAddress } from '../../hooks/useBusinessAddress';
import { getTierMeta, normalizeTier } from '../../utils/tier';

function formatMoney(cents) {
  if (cents === null || cents === undefined || cents === 0) return 'Included';
  const val = cents / 100;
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
  selectedPropertyId,
  onRecordSaved,
}) {
  const [loading, setLoading] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [inspectorSummary, setInspectorSummary] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotMsg, setSnapshotMsg] = useState('');
  const [showGuides, setShowGuides] = useState(true);
  const [recordId] = useState(() => generateRecordId());
  const printAreaRef = useRef(null);

  // Editable recipient overrides (does not mutate DB)
  const [recipientName, setRecipientName] = useState('');
  const [mailingStreet, setMailingStreet] = useState('');
  const [mailingCityStateZip, setMailingCityStateZip] = useState('');

  const [sections, setSections] = useState({
    accountSummary: true,
    billingSummary: false,
    assetsRegistry: true,
    serviceHistory: true,
    servicePhotos: true,
    privateAccessNotes: false,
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
      let { data: crmCustomer } = await supabase
        .from('customers')
        .select('*')
        .eq('id', selectedCustomerId)
        .maybeSingle();

      let profile = null;
      if (crmCustomer?.email) {
        const { data: profMatch } = await supabase
          .from('customer_profiles')
          .select('*')
          .ilike('email', crmCustomer.email)
          .maybeSingle();
        profile = profMatch || null;
      } else {
        const { data: profById } = await supabase
          .from('customer_profiles')
          .select('*')
          .eq('id', selectedCustomerId)
          .maybeSingle();
        profile = profById || null;
        if (profile?.email) {
          const { data: crmMatch } = await supabase
            .from('customers')
            .select('*')
            .ilike('email', profile.email)
            .maybeSingle();
          crmCustomer = crmMatch || null;
        }
      }

      const portalCustomerId = profile?.id || selectedCustomerId;
      const [
        { data: subs },
        { data: blocks },
        { data: invoices },
        { data: portalProps },
      ] = await Promise.all([
        supabase.from('customer_subscriptions').select('*, subscription_tiers(*)').eq('customer_id', portalCustomerId).order('created_at', { ascending: false }),
        supabase.from('labor_block_purchases').select('*').eq('customer_id', portalCustomerId).order('created_at', { ascending: false }),
        supabase.from('billing_invoices').select('*').eq('customer_id', portalCustomerId).order('billed_at', { ascending: false }),
        supabase.from('customer_properties').select('*').eq('customer_id', portalCustomerId).order('created_at', { ascending: true }),
      ]);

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
        const { data: signed } = await supabase.storage.from('property-records').createSignedUrls(storagePaths, 3600);
        for (let idx = 0; idx < storagePaths.length; idx++) {
          const p = storagePaths[idx];
          const url = signed?.[idx]?.signedUrl || (await resolveSignedUrl(p, 'nyp-attachments', 3600));
          if (url) signedPhotos.push({ path: p, url });
        }
      }

      const combinedProps = selectedPropertyId
        ? (portalProps || []).filter((p) => p.id === selectedPropertyId)
        : [...(portalProps || []), ...crmProps];

      // Pre-populate recipient name and mailing address
      const fullName =
        [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') ||
        [crmCustomer?.first_name, crmCustomer?.last_name].filter(Boolean).join(' ') ||
        profile?.email ||
        'Valued Client';
      const primaryProp = combinedProps[0];
      const defaultStreet = crmCustomer?.mailing_address || primaryProp?.address_line1 || primaryProp?.address_line_1 || '';
      const defaultCsz = primaryProp
        ? `${primaryProp.city || 'Rome'}, ${primaryProp.state || 'GA'} ${primaryProp.zip_code || ''}`.trim()
        : 'Rome, GA';

      setRecipientName(fullName);
      setMailingStreet(defaultStreet);
      setMailingCityStateZip(defaultCsz);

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
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadRecordData();
    });
    return () => { active = false; };
  }, [loadRecordData]);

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

  const combinedServiceRows = [
    ...filteredRecords.map((r) => ({
      id: `rec-${r.id}`,
      date: r.service_date,
      category: r.service_type,
      description: r.description,
      tech: r.performed_by || 'Nailed It Property Solutions',
      amountCents: r.cost || 0,
    })),
    ...filteredWorkOrders.map((wo) => ({
      id: `wo-${wo.id}`,
      date: wo.scheduled_date || wo.created_at,
      category: wo.title,
      description: wo.description,
      tech: wo.assigned_technician || 'Charles Willis',
      amountCents: wo.estimated_cost || 0,
    })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));

  const totalEntriesCount = combinedServiceRows.length;
  const entriesLabel = `${totalEntriesCount} verified service ${totalEntriesCount === 1 ? 'entry' : 'entries'}`;

  const totalPaidCents = filteredInvoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + (i.amount_cents || 0), 0)
    + bundle.laborBlocks.reduce((sum, b) => sum + (b.amount_cents || 0), 0);

  const activeSub = bundle.subscriptions.find((s) => s.status === 'active') || bundle.subscriptions[0];
  const crmTierLabel =
    bundle.crmCustomer?.subscription_tier && normalizeTier(bundle.crmCustomer.subscription_tier) !== 'none'
      ? getTierMeta(bundle.crmCustomer.subscription_tier).shortLabel
      : null;
  const planLabel = activeSub?.subscription_tiers?.name || activeSub?.tier_id || crmTierLabel || 'Standard Account';

  const [isPrinting, setIsPrinting] = useState(false);
  const businessAddress = useBusinessAddress();

  async function handlePrintPdf() {
    setIsPrinting(true);
    await triggerPortalPrint(() => setIsPrinting(false));
  }

  async function handleSaveSnapshot() {
    const rawPropId = selectedPropertyId || bundle.properties[0]?.id;
    if (!rawPropId) {
      setSnapshotMsg('Select a property first to save a Vault snapshot.');
      return;
    }
    setSavingSnapshot(true);
    setSnapshotMsg('');

    let targetPropId = rawPropId;
    const { data: existingPortalProp } = await supabase
      .from('customer_properties')
      .select('id')
      .eq('id', rawPropId)
      .maybeSingle();

    if (!existingPortalProp) {
      const portalProfileId = bundle.profile?.id;
      if (!portalProfileId) {
        setSnapshotMsg('Client has no linked portal profile yet; Vault snapshots require a registered client account.');
        setSavingSnapshot(false);
        return;
      }
      const { data: crmProp } = await supabase
        .from('properties')
        .select('*')
        .eq('id', rawPropId)
        .maybeSingle();
      if (!crmProp) {
        setSnapshotMsg('Could not resolve property for Vault snapshot.');
        setSavingSnapshot(false);
        return;
      }
      const { data: addrMatch } = await supabase
        .from('customer_properties')
        .select('id')
        .eq('customer_id', portalProfileId)
        .ilike('address_line1', (crmProp.address_line_1 || '').trim())
        .limit(1)
        .maybeSingle();

      if (addrMatch?.id) {
        targetPropId = addrMatch.id;
      } else {
        const { data: createdPortalProp, error: createPropErr } = await supabase
          .from('customer_properties')
          .insert({
            customer_id: portalProfileId,
            label: crmProp.zone ? `${crmProp.zone} Property` : 'Primary',
            address_line1: crmProp.address_line_1,
            address_line2: crmProp.address_line_2 || null,
            city: crmProp.city || 'Rome',
            state: crmProp.state || 'GA',
            zip: crmProp.zip_code || '30161',
            area: crmProp.zone || null,
            notes: crmProp.notes || null,
          })
          .select('id')
          .single();

        if (createPropErr || !createdPortalProp?.id) {
          setSnapshotMsg(`Could not link portal property: ${createPropErr?.message || 'Unknown error'}`);
          setSavingSnapshot(false);
          return;
        }
        targetPropId = createdPortalProp.id;
      }
    }

    const { error } = await supabase.from('property_records').insert({
      property_id: targetPropId,
      service_type: 'Certified Dossier',
      service_date: getEasternDateISO(),
      description: `Official Certified Property Record (${recordId}) generated. ${entriesLabel}.${inspectorSummary ? ` Inspector Note: ${inspectorSummary}` : ''}`,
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
          Select a customer above to build, preview, and print their official Certified Property Record trifold mailer.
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

  const primaryProperty = bundle.properties[0];
  const propertyDisplayAddress = primaryProperty
    ? `${primaryProperty.address_line1 || primaryProperty.address_line_1 || ''}, ${primaryProperty.city || 'Rome'}, ${primaryProperty.state || 'GA'} ${primaryProperty.zip_code || ''}`.trim()
    : 'All Properties on Account';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
      {/* Builder Controls (Hidden when printing) */}
      <div className="no-print" style={{ background: 'var(--admin-panel)', border: '1px solid var(--admin-border)', borderRadius: '6px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <FileCheck2 size={18} color="var(--admin-accent)" />
            <span>Official Trifold Mailer Builder (#10 Window Envelope)</span>
          </h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className={showGuides ? 'cta-button' : 'btn-sm'}
              onClick={() => setShowGuides(!showGuides)}
              style={{ padding: '7px 12px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <Eye size={13} />
              <span>{showGuides ? 'Hide #10 Window & Fold Guides' : 'Show #10 Window & Fold Guides'}</span>
            </button>
            <button type="button" className="btn-sm" onClick={handleSaveSnapshot} disabled={savingSnapshot} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Save size={14} />
              <span>{savingSnapshot ? 'Saving...' : 'Save Snapshot to Client Vault'}</span>
            </button>
            <button type="button" className="cta-button" onClick={handlePrintPdf} style={{ padding: '8px 16px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Printer size={14} />
              <span>Print Official Record</span>
            </button>
          </div>
        </div>

        {snapshotMsg && (
          <div style={{ fontSize: '0.82rem', color: snapshotMsg.includes('Could not') ? '#f87171' : '#10b981', fontWeight: 600 }}>
            {snapshotMsg}
          </div>
        )}

        {/* Recipient Mailing Override + Date Range */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>Recipient Name (Override)</label>
            <input type="text" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>Mailing Street Address</label>
            <input type="text" value={mailingStreet} onChange={(e) => setMailingStreet(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>City, State ZIP</label>
            <input type="text" value={mailingCityStateZip} onChange={(e) => setMailingCityStateZip(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>From Date</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--admin-text-sub)', marginBottom: '4px' }}>To Date</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: 'var(--admin-bg)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: '4px', fontSize: '0.82rem' }} />
          </div>
        </div>

        {/* Section & Privacy Checklist */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
          {[
            { key: 'accountSummary', label: 'Property & Certification Summary' },
            { key: 'serviceHistory', label: 'Verified Service & Work Order History' },
            { key: 'assetsRegistry', label: 'Registered Property Assets & Warranties' },
            { key: 'billingSummary', label: 'Billing & Payment Summary' },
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

      {/* PRINTABLE US LETTER TRIFOLD MAILER PREVIEW */}
      {(() => {
        const trifoldSheet = (
          <div
            ref={printAreaRef}
            className="trifold-mailer-sheet"
          style={{
            position: 'relative',
            width: '8.5in',
            minHeight: '11in',
            margin: '0 auto',
            background: '#FFFFFF',
            color: '#111827',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
            boxSizing: 'border-box',
          }}
        >
          {/* Subtle 0.2in Print-Friendly Fold Tick Marks on Left & Right Edges */}
          <div className="fold-tick" style={{ position: 'absolute', top: '3.67in', left: 0, width: '0.2in', borderTop: '1px solid #D1D5DB', pointerEvents: 'none' }} />
          <div className="fold-tick" style={{ position: 'absolute', top: '3.67in', right: 0, width: '0.2in', borderTop: '1px solid #D1D5DB', pointerEvents: 'none' }} />
          <div className="fold-tick" style={{ position: 'absolute', top: '7.33in', left: 0, width: '0.2in', borderTop: '1px solid #D1D5DB', pointerEvents: 'none' }} />
          <div className="fold-tick" style={{ position: 'absolute', top: '7.33in', right: 0, width: '0.2in', borderTop: '1px solid #D1D5DB', pointerEvents: 'none' }} />

          {/* On-Screen Only #10 Envelope Window & Fold Guides */}
          {showGuides && (
            <div className="envelope-guide-overlay" style={{ pointerEvents: 'none' }}>
              <div style={{ position: 'absolute', top: '3.67in', left: 0, right: 0, borderTop: '1px dashed rgba(37, 99, 235, 0.55)' }}>
                <span style={{ position: 'absolute', right: '0.25in', top: '-16px', fontSize: '9px', color: '#2563EB', fontWeight: 700, background: '#EFF6FF', padding: '1px 5px' }}>
                  FOLD LINE 1 (3.67in)
                </span>
              </div>
              <div style={{ position: 'absolute', top: '7.33in', left: 0, right: 0, borderTop: '1px dashed rgba(37, 99, 235, 0.55)' }}>
                <span style={{ position: 'absolute', right: '0.25in', top: '-16px', fontSize: '9px', color: '#2563EB', fontWeight: 700, background: '#EFF6FF', padding: '1px 5px' }}>
                  FOLD LINE 2 (7.33in)
                </span>
              </div>
              <div
                style={{
                  position: 'absolute',
                  top: '2.0in',
                  left: '0.875in',
                  width: '4.5in',
                  height: '1.125in',
                  border: '1.5px dashed rgba(220, 38, 38, 0.65)',
                  borderRadius: '4px',
                }}
              >
                <span style={{ position: 'absolute', right: '6px', top: '3px', fontSize: '9px', color: '#DC2626', fontWeight: 700 }}>
                  #10 WINDOW (2.0in x 0.875in)
                </span>
              </div>
            </div>
          )}

          {/* TOP PANEL (0in - 3.67in): Envelope Window Zone */}
          <div style={{ position: 'relative', height: '3.67in', width: '100%', boxSizing: 'border-box' }}>
            {/* Return Address Block */}
            <div style={{ position: 'absolute', top: '0.5in', left: '0.6in', width: '3.5in', fontSize: '10.5px', lineHeight: 1.4, color: '#111827' }}>
              <div style={{ fontWeight: 800, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                Nailed It Property Solutions
              </div>
              <div>{businessAddress}</div>
              <div>{SITE_CONFIG.phoneDisplay} &middot; {SITE_CONFIG.email}</div>
              <div>naileditpropertysolutions.com</div>
            </div>

            {/* Document Header Badge */}
            <div style={{ position: 'absolute', top: '0.5in', right: '0.6in', textAlign: 'right', fontSize: '10.5px', lineHeight: 1.45, color: '#111827' }}>
              <div style={{ display: 'inline-block', background: '#111827', color: '#FFFFFF', padding: '3px 9px', fontSize: '9.5px', fontWeight: 700, letterSpacing: '0.9px', textTransform: 'uppercase', marginBottom: '4px' }}>
                Official Certified Property Record
              </div>
              <div><strong>Record ID:</strong> <code>{recordId}</code></div>
              <div><strong>Issue Date:</strong> {new Date().toLocaleDateString()}</div>
            </div>

            {/* Recipient Mailing Address Block (Strict #10 Window Zone) */}
            <div
              style={{
                position: 'absolute',
                top: '2.05in',
                left: '0.95in',
                width: '3.85in',
                height: '1.05in',
                overflow: 'hidden',
                fontSize: '12px',
                lineHeight: 1.45,
                color: '#111827',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '13px' }}>{recipientName || 'Valued Client'}</div>
              <div>{mailingStreet || 'Address on file'}</div>
              <div>{mailingCityStateZip || 'Rome, GA'}</div>
            </div>
          </div>

          {/* MIDDLE & BOTTOM PANELS (3.67in -> end) */}
          <div style={{ padding: '0.25in 0.6in 0.5in 0.6in' }}>
            {/* Property & Certification Summary */}
            {sections.accountSummary && (
              <div className="record-section" style={{ marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid #D1D5DB' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                  <h2 style={{ margin: 0, fontSize: '13.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
                    Property &amp; Certification Summary
                  </h2>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#059669' }}>{entriesLabel}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 18px', fontSize: '11.5px', marginBottom: '8px' }}>
                  <div><strong>Property Address:</strong> {propertyDisplayAddress}</div>
                  <div><strong>Property Owner:</strong> {recipientName}</div>
                  <div><strong>Active Plan / Tier:</strong> {planLabel}</div>
                  <div><strong>Verified Records:</strong> {entriesLabel}</div>
                  {sections.privateAccessNotes && primaryProperty?.gate_code && (
                    <div><strong>Gate / Access Code:</strong> {primaryProperty.gate_code}</div>
                  )}
                </div>
                <p style={{ margin: 0, fontSize: '11px', color: '#374151', lineHeight: 1.45 }}>
                  This Certified Property Record confirms that the maintenance, diagnostics, and repair work documented below was completed and verified by <strong>Nailed It Property Solutions</strong> in Rome &amp; Floyd County, GA.
                </p>
              </div>
            )}

            {/* Verified Service History */}
            {sections.serviceHistory && (
              <div className="record-section" style={{ marginBottom: '16px' }}>
                <h2 style={{ margin: '0 0 8px 0', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
                  Verified Service History
                </h2>
                {combinedServiceRows.length === 0 ? (
                  <p style={{ fontSize: '11.5px', color: '#6B7280', margin: 0 }}>No verified service entries recorded in this date range.</p>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1.5px solid #111827', textAlign: 'left' }}>
                        <th style={{ padding: '5px 8px 5px 0', width: '78px' }}>Date</th>
                        <th style={{ padding: '5px 8px 5px 0', width: '120px' }}>Category</th>
                        <th style={{ padding: '5px 8px 5px 0' }}>Description of Work</th>
                        <th style={{ padding: '5px 8px 5px 0', width: '125px' }}>Technician</th>
                        <th style={{ padding: '5px 0', textAlign: 'right', width: '70px' }}>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {combinedServiceRows.map((row) => (
                        <tr key={row.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                          <td style={{ padding: '6px 8px 6px 0', whiteSpace: 'nowrap', verticalAlign: 'top' }}>{new Date(row.date).toLocaleDateString()}</td>
                          <td style={{ padding: '6px 8px 6px 0', fontWeight: 600, verticalAlign: 'top' }}>{row.category}</td>
                          <td style={{ padding: '6px 8px 6px 0', verticalAlign: 'top' }}>{row.description}</td>
                          <td style={{ padding: '6px 8px 6px 0', verticalAlign: 'top' }}>{row.tech}</td>
                          <td style={{ padding: '6px 0', textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'top' }}>{formatMoney(row.amountCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* Registered Assets & Warranties */}
            {sections.assetsRegistry && (bundle.assets.length > 0 || bundle.equipment.length > 0) && (
              <div className="record-section" style={{ marginBottom: '16px' }}>
                <h2 style={{ margin: '0 0 8px 0', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
                  Registered Equipment &amp; Warranties
                </h2>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1.5px solid #111827', textAlign: 'left' }}>
                      <th style={{ padding: '5px 8px 5px 0' }}>System / Asset</th>
                      <th style={{ padding: '5px 8px 5px 0' }}>Model / Serial</th>
                      <th style={{ padding: '5px 8px 5px 0' }}>Installed</th>
                      <th style={{ padding: '5px 0' }}>Warranty Exp.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.assets.map((a) => (
                      <tr key={a.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                        <td style={{ padding: '5px 8px 5px 0', fontWeight: 600 }}>{a.name} ({a.category})</td>
                        <td style={{ padding: '5px 8px 5px 0' }}>{[a.model, a.serial_number].filter(Boolean).join(' / ') || '—'}</td>
                        <td style={{ padding: '5px 8px 5px 0' }}>{a.install_date ? new Date(a.install_date).toLocaleDateString() : '—'}</td>
                        <td style={{ padding: '5px 0' }}>{a.warranty_expiry ? new Date(a.warranty_expiry).toLocaleDateString() : '—'}</td>
                      </tr>
                    ))}
                    {bundle.equipment.map((eq) => (
                      <tr key={eq.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                        <td style={{ padding: '5px 8px 5px 0', fontWeight: 600 }}>{eq.equipment_type}{eq.brand ? ` (${eq.brand})` : ''}</td>
                        <td style={{ padding: '5px 8px 5px 0' }}>{[eq.model_number, eq.serial_number].filter(Boolean).join(' / ') || '—'}</td>
                        <td style={{ padding: '5px 8px 5px 0' }}>{eq.install_date ? new Date(eq.install_date).toLocaleDateString() : '—'}</td>
                        <td style={{ padding: '5px 0' }}>{eq.warranty_expiration ? new Date(eq.warranty_expiration).toLocaleDateString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Billing Summary (Optional) */}
            {sections.billingSummary && (
              <div className="record-section" style={{ marginBottom: '16px' }}>
                <h2 style={{ margin: '0 0 6px 0', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
                  Account Billing Summary
                </h2>
                <div style={{ fontSize: '11.5px' }}>
                  <strong>Total Paid to Date:</strong> {formatMoney(totalPaidCents)} &middot; <strong>Subscription Status:</strong> {activeSub?.status || 'N/A'}
                </div>
              </div>
            )}

            {/* Private Admin Notes (Default Unchecked) */}
            {sections.privateAccessNotes && bundle.crmCustomer?.notes && (
              <div className="record-section" style={{ marginBottom: '16px', padding: '8px 10px', background: '#FEF3C7', border: '1px solid #F59E0B', fontSize: '11px' }}>
                <strong>Internal Admin Notes (Private):</strong> {bundle.crmCustomer.notes}
              </div>
            )}

            {/* Service Photos */}
            {sections.servicePhotos && bundle.photos.length > 0 && (
              <div className="record-section" style={{ marginBottom: '16px' }}>
                <h2 style={{ margin: '0 0 8px 0', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.7px', color: '#111827' }}>
                  Service Documentation Photos
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px' }}>
                  {bundle.photos.map((p) => (
                    <img
                      key={p.path}
                      src={p.url}
                      alt="Service documentation"
                      style={{ width: '100%', height: '95px', objectFit: 'cover', borderRadius: '3px', border: '1px solid #D1D5DB' }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Custom Inspector Summary */}
            {inspectorSummary.trim() && (
              <div className="record-section" style={{ marginBottom: '16px', padding: '10px', background: '#F9FAFB', borderLeft: '3px solid #111827', fontSize: '11.5px' }}>
                <strong>Official Certification / Inspector Summary:</strong>
                <div style={{ marginTop: '3px', whiteSpace: 'pre-wrap' }}>{inspectorSummary}</div>
              </div>
            )}

            {/* Bottom Official Seal & Verification Footer */}
            <div className="record-section signature-block" style={{ borderTop: '2px solid #111827', paddingTop: '10px', marginTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: '10.5px', color: '#374151', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 700, color: '#111827', marginBottom: '2px' }}>
                  <CheckCircle2 size={13} color="#059669" />
                  <span>{SITE_CONFIG.workmanshipGuarantee}</span>
                </div>
                <div>Record ID: <code>{recordId}</code> &middot; Verify at naileditpropertysolutions.com</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ borderTop: '1px solid #111827', paddingTop: '3px', minWidth: '210px', fontWeight: 700, color: '#111827' }}>
                  Charles Willis — Nailed It Property Solutions
                </div>
              </div>
            </div>
          </div>
          </div>
        );

        return (
          <>
            <div style={{ overflowX: 'auto', paddingBottom: '12px' }}>
              {trifoldSheet}
            </div>
            {isPrinting && <PrintPortal>{trifoldSheet}</PrintPortal>}
          </>
        );
      })()}
    </div>
  );
}
